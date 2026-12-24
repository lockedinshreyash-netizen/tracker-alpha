import { Sheet, W } from './pen.mjs';
import { approach, lawn, ridge } from './site.mjs';

/* ── BITS Goa: the dome ──
   A wide shallow dome on a ring of clerestory, a pillared upper floor running
   the full width under it, and a deep two-storey porch at the head of steps. */
export const goa = () => {
  const s = new Sheet({ seed: 2004, wash: { dark: '#211B10', light: '#EFE0BF' } });
  const cx = 1570, g = 1090, L = cx - 600, R = cx + 600;
  ridge(s, [[0, 760], [260, 690], [560, 660], [860, 700], [1500, 720], [2100, 640], [2400, 690]], g, 'd', null);
  s.tree(300, g, 420, 380, 'd').tree(2310, g, 400, 340, 'd');
  // Low side ranges.
  for (const [a, b] of [[420, L], [R, 2400]]) {
    s.rect(a, 800, b - a, g - 800, 'b').rect(a - 8, 788, b - a + 16, 12, 'b');
    const c = Math.floor((b - a) / 92); for (const y of [832, 962]) s.repeat(c, i => s.window(a + 24 + i * 92, y, 54, 76, 3)).line(a, y + 92, b, y + 92, 'd');
  }
  // Dome and its ring.
  s.path(`M${cx - 336} 540C${cx - 300} 440 ${cx - 140} 392 ${cx} 392S${cx + 300} 440 ${cx + 336} 540Z`, 'a', 'wash');
  for (const u of [0.24, 0.47, 0.68, 0.85, 0.95]) for (const m of [-1, 1]) s.path(`M${cx + m * 336 * u} 540C${cx + m * 300 * u} 446 ${cx + m * 140 * u} 398 ${cx} 393`, 'd');
  s.line(cx, 393, cx, 540, 'd').path(`M${cx - 306} 486Q${cx} 470 ${cx + 306} 486M${cx - 236} 436Q${cx} 424 ${cx + 236} 436`, 'd');
  s.rect(cx - 16, 376, 32, 16, 'b').line(cx, 376, cx, 330, 'b');
  s.rect(cx - 366, 540, 732, 20, 'a').rect(cx - 330, 560, 660, 44, 'b'); s.repeat(22, i => s.rect(cx - 322 + i * 29.6, 566, 20, 34, 'c')); s.hatch(cx - 328, 562, 656, 16, 8);
  // Upper floor: a loggia of glass between square piers.
  s.rect(L, 618, 1200, 140, 'a').rect(L - 18, 600, 1236, 20, 'a').line(L - 18, 609, R + 18, 609, 'd');
  s.repeat(15, i => { const x = L + 24 + i * 78; s.path(`M${x} 644h54v92h-54Z`, 'b', 'wash').grid(x, 644, 54, 92, 3, 2, 'd'); }); s.repeat(16, i => s.rect(L + 4 + i * 78, 620, 14, 138, 'b'));
  // Main floors.
  s.rect(L + 26, 758, 1148, g - 758, 'a').rect(L - 6, 752, 1212, 16, 'a');
  for (const m of [-1, 1]) for (const d of [310, 420, 520]) { s.window(cx + m * d - 34, 804, 68, 86, 3, 'b').window(cx + m * d - 30, 958, 60, 92, 2, 'b').rect(cx + m * d - 42, 894, 84, 7, 'c'); }
  // Porch: banded piers, glazed wall behind.
  s.rect(cx - 262, 786, 524, g - 786, 'a').hatch(cx - 260, 788, 520, 80, 10);
  s.rect(cx - 122, 818, 244, g - 818, 'b').grid(cx - 122, 818, 244, g - 818, 8, 6, 'c').rect(cx - 52, 960, 104, g - 960, 'b').line(cx, 960, cx, g, 'b');
  for (const d of [-270, -150, 150, 270]) { s.rect(cx + d - 24, 768, 48, g - 768, 'a'); for (let y = 800; y < g - 20; y += 44) s.rect(cx + d - 24, y, 48, 12, 'c', 'wash'); }
  for (const d of [-560, 560, -472 + 100, 372]) s.rect(cx + d - 16, 768, 32, g - 768, 'b');
  s.repeat(7, i => s.rect(cx - 330 - i * 26, g + i * 12, 660 + i * 52, 12, 'b'));
  s.line(0, g, cx - 330, g, 'b').line(cx + 330, g, W, g, 'b'); lawn(s, g + 70);
  s.path(`M0 1262C500 1210 1000 1196 ${cx} 1196S2200 1214 2400 1240`, 'b').path(`M0 1274C500 1222 1000 1208 ${cx} 1208S2200 1226 2400 1252`, 'd');
  s.feather(560, g + 30, 560, 170, 'b', 0.06).feather(760, g + 24, 440, 150, 'c', 0.06).feather(2290, g + 30, 520, 165, 'b', 0.06).feather(180, g + 30, 500, 160, 'c', 0.06);
  for (const [x, w] of [[900, 150], [1040, 130], [2090, 130], [2210, 150], [440, 170]]) s.shrub(x, g + 26, w, 62);
  return s;
};

