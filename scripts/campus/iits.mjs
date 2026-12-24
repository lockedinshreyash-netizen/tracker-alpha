import { Sheet, W } from './pen.mjs';
import { approach, lawn, ridge, along } from './site.mjs';

/* ── IIT Bombay: the Main Building ──
   Drawn from the forecourt, not square on, because the sweep is the building:
   a roof of shallow concrete vaults stepping away, tall fins, the egg-crate
   sunshades, a stone end wall and the terracotta porch. */
export const bombay = () => {
  const s = new Sheet({ seed: 1958, wash: { dark: '#2A1711', light: '#E9C9B8' } });
  const g = 1150, X = px => 300 + (px - 245) * 1.24, Y = py => g - (735 - py) * 1.24;
  const pt = (x, y) => [X(x), Y(y)], quad = (pts, w, f) => s.poly(pts.map(p => pt(...p)), w, f);
  const ln = (a, b, c, d, w) => s.line(X(a), Y(b), X(c), Y(d), w);
  s.tree(X(1770), g, 560, 420, 'd').palm(X(1705), g, 690, 96, 'c').tree(X(1880), g, 470, 330, 'd');

  // The older block at the far left, louvred.
  quad([[60, 285], [180, 330], [180, 735], [60, 735]], 'c');
  for (const y of [360, 440, 520, 600, 675]) ln(60, y - 28, 180, y, 'd');
  quad([[180, 345], [245, 335], [245, 735], [180, 735]], 'c');
  for (const x of [196, 212, 228]) for (let j = 0; j < 22; j++) if (j % 6 !== 5) ln(x - 5, 366 + j * 14, x + 6, 365 + j * 14, 'd');

  const T = along([[330, 268], [400, 246], [490, 233], [580, 222], [680, 212], [785, 207], [888, 205], [1060, 212]]);
  const B = along([[330, 648], [400, 655], [885, 667], [1060, 662], [1260, 640], [1640, 652]]);
  const at = (x, v) => T(x) + (B(x) - T(x)) * v;
  const strip = (x0, x1, v0, v1, w, f) => quad([[x0, at(x0, v0)], [x1, at(x1, v0)], [x1, at(x1, v1)], [x0, at(x0, v1)]], w, f);
  // The wall, then its bands of windows.
  quad([[330, T(330)], [490, T(490)], [680, T(680)], [888, T(888)], [888, 735], [330, 735]], 'a');
  const pier = [330, 400, 487, 580, 680, 785, 888];
  const fins = (x0, x1, count, top, foot) => {
    for (let k = 1; k <= count; k++) {
      const x = x0 + 8 + (x1 - x0 - 8) * k / (count + 1);
      quad([[x - 3.4, top(x)], [x + 3.4, top(x)], [x + 3.4, foot(x)], [x - 3.4, foot(x)]], 'c');
    }
  };
  const bands = (x0, x1) => {
    for (const [a, b] of [[0.2, 0.3], [0.5, 0.59], [0.8, 0.9]]) {
      strip(x0, x1, a - 0.05, a - 0.03, 'd'); strip(x0, x1, a - 0.02, a, 'c');
      strip(x0, x1, a, b, 'c');
      const y0 = Math.max(at(x0, a), at(x1, a));
      s.hatch(X(x0) + 2, Y(y0), (x1 - x0) * 1.24 - 4, (at(x1, b) - at(x1, a)) * 1.24 * 0.75, 7);
    }
  };
  for (let i = 0; i < 6; i++) {
    const [x0, x1] = [pier[i], pier[i + 1]];
    bands(x0, x1); fins(x0, x1, i < 2 ? 2 : 3, x => at(x, 0.03), x => at(x, 0.98));
    // Open ground floor in shade.
    quad([[x0, B(x0) + 2], [x1, B(x1) + 2], [x1, 728], [x0, 728]], 'c');
    s.hatch(X(x0) + 8, Y(B(x1)) + 6, (x1 - x0) * 1.24 - 12, 44, 8);
  }
  strip(330, 888, 0.985, 1.01, 'b');
  for (const x of pier.slice(1)) quad([[x - 7, T(x) - 15], [x + 7, T(x) - 15], [x + 7, 735], [x - 7, 735]], 'a');
  // Stone end wall.
  quad([[245, 217], [322, 197], [330, 204], [330, 735], [245, 735]], 'a');
  ln(318, 199, 318, 735, 'c'); s.stone(X(249), Y(232), 82, (735 - 232) * 1.24, 21, 40);
  for (const y of [300, 412, 520, 655]) ln(245, y, 318, y - 6, 'c');

  // The tall part, under the vaults.
  const top = along([[888, 128], [1060, 146], [1260, 180], [1400, 206], [1520, 232], [1645, 268]]);
  const slab = (x0, x1, w = 'a') => quad([[x0, top(x0)], [x1, top(x1)], [x1, B(x1)], [x0, B(x0)]], w);
  slab(880, 1060); quad([[872, 92], [893, 108], [893, 206], [872, 206]], 'b');
  bands(893, 1056);
  quad([[898, 178], [1054, 188], [1054, 217], [898, 209]], 'c'); s.hatch(X(900), Y(190), 190, 24, 7);
  for (const y of [146, 156, 252]) ln(898, y, 1054, y + 9, 'd');
  fins(893, 1056, 4, x => top(x) + 4, x => at(x, 0.98));
  // Egg-crate: uprights, and shelves that step up and down from bay to bay.
  const crate = (x0, x1, cols, rows) => {
    slab(x0, x1);
    const cw = (x1 - x0) / cols;
    for (let c = 0; c < cols; c++) {
      const a = x0 + c * cw, b = a + cw;
      for (let j = 0; j < rows; j++) {
        const y = (x, v) => top(x) + 14 + (B(x) - top(x) - 14) * v, v = (j + (c % 2 ? 0.52 : 0.08)) / rows;
        if (v > 0.97) continue;
        quad([[a, y(a, v)], [b, y(b, v)], [b, y(b, v) + 5], [a, y(a, v) + 5]], 'b');
        s.hatch(X(a + cw * 0.3), Y(y(a, v) + 7), cw * 0.62 * 1.24, 17, 6);
        ln(a + cw * 0.3, y(a, v) + 6, a + cw * 0.3, y(a, v) + 24, 'd');
      }
      if (c) quad([[a - 2.6, top(a) + 6], [a + 2.6, top(a) + 6], [a + 2.6, B(a)], [a - 2.6, B(a)]], 'b');
    }
  };
  crate(1520, 1645, 5, 11); crate(1405, 1520, 4, 11); crate(1066, 1258, 5, 11);
  // The stair bay: close-set blades between two glass flanks.
  slab(1262, 1402); ln(1262, 206, 1402, 226, 'b');
  for (let k = 0; k < 9; k++) { const x = 1276 + k * 14; quad([[x, 208 + k * 1.6], [x + 6, 209 + k * 1.6], [x + 6, 636], [x, 636]], 'b'); }
  for (let j = 1; j < 9; j++) ln(1262, 206 + j * 48, 1274, 208 + j * 48, 'd');
  for (const x of [1060, 1260, 1404, 1520]) quad([[x - 6, top(x) - 22], [x + 6, top(x) - 22], [x + 6, B(x)], [x - 6, B(x)]], 'a');
  // The vaults: a thick lip, and the curved underside in shade.
  const V = [[872, 90], [1066, 107], [1268, 145], [1405, 184], [1522, 217], [1625, 256], [1700, 292]], peak = [73, 93, 129, 168, 206, 249];
  for (let i = V.length - 2; i >= 0; i--) {
    const [a, b] = [V[i], V[i + 1]], mx = (a[0] + b[0]) / 2, c = 2 * peak[i] - (a[1] + b[1]) / 2, t = 13;
    const p = (x, y) => pt(x, y).map(v => v.toFixed(1)).join(' ');
    s.path(`M${p(a[0], a[1] + t)}Q${p(mx, c + t)} ${p(b[0], b[1] + t)}L${p(b[0] - 6, top(b[0]) + 2)}Q${p(mx, (top(a[0]) + top(b[0])) / 2 - 34)} ${p(a[0] + 8, top(a[0]) + 2)}Z`, 'b', 'paper');
    for (const k of [0.3, 0.55, 0.78]) s.path(`M${p(a[0] + 8, a[1] + t + (top(a[0]) - a[1] - t) * k)}Q${p(mx, c + t + k * 34)} ${p(b[0] - 6, b[1] + t + (top(b[0]) - b[1] - t) * k)}`, 'd');
    s.path(`M${p(...a)}Q${p(mx, c)} ${p(...b)}L${p(b[0], b[1] + t)}Q${p(mx, c + t)} ${p(a[0], a[1] + t)}Z`, 'a', 'wash');
  }
  ln(1396, 172, 1396, 98, 'c');

  // Ground floor glazing, the porch.
  quad([[893, 668], [1130, 664], [1130, 735], [893, 735]], 'b'); s.grid(X(935), Y(672), 236, 78, 12, 4, 'c');
  quad([[1130, 660], [1410, 648], [1410, 735], [1130, 735]], 'b');
  quad([[1146, 680], [1276, 680], [1276, 735], [1146, 735]], 'a'); s.hatch(X(1148), Y(682), 158, 64, 8); s.grid(X(1146), Y(680), 161, 68, 5, 1, 'c');
  quad([[1040, 636], [1056, 636], [1056, 735], [1040, 735]], 'b'); quad([[1284, 640], [1306, 640], [1294, 735], [1276, 735]], 'b');
  for (const x of [1366, 1386, 1402]) quad([[x, 640], [x + 9, 640], [x + 9, 735], [x, 735]], 'c');
  quad([[1012, 638], [1428, 638], [1396, 654], [1050, 654]], 'b');
  quad([[1016, 611], [1422, 611], [1430, 638], [1010, 638]], 'a', 'wash'); ln(1013, 625, 1426, 625, 'd');
  quad([[1172, 656], [1262, 656], [1262, 671], [1172, 671]], 'c');

  s.line(0, g, W, g, 'b'); lawn(s, g + 30);
  s.tree(X(1590), g + 10, 520, 430, 'c').tree(X(905), g + 12, 210, 170, 'c').tree(110, g + 10, 600, 380, 'c');
  for (const [x, w, h] of [[340, 150, 44], [470, 210, 52], [640, 190, 50], [800, 150, 46], [1010, 220, 50], [1240, 240, 46], [1450, 230, 54], [1640, 260, 58], [1800, 200, 54]]) s.shrub(X(x), g + 30, w, h);
  for (const x of [672, 1832]) {
    s.rect(X(x) - 3, Y(472), 6, g + 40 - Y(472), 'b');
    s.path(`M${X(x) - 25} ${Y(458)}a25 17 0 0 1 50 0Z`, 'b', 'paper').path(`M${X(x) - 25} ${Y(458)}l17 22h16l17 -22Z`, 'b', 'paper');
  }
  s.line(0, 1238, W, 1238, 'c').line(0, 1246, W, 1246, 'd');
  return s;
};

