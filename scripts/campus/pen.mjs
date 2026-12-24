/* The drawing kit every Dream Campus elevation is made with.
   One sheet (2400 × 1350, ground near the bottom), four line weights, one ink,
   one muted wash per campus. Shapes are filled with the page's own colour so
   nearer things hide what is behind them, as in an inked drawing. */

export const W = 2400, H = 1350;
export const THEMES = {
  dark: { paper: '#0B0B0D', ink: '#F4F1EA' },
  light: { paper: '#F2F0EC', ink: '#1D1B17' },
};
/* weight → [stroke width, opacity] */
const PEN = { a: [2.6, 0.95], b: [1.7, 0.75], c: [1.15, 0.52], d: [0.9, 0.3] };
const n = v => String(Math.round(v * 10) / 10);

export const rng = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export class Sheet {
  constructor({ seed = 1, wash }) { this.r = rng(seed); this.wash = wash; this.out = []; }
  /* f: 'paper' hides what is behind, 'wash' tints it too, null is line only. */
  path(d, w = 'b', f = null) {
    const last = this.out[this.out.length - 1];
    if (!f && last && !last.f && last.w === w) last.d += d;   // merge plain strokes
    else this.out.push({ d, w, f });
    return this;
  }
  line(x1, y1, x2, y2, w = 'b') { return this.path(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`, w); }
  poly(pts, w = 'b', f = 'paper') { return this.path('M' + pts.map(p => p.map(n).join(' ')).join('L') + 'Z', w, f); }
  open(pts, w = 'b') { return this.path('M' + pts.map(p => p.map(n).join(' ')).join('L'), w); }
  rect(x, y, w, h, pen = 'b', f = 'paper') { return this.path(`M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`, pen, f); }
  circle(x, y, r, w = 'b', f = 'paper') { return this.path(`M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`, w, f); }
  /* Round-headed opening: springing at y + w/2. */
  arch(x, y, w, h, pen = 'b', f = 'paper') { return this.path(`M${n(x)} ${n(y + h)}V${n(y + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y + h)}Z`, pen, f); }
  /* 45° shade inside a box: how the kit says "in shadow". */
  hatch(x, y, w, h, gap = 9, pen = 'd') {
    for (let t = gap; t < w + h; t += gap) {
      this.line(x + Math.max(0, t - h), y + Math.min(h, t), x + Math.min(w, t), y + Math.max(0, t - w), pen);
    }
    return this;
  }
  /* A projecting moulding: a slab that oversails the wall on both sides. */
  cornice(x, y, w, h, over = 8, pen = 'b') { return this.rect(x - over, y, w + 2 * over, h, pen); }
  repeat(count, fn) { for (let i = 0; i < count; i++) fn(i); return this; }

  clock(x, y, r) {
    this.circle(x, y, r, 'a', 'wash').circle(x, y, r * 0.8, 'c', null);
    this.repeat(12, i => {
      const a = i * Math.PI / 6, s = Math.sin(a), c = Math.cos(a);
      this.line(x + s * r * 0.64, y - c * r * 0.64, x + s * r * 0.78, y - c * r * 0.78, 'c');
    });
    // Ten to four in the morning, near enough: Alpha's day starts at four.
    return this.line(x, y, x + r * 0.42, y + r * 0.24, 'a').line(x, y, x, y - r * 0.62, 'b');
  }

  /* A broadleaf tree: forked trunk, then a canopy of overlapping leaf arcs. */
  tree(x, base, height, spread, w = 'c') {
    const r = this.r, cy = base - height * 0.66, ry = height * 0.36, rx = spread / 2;
    const N = Math.max(11, Math.round((rx + ry) / 9)), pts = [];
    for (let i = 0; i < N; i++) {
      const a = (i / N) * 2 * Math.PI, k = 0.88 + r() * 0.2;
      pts.push([x + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    this.path('M' + pts[0].map(n).join(' ') + pts.map((p, i) => {
      const q = pts[(i + 1) % N], rad = Math.hypot(q[0] - p[0], q[1] - p[1]) * 0.58;
      return `A${n(rad)} ${n(rad)} 0 0 1 ${n(q[0])} ${n(q[1])}`;
    }).join('') + 'Z', w, 'paper');
    this.repeat(Math.round(N * 1.9), () => {
      const a = r() * 2 * Math.PI, k = Math.sqrt(r()) * 0.84, s = 6 + r() * rx * 0.13;
      const px = x + Math.cos(a) * rx * k, py = cy + Math.sin(a) * ry * k;
      this.path(`M${n(px - s)} ${n(py)}a${n(s)} ${n(s * 0.9)} 0 0 1 ${n(2 * s)} ${n(s * 0.25)}`, 'd');
    });
    const t = Math.max(3, spread * 0.022), fork = cy + ry * 0.62;
    this.open([[x - t, base], [x - t * 0.7, fork], [x - rx * 0.34, cy + ry * 0.1]], w);
    this.open([[x + t, base], [x + t * 0.7, fork], [x + rx * 0.36, cy]], w);
    return this.open([[x, fork], [x + rx * 0.04, cy - ry * 0.25]], w);
  }
  /* Hedge or shrub: a low leafy mound, open where it meets the ground. */
  shrub(x, base, w, h, pen = 'c') {
    const r = this.r, N = Math.max(7, Math.round(w / 13)), pts = [];
    for (let i = 0; i <= N; i++) {
      const a = Math.PI * (1 - i / N), k = i % N ? 0.93 + r() * 0.12 : 1;
      pts.push([x + Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.7 * w / 2 * k, base - Math.sin(a) ** 0.75 * h * k]);
    }
    this.path('M' + pts[0].map(n).join(' ') + pts.slice(1).map((q, i) => {
      const rad = Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]) * 0.62;
      return `A${n(rad)} ${n(rad)} 0 0 1 ${n(q[0])} ${n(q[1])}`;
    }).join(''), pen, 'paper');
    return this.repeat(Math.round(w * h / 420), () => {
      const u = (r() - 0.5) * 0.84, v = r() * 0.8 * Math.sqrt(1 - u * u * 2), px = x + u * w, py = base - 6 - v * h, k = 4 + r() * 5;
      this.path(`M${n(px - k)} ${n(py)}a${n(k)} ${n(k)} 0 0 1 ${n(2 * k)} ${n(k * 0.3)}`, 'd');
    });
  }
  /* Palmyra: a ringed trunk and a round head of folded fans. */
  palm(x, base, height, head, w = 'b') {
    const r = this.r, top = base - height, t = head * 0.075;
    this.poly([[x - t * 1.35, base], [x - t, top], [x + t, top], [x + t * 1.35, base]], w);
    for (let y = base - 16; y > top + head * 0.5; y -= 17) this.path(`M${n(x - t * 1.1)} ${n(y)}q${n(t)} 5 ${n(t * 2.2)} 0`, 'd');
    const fans = 27;
    for (let i = 0; i < fans; i++) {
      const inner = i >= 17, m = inner ? 10 : 17, j0 = inner ? i - 17 : i;
      const a = -Math.PI * (inner ? 1.2 : 1.3) + (j0 / (m - 1)) * Math.PI * (inner ? 1.4 : 1.6) + (r() - 0.5) * 0.16;
      const stalk = head * ((inner ? 0.1 : 0.42) + r() * 0.14), sx = x + Math.cos(a) * stalk, sy = top + Math.sin(a) * stalk;
      this.line(x, top, sx, sy, 'c');
      const rays = 9, len = head * (0.4 + r() * 0.12), tips = [];
      for (let j = 0; j < rays; j++) {
        const b = a + (j / (rays - 1) - 0.5) * 1.9, l = len * (1 - Math.abs(j / (rays - 1) - 0.5) * 0.55);
        const tx = sx + Math.cos(b) * l, ty = sy + Math.sin(b) * l + l * 0.1;
        tips.push([tx, ty], [sx + Math.cos(b + 0.12) * l * 0.72, sy + Math.sin(b + 0.12) * l * 0.72]);
      }
      this.poly([[sx, sy], ...tips.slice(0, -1)], 'c', 'paper');
      for (let j = 0; j < tips.length; j += 2) this.line(sx, sy, tips[j][0], tips[j][1], 'd');
    }
    return this;
  }
  /* The mast ashoka that lines Indian avenues: a narrow column, every leaf
     hanging straight down. */
  ashoka(x, base, height, spread, w = 'c') {
    const r = this.r, top = base - height, foot = base - height * 0.1, wide = spread * 0.36;
    const half = v => wide * Math.min(1, Math.sqrt(v * 2.6)) * (v > 0.9 ? 1 - (v - 0.9) * 3.5 : 1);
    this.line(x - 3, base, x - 3, foot, w).line(x + 3, base, x + 3, foot, w);
    const steps = Math.round(height / 21), side = k => {
      const p = [];
      for (let i = 1; i <= steps; i++) p.push([x + k * half(i / steps) * (0.9 + r() * 0.2), top + (foot - top) * (i / steps)]);
      return p;
    };
    const R = side(1), L = side(-1).reverse();
    const drop = (p, q, k) => `Q${n(Math.max(p[0] * k, q[0] * k) * k + k * 7)} ${n((p[1] + q[1]) / 2)} ${n(q[0])} ${n(q[1])}`;
    let d = `M${n(x)} ${n(top - 12)}`, at = [x, top - 12];
    for (const q of R) { d += drop(at, q, 1); at = q; }
    d += `Q${n(x)} ${n(foot + 16)} ${L[0].map(n).join(' ')}`; at = L[0];
    for (const q of [...L.slice(1), [x, top - 12]]) { d += drop(at, q, -1); at = q; }
    this.path(d + 'Z', w, 'paper');
    return this.repeat(Math.round(height / 4.5), () => {
      const v = 0.03 + r() * 0.88, px = x + (r() * 2 - 1) * half(v) * 0.84, py = top + (foot - top) * v, l = 14 + r() * 16;
      this.path(`M${n(px)} ${n(py)}q${n((px - x) * 0.12)} ${n(l * 0.5)} 0 ${n(l)}`, 'd');
    });
  }

  /* A feather palm (royal, date, coconut): arching fronds with leaflets. */
  feather(x, base, height, head, w = 'c', trunk = 0.06) {
    const r = this.r, top = base - height, t = head * trunk;
    this.poly([[x - t * 1.5, base], [x - t, top], [x + t, top], [x + t * 1.5, base]], w);
    for (let y = base - 20; y > top + head * 0.4; y -= 26) this.line(x - t, y, x + t, y - 3, 'd');
    const fronds = 13;
    for (let i = 0; i < fronds; i++) {
      const a = -Math.PI * 1.12 + (i / (fronds - 1)) * Math.PI * 1.24, len = head * (0.86 + r() * 0.24);
      const ex = x + Math.cos(a) * len, ey = top + Math.sin(a) * len * 0.72 + len * 0.42;
      const mx = x + Math.cos(a) * len * 0.62, my = top + Math.sin(a) * len * 0.95 - len * 0.12;
      this.path(`M${n(x)} ${n(top)}Q${n(mx)} ${n(my)} ${n(ex)} ${n(ey)}`, 'c');
      for (let j = 2; j < 13; j++) {
        const u = j / 13, q = 1 - u, px = q * q * x + 2 * q * u * mx + u * u * ex, py = q * q * top + 2 * q * u * my + u * u * ey;
        const dx = 2 * q * (mx - x) + 2 * u * (ex - mx), dy = 2 * q * (my - top) + 2 * u * (ey - my), m = Math.hypot(dx, dy) || 1;
        const l = head * 0.2 * Math.sin(Math.PI * (0.18 + u * 0.72)), tx = dx / m, ty = dy / m;
        for (const k of [-1, 1]) this.line(px, py, px + (tx * 0.6 - ty * k * 0.75) * l, py + (ty * 0.6 + tx * k * 0.75) * l + l * 0.35, 'd');
      }
    }
    return this;
  }
  /* A ball-clipped shrub on a stem. */
  topiary(x, base, h, d, w = 'c') {
    this.line(x - 3, base, x - 3, base - h + d * 0.8, w).line(x + 3, base, x + 3, base - h + d * 0.8, w);
    this.circle(x, base - h + d / 2, d / 2, w);
    return this.repeat(Math.round(d / 4), () => {
      const a = this.r() * 6.28, k = Math.sqrt(this.r()) * d * 0.38;
      this.path(`M${n(x + Math.cos(a) * k - 5)} ${n(base - h + d / 2 + Math.sin(a) * k)}q5 -6 10 0`, 'd');
    });
  }
  /* Coursed stone: broken joints, not a full brick grid. */
  stone(x, y, w, h, course = 24, block = 64) {
    for (let j = 0, py = y; py < y + h - 2; py += course, j++) {
      if (j) this.line(x, py, x + w, py, 'd');
      for (let px = x + (j % 2 ? block / 2 : block) + this.r() * 14; px < x + w - 6; px += block * (0.8 + this.r() * 0.5))
        if (this.r() < 0.72) this.line(px, py, px, Math.min(y + h, py + course), 'd');
    }
    return this;
  }
  /* A glazed or panelled wall: c columns by r rows. */
  grid(x, y, w, h, c, r, pen = 'c') {
    for (let i = 1; i < c; i++) this.line(x + w * i / c, y, x + w * i / c, y + h, pen);
    for (let j = 1; j < r; j++) this.line(x, y + h * j / r, x + w, y + h * j / r, pen);
    return this;
  }
  /* A window: frame, mullions, a little shade under the head. */
  window(x, y, w, h, c = 2, pen = 'c') {
    return this.rect(x, y, w, h, pen).hatch(x + 1, y + 1, w - 2, h * 0.45, 7).grid(x, y, w, h, c, 1, 'd');
  }

  render(theme) {
    const { paper, ink } = THEMES[theme], tint = this.wash[theme];
    const body = this.out.map(({ d, w, f }) => {
      const [sw, op] = PEN[w];
      const fill = f === 'wash' ? tint : f === 'paper' ? paper : 'none';
      return `<path d="${d}" fill="${fill}" stroke-width="${sw}" stroke-opacity="${op}"/>`;
    }).join('');
    // The sheet dissolves at its sides and foot, so no screen shape shows an edge.
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><defs>` +
      `<linearGradient id="x"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".12" stop-color="#fff"/><stop offset=".9" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>` +
      `<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#x)"/></mask></defs>` +
      `<g mask="url(#m)" stroke="${ink}" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
  }
}
