"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams, useRouter } from "next/navigation";
import type { Book, ReaderSettings, ThemeKey } from "@/lib/types";
import { getBook, updateProgress } from "@/lib/db";
import {
  DEFAULT_SETTINGS,
  FONTS,
  THEMES,
  loadSettings,
  saveSettings,
} from "@/lib/settings";
import styles from "./Reader.module.css";

export default function Reader() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";

  const [book, setBook] = useState<Book | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [viewportW, setViewportW] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [scrollPct, setScrollPct] = useState(0);
  const [showControls, setShowControls] = useState(false);
  const [panel, setPanel] = useState<"none" | "toc" | "settings">("none");
  const [activeTocId, setActiveTocId] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const anchorIdxRef = useRef(0); // 最近一次稳定的阅读锚点（data-idx）
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const theme = THEMES[settings.theme];

  // ---------- 加载书籍 & 设置 ----------
  useEffect(() => setSettings(loadSettings()), []);

  useEffect(() => {
    if (!id) return;
    getBook(id).then((b) => {
      if (b) setBook(b);
      else setNotFound(true);
    });
  }, [id]);

  useEffect(() => saveSettings(settings), [settings]);

  // ---------- 几何测量 ----------
  const remeasure = useCallback(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    if (settings.mode === "paged") {
      const w = sc.clientWidth || 1;
      setTotalPages(Math.max(1, Math.ceil(sc.scrollWidth / w)));
    } else {
      setScrollPct(
        sc.scrollHeight > sc.clientHeight
          ? sc.scrollTop / (sc.scrollHeight - sc.clientHeight)
          : 0
      );
    }
  }, [settings.mode]);

  // 当前视口顶部所在的块；被遮罩层挡住时回退到上次锚点
  const currentTopIdx = useCallback(() => {
    const sc = scrollRef.current;
    if (!sc) return anchorIdxRef.current;
    const r = sc.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + 8);
    const block = el?.closest("[data-idx]");
    const idx = block?.getAttribute("data-idx");
    return idx != null ? parseInt(idx, 10) : anchorIdxRef.current;
  }, []);

  // ---------- 定位 ----------
  const goToIdx = useCallback(
    (idx: number) => {
      const content = contentRef.current;
      const sc = scrollRef.current;
      if (!content || !sc) return;
      const el = content.querySelector(`[data-idx="${idx}"]`) as HTMLElement | null;
      if (!el) {
        sc.scrollTop = 0;
        sc.scrollLeft = 0;
        setPageIndex(0);
        return;
      }
      if (settings.mode === "scroll") {
        const top =
          el.getBoundingClientRect().top -
          sc.getBoundingClientRect().top +
          sc.scrollTop -
          settings.marginY;
        sc.scrollTo({ top: Math.max(0, top), behavior: "auto" });
      } else {
        // 翻页模式：按元素在多列中的横向偏移直接定位到所在页，
        // scrollIntoView 在 CSS 多列横向分页下不可靠（跳不到正确页）
        const w = sc.clientWidth || 1;
        const offsetX = el.getBoundingClientRect().left - content.getBoundingClientRect().left;
        const p = Math.max(0, Math.floor(offsetX / w));
        sc.scrollLeft = p * w;
        setPageIndex(p);
      }
    },
    [settings.mode, settings.marginY]
  );

  const saveProgress = useCallback(() => {
    if (!book) return;
    const idx = currentTopIdx();
    let pct = 0;
    const sc = scrollRef.current;
    if (settings.mode === "scroll" && sc && sc.scrollHeight > sc.clientHeight) {
      pct = (sc.scrollTop / (sc.scrollHeight - sc.clientHeight)) * 100;
    } else if (settings.mode === "paged" && sc) {
      const w = sc.clientWidth || 1;
      const p = Math.round(sc.scrollLeft / w);
      const total = Math.max(1, Math.ceil(sc.scrollWidth / w));
      pct = (p / Math.max(1, total - 1)) * 100;
    }
    if (progressTimer.current) clearTimeout(progressTimer.current);
    progressTimer.current = setTimeout(() => {
      updateProgress(book.id, idx, Math.min(100, Math.round(pct)));
    }, 300);
  }, [book, currentTopIdx, settings.mode]);

  // 高亮当前章节
  const updateActiveToc = useCallback(() => {
    if (!book) return;
    const topIdx = currentTopIdx();
    let active: string | null = null;
    for (const t of book.toc) {
      const el = contentRef.current?.querySelector(`#${t.id}`);
      const di = el?.getAttribute("data-idx");
      if (di && parseInt(di, 10) <= topIdx) active = t.id;
    }
    setActiveTocId(active);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, currentTopIdx]);

  // ---------- 滚动：实时刷新 + 停止后吸附/保存 ----------
  const onScroll = useCallback(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    if (settings.mode === "paged") {
      const w = sc.clientWidth || 1;
      setPageIndex(Math.round(sc.scrollLeft / w));
    } else {
      setScrollPct(
        sc.scrollHeight > sc.clientHeight
          ? sc.scrollTop / (sc.scrollHeight - sc.clientHeight)
          : 0
      );
    }
    if (settleRef.current) clearTimeout(settleRef.current);
    settleRef.current = setTimeout(() => {
      const s = scrollRef.current;
      if (!s) return;
      if (settings.mode === "paged") {
        const w = s.clientWidth || 1;
        const p = Math.round(s.scrollLeft / w);
        if (settings.pageAnim === "slide") s.scrollTo({ left: p * w, behavior: "smooth" });
        else s.scrollLeft = p * w;
        setPageIndex(p);
      }
      anchorIdxRef.current = currentTopIdx();
      saveProgress();
      updateActiveToc();
    }, 160);
  }, [settings.mode, settings.pageAnim, currentTopIdx, saveProgress, updateActiveToc]);

  // ---------- 内容挂载后：量宽 + 恢复进度 ----------
  useLayoutEffect(() => {
    if (!book) return;
    const sc = scrollRef.current;
    // 同步量取真实宽度（在浏览器绘制前完成），避免首帧用兜底宽度导致一屏出现两栏
    if (sc) {
      const w = sc.clientWidth || window.innerWidth || 0;
      if (w > 0) setViewportW(w);
    }
    const raf = requestAnimationFrame(() => {
      remeasure();
      if (book.progressIdx > 0) {
        goToIdx(book.progressIdx);
        anchorIdxRef.current = book.progressIdx;
      } else {
        sc && (sc.scrollLeft = 0);
      }
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book]);

  // 设置变化：重新排版并保持锚点
  useLayoutEffect(() => {
    if (!book) return;
    const anchor = anchorIdxRef.current;
    const raf = requestAnimationFrame(() => {
      remeasure();
      goToIdx(anchor);
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    settings.fontSize,
    settings.lineHeight,
    settings.letterSpacing,
    settings.paraSpacing,
    settings.marginX,
    settings.marginY,
    settings.fontFamily,
    settings.mode,
  ]);

  // 容器尺寸变化（横竖屏 / 浏览器 UI / 移动端地址栏收起等）→ 重排并保持锚点
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc || typeof ResizeObserver === "undefined") return;
    let first = true;
    const onResize = () => {
      const w = sc.clientWidth;
      if (w <= 0) return;
      setViewportW(w);
      // 首次观察只是拿到初始尺寸，不重排，避免覆盖进度恢复
      if (first) {
        first = false;
        return;
      }
      const anchor = anchorIdxRef.current;
      remeasure();
      goToIdx(anchor);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [book, goToIdx, remeasure]);

  // ---------- 翻页 ----------
  const turnPage = useCallback(
    (dir: -1 | 1) => {
      if (settings.mode !== "paged") return;
      const sc = scrollRef.current;
      if (!sc) return;
      const w = sc.clientWidth || 1;
      const next = Math.max(0, Math.min(totalPages - 1, pageIndex + dir));
      if (settings.pageAnim === "slide") sc.scrollTo({ left: next * w, behavior: "smooth" });
      else sc.scrollLeft = next * w;
      setPageIndex(next);
    },
    [settings.mode, pageIndex, totalPages, settings.pageAnim]
  );

  // ---------- 点击 / 手势 ----------
  const onPointerDown = (e: React.PointerEvent) => {
    pointerRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = pointerRef.current;
    pointerRef.current = null;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) return; // 是滑动，交给原生滚动
    const w = window.innerWidth;
    if (e.clientX < w / 3) turnPage(-1);
    else if (e.clientX > (w * 2) / 3) turnPage(1);
    else setShowControls((s) => !s);
  };

  // ---------- 内容样式 ----------
  const contentStyle = useMemo<React.CSSProperties>(() => {
    const base: React.CSSProperties = {
      fontSize: settings.fontSize,
      lineHeight: settings.lineHeight,
      letterSpacing: settings.letterSpacing,
      fontFamily: FONTS[settings.fontFamily].stack,
      ["--para-spacing" as string]: `${settings.paraSpacing}em`,
    };
    if (settings.mode === "paged") {
      const m = settings.marginX;
      // 仅当量到真实视口宽度时才启用分栏；避免用兜底宽度（360）在宽屏下算出两栏并排
      if (viewportW > 0) {
        base.columnWidth = Math.max(120, viewportW - m * 2);
        // 列与列之间的空白 = 两倍左右边距（含安全区增量），
        // 这样每列 + 列间距刚好等于一屏，翻页步长不会错位
        base.columnGap = `calc(${m * 2}px + max(0px, env(safe-area-inset-left) - ${m}px) + max(0px, env(safe-area-inset-right) - ${m}px))`;
      }
      // 左右页边距必须放在容器 padding 上；只靠 column-gap 的话
      // 第一列会贴死左边、右侧文字会被视口裁掉
      base.paddingLeft = `max(${m}px, env(safe-area-inset-left))`;
      base.paddingRight = `max(${m}px, env(safe-area-inset-right))`;
      // 上下留出安全区（刘海 / Home 条），避免文字被遮挡
      base.paddingTop = `calc(${settings.marginY}px + env(safe-area-inset-top))`;
      base.paddingBottom = `calc(${settings.marginY}px + env(safe-area-inset-bottom))`;
    } else {
      base.paddingTop = `calc(${settings.marginY}px + env(safe-area-inset-top))`;
      base.paddingBottom = `calc(${settings.marginY}px + env(safe-area-inset-bottom))`;
      base.paddingLeft = `max(${settings.marginX}px, env(safe-area-inset-left))`;
      base.paddingRight = `max(${settings.marginX}px, env(safe-area-inset-right))`;
    }
    return base;
  }, [settings, viewportW]);

  const barBg = `linear-gradient(to bottom, ${theme.bg}, transparent)`;
  const barBgBottom = `linear-gradient(to top, ${theme.bg}, transparent)`;

  if (notFound) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        <p>找不到这本书</p>
        <button onClick={() => router.replace("/")} style={{ color: "var(--accent)" }}>
          返回书架
        </button>
      </div>
    );
  }

  if (!book) {
    return <div className={styles.root} style={{ background: theme.bg, color: theme.fg }} />;
  }

  return (
    <div className={styles.root} style={{ background: theme.bg, color: theme.fg }}>
      <div className={styles.viewport} onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <div
          ref={scrollRef}
          className={`${styles.scroll} ${
            settings.mode === "paged" ? styles.scrollPaged : styles.scrollMode
          }`}
          onScroll={onScroll}
        >
          <div
            ref={contentRef}
            className={`reader-content ${
              settings.mode === "paged" ? styles.contentPaged : styles.contentScroll
            }`}
            style={contentStyle}
            dangerouslySetInnerHTML={{ __html: book.html }}
          />
        </div>
      </div>

      {/* 翻页箭头（翻页模式下显示） */}
      {settings.mode === "paged" && (
        <>
          <button
            className={`${styles.pageArrow} ${styles.pageArrowLeft} ${
              showControls ? styles.arrowShown : ""
            }`}
            onClick={() => turnPage(-1)}
            aria-label="上一页"
          >
            ‹
          </button>
          <button
            className={`${styles.pageArrow} ${styles.pageArrowRight} ${
              showControls ? styles.arrowShown : ""
            }`}
            onClick={() => turnPage(1)}
            aria-label="下一页"
          >
            ›
          </button>
        </>
      )}

      {/* 顶部栏 */}
      <div
        className={`${styles.topbar} ${showControls ? "" : styles.topbarHidden}`}
        style={{ background: barBg }}
      >
        <button className={styles.barBtn} onClick={() => router.push("/")}>
          ← 书架
        </button>
        <span className={styles.barTitle}>{book.title}</span>
        <span className={styles.barSpacer} />
      </div>

      {/* 底部栏 */}
      <div
        className={`${styles.bottombar} ${showControls ? "" : styles.bottombarHidden}`}
        style={{ background: barBgBottom }}
      >
        <button className={styles.barBtn} onClick={() => setPanel("toc")}>
          ☰ 目录
        </button>
        <span className={styles.pageIndicator}>
          {settings.mode === "paged"
            ? `${pageIndex + 1} / ${totalPages}`
            : `${Math.round(scrollPct * 100)}%`}
        </span>
        <button className={styles.barBtn} onClick={() => setPanel("settings")}>
          Aa 设置
        </button>
      </div>

      {/* 目录面板 */}
      {panel === "toc" && (
        <>
          <div className={styles.overlay} onClick={() => setPanel("none")} />
          <div className={styles.sheetRight} style={{ background: theme.bg, color: theme.fg }}>
            <div className={styles.panelHead}>
              <span>目录</span>
              <button className={styles.closeBtn} onClick={() => setPanel("none")}>
                ✕
              </button>
            </div>
            <div className={styles.panelBody}>
              {book.toc.length === 0 ? (
                <div className={styles.tocEmpty}>未识别到章节标题</div>
              ) : (
                book.toc.map((t) => (
                  <button
                    key={t.id}
                    className={`${styles.tocItem} ${
                      activeTocId === t.id ? styles.tocActive : ""
                    }`}
                    style={{ paddingLeft: 18 + (t.level - 1) * 16 }}
                    onClick={() => {
                      const el = contentRef.current?.querySelector(`#${t.id}`);
                      const di = el?.getAttribute("data-idx");
                      if (di != null) {
                        anchorIdxRef.current = parseInt(di, 10);
                        goToIdx(parseInt(di, 10));
                      }
                      setPanel("none");
                      setShowControls(true);
                    }}
                  >
                    {t.text || "（无标题）"}
                  </button>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* 设置面板 */}
      {panel === "settings" && (
        <>
          <div className={styles.overlay} onClick={() => setPanel("none")} />
          <div className={styles.sheetBottom} style={{ background: theme.bg, color: theme.fg }}>
            <div className={styles.panelHead}>
              <span>阅读设置</span>
              <button className={styles.closeBtn} onClick={() => setPanel("none")}>
                ✕
              </button>
            </div>
            <div className={styles.panelBody}>
              <SettingsContent settings={settings} onChange={setSettings} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- 设置面板内容 ---------------- */
function SettingsContent({
  settings,
  onChange,
}: {
  settings: ReaderSettings;
  onChange: (s: ReaderSettings) => void;
}) {
  const set = (patch: Partial<ReaderSettings>) => onChange({ ...settings, ...patch });

  const Slider = ({
    label,
    value,
    min,
    max,
    step,
    fmt,
    onCommit,
  }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    fmt?: (v: number) => string;
    onCommit: (v: number) => void;
  }) => {
    const bump = (dir: number) => {
      const next = Math.min(
        max,
        Math.max(min, parseFloat((value + dir * step).toFixed(2)))
      );
      onCommit(next);
    };
    return (
      <div className={styles.row}>
        <span className={styles.rowLabel}>{label}</span>
        <button className={styles.stepBtn} onClick={() => bump(-1)} aria-label={`${label}减小`}>
          −
        </button>
        <input
          className={styles.slider}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onCommit(parseFloat(e.target.value))}
        />
        <button className={styles.stepBtn} onClick={() => bump(1)} aria-label={`${label}增大`}>
          +
        </button>
        <span className={styles.rowValue}>{fmt ? fmt(value) : value}</span>
      </div>
    );
  };

  return (
    <>
      <div className={styles.sectionLabel}>翻页方式</div>
      <div className={styles.chipRow}>
        <div className={styles.seg}>
          {(["paged", "scroll"] as const).map((m) => (
            <button
              key={m}
              className={`${styles.segBtn} ${settings.mode === m ? styles.segActive : ""}`}
              style={
                settings.mode === m
                  ? { background: "var(--accent)", color: "#0b0d10" }
                  : undefined
              }
              onClick={() => set({ mode: m })}
            >
              {m === "paged" ? "翻页" : "滚动"}
            </button>
          ))}
        </div>
        <div className={styles.seg}>
          {(["none", "slide"] as const).map((a) => (
            <button
              key={a}
              className={`${styles.segBtn} ${settings.pageAnim === a ? styles.segActive : ""}`}
              style={
                settings.pageAnim === a
                  ? { background: "var(--accent)", color: "#0b0d10" }
                  : undefined
              }
              onClick={() => set({ pageAnim: a })}
            >
              {a === "slide" ? "滑动" : "无动画"}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.sectionLabel}>字体</div>
      <div className={styles.chipRow}>
        {(Object.keys(FONTS) as (keyof typeof FONTS)[]).map((f) => (
          <button
            key={f}
            className={`${styles.chip} ${settings.fontFamily === f ? styles.chipActive : ""}`}
            style={
              settings.fontFamily === f
                ? { borderColor: "var(--accent)", color: "var(--accent)" }
                : undefined
            }
            onClick={() => set({ fontFamily: f })}
          >
            {FONTS[f].name}
          </button>
        ))}
      </div>

      <div className={styles.sectionLabel}>主题</div>
      <div className={styles.swatchRow}>
        {(Object.keys(THEMES) as ThemeKey[]).map((t) => (
          <button
            key={t}
            className={`${styles.swatch} ${settings.theme === t ? styles.swatchActive : ""}`}
            style={{ background: THEMES[t].bg, color: THEMES[t].fg }}
            title={THEMES[t].name}
            onClick={() => set({ theme: t })}
          />
        ))}
      </div>

      <div className={styles.sectionLabel}>排版</div>
      <Slider label="字号" value={settings.fontSize} min={14} max={28} step={1} onCommit={(v) => set({ fontSize: v })} />
      <Slider
        label="行距"
        value={settings.lineHeight}
        min={1.2}
        max={2.8}
        step={0.1}
        fmt={(v) => v.toFixed(1)}
        onCommit={(v) => set({ lineHeight: v })}
      />
      <Slider
        label="字距"
        value={settings.letterSpacing}
        min={0}
        max={3}
        step={0.1}
        fmt={(v) => v.toFixed(1)}
        onCommit={(v) => set({ letterSpacing: v })}
      />
      <Slider
        label="段距"
        value={settings.paraSpacing}
        min={0}
        max={1.5}
        step={0.1}
        fmt={(v) => `${v.toFixed(1)}em`}
        onCommit={(v) => set({ paraSpacing: v })}
      />
      <Slider
        label="页边距"
        value={settings.marginX}
        min={8}
        max={48}
        step={1}
        fmt={(v) => `${v}px`}
        onCommit={(v) => set({ marginX: v, marginY: Math.round(v * 1.1) })}
      />
    </>
  );
}
