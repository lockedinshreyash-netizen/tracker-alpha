/* ── The PDFs themselves, on this device only ──
   One IndexedDB database per account, `alpha-books-<owner>`, apart from
   Learn's sealed store: Learn decrypts its whole library into memory when it
   opens, and that must stay a few hundred small records, never megabytes.

   files   fingerprint → { fingerprint, blob, bytes, savedAt }
   thumbs  fingerprint → { fingerprint, blob }   page 1, small, for the cover
   boards  bookId → the book's whiteboard (books/board.ts), since version 2
   boardImages  id → { id, bookId, blob }: diagrams brought to a board, since version 3
   annotations  bookId → the student's pen, highlighter and text boxes on the pages (books/annotate.ts), since version 4

   Keyed by the file's SHA-256, not the book's id: the file is the content,
   so the same PDF added on a second device (or re-added after removing it)
   lands on the same key, and the book's record (books/model.ts) points at it
   through `fingerprint`.

   The bytes are not encrypted. They are the student's own copy of a book,
   and sealing 100 MB on every open would make a phone wait. The privacy
   policy says so. Nothing here is stored on a server: a file reaches the
   student's other device straight from this one (books/transfer.ts). */

import { booksDbName, trackLearnConnection, untrackLearnConnection } from '../learn/forget';

const VERSION = 4;
const FILES = 'files';
const THUMBS = 'thumbs';
const BOARDS = 'boards';
const BOARD_IMAGES = 'boardImages';
const ANNOTATIONS = 'annotations';

interface FileRow { fingerprint: string; blob: Blob; bytes: number; savedAt: number }
interface ThumbRow { fingerprint: string; blob: Blob }

const wrap = <T,>(req: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('aborted'));
});

const dbs = new Map<string, Promise<IDBDatabase>>();

const open = (owner: string): Promise<IDBDatabase> => {
  const name = booksDbName(owner);
  const hit = dbs.get(name);
  if (hit) return hit;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(name, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES, { keyPath: 'fingerprint' });
      if (!db.objectStoreNames.contains(THUMBS)) db.createObjectStore(THUMBS, { keyPath: 'fingerprint' });
      if (!db.objectStoreNames.contains(BOARDS)) db.createObjectStore(BOARDS, { keyPath: 'bookId' });
      if (!db.objectStoreNames.contains(BOARD_IMAGES)) db.createObjectStore(BOARD_IMAGES, { keyPath: 'id' }).createIndex('bookId', 'bookId');
      if (!db.objectStoreNames.contains(ANNOTATIONS)) db.createObjectStore(ANNOTATIONS, { keyPath: 'bookId' });
    };
    req.onsuccess = () => {
      const db = req.result;
      trackLearnConnection(db);
      // Sign-out and account deletion close every Learn connection; open afresh next time.
      db.addEventListener('close', () => { dbs.delete(name); untrackLearnConnection(db); });
      db.onversionchange = () => { db.close(); dbs.delete(name); };
      resolve(db);
    };
    req.onerror = () => { dbs.delete(name); reject(req.error); };
    req.onblocked = () => { dbs.delete(name); reject(new Error('blocked')); };
  });
  dbs.set(name, p);
  return p;
};

/* A connection closed under us (sign-out closes them all) is opened again once. */
const withDb = async <T,>(owner: string, fn: (db: IDBDatabase) => Promise<T>): Promise<T> => {
  try {
    return await fn(await open(owner));
  } catch (e) {
    if (e instanceof DOMException && e.name === 'InvalidStateError') {
      dbs.delete(booksDbName(owner));
      return fn(await open(owner));
    }
    throw e;
  }
};

/** SHA-256 of the whole file, hex. */
export const fingerprintOf = async (file: Blob): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
};

export class StorageFullError extends Error {
  constructor() { super('This device is out of space for books.'); }
}