/* ── BITS Hyderabad: the main block ──
   A great sandstone portal, ten piers wide with a broader middle bay, three
   floors of balconies behind it; long ranges either side; a fountain where the
   garden paths cross. */
export const bitsHyderabad = () => {
  const s = new Sheet({ seed: 2008, wash: { dark: '#2B1410', light: '#EBBFAE' } });
  const g = 1060, k = 2.6, cx = 1560, X = px => cx + (px - 340) * k, Y = py => g - (265 - py) * k;
  s.tree(170, g, 380, 340, 'd');
  // Penthouses.
  for (const [a, b, t] of [[-140, -30, 36], [-10, 132, 38], [140, 235, 20], [235, 480, 34], [480, 598, 36], [600, 660, 42]]) s.rect(X(a), Y(t), (b - a) * k, (70 - t) * k, 'b').rect(X(a) - 6, Y(t) - 7, (b - a) * k + 12, 7, 'c');
  s.window(X(212), Y(32), 40, 44, 2); s.path(`M${X(236)} ${Y(34)}Q${X(348)} ${Y(24)} ${X(480)} ${Y(34)}`, 'c').line(X(346), Y(29), X(346), Y(-14), 'b');
  s.rect(X(600), Y(26), 62, 40, 'b');
  // Side ranges: the same piers, set back and closer.
  const range = (a, b) => {
    s.path(`M${X(a)} ${Y(64)}H${X(b)}V${g}H${X(a)}Z`, 'a', 'paper').path(`M${X(a)} ${Y(64)}H${X(b)}V${Y(80)}H${X(a)}Z`, 'b', 'wash');
    const c = Math.round((b - a) / 19), w = (b - a) * k / c;
    s.repeat(c, i => { const x = X(a) + i * w; for (const y of [92, 114, 150, 176, 212, 238]) s.window(x + 17, Y(y), w - 21, 13 * k, 2); s.path(`M${x} ${Y(80)}h13V${g}h-13Z`, 'b', 'wash'); });
    s.rect(X(a), Y(138), (b - a) * k, 11, 'b').rect(X(a), Y(202), (b - a) * k, 11, 'b');
  };
  range(-205, 118); range(562, 680);
  // Portal.
  s.rect(X(117), Y(57), 446 * k, 208 * k, 'a');
  for (const [t, b] of [[82, 130], [144, 205], [219, 265]]) {
    s.hatch(X(140), Y(t), 400 * k, 34, 10);
    for (const x of [148, 186, 226, 402, 443, 481, 521]) { s.rect(X(x), Y(t + 8), 13 * k, (b - t - 8) * k, 'c'); s.line(X(x + 6.5), Y(t + 8), X(x + 6.5), Y(b), 'd'); }
    s.rect(X(302), Y(t), 74 * k, (b - t) * k, 'b').grid(X(302), Y(t), 74 * k, (b - t) * k, 7, 3, 'c').hatch(X(303), Y(t) + 2, 72 * k, (b - t) * k * 0.6, 9);
    if (b < 260) { s.rect(X(138), Y(b), 404 * k, 13 * k, 'b'); s.line(X(138), Y(b - 10), X(542), Y(b - 10), 'b'); for (let x = 141; x < 541; x += 4.4) s.line(X(x), Y(b - 10), X(x), Y(b), 'd'); }
  }
  for (const [a, b] of [[117, 140], [163, 180], [203, 220], [243, 260], [280, 302], [376, 398], [420, 437], [458, 475], [500, 517], [540, 563]]) {
    s.rect(X(a), Y(80), (b - a) * k, 185 * k, 'a', 'wash'); for (let y = 92; y < 262; y += 11) s.line(X(a), Y(y), X(b), Y(y), 'd');
  }
  s.rect(X(117), Y(57), 446 * k, 25 * k, 'a', 'wash').line(X(117), Y(69), X(563), Y(69), 'c'); for (let x = 128; x < 560; x += 18) s.line(X(x), Y(57), X(x), Y(82), 'd');
  s.rect(X(320), Y(208), 32 * k, 9 * k, 'b');
  s.repeat(5, i => s.rect(X(205) - i * 10, g + i * 8, 270 * k + i * 20, 8, 'b')); s.line(0, g, W, g, 'b');
  // Crossed paths, planted strip, fountain.
  s.line(cx - 104, g + 40, cx - 168, 1200, 'b').line(cx - 34, g + 40, cx - 52, 1180, 'c').line(cx + 34, g + 40, cx + 52, 1180, 'c').line(cx + 104, g + 40, cx + 168, 1200, 'b');
  for (let i = 0; i < 6; i++) s.shrub(cx, g + 62 + i * 19, 26 + i * 6, 15 + i * 3);
  s.line(0, 1204, cx - 250, 1204, 'b').line(cx + 250, 1204, W, 1204, 'b').line(0, 1268, cx - 250, 1268, 'b').line(cx + 250, 1268, W, 1268, 'b');
  for (let i = 0; i < 30; i++) { const x = i * 84; if (Math.abs(x - cx) > 290) s.line(x, 1204, x + (x < cx ? -14 : 14), 1268, 'd'); }
  s.path(`M${cx - 250} 1236a250 50 0 1 0 500 0a250 50 0 1 0 -500 0Z`, 'c', 'paper'); for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283; s.line(cx + Math.cos(a) * 140, 1236 + Math.sin(a) * 28, cx + Math.cos(a) * 244, 1236 + Math.sin(a) * 49, 'd'); }
  s.path(`M${cx - 122} 1222v22a122 22 0 0 0 244 0v-22`, 'a', 'paper').path(`M${cx - 122} 1222a122 20 0 1 0 244 0a122 20 0 1 0 -244 0Z`, 'a', 'paper');
  s.rect(cx - 9, 1150, 18, 74, 'b').path(`M${cx - 48} 1172q48 30 96 0q-48 -12 -96 0Z`, 'b', 'paper').path(`M${cx - 28} 1136q28 20 56 0q-28 -8 -56 0Z`, 'b', 'paper').rect(cx - 5, 1112, 10, 24, 'b').circle(cx, 1106, 7, 'b');
  for (const x of [cx - 420, cx - 560, cx - 700, cx + 420, cx + 560, cx + 700, 420, 2380]) { for (let i = 0; i < 11; i++) { const a = Math.PI * (1 + i / 10); s.path(`M${x} 1200Q${x + Math.cos(a) * 22} ${1200 + Math.sin(a) * 46} ${x + Math.cos(a) * 46} ${1204 + Math.sin(a) * 26}`, 'c'); } }
  for (const d of [-560, -440, -330, -230, 230, 330, 440, 560]) { s.poly([[cx + d - 14, g + 46], [cx + d + 14, g + 46], [cx + d + 10, g + 66], [cx + d - 10, g + 66]], 'c'); s.shrub(cx + d, g + 46, 34, 26); }
  lawn(s, g + 40, 0, cx - 200); lawn(s, g + 40, cx + 200); s.tree(330, g + 20, 340, 280, 'c').tree(2330, g + 20, 300, 230, 'c');
  return s;
};

