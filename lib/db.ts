import type { Book } from "./types";

const DB_NAME = "docreader";
const STORE = "books";
const VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB 不可用"));
      return;
    }
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(req.result);
        t.onabort = () => reject(t.error ?? req.error);
      })
  );
}

export async function getAllBooks(): Promise<Book[]> {
  return tx<Book[]>("readonly", (s) => s.getAll()).then((books) =>
    books.sort((a, b) => b.updatedAt - a.updatedAt)
  );
}

export async function getBook(id: string): Promise<Book | undefined> {
  return tx<Book>("readonly", (s) => s.get(id) as IDBRequest<Book>);
}

export async function putBook(book: Book): Promise<void> {
  await tx("readwrite", (s) => s.put(book));
}

export async function deleteBook(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}

/** 更新阅读进度（局部字段） */
export async function updateProgress(id: string, progressIdx: number, progressPercent: number): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    const request = store.get(id) as IDBRequest<Book | undefined>;
    request.onsuccess = () => {
      const book = request.result;
      if (book) store.put({ ...book, progressIdx, progressPercent, updatedAt: Date.now() });
    };
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}