/* ── IIT Delhi: the Main Building ──
   A long slab of close vertical fins, with a stepped roofline of plant rooms
   and pergolas, riding over a low podium of rough buff stone cut by one
   ribbon window. */
export const delhi = () => {
  const s = new Sheet({ seed: 1961, wash: { dark: '#1E1A12', light: '#EADFC6' } });
  const g = 1150;
  s.tree(230, g, 420, 360, 'd');
  // Roofline.
  for (const [x, y, w] of [[1010, 356, 210], [1290, 322, 250], [1620, 356, 170], [1860, 336, 230]]) {
    s.rect(x, y, w, 420 - y, 'b'); s.repeat(Math.round(w / 32), i => s.poly([[x + i * 32 + 4, y + 14], [x + i * 32 + 24, y + 14], [x + i * 32 + 24, y + 44], [x + i * 32 + 4, y + 30]], 'c'));
    s.rect(x - 14, y - 9, w + 28, 9, 'b');
  }
  s.line(1412, 313, 1412, 220, 'c').line(1400, 250, 1424, 250, 'd').line(1404, 236, 1420, 236, 'd');
  // The slab: blank end bay, then the fins.
  s.rect(820, 420, 1400, 420, 'a').rect(806, 406, 1428, 16, 'a');
  s.line(1010, 422, 1010, 840, 'b');
  for (let r = 0; r < 5; r++) for (const x of [858, 924]) s.window(x, 452 + r * 76, 44, 40, 2);
  for (let r = 0; r < 6; r++) { s.line(1010, 432 + r * 68, 2220, 432 + r * 68, 'd'); s.hatch(1012, 440 + r * 68, 1204, 30, 13); }
  s.repeat(41, i => s.rect(1016 + i * 29.6, 424, 10, 416, 'b'));
  // Podium.
  s.rect(420, 800, 1980, g - 800, 'a').rect(408, 788, 1992, 14, 'a');
  s.stone(424, 806, 1960, 56, 28, 78);
  s.rect(420, 866, 1980, 46, 'b'); s.repeat(50, i => { s.rect(426 + i * 39.6, 870, 32, 38, 'c'); if (i % 3) s.hatch(427 + i * 39.6, 871, 30, 24, 7); });
  s.path('M420 916H2400V1056H420Z', 'c', 'wash'); s.stone(424, 918, 1960, 138, 27, 82);
  // Ground floor: glass between slender posts, and the way in.
  s.rect(420, 1056, 1980, 10, 'a'); s.hatch(424, 1068, 1960, 30, 9);
  s.repeat(25, i => s.rect(436 + i * 80, 1066, 9, g - 1066, 'c'));
  s.rect(1430, 1040, 380, 16, 'a').rect(1452, 1056, 336, g - 1056, 'b').hatch(1454, 1058, 332, 32, 8).grid(1452, 1056, 336, g - 1056, 8, 1, 'c');
  // The dart of a canopy over the podium roof.
  s.poly([[560, 742], [1000, 690], [780, 770]], 'a', 'wash').line(560, 742, 860, 748, 'd').line(780, 770, 780, 790, 'b').line(900, 730, 900, 790, 'c');
  s.line(0, g, W, g, 'b'); approach(s, 1620, g, 150, 380); lawn(s, g);
  s.feather(690, g + 14, 330, 110).tree(1120, g + 16, 300, 230, 'c').tree(1980, g + 20, 380, 330, 'c').tree(2250, g + 24, 340, 300, 'c');
  for (const x of [470, 860, 960, 1270, 1360, 1880, 2120]) s.shrub(x, g + 20, 150, 52);
  return s;
};

