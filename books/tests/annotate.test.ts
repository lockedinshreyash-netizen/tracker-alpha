import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addAnnot, commit, erasedOn, historyOf, normalizeAnnotations, pagesWithAnnots, redo, removeAnnots, replaceAnnot, toUnits, undo, unitsPerPx,
  type Annot, type InkAnnot, type TextAnnot,
} from '../annotate';
import { recognize } from '../quickshape';

const ink = (id: string, page: number, pts: number[], kind: InkAnnot['kind'] = 'pen'): InkAnnot =>
  ({ id, page, type: 'ink', kind, color: 'ink', w: 3, pts });
const text = (id: string, page: number, x: number, y: number): TextAnnot =>
  ({ id, page, type: 'text', x, y, w: 200, h: 30, text: 'v = u + at', color: '#1c7ed6', size: 18 });

test('page units are the same on both axes and follow the page width, not the zoom', () => {
  assert.equal(unitsPerPx(500), 2);
  assert.deepEqual(toUnits(250, 400, 500, 707), [500, 800]);
  // Off the page is held on it.
  assert.deepEqual(toUnits(-20, 9999, 500, 707), [0, 1414]);
});

test('a circle drawn on a tall page is still judged a circle (units are square)', () => {
  const pts: number[] = [];
  for (let i = 0; i <= 80; i++) { const t = (i / 80) * Math.PI * 2; pts.push(500 + 120 * Math.cos(t), 700 + 120 * Math.sin(t), 0.5); }
  assert.equal(recognize(pts, 16)?.label, 'Circle');
});

test('the eraser takes ink and text on its own page only, and never the same twice', () => {
  const items: Annot[] = [
    ink('a', 1, [100, 100, 0.5, 200, 100, 0.5]),
    ink('b', 2, [100, 100, 0.5, 200, 100, 0.5]),
    text('t', 1, 400, 400),
    ink('c', 1, [100, 600, 0.5, 200, 600, 0.5], 'marker'),
  ];
  assert.deepEqual(erasedOn(items, 1, 150, 90, 150, 110, 4, new Set()), ['a']);
  assert.deepEqual(erasedOn(items, 1, 150, 90, 150, 110, 4, new Set(['a'])), []);
  assert.deepEqual(erasedOn(items, 1, 410, 410, 410, 410, 2, new Set()), ['t']);
  // A fast swipe from one side of the page to the other still catches what it crossed.
  assert.deepEqual(erasedOn(items, 1, 150, 0, 150, 900, 3, new Set()).sort(), ['a', 'c']);
});

test('undo and redo walk whole states', () => {
  let h = historyOf<Annot>([]);
  h = commit(h, addAnnot(h.present, ink('a', 1, [0, 0, 0.5])));
  h = commit(h, addAnnot(h.present, text('t', 3, 10, 10)));
  assert.equal(h.present.length, 2);
  h = undo(h);
  assert.deepEqual(h.present.map(a => a.id), ['a']);
  h = redo(h);
  assert.deepEqual(h.present.map(a => a.id), ['a', 't']);
  h = commit(h, removeAnnots(h.present, new Set(['a'])));
  assert.deepEqual(h.present.map(a => a.id), ['t']);
  assert.equal(h.future.length, 0);
  // Nothing changed is not a step.
  assert.equal(commit(h, removeAnnots(h.present, new Set())), h);
});

test('replace edits in place and adds what is not there yet', () => {
  const items: Annot[] = [text('t', 1, 0, 0), ink('a', 1, [0, 0, 0.5])];
  const moved = replaceAnnot(items, { ...text('t', 1, 50, 60) });
  assert.deepEqual(moved.map(a => a.id), ['t', 'a']);
  assert.equal((moved[0] as TextAnnot).x, 50);
  assert.equal(replaceAnnot(items, text('u', 2, 0, 0)).length, 3);
});

test('pages drawn on, in order', () => {
  assert.deepEqual(pagesWithAnnots([ink('a', 9, [0, 0, 0.5]), text('t', 2, 0, 0), ink('b', 9, [0, 0, 0.5])]), [2, 9]);
});

test('a saved row is read back field by field; junk is dropped', () => {
  const doc = normalizeAnnotations({
    updatedAt: 5,
    items: [
      ink('a', 1, [1, 2, 0.5, 3, 4, 0.5]),
      { ...ink('a', 1, [1, 2, 0.5]) }, // a second row with the same id
      { id: 'b', page: 0, type: 'ink', kind: 'pen', color: 'ink', w: 3, pts: [1, 2, 0.5] }, // no page 0
      { id: 'c', page: 2, type: 'ink', kind: 'brush', color: 'ink', w: 3, pts: [1, 2, 0.5] }, // not a page pen
      { id: 'd', page: 2, type: 'ink', kind: 'marker', color: 'red', w: 9999, pts: [1, 2, 0.5] }, // bad colour and width: mended
      { id: 'g', page: 2, type: 'ink', kind: 'pen', color: 'ink', w: 3, pts: [1, 2, 0.5, 'x', 4] }, // a stray value shifts every point: dropped
      { id: 'e', page: 3, type: 'text', x: -40, y: 10, w: 5, text: '   ', color: '#fff', size: 18 }, // empty
      { id: 'f', page: 3, type: 'text', x: 5000, y: 10, w: 5, text: 'Kirchhoff', color: '#ABCDEF', size: 200 },
      null, 'nonsense',
    ],
  }, 'book1');
  assert.equal(doc.bookId, 'book1');
  assert.equal(doc.updatedAt, 5);
  assert.deepEqual(doc.items.map(a => a.id), ['a', 'd', 'f']);
  const d = doc.items[1] as InkAnnot;
  assert.equal(d.color, 'ink');
  assert.equal(d.w, 200);
  assert.deepEqual(d.pts, [1, 2, 0.5]);
  const f = doc.items[2] as TextAnnot;
  assert.equal(f.x, 1000);
  assert.equal(f.w, 40);
  assert.equal(f.size, 80);
  assert.equal(f.color, '#ABCDEF');
  assert.deepEqual(normalizeAnnotations(null, 'x').items, []);
});
