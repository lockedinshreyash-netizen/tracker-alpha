import { W } from './pen.mjs';

/* A path running to the door, in one-point perspective, and the lawn's edge. */
export const approach = (s, cx, top, half, foot) => {
  s.line(cx - half, top, cx - foot, 1350, 'c').line(cx + half, top, cx + foot, 1350, 'c');
  for (let i = 1; i < 7; i++) {
    const v = (i / 7) ** 1.7, y = top + (1350 - top) * v, h = half + (foot - half) * v;
    s.line(cx - h, y, cx + h, y, 'd');
  }
};
export const lawn = (s, y, from = 0, to = W) => {
  for (let i = 0; i < 90; i++) {
    const v = s.r(), x = from + s.r() * (to - from), py = y + 16 + v * (1350 - y - 24), l = 14 + v * 46;
    s.line(x, py, x + l, py, 'd');
  }
};

/* A worn skyline through the given points, closed down to y = foot. */
export const ridge = (s, pts, foot, w, f) => s.path(`M${pts[0][0]} ${foot}L${pts[0].join(' ')}` + pts.slice(1).map((q, i) => {
  const p = pts[i], a = pts[i - 1] ?? p, b = pts[i + 2] ?? q;
  return `C${[p[0] + (q[0] - a[0]) / 6, p[1] + (q[1] - a[1]) / 6, q[0] - (b[0] - p[0]) / 6, q[1] - (b[1] - p[1]) / 6].map(Math.round).join(' ')} ${q.join(' ')}`;
}).join('') + `L${pts[pts.length - 1][0]} ${foot}Z`, w, f);

/* Piecewise-linear lookup: a building edge read off a photograph. */
export const along = pts => x => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [a, b] = [pts[i - 1], pts[i]];
    return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]);
  }
  return pts[pts.length - 1][1];
};