/* ── IIT Madras: Gajendra Circle ──
   Two caparisoned elephants, back to back, under a scalloped lotus bowl on a
   fluted drum, in a ring of water and hedge, with date palms behind. */
export const madras = () => {
  const s = new Sheet({ seed: 1959, wash: { dark: '#12211B', light: '#CFE3D8' } });
  const cx = 1500, g = 1120, k = 2.36, X = px => cx + (px - 322) * k, Y = py => g - (355 - py) * k;
  const xy = (x, y) => `${X(x).toFixed(1)} ${Y(y).toFixed(1)}`;
  s.tree(640, g, 520, 460, 'd').tree(980, g, 560, 420, 'd').tree(1340, g, 520, 380, 'd').tree(1760, g, 540, 400, 'd').tree(2130, g, 500, 440, 'd').tree(330, g, 430, 340, 'd');
  s.feather(860, g, 690, 240, 'b', 0.09).feather(2130, g, 730, 250, 'b', 0.09).feather(430, g, 560, 200, 'c', 0.08);
  // Drum on its dark stepped base.
  s.path(`M${xy(228, 358)}L${xy(232, 342)}L${xy(250, 338)}L${xy(250, 328)}H${X(398)}L${xy(398, 338)}L${xy(414, 342)}L${xy(418, 358)}Z`, 'a', 'paper');
  s.line(X(232), Y(343), X(414), Y(343), 'b').hatch(X(236), Y(344), 178 * k, 13 * k, 8);
  s.rect(X(252), Y(240), 146 * k, 88 * k, 'a');
  for (let i = 1; i < 22; i++) { const a = i / 22 * Math.PI; s.line(X(325 - 73 * Math.cos(a)), Y(242), X(325 - 73 * Math.cos(a)), Y(327), i % 2 ? 'c' : 'd'); }
  s.rect(X(293), Y(250), 55 * k, 72 * k, 'b').rect(X(299), Y(255), 43 * k, 64 * k, 'c').hatch(X(300), Y(256), 41 * k, 62 * k, 9);
  s.rect(X(246), Y(230), 158 * k, 10 * k, 'b');
  // Bowl, its scalloped lip, the bud.
  s.path(`M${xy(152, 166)}C${xy(170, 200)} ${xy(236, 218)} ${xy(248, 230)}H${X(402)}C${xy(414, 218)} ${xy(474, 200)} ${xy(492, 166)}Z`, 'a', 'paper');
  for (const u of [-0.8, -0.55, -0.28, 0, 0.28, 0.55, 0.8]) s.path(`M${xy(322 + u * 160, 178)}Q${xy(322 + u * 128, 204)} ${xy(324 + u * 74, 229)}`, 'd');
  let lip = `M${xy(148, 166)}C${xy(160, 146)} ${xy(240, 138)} ${xy(322, 138)}S${xy(484, 146)} ${xy(496, 166)}`;
  for (let i = 0; i < 14; i++) { const a = 496 - i * 24.86, b = a - 24.86, y = x => 176 - 14 * ((x - 322) / 174) ** 2 + 2; lip += `Q${xy((a + b) / 2, y((a + b) / 2) + 11)} ${xy(b, i === 13 ? 166 : y(b))}`; }
  s.path(lip + 'Z', 'a', 'wash').path(`M${xy(156, 163)}C${xy(190, 152)} ${xy(250, 147)} ${xy(322, 147)}S${xy(454, 152)} ${xy(488, 163)}`, 'c');
  s.path(`M${xy(289, 138)}V${Y(127)}C${xy(296, 121)} ${xy(348, 121)} ${xy(361, 127)}V${Y(138)}Z`, 'b', 'paper').line(X(289), Y(128), X(361), Y(128), 'c');
  s.path(`M${xy(316, 122)}C${xy(312, 112)} ${xy(320, 108)} ${xy(325, 102)}C${xy(330, 108)} ${xy(338, 112)} ${xy(334, 122)}Z`, 'b', 'wash');
  // An elephant, facing right; mirrored for its partner.
  for (const m of [1, -1]) {
    const e = (x, y) => xy(m > 0 ? x : 644 - x, y);
    s.path(`M${e(462, 202)}C${e(474, 184)} ${e(500, 181)} ${e(526, 183)}C${e(552, 184)} ${e(570, 192)} ${e(580, 188)}C${e(592, 179)} ${e(608, 180)} ${e(616, 190)}C${e(626, 203)} ${e(625, 222)} ${e(628, 240)}C${e(631, 268)} ${e(633, 300)} ${e(631, 326)}C${e(631, 342)} ${e(638, 346)} ${e(642, 342)}L${e(645, 350)}C${e(636, 359)} ${e(620, 354)} ${e(618, 336)}C${e(616, 308)} ${e(617, 286)} ${e(610, 266)}C${e(604, 262)} ${e(596, 260)} ${e(590, 256)}C${e(588, 272)} ${e(578, 286)} ${e(574, 296)}L${e(571, 355)}H${X(m > 0 ? 543 : 101)}L${e(543, 296)}C${e(524, 300)} ${e(506, 298)} ${e(494, 292)}L${e(488, 355)}H${X(m > 0 ? 460 : 184)}L${e(462, 300)}C${e(446, 272)} ${e(444, 226)} ${e(462, 202)}Z`, 'a', 'paper');
    s.path(`M${e(580, 190)}C${e(566, 200)} ${e(566, 226)} ${e(580, 240)}C${e(590, 234)} ${e(596, 214)} ${e(592, 198)}`, 'b').path(`M${e(576, 200)}C${e(572, 212)} ${e(575, 224)} ${e(581, 230)}`, 'd');
    s.path(`M${e(606, 252)}C${e(620, 264)} ${e(634, 276)} ${e(650, 278)}C${e(636, 284)} ${e(616, 276)} ${e(604, 262)}Z`, 'b', 'paper');
    s.circle(X(m > 0 ? 607 : 37), Y(210), 4, 'b');
    for (let i = 0; i < 9; i++) s.path(`M${e(619 + i * 0.3, 262 + i * 8)}Q${e(625, 264 + i * 8)} ${e(630 + i * 0.1, 260 + i * 8)}`, 'd');
    s.path(`M${e(490, 183)}C${e(510, 180)} ${e(536, 181)} ${e(553, 186)}L${e(556, 262)}C${e(536, 266)} ${e(508, 266)} ${e(488, 262)}Z`, 'a', 'wash');
    s.path(`M${e(489, 250)}C${e(508, 254)} ${e(536, 254)} ${e(556, 250)}M${e(489, 254)}C${e(508, 258)} ${e(536, 258)} ${e(556, 254)}`, 'c');
    for (const u of [502, 515, 528, 541]) s.path(`M${e(u, 184)}Q${e(u + 1, 220)} ${e(u, 251)}`, 'd');
    s.path(`M${e(458, 212)}C${e(446, 240)} ${e(450, 268)} ${e(446, 292)}`, 'b');
    for (const [a, b] of [[543, 571], [460, 488]]) for (let q = 0; q < 3; q++) s.path(`M${e(a + 4 + q * 8, 352)}q${m * 9} -14 ${m * 18} 0`, 'd');
    for (let i = 0; i < 9; i++) s.path(`M${e(455 + i * 1.5, 226 + i * 13)}q${m * 16} 6 ${m * 34} 0`, 'd');
    s.line(X(m > 0 ? 498 : 146), Y(272), X(m > 0 ? 494 : 150), Y(292), 'd');
  }
  // Water, kerb and the clipped ring of hedge.
  s.path(`M${xy(-30, 352)}C${xy(60, 344)} ${xy(580, 344)} ${xy(674, 352)}`, 'c');
  s.path(`M${xy(-60, 360)}C${xy(60, 374)} ${xy(580, 374)} ${xy(704, 360)}`, 'b');
  for (let i = 0; i < 40; i++) { const x = -20 + s.r() * 680, y = 357 + s.r() * 8, l = 6 + s.r() * 14; s.line(X(x), Y(y), X(x + l), Y(y), 'd'); }
  for (let i = 0; i < 17; i++) { const u = (i - 8) / 8; s.shrub(cx + u * 1010, 1212 - Math.abs(u) ** 2 * 34, 172, 62); }
  s.path('M420 1206C900 1262 2200 1262 2400 1218', 'b'); lawn(s, 1240);
  return s;
};

