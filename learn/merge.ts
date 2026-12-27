/* ── Two devices, one shelf: the merge ──
   Pure and tested (learn/tests/merge.test.ts). The server cannot read a row
   (it is sealed), so agreeing is the devices' job. `mergeRow` takes two
   versions of one record and must give the same answer whichever way round it
   is asked, and the same again when asked twice: that is what lets devices
   merge in any order and stop.

   The rules:
   - a deletion wins over any edit, unless the record was brought back on
     purpose afterwards (`restoredAt`);
   - otherwise the later `updatedAt` wins, whole;
   - progress is a union: watched stretches and pages seen from both devices,
     and the place from whichever was used last;
   - a title the student typed beats one from YouTube, whenever it was typed;
   - catalogue numbers only grow, so the higher one is the current one.

   `mergeIncoming` applies a batch and then settles what only shows once both
   shelves are together: the same video or the same PDF added on both devices
   becomes one, and two cases printed with one number are told apart. */

import {
  CODE_OF, TOMBSTONE_KEEP_MS, isLive, mergeRanges, nextNumber, normalizeCollection, normalizeLecture, normalizeMark,
  normalizeProgress, watchedFraction, COMPLETE_FRACTION, type Lecture, type Library, type Progress,
} from './model';
import { mergeRuns, normalizeBook, normalizeBookMark, normalizeBookProgress, type Book, type BookProgress } from '../books/model';

/* Parents before children: a device that has only half of another's push must
   never hold a highlight whose book it has not heard of. */
export const ROW_KINDS = ['lectures', 'collections', 'marks', 'progress', 'books', 'bookMarks', 'bookProgress'] as const;
export type RowKind = typeof ROW_KINDS[number];

export interface AnyRow { updatedAt: number; deletedAt?: number; restoredAt?: number }
export interface Incoming { kind: RowKind; id: string; row: AnyRow }

export const rowKey = (kind: RowKind, id: string): string => `${kind}:${id}`;
export const splitKey = (key: string): [RowKind, string] => {
  const i = key.indexOf(':');
  return [key.slice(0, i) as RowKind, key.slice(i + 1)];
};

const NORMALIZE: Record<RowKind, (raw: unknown) => AnyRow | null> = {
  lectures: normalizeLecture,
  collections: normalizeCollection,
  marks: normalizeMark,
  progress: normalizeProgress,
  books: normalizeBook,
  bookMarks: normalizeBookMark,
  bookProgress: normalizeBookProgress,
};

const idOf = (kind: RowKind, row: unknown): string => {
  const r = row as { id?: string; lectureId?: string; bookId?: string };
  return (kind === 'progress' ? r.lectureId : kind === 'bookProgress' ? r.bookId : r.id) ?? '';
};

/** A row from the server, checked field by field. Null when malformed or filed under another id. */
export const readRow = (kind: RowKind, id: string, raw: unknown): AnyRow | null => {
  const row = NORMALIZE[kind](raw);
  return row && idOf(kind, row) === id ? row : null;
};

/** The same record always prints the same, whatever order its fields were set in. */
export const canon = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canon(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
};
export const sameRow = (a: unknown, b: unknown): boolean => a === b || canon(a) === canon(b);

const later = <T extends AnyRow>(a: T, b: T): T =>
  a.updatedAt !== b.updatedAt ? (a.updatedAt > b.updatedAt ? a : b) : canon(a) >= canon(b) ? a : b;

const max = (a?: number, b?: number): number | undefined => (a === undefined ? b : b === undefined ? a : Math.max(a, b));
const min = (a?: number, b?: number): number | undefined => (a === undefined ? b : b === undefined ? a : Math.min(a, b));