/* ── NIT Trichy: the clock tower ──
   Seen on its corner: on each face a dark ogee holding a pale horseshoe arch,
   a small balcony window in its throat, and a square clock set below. */
export const trichy = () => {
  const s = new Sheet({ seed: 1964, wash: { dark: '#27160F', light: '#E3C6B4' } });
  const g = 1150, cx = 1580;
  s.tree(260, g, 460, 420, 'd').tree(2240, g, 500, 420, 'd').tree(620, g, 380, 340, 'd');
  // Low library range behind.
  s.rect(560, 940, 1840, g - 940, 'c').rect(540, 922, 1860, 18, 'c'); s.repeat(19, i => s.window(590 + i * 96, 976, 58, 92, 3)); s.line(560, 1090, 2400, 1090, 'd');
  const face = (x0, x1, dy) => { // dy: how far the far edge drops, for the turn of the corner
    const w = x1 - x0, m = (x0 + x1) / 2, y = (x, v) => v + (x0 < cx ? (x1 - x) : (x - x0)) / w * dy, P = (u, v) => { const x = m + u * w / 2; return `${x.toFixed(1)} ${y(x, v).toFixed(1)}`; };
    s.poly([[x0, y(x0, 250)], [x1, y(x1, 250)], [x1, g], [x0, g]], 'a');
    // Ogee field.
    s.path(`M${P(-0.82, 590)}V${y(m - 0.82 * w / 2, 420).toFixed(1)}C${P(-0.86, 352)} ${P(-0.52, 330)} ${P(-0.36, 292)}C${P(-0.28, 268)} ${P(-0.3, 240)} ${P(-0.26, 214)}L${P(0.26, 214)}C${P(0.3, 240)} ${P(0.28, 268)} ${P(0.36, 292)}C${P(0.52, 330)} ${P(0.86, 352)} ${P(0.82, 420)}L${P(0.82, 590)}Z`, 'a', 'wash');
    // Horseshoe.
    s.path(`M${P(-0.34, 478)}C${P(-0.4, 456)} ${P(-0.68, 446)} ${P(-0.66, 402)}C${P(-0.64, 350)} ${P(-0.2, 348)} ${P(0, 318)}C${P(0.2, 348)} ${P(0.64, 350)} ${P(0.66, 402)}C${P(0.68, 446)} ${P(0.4, 456)} ${P(0.34, 478)}Z`, 'a', 'paper');
    s.path(`M${P(-0.26, 478)}V${y(m, 432).toFixed(1)}C${P(-0.26, 392)} ${P(0.26, 392)} ${P(0.26, 432)}V${y(m, 478).toFixed(1)}Z`, 'b', 'paper');
    for (const u of [-0.13, 0, 0.13]) s.path(`M${P(u, 478)}L${P(u, 410)}`, 'c'); s.path(`M${P(-0.26, 440)}L${P(0.26, 440)}`, 'c');
    s.path(`M${P(-0.44, 480)}L${P(0.44, 480)}L${P(0.44, 492)}L${P(-0.44, 492)}Z`, 'b', 'paper');
    s.path(`M${P(-0.62, 514)}L${P(0.62, 514)}L${P(0.62, 526)}L${P(-0.62, 526)}Z`, 'b', 'paper');
    // Square clock.
    s.path(`M${P(-0.5, 540)}L${P(0.5, 540)}L${P(0.5, 668)}L${P(-0.5, 668)}Z`, 'a', 'paper').path(`M${P(-0.43, 548)}L${P(0.43, 548)}L${P(0.43, 660)}L${P(-0.43, 660)}Z`, 'c');
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, q = Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a))); s.path(`M${P(Math.sin(a) * 0.3 / q, 604 - Math.cos(a) * 40 / q)}L${P(Math.sin(a) * 0.37 / q, 604 - Math.cos(a) * 49 / q)}`, 'c'); }
    s.path(`M${P(0, 604)}L${P(0.17, 617)}`, 'a').path(`M${P(0, 604)}L${P(0, 566)}`, 'b');
    // Shaft: two recessed strips with slit windows, string courses.
    s.path(`M${P(-0.82, 700)}L${P(0.82, 700)}L${P(0.82, 712)}L${P(-0.82, 712)}Z`, 'b', 'paper');
    s.path(`M${P(-0.56, 734)}L${P(0.56, 734)}L${P(0.56, 1120)}L${P(-0.56, 1120)}Z`, 'b', 'wash');
    for (let j = 0; j < 4; j++) { s.path(`M${P(-0.2, 756 + j * 92)}L${P(0.2, 756 + j * 92)}L${P(0.2, 818 + j * 92)}L${P(-0.2, 818 + j * 92)}Z`, 'b', 'paper').path(`M${P(0, 756 + j * 92)}L${P(0, 818 + j * 92)}M${P(-0.56, 830 + j * 92)}L${P(0.56, 830 + j * 92)}`, 'd'); }
  };
  face(cx + 34, cx + 210, 20); face(cx - 270, cx - 6, 12);
  // Corner piers and the parapet that runs round.
  for (const [x, w, y] of [[cx - 8, 44, 232], [cx - 294, 26, 252], [cx + 204, 22, 262]]) { s.rect(x, y, w, g - y, 'a').line(x + w * 0.62, y + 6, x + w * 0.62, g, 'd').line(x + w * 0.8, y + 6, x + w * 0.8, g, 'd'); s.rect(x - 7, y - 12, w + 14, 12, 'b'); }
  for (const [a, b, y] of [[cx - 268, cx - 198, 252], [cx - 78, cx - 14, 240], [cx + 42, cx + 82, 240], [cx + 164, cx + 204, 252]]) s.rect(a, y - 8, b - a, 10, 'b');
  s.line(cx + 14, 220, cx + 14, 130, 'b').line(cx - 10, 152, cx + 38, 152, 'c').line(cx - 4, 168, cx + 32, 168, 'd');
  s.rect(cx - 320, g - 22, 566, 22, 'a');
  s.line(0, g, W, g, 'b'); lawn(s, g + 14); approach(s, cx - 60, g, 120, 340);
  s.tree(1130, g + 22, 420, 370, 'c').tree(1980, g + 24, 440, 370, 'c').tree(840, g + 26, 300, 260, 'c');
  for (const [x, w] of [[1290, 130], [1390, 90], [1780, 120], [1700, 80], [480, 170], [2280, 190]]) s.shrub(x, g + 22, w, w * 0.5);
  s.palm(420, g + 20, 600, 100, 'c');
  return s;
};