/* ── IIT Kanpur: the P. K. Kelkar Library ──
   Brick boxes hung high between tall paired concrete columns, scoops along the
   roof, all standing over a long reflecting pool. */
export const kanpur = () => {
  const s = new Sheet({ seed: 1960, wash: { dark: '#29150F', light: '#E8C5B4' } });
  const g = 1080, x0 = 560, n = 11, b = 150, x1 = x0 + n * b;
  s.tree(250, g, 520, 420, 'd').tree(2320, g, 480, 380, 'd').tree(470, g, 380, 280, 'd');
  // Stair towers and the light scoops.
  s.rect(1240, 268, 300, 160, 'b').rect(1290, 228, 130, 40, 'b').rect(1224, 260, 332, 10, 'b').line(1420, 300, 1420, 428, 'c').window(1310, 296, 60, 46, 3);
  s.repeat(n - 1, i => { const x = x0 + 40 + i * b; s.path(`M${x} 430V372C${x + 4} 344 ${x + 60} 338 ${x + 104} 392V430Z`, 'b', 'paper').path(`M${x + 12} 430V382C${x + 20} 362 ${x + 56} 358 ${x + 86} 400`, 'd'); });
  s.rect(x0 - 16, 426, x1 - x0 + 32, 16, 'a');
  // The body in shade, floors, then the hung boxes.
  s.rect(x0, 442, x1 - x0, g - 442, 'a');
  s.rect(x0, 858, x1 - x0, 20, 'a').hatch(x0 + 2, 880, x1 - x0 - 4, 96, 11);
  s.repeat(n, i => {
    const x = x0 + i * b;
    s.path(`M${x + 24} 690H${x + b - 24}V858H${x + 24}Z`, 'c', 'paper');
    s.rect(x + 28, 694, 34, 160, 'c', 'wash').rect(x + b - 62, 694, 34, 160, 'c', 'wash');
    s.window(x + 66, 700, 18, 150, 1);
    s.grid(x + 66, 700, 18, 150, 1, 4, 'd');
    s.poly([[x + 12, 456], [x + b - 12, 456], [x + b - 12, 622], [x + b - 30, 668], [x + 30, 668], [x + 12, 622]], 'a', 'wash');
    s.line(x + 12, 622, x + b - 12, 622, 'c').line(x + b / 2, 456, x + b / 2, 668, 'd');
    for (let y = 470; y < 662; y += 13) s.line(x + 15 + (y > 622 ? (y - 622) * 0.4 : 0), y, x + b - 15 - (y > 622 ? (y - 622) * 0.4 : 0), y, 'd');
    s.rect(x + 34, 900, b - 68, g - 900, 'd');
  });
  s.repeat(n + 1, i => { const x = x0 + i * b; s.rect(x - 12, 500, 9, g - 500, 'b').rect(x + 3, 500, 9, g - 500, 'b').rect(x - 18, 672, 36, 12, 'b').line(x - 3, 540, x + 3, 540, 'd'); });
  s.rect(x0 - 20, g, x1 - x0 + 40, 14, 'a');
  // The pool, holding the columns upside down.
  s.line(0, g + 14, W, g + 14, 'b').line(180, 1272, 2400, 1272, 'b').line(180, 1284, 2400, 1284, 'c');
  s.line(180, 1272, 330, g + 14, 'b');
  s.repeat(n + 1, i => { const x = x0 + i * b; for (let y = g + 26; y < 1262; y += 13) { const j = (s.r() - 0.5) * 9; s.line(x - 13 + j, y, x + 12 + j, y, 'c'); } });
  for (let i = 0; i < 120; i++) { const x = 320 + s.r() * 2060, y = g + 24 + s.r() * 166; s.line(x, y, x + 16 + s.r() * 40, y, 'd'); }
  // Fountain.
  for (const [dx, h] of [[-70, 120], [-36, 190], [0, 236], [36, 190], [70, 120]]) for (const m of [-1, 1]) s.path(`M${900 + dx * 0.3} 1200Q${900 + dx + m * 8} ${1200 - h * 1.7} ${900 + dx * 1.9 + m * 14} 1196`, 'c');
  for (let i = 0; i < 40; i++) { const a = (s.r() - 0.5) * 230, h = s.r() * 190 * (1 - Math.abs(a) / 150); s.line(900 + a, 1194 - h, 900 + a * 1.03, 1202 - h, 'd'); }
  s.path('M770 1200a130 14 0 1 0 260 0a130 14 0 1 0 -260 0', 'c');
  lawn(s, 1276); for (const x of [250, 420, 2290]) s.shrub(x, g + 30, 150, 60);
  return s;
};

