"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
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
  const router = useRouter();
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const list = await getAllBooks();
    setBooks(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleFile = async (file: File) => {
    if (!/\.docx?$/i.test(file.name)) {
      setError("目前只支持 .docx 文件");
      return;
    }
    setError(null);
    setImporting(file.name);
    try {
      const { html, toc, title } = await convertDocx(file);
      const now = Date.now();
      const book: Book = {
        id: `b-${now}-${Math.random().toString(36).slice(2, 8)}`,
        title,
        fileName: file.name,
        html,
        toc,
        hue: hashHue(title),
        progressIdx: 0,
        progressPercent: 0,
        createdAt: now,
        updatedAt: now,
      };
      await putBook(book);
      await refresh();
    } catch (e) {
      console.error(e);
      setError("解析失败，请确认文件未损坏且是标准 .docx 格式");
    } finally {
      setImporting(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onRemove = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm("删除这本书？本地阅读进度也会一并清除。")) return;
    await deleteBook(id);
    refresh();
  };

  return (
    <div className={styles.wrap}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>书架</h1>
          <p className={styles.subtitle}>
            {books.length > 0 ? `共 ${books.length} 本书` : "导入 Word，像看小说一样阅读"}
          </p>
        </div>
        <button
          className={styles.uploadBtn}
          onClick={() => fileRef.current?.click()}
        >
          + 导入 Word
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".docx,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
          }}
        />
      </header>

      {error && <div className={styles.error}>{error}</div>}

      {!loading && books.length === 0 && (
        <div className={styles.empty}>
          <div className={styles.emptyIcon}>📚</div>
          <div className={styles.emptyTitle}>书架还是空的</div>
          <div>点右上角「导入 Word」，选择你的 .docx 文件开始阅读</div>
        </div>
      )}

      <div className={styles.grid}>
        {books.map((b) => (
          <div
            key={b.id}
            className={styles.card}
            onClick={() => router.push(`/reader?id=${encodeURIComponent(b.id)}`)}
          >
            <div
              className={styles.cover}
              style={{
                background: `linear-gradient(150deg, hsl(${b.hue} 42% 42%), hsl(${
                  (b.hue + 45) % 360
                } 55% 22%))`,
              }}
            >
              <span className={styles.coverTitle}>{b.title}</span>
            </div>
            <div className={styles.meta}>
              <div className={styles.bookTitle}>{b.title}</div>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${Math.min(100, b.progressPercent)}%` }}
                />
              </div>
              <div className={styles.progressText}>
                <span>{b.progressPercent > 0 ? `已读 ${Math.round(b.progressPercent)}%` : "未开始"}</span>
                <span>
                  {new Date(b.updatedAt).toLocaleDateString("zh-CN")}
                  <button
                    className={styles.delete}
                    onClick={(e) => onRemove(e, b.id)}
                  >
                    删除
                  </button>
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {importing && (
        <div className={styles.importing}>
          <div className={styles.importBox}>
            <div className={styles.spinner} />
            <div className={styles.importText}>正在转换…</div>
            <div className={styles.importSub}>{importing}</div>
          </div>
        </div>
      )}
    </div>
  );
}
