/* ── The slime ──
   Alpha's assistant, as pixels. Pure: what it does (`script`), what it picks
   next (`pickAction`, `restMs`), and how one pose is drawn (`cells`). There
   are no image files; every pose is worked out on a GRID_W × GRID_H grid.

   Animated like an old game: a pose is held for a while and then swapped, so
   nothing runs between poses (Mascot.tsx sets one timeout at a time). */

export const GRID_W = 28;
export const GRID_H = 20;

export type Action = 'blink' | 'look' | 'jump' | 'wiggle' | 'read' | 'coffee' | 'music' | 'nap';
export const ACTIONS: Action[] = ['blink', 'look', 'jump', 'wiggle', 'read', 'coffee', 'music', 'nap'];

type Body = 'rest' | 'breath' | 'squash' | 'stretch';
type Eyes = 'open' | 'shut' | 'happy' | 'down';
type Prop =
  | { kind: 'book'; turn: 0 | 1 | 2 }
  | { kind: 'cup'; at: 'side' | 'mouth'; steam: 0 | 1 | 2 }
  | { kind: 'phones'; note: 0 | 1 | 2 }
  | { kind: 'zzz'; step: 0 | 1 | 2 };

export interface Pose {
  body: Body;
  eyes: Eyes;
  /** Cells off the ground. */
  up?: number;
  /** Cells sideways, the whole slime. */
  dx?: number;
  /** Where the eyes point, in cells. */
  look?: number;
  prop?: Prop;
}
export interface Step { pose: Pose; ms: number }

export const REST: Pose = { body: 'rest', eyes: 'open' };

/* ── What it does ── */

const between = (rand: () => number, lo: number, hi: number) => lo + rand() * (hi - lo);
const times = (rand: () => number, lo: number, hi: number) => Math.floor(between(rand, lo, hi + 1));
const loop = (n: number, f: (i: number) => Step[]): Step[] => Array.from({ length: n }, (_, i) => f(i)).flat();
const third = (i: number) => (i % 3) as 0 | 1 | 2;

const HOP: Step[] = [
  { pose: { body: 'squash', eyes: 'open' }, ms: 130 },
  { pose: { body: 'stretch', eyes: 'open', up: 2 }, ms: 80 },
  { pose: { body: 'rest', eyes: 'happy', up: 5 }, ms: 90 },
  { pose: { body: 'rest', eyes: 'happy', up: 6 }, ms: 130 },
  { pose: { body: 'rest', eyes: 'happy', up: 5 }, ms: 90 },
  { pose: { body: 'stretch', eyes: 'open', up: 2 }, ms: 80 },
  { pose: { body: 'squash', eyes: 'shut' }, ms: 120 },
  { pose: { body: 'breath', eyes: 'open' }, ms: 90 },
];

/** One performance of an action. Lengths and repeats differ every time. */
export const script = (action: Action, rand: () => number = Math.random): Step[] => {
  switch (action) {
    case 'blink':
      return loop(rand() < 0.3 ? 2 : 1, () => [{ pose: { body: 'rest', eyes: 'shut' }, ms: 130 }, { pose: REST, ms: 140 }]);
    case 'look': {
      const side = rand() < 0.5 ? -1 : 1;
      return [
        { pose: { ...REST, look: side }, ms: between(rand, 700, 1400) },
        { pose: { ...REST, look: -side }, ms: between(rand, 700, 1400) },
        { pose: { body: 'rest', eyes: 'shut' }, ms: 130 },
      ];
    }
    case 'jump':
      return loop(times(rand, 1, 3), () => HOP);
    case 'wiggle':
      return loop(times(rand, 2, 4), () => [
        { pose: { body: 'breath', eyes: 'happy', dx: -1 }, ms: 130 },
        { pose: { body: 'rest', eyes: 'happy' }, ms: 90 },
        { pose: { body: 'breath', eyes: 'happy', dx: 1 }, ms: 130 },
        { pose: { body: 'rest', eyes: 'happy' }, ms: 90 },
      ]);
    case 'read':
      // Sits up tall, so the eyes clear the book.
      return loop(times(rand, 3, 5), () => [
        // Along one line, along the next, then the page turns.
        ...loop(2, () => [-1, 0, 1].map(look => ({ pose: { body: 'stretch', eyes: 'down', look, prop: { kind: 'book', turn: 0 } } as Pose, ms: between(rand, 380, 620) }))),
        { pose: { body: 'stretch', eyes: 'down', look: 1, prop: { kind: 'book', turn: 1 } }, ms: 150 },
        { pose: { body: 'stretch', eyes: 'shut', prop: { kind: 'book', turn: 2 } }, ms: 150 },
      ]);
    case 'coffee': {
      const wait = (n: number, eyes: Eyes): Step[] => loop(n, i => [{ pose: { body: i % 2 ? 'breath' : 'rest', eyes, look: eyes === 'open' ? 1 : 0, prop: { kind: 'cup', at: 'side', steam: third(i) } }, ms: 420 }]);
      return [
        ...wait(3, 'open'),
        ...loop(times(rand, 2, 3), () => [
          { pose: { body: 'rest', eyes: 'shut', prop: { kind: 'cup', at: 'mouth', steam: 0 } }, ms: 700 },
          { pose: { body: 'rest', eyes: 'happy', prop: { kind: 'cup', at: 'mouth', steam: 1 } }, ms: 500 },
          ...wait(times(rand, 3, 5), 'happy'),
        ]),
      ];
    }
    case 'music':
      return loop(times(rand, 8, 14), i => [
        { pose: { body: 'breath', eyes: 'happy', dx: i % 2 ? 1 : -1, prop: { kind: 'phones', note: third(i) } }, ms: 260 },
        { pose: { body: 'rest', eyes: 'happy', prop: { kind: 'phones', note: third(i) } }, ms: 260 },
      ]);
    case 'nap':
      return [
        ...loop(times(rand, 6, 10), i => [
          { pose: { body: 'rest', eyes: 'shut', prop: { kind: 'zzz', step: third(i) } } as Pose, ms: 800 },
          { pose: { body: 'breath', eyes: 'shut', prop: { kind: 'zzz', step: third(i) } } as Pose, ms: 800 },
        ]),
        // Wakes with a start.
        { pose: { body: 'stretch', eyes: 'open' }, ms: 220 },
      ];
  }
};