/* ── IIT Kharagpur: the Main Building ──
   The plain white tower to the left of a square frame; seven tall piers set in
   that frame; a low porch in front; two-storey wings. */
export const kharagpur = () => {
  const s = new Sheet({ seed: 1951, wash: { dark: '#1F1710', light: '#E6D3BC' } });
  const g = 1130, x0 = 1130, fw = 880, top = 646, fh = g - top;
  s.tree(230, g, 520, 420, 'd').tree(640, g, 440, 340, 'd').tree(2290, g, 460, 360, 'd');
  const wing = (a, b) => {
    s.rect(a, 880, b - a, g - 880, 'b').rect(a - 6, 868, b - a + 12, 12, 'b');
    const c = Math.floor((b - a) / 74);
    for (const y of [908, 1018]) s.repeat(c, i => s.window(a + 18 + i * (b - a - 20) / c, y, 44, 66, 2)).line(a, y + 80, b, y + 80, 'd');
  };
  wing(300, 1130); wing(2010, 2400);
  // Tower and the stepped stair block beside it.
  s.rect(1262, 196, 132, 460, 'a').rect(1262, 196, 132, 42, 'b').hatch(1264, 198, 128, 38, 6).line(1262, 252, 1394, 252, 'c');
  for (let i = 0; i < 5; i++) s.line(1386 - i * 7, 256, 1386 - i * 7, 644, 'd');
  s.line(1328, 196, 1328, 120, 'c').line(1318, 150, 1338, 150, 'd');
  s.rect(1130, 442, 132, 206, 'a').rect(1122, 432, 140, 12, 'b');
  s.repeat(5, i => s.rect(1140, 462 + i * 38, 96, 17, 'c').hatch(1141, 463 + i * 38, 94, 15, 6));
  // The frame.
  s.rect(x0, top, fw, fh, 'a').rect(x0 + 14, top + 14, fw - 28, fh - 14, 'c', null).rect(x0 - 6, top - 9, fw + 12, 9, 'a');
  for (const x of [x0 + 56, x0 + fw - 100]) s.repeat(3, i => s.window(x, top + 66 + i * 118, 44, 74, 2, 'b').rect(x - 6, top + 140 + i * 118, 56, 6, 'c'));
  const rx = x0 + 168, rw = 544, ry = top + 60, rh = 270;
  s.rect(rx, ry, rw, rh, 'a').hatch(rx + 2, ry + 2, rw - 4, 44, 9);
  s.repeat(8, i => { for (let j = 0; j < 3; j++) s.window(rx + 16 + i * 68, ry + 34 + j * 78, 36, 52, 2); });
  s.repeat(7, i => { const x = rx + 60 + i * 68; s.rect(x - 9, ry, 18, rh, 'a').line(x + 4, ry + 4, x + 4, ry + rh - 4, 'd'); });
  s.rect(rx - 10, ry + rh, rw + 20, 14, 'b');
  s.repeat(9, i => s.shrub(rx + 40 + i * 58, ry + rh, 42, 20));
  // Porch.
  const px = x0 + 84, pw = 676, py = g - 146;
  s.path(`M${px} ${py}h${pw}v146h${-pw}Z`, 'a', 'wash').rect(px - 12, py - 10, pw + 24, 26, 'a').line(px, py + 32, px + pw, py + 32, 'c');
  s.repeat(4, i => s.rect(px + 86 + i * 130, py + 48, 108, 98, 'b').hatch(px + 88 + i * 130, py + 50, 104, 94, 8));
  s.rect(x0 + 20, g - 10, fw - 40, 10, 'b');
  // Bust on its plinth, and the oval lawn before the steps.
  const cx = px + pw / 2;
  s.shrub(cx - 74, g + 22, 100, 40).shrub(cx + 74, g + 22, 100, 40);
  s.rect(cx - 24, g - 62, 48, 80, 'a').rect(cx - 30, g - 68, 60, 8, 'b').path(`M${cx - 23} ${g - 68}c0 -20 12 -22 15 -28c-10 -10 -8 -32 8 -32s18 22 8 32c3 6 15 8 15 28Z`, 'a', 'paper');
  s.line(0, g, W, g, 'b').path(`M${cx - 760} 1230C${cx - 560} 1172 ${cx + 560} 1172 ${cx + 760} 1230S${cx - 560} 1300 ${cx - 760} 1230Z`, 'b', null).path(`M${cx - 730} 1230C${cx - 540} 1180 ${cx + 540} 1180 ${cx + 730} 1230S${cx - 540} 1290 ${cx - 730} 1230Z`, 'd', null);
  lawn(s, g + 40); s.tree(960, g + 14, 380, 290, 'c').tree(2170, g + 16, 330, 260, 'c');
  for (const x of [420, 560, 1060, 2060]) s.shrub(x, g + 14, 130, 54);
  return s;
};

/* ── IIT Guwahati: the Administrative Building ──
   A long white terraced front with a low-pitched gable over the middle, wooded
   hills close behind, and a round garden dotted with clipped balls. */
