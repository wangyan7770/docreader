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
import type { Book, ReaderSettings, ThemeKey, TocItem } from "@/lib/types";
import { getBook, updateProgress } from "@/lib/db";
import {
  DEFAULT_SETTINGS,
  FONTS,
  THEMES,
  loadSettings,
  saveSettings,
} from "@/lib/settings";
import styles from "./Reader.module.css";

type ChapterPosition = TocItem & { position: number; blockIdx: number };

function pageMotion(animation: ReaderSettings["pageAnim"]): ScrollBehavior {
  return animation === "slide" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "smooth"
    : "auto";
}

export default function Reader() {
  const router = useRouter();
  const params = useSearchParams();
  const id = params.get("id") ?? "";

  const [book, setBook] = useState<Book | null>(null);
  const [bookError, setBookError] = useState<string | null>(null);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_SETTINGS);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const [scrollRange, setScrollRange] = useState(0);
  const [showControls, setShowControls] = useState(false);
  const [panel, setPanel] = useState<"none" | "toc" | "settings">("none");
  const [chapters, setChapters] = useState<ChapterPosition[]>([]);

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const anchorIdxRef = useRef(0); // 最近一次稳定的阅读锚点（data-idx）
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const theme = THEMES[settings.theme];

  // ---------- 加载书籍 & 设置 ----------
  useEffect(() => setSettings(loadSettings()), []);

  useEffect(() => {
    let cancelled = false;
    setBook(null);
    setBookError(null);
    setShowControls(false);
    setPanel("none");
    getBook(id).then((b) => {
      if (cancelled) return;
      if (b) {
        anchorIdxRef.current = b.progressIdx;
        setBook(b);
      } else setBookError("找不到这本书");
    }).catch(() => {
      if (!cancelled) setBookError("暂时无法读取这本书");
    });
    return () => { cancelled = true; };
  }, [id]);

  useEffect(() => () => {
    if (settleRef.current) clearTimeout(settleRef.current);
  }, [id]);

  // ---------- 几何测量 ----------
  const remeasure = useCallback(() => {
    const sc = scrollRef.current;
    const content = contentRef.current;
    if (!book || !sc || !content) return;
    const w = sc.clientWidth;
    if (!w) return;
    const paged = settings.mode === "paged";
    const contentRect = content.getBoundingClientRect();
    const scRect = sc.getBoundingClientRect();
    const paddingTop = parseFloat(getComputedStyle(content).paddingTop);
    setChapters(book.toc.flatMap((entry) => {
      const el = content.querySelector<HTMLElement>(`#${entry.id}`);
      if (!el?.dataset.idx) return [];
      const rect = el.getClientRects()[0];
      if (!rect) return [];
      const position = paged
        ? Math.max(0, Math.floor((rect.left - contentRect.left) / w))
        : Math.max(0, rect.top - scRect.top + sc.scrollTop - paddingTop);
      return [{ ...entry, position, blockIdx: Number(el.dataset.idx) }];
    }));
    if (paged) {
      setTotalPages(Math.max(1, Math.ceil(sc.scrollWidth / w)));
    } else {
      setScrollRange(Math.max(0, sc.scrollHeight - sc.clientHeight));
    }
  }, [book, settings.mode]);

  // 从上页边距下方查找当前阅读块；被遮罩层挡住时回退到上次锚点
  const currentTopIdx = useCallback(() => {
    const sc = scrollRef.current;
    const content = contentRef.current;
    if (!sc || !content) return anchorIdxRef.current;
    const r = sc.getBoundingClientRect();
    const paddingTop = parseFloat(getComputedStyle(content).paddingTop);
    const lineHeight = parseFloat(getComputedStyle(content).lineHeight);
    for (const offset of [4, lineHeight, lineHeight * 2]) {
      const y = r.top + paddingTop + offset;
      if (y >= r.bottom) break;
      const el = document.elementFromPoint(r.left + r.width / 2, y);
      const idx = el?.closest<HTMLElement>("[data-idx]")?.dataset.idx;
      if (idx != null) return Number(idx);
    }
    return anchorIdxRef.current;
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
        setScrollTop(0);
        setPageIndex(0);
        return;
      }
      if (settings.mode === "scroll") {
        const top =
          el.getBoundingClientRect().top -
          sc.getBoundingClientRect().top +
          sc.scrollTop -
          parseFloat(getComputedStyle(content).paddingTop);
        sc.scrollTo({ top: Math.max(0, top), behavior: "auto" });
        setScrollTop(sc.scrollTop);
      } else {
        // 翻页模式：按元素在多列中的横向偏移直接定位到所在页，
        // scrollIntoView 在 CSS 多列横向分页下不可靠（跳不到正确页）
        const w = sc.clientWidth || 1;
        const firstFragment = el.getClientRects()[0];
        if (!firstFragment) return;
        const offsetX = firstFragment.left - content.getBoundingClientRect().left;
        const p = Math.max(0, Math.floor(offsetX / w));
        sc.scrollLeft = p * w;
        setPageIndex(p);
      }
    },
    [settings.mode]
  );

  const saveProgress = useCallback(() => {
    if (!book) return;
    const idx = anchorIdxRef.current;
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
    void updateProgress(book.id, idx, Math.min(100, Math.round(pct))).catch(() => undefined);
  }, [book, settings.mode]);

  const returnToShelf = () => {
    if (settleRef.current) {
      clearTimeout(settleRef.current);
      anchorIdxRef.current = currentTopIdx();
      saveProgress();
    }
    router.push("/");
  };

  // ---------- 滚动：实时刷新 + 停止后吸附/保存 ----------
  const onScroll = useCallback(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    if (settings.mode === "paged") {
      const w = sc.clientWidth || 1;
      setPageIndex(Math.round(sc.scrollLeft / w));
    } else {
      setScrollTop(sc.scrollTop);
    }
    if (settleRef.current) clearTimeout(settleRef.current);
    settleRef.current = setTimeout(() => {
      settleRef.current = null;
      const s = scrollRef.current;
      if (!s) return;
      if (settings.mode === "paged") {
        const w = s.clientWidth || 1;
        const p = Math.round(s.scrollLeft / w);
        const target = Math.min(p * w, s.scrollWidth - w);
        if (Math.abs(s.scrollLeft - target) > 1) {
          s.scrollTo({ left: target, behavior: pageMotion(settings.pageAnim) });
          return;
        }
        setPageIndex(p);
      }
      anchorIdxRef.current = currentTopIdx();
      saveProgress();
    }, 160);
  }, [settings.mode, settings.pageAnim, currentTopIdx, saveProgress]);

  // 旧版书籍已经保存了目录锚点，沿用它们的章节位置。
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!book || !content) return;
    for (const { id } of book.toc) content.querySelector(`#${id}`)?.setAttribute("data-chapter", "");
  }, [book]);

  // 尺寸或排版变化后，在新分栏生效时恢复位置并测量章节。
  useLayoutEffect(() => {
    if (!book || !viewportSize.width) return;
    remeasure();
    goToIdx(anchorIdxRef.current);
  }, [
    book,
    viewportSize,
    remeasure,
    goToIdx,
    settings.fontSize,
    settings.lineHeight,
    settings.letterSpacing,
    settings.paraSpacing,
    settings.marginX,
    settings.fontFamily,
  ]);

  useLayoutEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const measure = () => {
      const width = sc.clientWidth;
      const height = sc.clientHeight;
      setViewportSize((prev) => prev.width === width && prev.height === height ? prev : { width, height });
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [book, settings.mode]);

  // ---------- 翻页 ----------
  const turnPage = useCallback(
    (dir: -1 | 1) => {
      if (settings.mode !== "paged") return;
      const sc = scrollRef.current;
      if (!sc) return;
      const w = sc.clientWidth || 1;
      const next = Math.max(0, Math.min(totalPages - 1, pageIndex + dir));
      sc.scrollTo({ left: next * w, behavior: pageMotion(settings.pageAnim) });
    },
    [settings.mode, pageIndex, totalPages, settings.pageAnim]
  );

  // ---------- 点击 / 手势 ----------
  const onPointerDown = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button !== 0 || (e.target as HTMLElement).closest("a[href]")) return;
    pointerRef.current = { x: e.clientX, y: e.clientY };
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
      if (viewportSize.width > 0) {
        base.columnWidth = `max(1px, calc(${viewportSize.width}px - max(${m}px, env(safe-area-inset-left)) - max(${m}px, env(safe-area-inset-right))))`;
        // 列与列之间的空白 = 两倍左右边距（含安全区增量），
        // 这样每列 + 列间距刚好等于一屏，翻页步长不会错位
        base.columnGap = `calc(${m * 2}px + max(0px, env(safe-area-inset-left) - ${m}px) + max(0px, env(safe-area-inset-right) - ${m}px))`;
      }
      // 左右页边距必须放在容器 padding 上；只靠 column-gap 的话
      // 第一列会贴死左边、右侧文字会被视口裁掉
      base.paddingLeft = `max(${m}px, env(safe-area-inset-left))`;
      base.paddingRight = `max(${m}px, env(safe-area-inset-right))`;
    } else {
      base.paddingLeft = `max(${settings.marginX}px, env(safe-area-inset-left))`;
      base.paddingRight = `max(${settings.marginX}px, env(safe-area-inset-right))`;
    }
    return base;
  }, [settings, viewportSize.width]);

  const renderedContent = useMemo(() => ({ __html: book?.html ?? "" }), [book]);
  const paged = settings.mode === "paged";
  const readPosition = paged ? pageIndex : scrollTop + 4;
  const activeChapter = chapters.reduce<ChapterPosition | undefined>(
    (active, chapter) => chapter.position <= readPosition ? chapter : active,
    undefined,
  );
  const chapterOpening = activeChapter && (paged
    ? activeChapter.position === pageIndex
    : Math.abs(activeChapter.position - scrollTop) <= 4);
  const progress = paged
    ? pageIndex / Math.max(1, totalPages - 1)
    : scrollRange > 0 ? scrollTop / scrollRange : 0;
  const progressLabel = `${Number((Math.min(1, Math.max(0, progress)) * 100).toFixed(1))}%`;
  const barBg = `linear-gradient(to bottom, ${theme.bg}, transparent)`;
  const barBgBottom = `linear-gradient(to top, ${theme.bg}, transparent)`;

  if (bookError) {
    return (
      <div style={{ padding: 40, textAlign: "center" }}>
        <p>{bookError}</p>
        <button onClick={() => router.replace("/")} style={{ color: "var(--accent)" }}>
          返回书架
        </button>
      </div>
    );
  }

  if (!book || book.id !== id) {
    return (
      <div className={`${styles.root} ${styles.loading}`} style={{ background: theme.bg, color: theme.fg }} role="status">
        {[70, 100, 88, 100, 60, 94].map((width, index) => <span key={index} style={{ width: `${width}%` }} aria-hidden="true" />)}
        <span className={styles.srOnly}>正在打开书籍…</span>
      </div>
    );
  }

  return (
    <div className={styles.root} style={{ background: theme.bg, color: theme.fg }}>
      <div
        className={`${styles.viewport} ${paged ? "" : styles.viewportScroll}`}
        role="region"
        aria-label="阅读正文"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { pointerRef.current = null; }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setShowControls((visible) => !visible);
          }
          if (paged && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
            e.preventDefault();
            turnPage(e.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        <div
          ref={scrollRef}
          className={`${styles.scroll} ${
            paged ? styles.scrollPaged : styles.scrollMode
          }`}
          onScroll={onScroll}
        >
          <div
            ref={contentRef}
            className={`reader-content ${
              paged ? styles.contentPaged : styles.contentScroll
            }`}
            style={contentStyle}
            dangerouslySetInnerHTML={renderedContent}
          />
        </div>
      </div>

      <button
        className={styles.mobileHeading}
        style={{ color: theme.sub }}
        onClick={returnToShelf}
        aria-label="返回书架"
      >
        <span className={styles.backChevron} aria-hidden="true" />
        <span className={styles.mobileHeadingText}>
          {chapterOpening ? book.title : activeChapter?.text ?? book.title}
        </span>
      </button>

      {/* 桌面端保留顶部悬停显示书名 */}
      <div className={styles.topZone}>
        <div
          className={`${styles.topbar} ${showControls ? "" : styles.topbarHidden}`}
          style={{ background: barBg }}
        >
          <button className={styles.barBtn} onClick={returnToShelf}>
            ← 书架
          </button>
          <span className={styles.barTitle}>{book.title}</span>
          <span className={styles.barSpacer} />
        </div>
      </div>

      <ReaderStatus progress={progressLabel} color={theme.sub} />

      <div
        className={`${styles.bottombar} ${showControls ? "" : styles.bottombarHidden}`}
        style={{ background: barBgBottom }}
        inert={!showControls}
      >
        <button className={styles.barBtn} onClick={() => setPanel("toc")}>
          ☰ 目录
        </button>
        <span className={styles.pageIndicator}>
          {paged ? `${pageIndex + 1} / ${totalPages}` : progressLabel}
        </span>
        <button className={styles.barBtn} onClick={() => setPanel("settings")}>
          Aa 设置
        </button>
      </div>

      {/* 目录面板 */}
      {panel === "toc" && (
        <>
          <div className={styles.overlay} onClick={() => setPanel("none")} />
          <div className={styles.sheetRight} style={{ background: theme.bg, color: theme.fg }} role="dialog" aria-label="目录">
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
                      activeChapter?.id === t.id ? styles.tocActive : ""
                    }`}
                    aria-current={activeChapter?.id === t.id ? "location" : undefined}
                    style={{ paddingLeft: 18 + (t.level - 1) * 16 }}
                    onClick={() => {
                      const chapter = chapters.find(({ id }) => id === t.id);
                      if (chapter) {
                        anchorIdxRef.current = chapter.blockIdx;
                        goToIdx(chapter.blockIdx);
                        saveProgress();
                      }
                      setPanel("none");
                      setShowControls(false);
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
          <div className={styles.sheetBottom} style={{ background: theme.bg, color: theme.fg }} role="dialog" aria-label="阅读设置">
            <div className={styles.panelHead}>
              <span>阅读设置</span>
              <button className={styles.closeBtn} onClick={() => setPanel("none")}>
                ✕
              </button>
            </div>
            <div className={styles.panelBody}>
              <SettingsContent settings={settings} onChange={(value) => {
                setSettings(value);
                saveSettings(value);
              }} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

type Battery = EventTarget & { level: number };

function ReaderStatus({ progress, color }: { progress: string; color: string }) {
  const [time, setTime] = useState("");
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);

  useEffect(() => {
    const format = new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const now = new Date();
      setTime(format.format(now));
      timer = setTimeout(update, 60_000 - now.getTime() % 60_000);
    };
    update();
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const device = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    let battery: Battery | undefined;
    let disposed = false;
    const update = () => {
      if (battery) setBatteryLevel(Math.round(battery.level * 100));
    };
    device.getBattery?.().then((status) => {
      if (disposed) return;
      battery = status;
      update();
      battery.addEventListener("levelchange", update);
    }).catch(() => undefined);
    return () => {
      disposed = true;
      battery?.removeEventListener("levelchange", update);
    };
  }, []);

  return (
    <footer className={styles.readingStatus} style={{ color }}>
      <span className={styles.deviceStatus}>
        {batteryLevel !== null && (
          <span className={styles.battery} role="img" aria-label={`电量 ${batteryLevel}%`}>
            <span style={{ width: `${batteryLevel}%` }} />
          </span>
        )}
        {time && <time dateTime={time}>{time}</time>}
      </span>
      <span aria-label={`阅读进度 ${progress}`}>{progress}</span>
    </footer>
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
        label="左右页边距"
        value={settings.marginX}
        min={8}
        max={48}
        step={1}
        fmt={(v) => `${v}px`}
        onCommit={(v) => set({ marginX: v })}
      />
    </>
  );
}