/* Blinks are most of it; the shows are rarer, so each one is noticed. */
const WEIGHT: Record<Action, number> = { blink: 40, look: 14, jump: 10, wiggle: 6, read: 9, coffee: 9, music: 6, nap: 6 };

/**
 * What to do next. Never the same show twice running. `calm` is a session on
 * the clock: it studies alongside and leaves out what pulls the eye.
 */
export const pickAction = (last: Action | null, calm: boolean, rand: () => number = Math.random): Action => {
  const pool = ACTIONS.filter(a => (a === 'blink' || a !== last) && !(calm && (a === 'jump' || a === 'wiggle' || a === 'nap' || a === 'music')));
  let r = rand() * pool.reduce((sum, a) => sum + WEIGHT[a], 0);
  for (const a of pool) { r -= WEIGHT[a]; if (r < 0) return a; }
  return pool[0];
};

/** How long it just sits there first. */
export const restMs = (rand: () => number = Math.random): number => between(rand, 1200, 5000);

/** Sitting still is not frozen: a slow breath. */
export const idle = (ms: number): Step[] => loop(Math.max(1, Math.round(ms / 1100)), i => [{ pose: { ...REST, body: i % 2 ? 'breath' : 'rest' }, ms: 1100 }]);

/* ── How it is drawn ── */

const C = {
  // Alpha's red, #E10600, lit from the top right.
  line: '#4d0503', base: '#e10600', light: '#ff4a3d', dark: '#a30500', shine: '#ffb4a8', glint: '#fff1ee', cheek: '#ff9c8f',
  eye: '#160610', white: '#fffaf2', page: '#e9dfcf', ink: '#b9a88f', cover: '#3a6ea8', coverDark: '#274b75',
  mug: '#f4f1ea', mugDark: '#cfc6b8', steam: '#c9c4cf', phone: '#6b7488', pad: '#5fc4b6', shadow: 'rgba(0,0,0,0.22)',
};

/** Row widths, outline included, top to bottom. All odd, so it has a middle. */
const BODY: Record<Body, number[]> = {
  rest: [7, 11, 13, 15, 15, 17, 17, 17, 17, 15, 13],
  breath: [9, 13, 15, 15, 17, 17, 17, 17, 17, 15],
  squash: [9, 13, 17, 19, 19, 19, 19, 17],
  stretch: [5, 9, 11, 13, 13, 13, 15, 15, 15, 15, 15, 13, 11],
};
const GROUND = GRID_H - 2;
const MID = 13;

export interface Cell { x: number; y: number; c: string }

const Z = ['1111', '0010', '0100', '1111'];
const NOTE = ['011', '010', '110'];