export const guwahati = () => {
  const s = new Sheet({ seed: 1994, wash: { dark: '#122016', light: '#D5E3D2' } });
  const g = 1060, cx = 1540;
  ridge(s, [[0, 610], [170, 500], [360, 392], [540, 352], [720, 420], [900, 540], [1080, 600], [1300, 560], [1560, 498], [1800, 470], [2050, 520], [2250, 590], [2400, 570]], g, 'b', 'wash');
  for (let i = 0; i < 210; i++) { const x = 20 + s.r() * 2360, y = 380 + s.r() * 380, r = 10 + s.r() * 12; const t = along([[0, 610], [360, 392], [540, 352], [720, 420], [900, 540], [1080, 600], [1560, 498], [1800, 470], [2250, 590], [2400, 570]])(x); if (y > t + 26) s.path(`M${x.toFixed(0)} ${y.toFixed(0)}a${r.toFixed(0)} ${r.toFixed(0)} 0 0 1 ${(r * 1.9).toFixed(0)} 0`, 'd'); }
  const storey = (a, b, y, h, step = 56) => {
    s.rect(a, y, b - a, h, 'b').rect(a - 8, y - 9, b - a + 16, 9, 'b');
    const c = Math.floor((b - a - 16) / step), pad = (b - a - c * step) / 2;
    s.rect(a + pad - 6, y + h * 0.28, c * step + 12, h * 0.46, 'c').hatch(a + pad - 4, y + h * 0.29, c * step + 8, h * 0.22, 7);
    s.repeat(c + 1, i => s.rect(a + pad + i * step - 5, y + 2, 10, h - 2, 'c'));
  };
  storey(720, 1230, 720, 84); storey(1850, 2360, 720, 84);
  for (const [a, b] of [[700, 1250], [1830, 2380]]) s.poly([[a, 712], [a + 26, 686], [b - 26, 686], [b, 712]], 'a', 'wash');
  storey(520, 2400, 804, 90); storey(400, 2400, 894, 96);
  s.rect(400, 990, 2000, g - 990, 'b'); s.repeat(44, i => s.line(420 + i * 45, 996, 420 + i * 45, g, 'd'));
  // Middle: twin blocks, the open frame, the gable.
  s.rect(cx - 256, 700, 512, g - 700, 'a');
  for (const m of [-1, 1]) { s.rect(cx + m * 178 - 62, 700, 124, g - 700, 'a'); for (let j = 0; j < 3; j++) s.window(cx + m * 178 - 36, 724 + j * 88, 72, 48, 4, 'b'); }
  s.poly([[cx - 286, 706], [cx - 90, 634], [cx + 90, 634], [cx + 286, 706], [cx + 286, 690], [cx + 92, 616], [cx - 92, 616], [cx - 286, 690]], 'a', 'wash');
  s.rect(cx - 92, 640, 184, 54, 'b').grid(cx - 92, 640, 184, 54, 5, 1, 'c').hatch(cx - 90, 642, 180, 22, 7);
  s.rect(cx - 116, 716, 232, 190, 'b').grid(cx - 116, 716, 232, 190, 6, 5, 'c').hatch(cx - 114, 718, 228, 40, 9);
  s.rect(cx - 150, 920, 300, 16, 'a'); s.repeat(4, i => s.rect(cx - 138 + i * 86, 936, 16, g - 936, 'b')); s.hatch(cx - 118, 938, 236, 60, 9);
  s.repeat(5, i => s.rect(cx - 170 - i * 12, g + i * 9, 340 + i * 24, 9, 'b'));
  s.line(0, g, W, g, 'b');
  // The round garden.
  for (const [rx, ry, w] of [[560, 86, 'a'], [534, 80, 'c'], [760, 118, 'd']]) s.path(`M${cx - rx} 1212a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`, w, null);
  s.line(cx - 70, g + 46, cx - 84, 1126, 'c').line(cx + 70, g + 46, cx + 84, 1126, 'c');
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2 + 0.12, y = 1212 + Math.sin(a) * 112, d = 34 + (y - 1090) * 0.12; s.circle(cx + Math.cos(a) * 690, y - d / 2, d / 2, 'c').path(`M${cx + Math.cos(a) * 690 - 8} ${y - d / 2}q8 -8 16 0`, 'd'); }
  s.shrub(cx, 1200, 90, 40).shrub(cx - 120, 1206, 60, 26).shrub(cx + 120, 1206, 60, 26);
  // Two tall araucarias by the door.
  for (const [x, h] of [[cx - 330, 330], [cx + 330, 420]]) { s.line(x, g + 14, x, g - h, 'b'); for (let i = 0; i < 15; i++) { const y = g - h + 14 + i * h / 17, w = 9 + i * 4.4; s.path(`M${x - w} ${y + 12}Q${x} ${y - 5} ${x + w} ${y + 12}`, 'c').path(`M${x - w * 0.6} ${y + 16}Q${x} ${y + 4} ${x + w * 0.6} ${y + 16}`, 'd'); } }
  s.tree(560, g + 20, 330, 270, 'c').tree(820, g + 16, 270, 210, 'c').tree(2250, g + 20, 340, 280, 'c'); lawn(s, g + 40);
  return s;
};

/* ── IIT Hyderabad: the Knowledge Resource Centre ──
   Pointed concrete arches along the ground, a continuous band of glass above
   them, and a deep ribbed roof thrown out over everything. */
export const hyderabad = () => {
  const s = new Sheet({ seed: 2008, wash: { dark: '#0F1C20', light: '#CFE0E4' } });
  const g = 1130, x0 = 640, x1 = 2300;
  // Academic blocks on the horizon.
  for (const [x, y, w, r, c] of [[60, 720, 300, 6, 7], [330, 780, 230, 5, 5], [2140, 610, 260, 7, 6]]) {
    s.rect(x, y, w, g - y, 'c').rect(x - 10, y - 10, w + 20, 10, 'c').grid(x, y, w, g - y, c, r, 'd');
    s.repeat(c, i => { for (let j = 0; j < r; j++) if ((i + j) % 2) s.hatch(x + i * w / c + 3, y + j * (g - y) / r + 4, w / c - 6, (g - y) / r * 0.5, 8); });
  }
  // Wall and arches.
  s.rect(x0, 770, x1 - x0, g - 770, 'a');
  s.grid(x0, 770, x1 - x0, g - 770, 26, 5, 'd');
  const n = 7, bw = (x1 - x0) / n;
  s.repeat(n, i => {
    const a = x0 + i * bw + 26, w = bw - 52, c = a + w / 2, t = 822;
    const arch = (k, y) => `M${a + k} ${g}C${a + k + 6} ${g - 190} ${c - 52 + k * 0.3} ${y + 8} ${c} ${y}C${c + 52 - k * 0.3} ${y + 8} ${a + w - k - 6} ${g - 190} ${a + w - k} ${g}Z`;
    s.path(arch(0, t), 'a', 'paper').path(arch(15, t + 20), 'b', 'wash');
    const inside = x => { const u = Math.abs(x - c) / (w / 2 - 15); return t + 24 + (g - t - 24) * u ** 2.3; };
    for (const u of [-0.66, -0.33, 0, 0.33, 0.66]) s.line(c + u * w / 2, inside(c + u * w / 2), c + u * w / 2, g, 'c');
    for (const y of [930, 1010, 1070]) { const h = (w / 2 - 15) * ((y - t - 24) / (g - t - 24)) ** (1 / 2.3); s.line(c - h, y, c + h, y, 'c'); }
    for (let q = 0; q < 6; q++) s.line(c - 34 + q * 10, 900 + Math.abs(q - 2.5) * 10, c - 54 + q * 10, 930 + Math.abs(q - 2.5) * 10, 'd');
  });
  // Glass, leaning out.
  s.poly([[x0 - 26, 548], [x1 + 26, 548], [x1, 770], [x0, 770]], 'a', 'wash');
  for (let i = 1; i < 42; i++) { const u = i / 42; s.line(x0 - 26 + (x1 - x0 + 52) * u, 548, x0 + (x1 - x0) * u, 770, i % 3 ? 'd' : 'c'); }
  for (let j = 1; j < 5; j++) s.line(x0 - 26 + j * 5, 548 + j * 44, x1 + 26 - j * 5, 548 + j * 44, 'c');
  for (let i = 0; i < 9; i++) { const x = x0 + 60 + i * 190; s.line(x, 740, x + 110, 590, 'd').line(x + 22, 740, x + 132, 590, 'd'); }
  // Roof.
  s.poly([[x0 - 130, 500], [x1 + 130, 500], [x1 + 26, 548], [x0 - 26, 548]], 'a');
  s.repeat(47, i => { const u = i / 46; s.poly([[x0 - 116 + (x1 - x0 + 232) * u - 5, 504], [x0 - 116 + (x1 - x0 + 232) * u + 5, 504], [x0 - 20 + (x1 - x0 + 40) * u + 4, 540], [x0 - 20 + (x1 - x0 + 40) * u - 4, 540]], 'c'); });
  s.rect(x0 - 140, 470, x1 - x0 + 280, 32, 'a').line(x0 - 140, 480, x1 + 140, 480, 'c');
  s.repeat(76, i => s.poly([[x0 - 134 + i * 25.4, 470], [x0 - 128 + i * 25.4, 452], [x0 - 112 + i * 25.4, 452], [x0 - 116 + i * 25.4, 470]], 'c'));
  s.line(0, g, W, g, 'b'); s.repeat(3, i => s.line(0, g + 12 + i * 10, W, g + 12 + i * 10, i ? 'd' : 'b'));
  for (let i = 0; i < 9; i++) s.line(1470 + (i - 4) * 260, g + 34, 1470 + (i - 4) * 620, 1350, 'd');
  for (let j = 0; j < 5; j++) s.line(0, g + 54 + j * j * 11, W, g + 54 + j * j * 11, 'd');
  s.tree(440, g + 24, 330, 270, 'c').tree(980, g + 34, 230, 180, 'c').tree(2060, g + 36, 260, 210, 'c').tree(2330, g + 20, 360, 260, 'c');
  for (const x of [160, 290, 580]) s.shrub(x, g + 22, 140, 56);
  return s;
};