export const saveFile = (owner: string, fingerprint: string, blob: Blob, now = Date.now()): Promise<void> =>
  withDb(owner, async db => {
    try {
      const tx = db.transaction(FILES, 'readwrite');
      tx.objectStore(FILES).put({ fingerprint, blob, bytes: blob.size, savedAt: now } satisfies FileRow);
      await done(tx);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') throw new StorageFullError();
      throw e;
    }
  });

export const getFile = (owner: string, fingerprint: string): Promise<Blob | null> =>
  withDb(owner, async db => {
    const row = (await wrap(db.transaction(FILES).objectStore(FILES).get(fingerprint))) as FileRow | undefined;
    return row?.blob ?? null;
  });

export const hasFile = (owner: string, fingerprint: string): Promise<boolean> =>
  withDb(owner, async db => (await wrap(db.transaction(FILES).objectStore(FILES).count(fingerprint))) > 0);

/** Which files are on this device, without reading any of them. */
export const filesOnDevice = (owner: string): Promise<Set<string>> =>
  withDb(owner, async db => new Set((await wrap(db.transaction(FILES).objectStore(FILES).getAllKeys())) as string[]));

export const deleteFile = (owner: string, fingerprint: string): Promise<void> =>
  withDb(owner, async db => {
    const tx = db.transaction([FILES, THUMBS], 'readwrite');
    tx.objectStore(FILES).delete(fingerprint);
    tx.objectStore(THUMBS).delete(fingerprint);
    await done(tx);
  });

export const saveThumb = (owner: string, fingerprint: string, blob: Blob): Promise<void> =>
  withDb(owner, async db => {
    const tx = db.transaction(THUMBS, 'readwrite');
    tx.objectStore(THUMBS).put({ fingerprint, blob } satisfies ThumbRow);
    await done(tx);
  });

const thumbUrls = new Map<string, Promise<string | null>>();

/** An object URL for page 1, cached for the page's life (covers redraw often). */
export const thumbUrl = (owner: string, fingerprint: string): Promise<string | null> => {
  const key = `${owner}:${fingerprint}`;
  const hit = thumbUrls.get(key);
  if (hit) return hit;
  const p = withDb(owner, async db => {
    const row = (await wrap(db.transaction(THUMBS).objectStore(THUMBS).get(fingerprint))) as ThumbRow | undefined;
    return row ? URL.createObjectURL(row.blob) : null;
  }).catch(() => null);
  thumbUrls.set(key, p);
  return p;
};

export const forgetThumbUrl = (owner: string, fingerprint: string): void => {
  const key = `${owner}:${fingerprint}`;
  void thumbUrls.get(key)?.then(u => { if (u) URL.revokeObjectURL(u); });
  thumbUrls.delete(key);
};

/* ── The book's whiteboard ──
   One row per book, written whole (debounced by the board). Kept with the
   book's files: on this device only, kept on sign-out, gone with the
   account. A removed book keeps its board, so restoring the book brings it back. */

export const getBoard = (owner: string, bookId: string): Promise<unknown | null> =>
  withDb(owner, async db => ((await wrap(db.transaction(BOARDS).objectStore(BOARDS).get(bookId))) as unknown) ?? null);

export const saveBoard = (owner: string, row: { bookId: string }): Promise<void> =>
  withDb(owner, async db => {
    const tx = db.transaction(BOARDS, 'readwrite');
    tx.objectStore(BOARDS).put(row);
    await done(tx);
  });

/* ── Drawing on the page ──
   One row per book, written whole (debounced by the reading room), like the
   board: on this device only, kept on sign-out, gone with the account, and
   kept when the book is removed so restoring it brings the ink back. */

export const getAnnotations = (owner: string, bookId: string): Promise<unknown | null> =>
  withDb(owner, async db => ((await wrap(db.transaction(ANNOTATIONS).objectStore(ANNOTATIONS).get(bookId))) as unknown) ?? null);