/* ── NIT Warangal: the administrative building ──
   One tall screen wall whose top is scooped in a single rising curve, a curved
   blank panel and a lattice window on its face, and a wide flat porch. */
export const warangal = () => {
  const s = new Sheet({ seed: 1959, wash: { dark: '#101B22', light: '#D3E3EB' } });
  const g = 1140, k = 2.95, cx = 1590, X = px => cx + (px - 1000) * k, Y = py => g - (590 - py) * k;
  s.tree(240, g, 480, 420, 'd').tree(2290, g, 500, 400, 'd');
  // Three-storey ranges.
  const range = (a, b, t) => {
    s.rect(a, t, b - a, g - t, 'b').rect(a - 8, t - 12, b - a + 16, 12, 'b'); const c = Math.floor((b - a) / 88), n = Math.floor((g - t) / 118);
    for (let j = 0; j < n; j++) { const y = t + 28 + j * 118; s.rect(a, y - 12, b - a, 7, 'c'); s.repeat(c, i => s.window(a + 20 + i * 88, y, 58, 62, 3)); }
  };
  range(380, X(895) + 40, 780); range(X(1100) - 40, 2400, 700);
  // The screen wall.
  s.path(`M${X(895)} ${g}V${Y(352)}C${X(960)} ${Y(356)} ${X(1040)} ${Y(352)} ${X(1090)} ${Y(313)}L${X(1100)} ${Y(322)}V${g}Z`, 'a', 'wash');
  s.line(X(1090), Y(314), X(1090), Y(486), 'b').path(`M${X(895)} ${Y(359)}C${X(960)} ${Y(363)} ${X(1040)} ${Y(359)} ${X(1090)} ${Y(321)}`, 'c').line(X(907), Y(360), X(907), Y(486), 'd');
  for (let i = 0; i < 6; i++) s.line(X(1086 - i * 3), Y(326 + i * 2.6), X(1086 - i * 3), Y(484), 'd');
  s.line(X(996), Y(352), X(996), Y(303), 'b').path(`M${X(996)} ${Y(304)}q24 6 46 -4v26q-22 10 -46 4Z`, 'b', 'paper');
  // Curved panel.
  s.path(`M${X(944)} ${Y(388)}Q${X(999)} ${Y(394)} ${X(1054)} ${Y(388)}V${Y(440)}Q${X(999)} ${Y(450)} ${X(944)} ${Y(440)}Z`, 'a', 'paper').path(`M${X(947)} ${Y(392)}Q${X(999)} ${Y(398)} ${X(1051)} ${Y(392)}`, 'c');
  for (let i = 1; i < 14; i++) { const a = i / 14 * Math.PI; s.line(X(999 - 55 * Math.cos(a)), Y(393), X(999 - 55 * Math.cos(a)), Y(441 + 4 * Math.sin(a)), 'd'); }
  // Lattice.
  s.rect(X(948), Y(451), 102 * k, 34 * k, 'a'); s.grid(X(948), Y(451), 102 * k, 34 * k, 13, 4, 'b'); s.hatch(X(949), Y(452), 100 * k, 20 * k, 9);
  // Porch.
  s.rect(X(900), Y(504), 200 * k, 86 * k, 'b').hatch(X(901), Y(505), 198 * k, 30 * k, 10);
  s.rect(X(970), Y(526), 62 * k, 64 * k, 'a').grid(X(970), Y(526), 62 * k, 64 * k, 6, 3, 'c');
  for (const x of [915, 1048]) s.window(X(x), Y(530), 34 * k, 34 * k, 4, 'b');
  for (const x of [882, 926, 1064, 1108]) s.rect(X(x), Y(502), 12 * k, 88 * k, 'a').line(X(x + 8), Y(504), X(x + 8), g - 4, 'd');
  s.rect(X(870), Y(485), 262 * k, 17 * k, 'a').line(X(870), Y(490), X(1132), Y(490), 'c').line(X(870), Y(498), X(1132), Y(498), 'd');
  s.repeat(4, i => s.rect(X(866) - i * 10, g + i * 9, 270 * k + i * 20, 9, 'b'));
  s.line(0, g, W, g, 'b');
  // The paved forecourt.
  for (let j = 0; j < 6; j++) s.line(0, g + 46 + j * j * 7, W, g + 46 + j * j * 7, 'd'); for (let i = -9; i < 10; i++) s.line(cx + i * 110, g + 46, cx + i * 240, 1350, 'd');
  s.tree(1090, g + 20, 520, 400, 'c').tree(2130, g + 22, 420, 320, 'c').tree(560, g + 22, 380, 320, 'c');
  for (const [x, w] of [[760, 150], [900, 170], [1250, 90], [2010, 100], [2280, 170], [360, 150]]) s.shrub(x, g + 26, w, w * 0.48);
  s.feather(180, g + 24, 420, 140, 'c');
  return s;
};
