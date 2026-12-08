"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Book } from "@/lib/types";
import { getAllBooks, deleteBook, putBook } from "@/lib/db";
import { convertDocx } from "@/lib/docx";
import styles from "./Bookshelf.module.css";

function hashHue(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
}

export default function Bookshelf() {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setBooks(await getAllBooks());
    } catch {
      setError("暂时无法读取书架，请刷新页面重试。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleFile = async (file: File) => {
    if (!/\.docx$/i.test(file.name)) {
      setError("仅可导入 .docx 文件，请重新选择。");
      return;
    }
    setError(null);
    setImporting(file.name);
    try {
      const { html, toc, title, cover } = await convertDocx(file);
      const now = Date.now();
      const book: Book = {
        id: `b-${now}-${Math.random().toString(36).slice(2, 8)}`,
        title,
        fileName: file.name,
        html,
        toc,
        cover,
        hue: hashHue(title),
        progressIdx: 0,
        progressPercent: 0,
        createdAt: now,
        updatedAt: now,
      };
      await putBook(book);
      await refresh();
    } catch {
      setError("导入失败，请确认文件未损坏且含有可阅读的文字，再试一次。");
    } finally {
      setImporting(null);
    }
  };

  const onRemove = async (id: string) => {
    if (!confirm("删除这本书？本地阅读进度也会一并清除。")) return;
    try {
      await deleteBook(id);
      await refresh();
    } catch {
      setError("删除失败，请再试一次。");
    }
  };

  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>书架</h1>
          <p className={styles.subtitle}>
            {loading ? "正在读取书架…" : `共 ${books.length} 本书`}
          </p>
        </div>
        <div className={styles.importAction}>
          <button
            className={styles.uploadBtn}
            aria-describedby="import-format"
            disabled={importing !== null}
            onClick={() => fileRef.current?.click()}
          >
            导入书籍
          </button>
          <p id="import-format" className={styles.formatHint}>仅可导入 .docx 文件</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) handleFile(f);
          }}
        />
      </header>

      {error && <div className={styles.error} role="alert">{error}</div>}

      {!loading && books.length === 0 && (
        <div className={styles.empty}>
          <div className={styles.emptyIcon}>📚</div>
          <div className={styles.emptyTitle}>书架还是空的</div>
          <div>导入一本书，开始阅读</div>
        </div>
      )}

      <div className={styles.grid}>
        {books.map((b) => (
          <article key={b.id} className={styles.card}>
            <Link className={styles.bookLink} href={`/reader?id=${encodeURIComponent(b.id)}`} aria-label={`阅读《${b.title}》`}>
              <div
                className={styles.cover}
                style={{
                  background: b.cover ? undefined : `linear-gradient(150deg, hsl(${b.hue} 42% 42%), hsl(${
                    (b.hue + 45) % 360
                  } 55% 22%))`,
                }}
              >
                {b.cover ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className={styles.coverImage} src={b.cover} alt="" />
                ) : <span className={styles.coverTitle}>{b.title}</span>}
              </div>
              <div className={styles.bookTitle}>{b.title}</div>
            </Link>
            <div className={styles.meta}>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${Math.min(100, b.progressPercent)}%` }}
                />
              </div>
              <div className={styles.progressText}>
                <span>{b.progressPercent > 0 ? `已读 ${Math.round(b.progressPercent)}%` : "未开始"}</span>
                <button className={styles.delete} onClick={() => onRemove(b.id)} aria-label={`删除《${b.title}》`}>
                  删除
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {importing && (
        <div className={styles.importing}>
          <div className={styles.importBox} role="status">
            <div className={styles.spinner} />
            <div className={styles.importText}>正在识别书籍…</div>
            <div className={styles.importSub}>{importing}</div>
          </div>
        </div>
      )}
    </div>
  );
}