export const saveAnnotations = (owner: string, row: { bookId: string }): Promise<void> =>
  withDb(owner, async db => {
    try {
      const tx = db.transaction(ANNOTATIONS, 'readwrite');
      tx.objectStore(ANNOTATIONS).put(row);
      await done(tx);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') throw new StorageFullError();
      throw e;
    }
  });

/* The same PDF was added on two devices and is one book now (learn/merge.ts):
   what was drawn here under the id that went moves to the id that stayed.
   Where both have drawings, both are kept. Doing it twice changes nothing. */
export const rekeyBook = (owner: string, from: string, to: string): Promise<void> =>
  withDb(owner, async db => {
    const tx = db.transaction([BOARDS, ANNOTATIONS, BOARD_IMAGES], 'readwrite');
    const join = async (store: string, list: 'strokes' | 'items') => {
      const s = tx.objectStore(store);
      const old = (await wrap(s.get(from))) as Record<string, unknown> | undefined;
      if (!old) return;
      const cur = (await wrap(s.get(to))) as Record<string, unknown> | undefined;
      const rows = (r?: Record<string, unknown>) => (Array.isArray(r?.[list]) ? r![list] : []) as { id?: string }[];
      const have = new Set(rows(cur).map(x => x.id));
      s.put({ ...(cur ?? old), bookId: to, [list]: [...rows(cur), ...rows(old).filter(x => !have.has(x.id))] });
      s.delete(from);
    };
    await join(BOARDS, 'strokes');
    await join(ANNOTATIONS, 'items');
    const pics = tx.objectStore(BOARD_IMAGES);
    for (const row of (await wrap(pics.index('bookId').getAll(from))) as { id: string }[]) pics.put({ ...row, bookId: to });
    await done(tx);
  });

/* A diagram on a board: the picture is kept apart from the board's row, which only names it. */

export class BoardImageFullError extends Error {
  constructor() { super('This device is out of space for pictures.'); }
}

export const saveBoardImage = (owner: string, row: { id: string; bookId: string; blob: Blob }): Promise<void> =>
  withDb(owner, async db => {
    try {
      const tx = db.transaction(BOARD_IMAGES, 'readwrite');
      tx.objectStore(BOARD_IMAGES).put(row);
      await done(tx);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'QuotaExceededError') throw new BoardImageFullError();
      throw e;
    }
  });

export const getBoardImage = (owner: string, id: string): Promise<Blob | null> =>
  withDb(owner, async db => {
    const row = (await wrap(db.transaction(BOARD_IMAGES).objectStore(BOARD_IMAGES).get(id))) as { blob: Blob } | undefined;
    return row?.blob ?? null;
  });

/** Delete this book's pictures that the board no longer uses. Run when a board opens, so undo within a visit can always bring one back. */
export const pruneBoardImages = (owner: string, bookId: string, keep: Set<string>): Promise<number> =>
  withDb(owner, async db => {
    const tx = db.transaction(BOARD_IMAGES, 'readwrite');
    const ids = (await wrap(tx.objectStore(BOARD_IMAGES).index('bookId').getAllKeys(bookId))) as string[];
    const gone = ids.filter(id => !keep.has(id));
    for (const id of gone) tx.objectStore(BOARD_IMAGES).delete(id);
    await done(tx);
    return gone.length;
  });

export interface StorageInfo { used: number; quota: number; persisted: boolean }

export const storageInfo = async (): Promise<StorageInfo | null> => {
  try {
    const est = await navigator.storage?.estimate?.();
    if (!est) return null;
    const persisted = (await navigator.storage.persisted?.()) ?? false;
    return { used: est.usage ?? 0, quota: est.quota ?? 0, persisted };
  } catch { return null; }
};

/** Asked once, when the first book is added: a persisted origin is not evicted under pressure. */
export const askToPersist = async (): Promise<boolean> => {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
};

export const formatBytes = (n: number): string => {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
};
