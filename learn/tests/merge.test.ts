import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addLecture, deleteLecture, updateLecture, emptyLibrary, recordWatch, type Library } from '../model';
import { addBook, deleteBook, followBook, recordReading, touchBook, liveBooks } from '../../books/model';
import { ROW_KINDS, canon, mergeIncoming, mergeRow, readRow, type AnyRow, type Incoming } from '../merge';

const T0 = Date.parse('2026-12-20T06:00:00Z');
const FP = (c: string) => c.repeat(64);
const rows = (lib: Library): Incoming[] => ROW_KINDS.flatMap(kind =>
  Object.entries(lib[kind] as unknown as Record<string, AnyRow>).map(([id, row]) => ({ kind, id, row })));
const content = (lib: Library) => canon(ROW_KINDS.map(k => lib[k]));
/** Exchange everything until neither side changes. */
const settle = (a: Library, b: Library, now: number): [Library, Library] => {
  for (let i = 0; i < 6; i++) {
    const na = mergeIncoming(a, rows(b), now + i);
    const nb = mergeIncoming(b, rows(na), now + i);
    if (content(na) === content(a) && content(nb) === content(b)) return [na, nb];
    a = na; b = nb;
  }
  assert.fail('never settled');
};
const lec = (lib: Library, id: string, videoId: string, at: number) =>
  addLecture(lib, { videoId, title: id, titleSource: 'student', subject: 'Physics' }, id, at).lib;
const lib0 = emptyLibrary();
const withBook = (lib: Library, id: string, fp: string, at: number): Library => {
  const r = addBook(lib, { title: id, fingerprint: fp, bytes: 1000, pages: 100, kind: 'textbook', subject: 'Physics', sections: [], cover: { design: 'x', ground: 'ink' } } as never, id, at);
  return ('shelf' in r ? r.shelf : lib) as Library;
};

test('a deletion beats a later edit, and is beaten only by bringing it back', () => {
  let a = lec(lib0, 'lec_aaaa', 'M7lc1UVf-VE', T0);
  const b = updateLecture(a, 'lec_aaaa', { title: 'renamed' } as never, T0 + 9000);
  a = deleteLecture(a, 'lec_aaaa', T0 + 5000);
  const [x, y] = settle(a, b, T0 + 10000);
  assert.ok(x.lectures.lec_aaaa.deletedAt);
  assert.equal(content(x), content(y));
});

test('the same video added on two devices becomes one, and one number is not on two cases', () => {
  const a = lec(lib0, 'lec_aaaa', 'M7lc1UVf-VE', T0);
  let b = lec(lib0, 'lec_bbbb', 'M7lc1UVf-VE', T0 + 5);
  b = lec(b, 'lec_cccc', 'dQw4w9WgXcQ', T0 + 6);
  const a2 = lec(a, 'lec_dddd', 'aaaaaaaaaaa', T0 + 7);
  const [x, y] = settle(a2, b, T0 + 100);
  assert.equal(content(x), content(y));
  const l = Object.values(x.lectures).filter(l => !l.deletedAt);
  assert.deepEqual(l.map(r => r.id).sort(), ['lec_aaaa', 'lec_cccc', 'lec_dddd']);
  assert.equal(new Set(l.map(r => r.catalogueNo)).size, 3);
});

test('half a lecture on each device is the whole lecture', () => {
  const base = lec(lib0, 'lec_aaaa', 'M7lc1UVf-VE', T0);
  const a = recordWatch(base, 'lec_aaaa', { position: 500, duration: 1000, from: 0, to: 500 }, T0 + 10);
  const b = recordWatch(base, 'lec_aaaa', { position: 1000, duration: 1000, from: 500, to: 1000 }, T0 + 20);
  const [x, y] = settle(a, b, T0 + 100);
  assert.equal(content(x), content(y));
  assert.equal(x.progress.lec_aaaa.position, 1000);
  assert.ok(x.progress.lec_aaaa.completedAt);
});

test('the same PDF on two devices: one book, both sets of marks, old links still open it', () => {
  let a = withBook(lib0, 'bok_aaaa', FP('a'), T0);
  let b = withBook(lib0, 'bok_bbbb', FP('a'), T0 + 5);
  a = recordReading(a, 'bok_aaaa', { page: 5, offset: 0, seen: [1, 5] }, T0 + 50) as Library;
  b = recordReading(b, 'bok_bbbb', { page: 40, offset: 0.5, seen: [30, 40] }, T0 + 60) as Library;
  const [x, y] = settle(a, b, T0 + 100);
  assert.equal(content(x), content(y));
  assert.deepEqual(liveBooks(x).map(r => r.id), ['bok_aaaa']);
  assert.equal(followBook(x, 'bok_bbbb'), 'bok_aaaa');
  assert.equal(x.bookProgress.bok_aaaa.page, 40);
  assert.deepEqual(x.bookProgress.bok_aaaa.seen, [[1, 5], [30, 40]]);
});

test('removing a book, then adding it back, is not undone by the older removal', () => {
  const a = withBook(lib0, 'bok_aaaa', FP('a'), T0);
  const gone = deleteBook(a, 'bok_aaaa', T0 + 10) as Library;
  const back = withBook(gone, 'bok_zzzz', FP('a'), T0 + 20);
  const [x] = settle(back, gone, T0 + 100);
  assert.deepEqual(liveBooks(x).map(r => r.id), ['bok_aaaa']);
});

test('opening a book does not beat a rename made elsewhere', () => {
  const a = withBook(lib0, 'bok_aaaa', FP('a'), T0);
  const renamed: Library = { ...a, books: { bok_aaaa: { ...a.books.bok_aaaa, title: 'New', updatedAt: T0 + 5 } } };
  const opened = touchBook(a, 'bok_aaaa', T0 + 50) as Library;
  const [x] = settle(opened, renamed, T0 + 100);
  assert.equal(x.books.bok_aaaa.title, 'New');
  assert.equal(x.books.bok_aaaa.lastOpenedAt, T0 + 50);
});

test('a row filed under another id, or malformed, is refused', () => {
  const l = lec(lib0, 'lec_aaaa', 'M7lc1UVf-VE', T0).lectures.lec_aaaa;
  assert.ok(readRow('lectures', 'lec_aaaa', l));
  assert.equal(readRow('lectures', 'lec_bbbb', l), null);
  assert.equal(readRow('books', 'lec_aaaa', l), null);
});

test('mergeRow gives one answer whichever way round it is asked (random)', () => {
  let seed = 7;
  const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const l = lec(lib0, 'lec_aaaa', 'M7lc1UVf-VE', T0).lectures.lec_aaaa;
  const vary = (): AnyRow => ({
    ...l, title: 't' + rnd(3), titleSource: rnd(2) ? 'student' : 'youtube', catalogueNo: 1 + rnd(3), updatedAt: T0 + rnd(4),
    ...(rnd(4) === 0 ? { deletedAt: T0 + rnd(4) } : {}),
  } as AnyRow);
  for (let i = 0; i < 4000; i++) {
    const a = vary(), b = vary();
    const ab = mergeRow('lectures', a, b);
    assert.equal(canon(ab), canon(mergeRow('lectures', b, a)));
    assert.equal(canon(mergeRow('lectures', ab, b)), canon(ab), 'and settles');
  }
});