const mergeProgress = (a: Progress, b: Progress): Progress => {
  const pa = a.lastPlayedAt ?? 0;
  const pb = b.lastPlayedAt ?? 0;
  const last = pa !== pb ? (pa > pb ? a : b) : later(a, b);
  const out: Progress = {
    ...last,
    watched: mergeRanges([...a.watched, ...b.watched]),
    duration: max(a.duration, b.duration),
    completedAt: min(a.completedAt, b.completedAt),
    lastPlayedAt: max(a.lastPlayedAt, b.lastPlayedAt),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
  };
  // Half on the phone and half on the laptop is the whole lecture.
  if (!out.completedAt && watchedFraction(out) >= COMPLETE_FRACTION) out.completedAt = out.updatedAt;
  return out;
};

const mergeReading = (a: BookProgress, b: BookProgress): BookProgress => ({
  ...later(a, b),
  seen: mergeRuns([...a.seen, ...b.seen]),
});

const mergeLecture = (a: Lecture, b: Lecture): Lecture => {
  let out = later(a, b);
  const other = out === a ? b : a;
  if (out.titleSource === 'youtube' && other.titleSource === 'student') {
    out = { ...out, title: other.title, titleSource: 'student', titleFetchedAt: undefined };
  }
  if (out.subject === other.subject && other.catalogueNo > out.catalogueNo) out = { ...out, catalogueNo: other.catalogueNo };
  return out;
};

const mergeBook = (a: Book, b: Book): Book => ({ ...later(a, b), lastOpenedAt: max(a.lastOpenedAt, b.lastOpenedAt) });

export const mergeRow = <T extends AnyRow>(kind: RowKind, a: T, b: T): T => {
  if (sameRow(a, b)) return a;
  let out: AnyRow;
  if (a.deletedAt && b.deletedAt) out = later(a, b);
  else if (a.deletedAt || b.deletedAt) {
    const dead = a.deletedAt ? a : b;
    const alive = a.deletedAt ? b : a;
    out = (alive.restoredAt ?? 0) > dead.deletedAt! ? alive : dead;
  } else if (kind === 'progress') out = mergeProgress(a as unknown as Progress, b as unknown as Progress);
  else if (kind === 'bookProgress') out = mergeReading(a as unknown as BookProgress, b as unknown as BookProgress);
  else if (kind === 'lectures') out = mergeLecture(a as unknown as Lecture, b as unknown as Lecture);
  else if (kind === 'books') out = mergeBook(a as unknown as Book, b as unknown as Book);
  else out = later(a, b);
  // The caller's own object when nothing changed for it: the store spots changes by identity.
  return (sameRow(out, a) ? a : sameRow(out, b) ? b : out) as T;
};

/* ── The shelf as a whole ── */

type Rows = Record<string, AnyRow>;
const rowsOf = (lib: Library, kind: RowKind): Rows => lib[kind] as unknown as Rows;

const byAge = (a: { addedAt: number; id: string }, b: { addedAt: number; id: string }) =>
  a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1);

const groups = <T,>(rows: T[], key: (t: T) => string): T[][] => {
  const m = new Map<string, T[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m.values()].filter(g => g.length > 1);
};

/* One video, one case. The one added first is kept on every device; the
   other's marks, progress and places in collections move onto it. */
const joinLectures = (lib: Library, now: number): Library => {
  let out = lib;
  for (const g of groups(Object.values(lib.lectures).filter(isLive), l => l.videoId)) {
    const [keep, ...drop] = [...g].sort(byAge);
    for (const d of drop) {
      const marks = { ...out.marks };
      for (const m of Object.values(marks)) if (m.lectureId === d.id && isLive(m)) marks[m.id] = { ...m, lectureId: keep.id, updatedAt: now };
      const collections = { ...out.collections };
      for (const c of Object.values(collections)) {
        if (isLive(c) && c.lectureIds.includes(d.id)) {
          collections[c.id] = { ...c, lectureIds: [...new Set(c.lectureIds.map(x => (x === d.id ? keep.id : x)))], updatedAt: now };
        }
      }
      const progress = { ...out.progress };
      const theirs = progress[d.id];
      if (theirs && isLive(theirs)) {
        const moved: Progress = { ...theirs, lectureId: keep.id };
        const mine = progress[keep.id];
        progress[keep.id] = mine && isLive(mine) ? mergeRow('progress', mine, moved) : moved;
        progress[d.id] = { ...theirs, watched: [], deletedAt: now, updatedAt: now };
      }
      out = {
        ...out, marks, collections, progress,
        lectures: { ...out.lectures, [d.id]: { ...d, title: '', topic: undefined, deletedAt: now, updatedAt: now } },
      };
    }
  }
  return out;
};