/* ── IIT (BHU): the clock tower building ──
   Banaras revival: stacked bracketed eaves, a clock under a curved pyramid
   roof, corner towers with kiosks, two floors of arcaded verandah, and royal
   palms standing taller than the roofs. */
export const bhu = () => {
  const s = new Sheet({ seed: 1919, wash: { dark: '#2A1512', light: '#EACBBB' } });
  const g = 1140, cx = 1560;
  const eave = (x, y, w, over = 14) => { // sloped chhajja on brackets
    s.poly([[x - over, y + 12], [x + 4, y], [x + w - 4, y], [x + w + over, y + 12]], 'b', 'wash');
    for (let q = x + 6; q < x + w - 4; q += 17) s.path(`M${q} ${y + 13}q2 9 8 11`, 'd');
  };
  s.tree(200, g, 420, 380, 'd').tree(2330, g, 420, 360, 'd');
  const wing = (a, b) => {
    s.rect(a, 806, b - a, g - 806, 'a').rect(a, 772, b - a, 26, 'b');
    s.repeat(Math.floor((b - a) / 20), i => s.path(`M${a + 4 + i * 20} 796v-13a6 6 0 0 1 12 0v13`, 'd'));
    eave(a, 798, b - a, 6); eave(a, 962, b - a, 6);
    const c = Math.round((b - a) / 86), w = (b - a) / c;
    s.repeat(c, i => {
      const x = a + i * w;
      s.arch(x + 13, 836, w - 26, 108, 'b').hatch(x + 15, 862, w - 30, 46, 8);
      for (let q = x + 18; q < x + w - 16; q += 9) s.line(q, 920, q, 944, 'd'); s.line(x + 13, 919, x + w - 13, 919, 'c');
      s.arch(x + 13, 998, w - 26, g - 998 - 12, 'b').hatch(x + 15, 1024, w - 30, 70, 8);
      s.line(x + 5, 830, x + 5, 944, 'd').line(x + 5, 994, x + 5, g - 12, 'd');
    });
    s.rect(a, 944, b - a, 8, 'c').rect(a, g - 12, b - a, 12, 'b');
  };
  wing(240, 2400);
  const kiosk = (x, y, k) => {
    s.rect(x - 46 * k, y - 10 * k, 92 * k, 10 * k, 'b');
    s.repeat(4, i => s.rect(x - 38 * k + i * 23 * k, y - 56 * k, 7 * k, 46 * k, 'c')); s.repeat(3, i => s.path(`M${x - 31 * k + i * 23 * k} ${y - 42 * k}a${8 * k} ${9 * k} 0 0 1 ${16 * k} 0`, 'd'));
    eave(x - 44 * k, y - 68 * k, 88 * k, 12 * k);
    s.path(`M${x - 34 * k} ${y - 68 * k}C${x - 34 * k} ${y - 100 * k} ${x - 8 * k} ${y - 108 * k} ${x} ${y - 122 * k}C${x + 8 * k} ${y - 108 * k} ${x + 34 * k} ${y - 100 * k} ${x + 34 * k} ${y - 68 * k}Z`, 'b', 'wash').line(x, y - 122 * k, x, y - 140 * k, 'b');
  };
  kiosk(cx - 260, 772, 0.8); kiosk(cx + 260, 772, 0.8); kiosk(620, 772, 0.8);
  // Corner towers.
  for (const x of [cx - 480, cx + 480]) {
    s.rect(x - 82, 640, 164, g - 640, 'a');
    for (const d of [-54, 54]) s.line(x + d, 660, x + d, g - 12, 'd');
    eave(x - 82, 700, 164); eave(x - 82, 840, 164); eave(x - 82, 962, 164);
    for (const [y, h] of [[738, 82], [874, 74], [1000, 118]]) for (const d of [-32, 32]) s.arch(x + d - 19, y, 38, h, 'b').hatch(x + d - 17, y + 20, 34, h - 24, 7);
    s.rect(x - 92, 628, 184, 12, 'b'); s.repeat(4, i => s.rect(x - 72 + i * 42, 566, 12, 62, 'b')); s.repeat(3, i => s.path(`M${x - 60 + i * 42} 592a15 16 0 0 1 30 0`, 'c'));
    eave(x - 80, 550, 160, 20);
    s.path(`M${x - 66} 550C${x - 56} 500 ${x - 16} 488 ${x} 458C${x + 16} 488 ${x + 56} 500 ${x + 66} 550Z`, 'a', 'wash').line(x, 458, x, 430, 'b').circle(x, 452, 5, 'b');
    for (const d of [-28, 28]) s.path(`M${x + d} 548C${x + d * 0.9} 512 ${x + d * 0.3} 494 ${x} 464`, 'd');
  }
  // Clock tower.
  s.rect(cx - 138, 596, 276, g - 596, 'a');
  for (const d of [-100, 100]) s.line(cx + d, 612, cx + d, g - 12, 'c');
  eave(cx - 138, 770, 276, 20); eave(cx - 138, 926, 276, 20);
  s.repeat(3, i => s.arch(cx - 84 + i * 62, 640, 44, 112, 'b').hatch(cx - 82 + i * 62, 664, 40, 84, 7));
  s.repeat(3, i => s.arch(cx - 84 + i * 62, 806, 44, 104, 'b').hatch(cx - 82 + i * 62, 830, 40, 76, 7));
  s.rect(cx - 158, 580, 316, 16, 'a'); for (let q = cx - 150; q < cx + 150; q += 13) s.line(q, 548, q, 580, 'd'); s.rect(cx - 158, 542, 316, 8, 'b');
  s.rect(cx - 112, 402, 224, 146, 'a').rect(cx - 92, 418, 184, 120, 'c');
  s.clock(cx, 478, 48); eave(cx - 112, 384, 224, 30);
  s.path(`M${cx - 96} 384C${cx - 86} 330 ${cx - 34} 318 ${cx} 262C${cx + 34} 318 ${cx + 86} 330 ${cx + 96} 384Z`, 'a', 'wash');
  for (const d of [-60, -28, 28, 60]) s.path(`M${cx + d} 382C${cx + d * 0.9} 338 ${cx + d * 0.35} 318 ${cx} 270`, 'd');
  s.circle(cx, 252, 9, 'b').circle(cx, 236, 6, 'b').line(cx, 230, cx, 190, 'b');
  // Porch.
  s.rect(cx - 176, 984, 352, g - 984, 'a').rect(cx - 188, 966, 376, 10, 'b'); eave(cx - 176, 974, 352, 18);
  s.arch(cx - 52, 1010, 104, g - 1022, 'a').hatch(cx - 50, 1052, 100, 72, 8);
  for (const d of [-122, 122]) s.arch(cx + d - 32, 1026, 64, g - 1038, 'b').hatch(cx + d - 30, 1056, 60, 66, 8);
  s.repeat(4, i => s.rect(cx - 190 - i * 9, g + i * 9, 380 + i * 18, 9, 'b'));
  s.line(0, g, W, g, 'b'); approach(s, cx, g + 36, 170, 380); lawn(s, g + 10);
  for (const [x, h, r] of [[430, 540, 130], [800, 470, 116], [cx - 330, 720, 150], [cx + 300, 760, 150], [2180, 560, 132], [2330, 480, 120]]) s.feather(x, g + 18, h, r, 'b', 0.075);
  for (const x of [330, 560, 700, 930, 1130, 1320, 1800, 1960, 2100, 2260]) s.shrub(x, g + 16, 104, 62);
  return s;
};