/** The pose as coloured cells, painted in order. */
export const cells = (pose: Pose): Cell[] => {
  const out: Cell[] = [];
  const put = (x: number, y: number, c: string) => { if (x >= 0 && x < GRID_W && y >= 0 && y < GRID_H) out.push({ x, y, c }); };
  const box = (x: number, y: number, w: number, h: number, c: string) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); };
  const stamp = (x: number, y: number, rows: string[], c: string) => rows.forEach((r, j) => [...r].forEach((v, i) => { if (v === '1') put(x + i, y + j, c); }));

  const rows = BODY[pose.body];
  const up = pose.up ?? 0;
  const mid = MID + (pose.dx ?? 0);
  const top = GROUND - rows.length - up + 1;
  const half = (y: number) => (y < 0 || y >= rows.length ? -1 : (rows[y] - 1) / 2);

  // The shadow stays on the ground and shrinks as it leaves it.
  const sh = Math.max(3, half(rows.length - 1) - Math.floor(up / 2));
  box(mid - sh, GROUND + 1, sh * 2 + 1, 1, C.shadow);

  const wide = Math.max(...rows) / 2;
  rows.forEach((_, y) => {
    const h = half(y);
    for (let x = -h; x <= h; x++) {
      const edge = Math.abs(x) === h || Math.abs(x) > half(y - 1) || Math.abs(x) > half(y + 1);
      const u = x / wide, v = y / (rows.length - 1);
      const c = edge ? C.line
        : ((u - 0.22) / 0.68) ** 2 + ((v - 0.34) / 0.38) ** 2 < 1 ? C.light
          : u < -0.7 || (v > 0.78 && Math.abs(u) > 0.5) ? C.dark : C.base;
      put(mid + x, top + y, c);
    }
  });
  box(mid + 2, top + 2, 3, 1, C.shine);
  put(mid + 3, top + 1, C.shine);
  put(mid + 4, top + 2, C.glint);

  // ── Face ──
  // Over a book the face rides higher, or the pages would cover the eyes.
  const ey = top + Math.round(rows.length * 0.36) - (pose.prop?.kind === 'book' ? 2 : 0);
  const look = pose.look ?? 0;
  for (const side of [-1, 1]) {
    const ex = mid + side * 4;
    if (pose.eyes === 'shut') box(ex - 1, ey + 1, 3, 1, C.eye);
    else if (pose.eyes === 'happy') { put(ex - 1, ey + 1, C.eye); put(ex, ey, C.eye); put(ex + 1, ey + 1, C.eye); }
    else {
      const down = pose.eyes === 'down';
      const x = ex + look - (side > 0 ? 1 : 0);
      box(x, ey + (down ? 1 : 0), 2, down ? 2 : 3, C.eye);
      if (!down) put(x, ey, C.white);
    }
    put(mid + side * 6, ey + 3, C.cheek);
  }

  // ── What it is holding ──
  const p = pose.prop;
  if (p?.kind === 'book') {
    const y = GROUND - 5;
    box(mid - 7, y, 15, 6, C.coverDark);
    box(mid - 7, y, 15, 5, C.cover);
    box(mid - 6, y - 1, 6, 5, C.white);
    box(mid + 1, y - 1, 6, 5, C.white);
    box(mid, y, 1, 5, C.page);
    for (const x of [mid - 5, mid + 2]) { box(x, y, 4, 1, C.ink); box(x, y + 2, 3, 1, C.ink); }
    // The page, going over from right to left.
    if (p.turn === 1) { box(mid + 1, y - 2, 3, 5, C.page); }
    if (p.turn === 2) { box(mid - 3, y - 2, 3, 5, C.page); }
  }
  if (p?.kind === 'cup') {
    const side = p.at === 'side';
    const x = side ? mid + 7 : mid - 2, y = GROUND - 4;
    box(x, y, 5, 5, C.line);
    box(x + 1, y + 1, 3, 3, C.mug);
    box(x + 3, y + 1, 1, 3, C.mugDark);
    put(x + 5, y + 1, C.line); put(x + 6, y + 2, C.line); put(x + 5, y + 3, C.line);
    if (side) {
      box(x + 1, y, 3, 1, '#6b3f2a');
      const s = p.steam;
      put(x + 1 + (s % 2), y - 2, C.steam); put(x + 2 - (s % 2), y - 3, C.steam);
      if (s) put(x + 2 + (s % 2), y - 5, C.steam);
    }
  }
  if (p?.kind === 'phones') {
    const hw = Math.max(...rows) / 2;
    box(mid - 4, top - 1, 9, 1, C.phone);
    put(mid - 5, top, C.phone); put(mid + 5, top, C.phone); put(mid - 6, top + 1, C.phone); put(mid + 6, top + 1, C.phone);
    for (const x of [Math.floor(mid - hw), Math.floor(mid + hw) - 1]) { box(x, top + 2, 3, 5, C.phone); box(x + 1, top + 3, 1, 3, C.pad); }
    stamp(p.note === 1 ? 1 : 24, 6 - p.note * 2, NOTE, C.pad);
  }
  if (p?.kind === 'zzz') {
    stamp(20, 5, Z, C.steam);
    if (p.step > 0) stamp(24, 0, Z, C.steam);
    if (p.step > 1) put(26, 5, C.steam);
  }
  return out;
};