/* One PDF, one book. The dropped one becomes a tombstone that names the kept
   one, so a link to it still opens and its drawings on this device can be
   moved across (books/files.ts rekeyBook). */
const joinBooks = (lib: Library, now: number): Library => {
  let out = lib;
  for (const g of groups(Object.values(lib.books).filter(isLive), b => b.fingerprint)) {
    const [keep, ...drop] = [...g].sort(byAge);
    for (const d of drop) {
      out = {
        ...out,
        books: { ...out.books, [d.id]: { ...d, deletedAt: now, updatedAt: now, mergedInto: keep.id } },
      };
    }
  }
  // Marks and places still filed under a merged-away book, including ones that arrive later.
  const into = (id: string): string | null => {
    const b = out.books[id];
    return b?.deletedAt && b.mergedInto && out.books[b.mergedInto] ? b.mergedInto : null;
  };
  let marks = out.bookMarks;
  for (const m of Object.values(marks)) {
    const to = isLive(m) ? into(m.bookId) : null;
    if (to) marks = { ...marks, [m.id]: { ...m, bookId: to, updatedAt: now } };
  }
  let progress = out.bookProgress;
  for (const p of Object.values(progress)) {
    const to = isLive(p) ? into(p.bookId) : null;
    if (!to) continue;
    const moved: BookProgress = { ...p, bookId: to };
    const mine = progress[to];
    progress = {
      ...progress,
      [to]: mine && isLive(mine) ? mergeRow('bookProgress', mine, moved) : moved,
      [p.bookId]: { ...p, seen: [], deletedAt: now, updatedAt: now },
    };
  }
  return marks === out.bookMarks && progress === out.bookProgress ? out : { ...out, bookMarks: marks, bookProgress: progress };
};

/* Both devices printed PHY-014 while apart. The older case keeps it. */
const splitNumbers = (lib: Library): Library => {
  let out = lib;
  for (const g of groups(Object.values(lib.lectures).filter(isLive), l => `${l.subject}|${l.catalogueNo}`)) {
    for (const l of [...g].sort(byAge).slice(1)) {
      const n = nextNumber(out, l.subject);
      // No new `updatedAt`: renumbering is not an edit, and the higher number wins a merge by itself.
      out = {
        ...out,
        lectures: { ...out.lectures, [l.id]: { ...l, catalogueNo: n } },
        counters: { ...out.counters, [CODE_OF[l.subject]]: n },
      };
    }
  }
  return out;
};

export const mergeIncoming = (lib: Library, incoming: Incoming[], now: number): Library => {
  let out = lib;
  const next = {} as Record<RowKind, Rows>;
  let counters = lib.counters;
  for (const { kind, id, row } of incoming) {
    const rows = next[kind] ?? rowsOf(out, kind);
    if (kind === 'lectures') {
      // A number on any case, even a deleted one, is never printed again.
      const l = row as unknown as Lecture;
      const code = CODE_OF[l.subject];
      if (l.catalogueNo > counters[code]) counters = { ...counters, [code]: l.catalogueNo };
    }
    const mine = rows[id];
    // A deletion older than we keep them, of something never seen here: nothing to do.
    if (!mine && row.deletedAt && now - row.deletedAt >= TOMBSTONE_KEEP_MS && !(row as { mergedInto?: string }).mergedInto) continue;
    const merged = mine ? mergeRow(kind, mine, row) : row;
    if (merged === mine) continue;
    if (!next[kind]) next[kind] = { ...rows };
    next[kind][id] = merged;
  }
  if (Object.keys(next).length || counters !== lib.counters) out = { ...out, ...next, counters } as Library;
  return splitNumbers(joinBooks(joinLectures(out, now), now));
};