/* ── IIT Indore: the Learning Resource Centre ──
   A drum of blue glass against a wing whose roof climbs in one straight line,
   with a long flat canopy and mushroom-clipped trees. */
export const indore = () => {
  const s = new Sheet({ seed: 2009, wash: { dark: '#0F1A26', light: '#CBDBEA' } });
  const g = 1130, cx = 1270, R = 330, top = 520;
  ridge(s, [[0, 860], [300, 800], [650, 830], [1000, 790], [1700, 820], [2100, 770], [2400, 800]], g, 'd', null);
  // The climbing wing.
  s.poly([[1480, 700], [2010, 470], [2130, 470], [2130, g], [1480, g]], 'a').line(1480, 722, 2010, 492, 'c').line(2010, 470, 2010, g, 'b');
  for (let j = 0; j < 4; j++) {
    const y = 720 + j * 98, a = Math.max(1590, 1480 + (700 - y + 60) * 2.3);
    s.rect(a, y, 1990 - a, 44, 'b', 'wash').grid(a, y, 1990 - a, 44, 9, 1, 'c').line(1590, y + 62, 2010, y + 62, 'd');
  }
  s.repeat(6, j => s.window(2040, 520 + j * 92, 62, 46, 2, 'b')); s.stone(2014, 474, 112, g - 480, 46, 120);
  // Drum.
  s.path(`M${cx - R} ${top}V${g}H${cx + R}V${top}Z`, 'a', 'wash');
  for (let i = 1; i < 26; i++) { const a = i / 26 * Math.PI; s.line(cx - R * Math.cos(a), top + 14 * Math.sin(a), cx - R * Math.cos(a), g, i % 2 ? 'd' : 'c'); }
  for (let j = 1; j < 9; j++) { const y = top + j * (g - top) / 9; s.path(`M${cx - R} ${y}Q${cx} ${y + 32 - j * 3} ${cx + R} ${y}`, j % 3 ? 'd' : 'b'); }
  for (const u of [-0.72, -0.62, -0.2]) s.line(cx + u * R, top + 40, cx + u * R - 34, g - 90, 'd');
  s.path(`M${cx - R - 16} ${top - 46}Q${cx} ${top - 84} ${cx + R + 16} ${top - 46}V${top}Q${cx} ${top + 40} ${cx - R - 16} ${top}Z`, 'a', 'paper').path(`M${cx - R - 16} ${top - 34}Q${cx} ${top + 4} ${cx + R + 16} ${top - 34}`, 'c');
  for (let i = 1; i < 20; i++) { const a = i / 20 * Math.PI, x = cx - (R + 16) * Math.cos(a); s.line(x, top - 32 + 18 * Math.sin(a), x, top + 19 * Math.sin(a), 'd'); }
  // Low link on the left, long canopy on the right.
  s.rect(500, 900, 440, g - 900, 'b').rect(486, 886, 454, 14, 'b'); s.repeat(7, i => s.window(524 + i * 58, 940, 38, 120, 1));
  s.rect(1660, 904, 740, 24, 'a').line(1660, 914, 2400, 914, 'd').rect(1720, 928, 640, g - 928, 'c', null);
  s.repeat(6, i => s.rect(1716 + i * 124, 928, 17, g - 928, 'a')); s.hatch(1734, 930, 640, 54, 9); s.grid(1734, 984, 640, g - 984, 15, 2, 'd');
  s.line(0, g, W, g, 'b');
  // Garden.
  s.path(`M0 1290C500 1200 900 1216 1300 1240S2100 1270 2400 1196`, 'b').path('M0 1306C500 1216 900 1232 1300 1256S2100 1286 2400 1212', 'c'); lawn(s, g + 10);
  s.topiary(1010, g + 34, 330, 210).topiary(1590, g + 30, 230, 150).topiary(780, g + 24, 210, 130).topiary(2210, g + 40, 270, 170).topiary(520, g + 30, 250, 160);
  s.feather(340, g + 20, 400, 140).tree(140, g + 20, 380, 300, 'c');
  for (const [x, w] of [[890, 90], [1130, 110], [1240, 80], [1390, 120], [1490, 80], [1740, 100], [1900, 130], [2060, 90]]) s.shrub(x, g + 44, w, w * 0.5);
  for (const x of [660, 1820]) s.rect(x - 3, 850, 6, g + 40 - 850, 'b').rect(x - 24, 838, 48, 12, 'b');
  return s;
};
