/* The design board's notebook: a few believable pages, written once into a
   database of their own (`alpha-notes-design-board`) on this device. */

import type { JSONContent } from '@tiptap/core';
import { acquireStore, releaseStore } from '../store';
import { createPage, updatePage } from '../workspace';
import { fillDoc } from '../editor/fill';

export const BOARD_OWNER = 'design-board';
export const FULL_PAGE = 'Rotational Motion';

const t = (text: string, ...marks: string[]): JSONContent => ({ type: 'text', text, ...(marks.length ? { marks: marks.map(type => ({ type })) } : {}) });
const m = (latex: string): JSONContent => ({ type: 'mathInline', attrs: { latex } });
const p = (...c: (string | JSONContent)[]): JSONContent => ({ type: 'paragraph', content: c.map(x => (typeof x === 'string' ? t(x) : x)) });
const h = (text: string): JSONContent => ({ type: 'heading', attrs: { level: 2 }, content: [t(text)] });
const li = (...items: JSONContent[]): JSONContent => ({ type: 'bulletList', content: items.map(i => ({ type: 'listItem', content: [i] })) });
const todo = (...items: [string, boolean][]): JSONContent => ({ type: 'taskList', content: items.map(([s, checked]) => ({ type: 'taskItem', attrs: { checked }, content: [p(s)] })) });
const row = (type: string, ...cells: JSONContent[]): JSONContent => ({ type: 'tableRow', content: cells.map(c => ({ type, content: [c] })) });
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });

const rotation = doc(
  p('A rigid body turns the way a point mass moves. Swap mass for ', t('moment of inertia', 'bold'), ' and force for ', t('torque', 'bold'), ', and every formula you know still works.'),
  h('Big ideas'),
  li(
    p('Torque is ', m('\\vec{\\tau} = \\vec{r} \\times \\vec{F}'), '. Only the part of the force at right angles to ', m('r'), ' turns anything.'),
    p('With no outside torque, ', t('angular momentum stays the same', 'highlight'), '. Pull your arms in and you spin faster.'),
    p('Needs ', { type: 'chapterRef', attrs: { key: '11|Physics|Laws of Motion', name: 'Laws of Motion' } }, ' first.'),
  ),
  h('Formulas'),
  { type: 'mathBlock', attrs: { latex: 'I = I_{cm} + Md^2 \\qquad L = I\\omega \\qquad K = \\tfrac{1}{2}Mv^2\\left(1 + \\frac{k^2}{R^2}\\right)' } },
  { type: 'table', content: [
    row('tableHeader', p('Body'), p('Axis'), p('I')),
    row('tableCell', p('Ring'), p('Through centre'), p(m('MR^2'))),
    row('tableCell', p('Disc'), p('Through centre'), p(m('\\tfrac{1}{2}MR^2'))),
    row('tableCell', p('Solid sphere'), p('Diameter'), p(m('\\tfrac{2}{5}MR^2'))),
  ] },
  h('Traps'),
  { type: 'callout', attrs: { tone: 'warn' }, content: [p('Friction on a rolling body can point forward. Find which way the contact point wants to slip before you draw it.')] },
  h('PYQs to redo'),
  todo(['JEE Main 2024, sphere and ring down an incline', true], ['JEE Advanced 2022, rod hit at one end', false], ['The spool pulled by a thread', false]),
  { type: 'blockquote', content: [p('If it rolls, write energy first. Torque second.')] },
  h('Doubts'),
  p('Why does the parallel axis theorem fail when neither axis passes through the centre of mass? Go through it once more, then try the disc with a hole.'),
);

const DAY = 86_400_000;

const seed = async () => {
  const store = await acquireStore(BOARD_OWNER, false);
  try {
    if (store.pages().some(x => x.title === FULL_PAGE)) return;
    const now = Date.now();
    const add = async (title: string, chapter: string | null, days: number, body: JSONContent | null, dek = '') => {
      const id = createPage(store.workspace, { title, chapter, dek }, now - days * DAY);
      if (!body) return;
      const d = await store.openDoc(id);
      fillDoc(d, body);
      updatePage(store.workspace, id, { updatedAt: now - days * DAY }); // filling counts as an edit
      store.release(id);
    };
    await add('Current Electricity', '12|Physics|Current Electricity', 2, doc(p('Kirchhoff first, then shortcuts. A balanced bridge means no current in the middle, so remove that wire and redraw.')));
    await add('Gravitation', '11|Physics|Gravitation', 6, doc(p('Potential is negative everywhere. Escape speed does not depend on the direction you throw.')));
    await add('Equilibrium', '11|Chemistry|Equilibrium', 1, doc(p('Q against K tells you the direction. Adding an inert gas at constant volume changes nothing.')));
    await add('Named reactions', null, 4, doc(p('Aldol, Cannizzaro, Reimer-Tiemann. One line each: what goes in, what comes out, which step decides.')));
    await add('Integrals', '12|Maths|Integrals', 3, doc(p('Try the substitution first. King’s rule for limits a to b when the denominator looks symmetric.')));
    await add('Mistakes from mock 7', null, 5, doc(p('Lost 19 marks to signs and units, not to concepts. Slow down on the last step.')));
    await add('', null, 9, null);
    // Last, because every frame waits for this title.
    await add(FULL_PAGE, '11|Physics|System of Particles & Rotational Motion', 0.05, rotation, 'Everything that turns, in one page.');
    await store.flush();
  } finally { releaseStore(BOARD_OWNER); }
};

/** Many frames open at once and one of them writes: the rest wait for it. */
export const ensureBoardNotes = (): Promise<void> =>
  navigator.locks ? navigator.locks.request('ng-board-notes', seed) as unknown as Promise<void> : seed();
