/* The campuses. Each is an elevation of one real building, proportioned from
   photographs; the comment above each says what makes it that building. */
import { Sheet, W } from './pen.mjs';
import { bombay, delhi, madras, kanpur, kharagpur, guwahati, hyderabad, bhu, indore } from './iits.mjs';
import { goa, bitsHyderabad, trichy, warangal } from './others.mjs';
import { approach, lawn } from './site.mjs';

/* ── IIT Roorkee: the James Thomason Building ──
   A clock in the lantern ON TOP of the dome; a flat (not pedimented) portico of
   columns with a tall plain parapet; long low arcaded wings with colonnaded
   pavilions; steps up a hedge-lined walk. */
const roorkee = () => {
  const s = new Sheet({ seed: 1847, wash: { dark: '#1D1A14', light: '#E9E0CD' } });
  const cx = 1590, g = 1130;
  s.tree(240, g, 420, 330, 'd').tree(520, g, 330, 260, 'd').tree(2290, g, 440, 320, 'd');

  // Wings: arcade below, blind wall and cornice above.
  const wing = (x0, x1) => {
    s.rect(x0, 790, x1 - x0, g - 790, 'b').cornice(x0, 776, x1 - x0, 14, 6).cornice(x0, 838, x1 - x0, 9, 4, 'c');
    const bays = Math.round((x1 - x0) / 74), bw = (x1 - x0) / bays;
    s.repeat(bays, i => {
      const x = x0 + i * bw;
      s.arch(x + 15, 912, bw - 30, g - 912 - 14, 'b').hatch(x + 17, 948, bw - 34, 60, 8);
      s.line(x + 8, 940, x + bw - 8, 940, 'd');
      s.rect(x + bw / 2 - 11, 862, 22, 26, 'c');
    });
    s.line(x0, g - 14, x1, g - 14, 'c');
  };
  wing(330, 1180); wing(2000, 2400);
  // The left pavilion, stepping forward on its own columns.
  const pav = (x, w, cols) => {
    s.rect(x, 740, w, g - 740, 'a').cornice(x, 726, w, 14, 8).cornice(x, 822, w, 12, 7);
    s.hatch(x + 8, 840, w - 16, 118, 10);
    s.repeat(cols, i => column(x + 20 + i * (w - 40) / (cols - 1), 836, g - 14, 11));
    s.rect(x - 8, g - 14, w + 16, 14, 'b');
  };
  const column = (x, top, foot, r) => {
    s.poly([[x - r * 0.84, top + 18], [x + r * 0.84, top + 18], [x + r, foot - 12], [x - r, foot - 12]], 'b');
    s.rect(x - r * 1.35, top, r * 2.7, 9, 'b').rect(x - r * 1.05, top + 9, r * 2.1, 9, 'c');
    s.rect(x - r * 1.35, foot - 12, r * 2.7, 12, 'b');
    s.line(x + r * 0.3, top + 24, x + r * 0.38, foot - 16, 'd').line(x + r * 0.58, top + 24, x + r * 0.68, foot - 16, 'd');
  };
  pav(640, 270, 5);

  // Dome on its stepped base.
  s.rect(cx - 222, 676, 444, 26, 'b').rect(cx - 204, 658, 408, 18, 'b');
  s.path(`M${cx - 194} 658C${cx - 194} 530 ${cx - 110} 458 ${cx - 58} 452H${cx + 58}C${cx + 110} 458 ${cx + 194} 530 ${cx + 194} 658Z`, 'a', 'wash');
  for (const k of [0.32, 0.56, 0.74, 0.88]) {
    s.path(`M${cx + 194 * k} 656C${cx + 194 * k} 540 ${cx + 110 * k} 468 ${cx + 58 * k} 456`, 'd');
    if (k < 0.8) s.path(`M${cx - 194 * k} 656C${cx - 194 * k} 540 ${cx - 110 * k} 468 ${cx - 58 * k} 456`, 'd');
  }
  for (const k of [0.8, 0.84, 0.92, 0.955, 0.98]) s.path(`M${cx + 194 * k} 656C${cx + 194 * k} 540 ${cx + 112 * k} 470 ${cx + 66 * k} 459`, 'd');
  // Lantern: flared foot, drum with the clock, cap and finial.
  s.poly([[cx - 74, 452], [cx - 56, 428], [cx + 56, 428], [cx + 74, 452]], 'b');
  s.rect(cx - 50, 340, 100, 88, 'a').cornice(cx - 50, 328, 100, 12, 14, 'b').cornice(cx - 50, 420, 100, 8, 8, 'c');
  s.line(cx - 42, 342, cx - 42, 418, 'c').line(cx + 42, 342, cx + 42, 418, 'c');
  s.clock(cx, 381, 33);
  s.path(`M${cx - 46} 328C${cx - 44} 292 ${cx - 20} 280 ${cx - 10} 276H${cx + 10}C${cx + 20} 280 ${cx + 44} 292 ${cx + 46} 328Z`, 'a', 'wash');
  s.rect(cx - 7, 262, 14, 14, 'b').circle(cx, 254, 8, 'b').line(cx, 246, cx, 214, 'b');

  // Portico.
  const x0 = cx - 412, pw = 824;
  s.rect(x0, 716, pw, g - 716, 'a').cornice(x0, 702, pw, 14, 10, 'a');
  s.rect(x0 + 26, 728, pw - 52, 44, 'c');
  s.repeat(7, i => s.rect(x0 + 40 + i * 107, 736, 96, 28, 'd'));
  s.cornice(x0, 784, pw, 12, 14, 'a').cornice(x0, 796, pw, 9, 8, 'c').line(x0, 846, x0 + pw, 846, 'b');
  s.hatch(x0 + 4, 860, pw - 8, 58, 9);
  // Behind the columns: pedimented windows and the arched door.
  for (const dx of [-318, -164, 164, 318]) {
    s.rect(cx + dx - 27, 968, 54, 92, 'b').hatch(cx + dx - 25, 970, 50, 88, 8).line(cx + dx, 968, cx + dx, 1060, 'c');
    s.poly([[cx + dx - 42, 958], [cx + dx, 934], [cx + dx + 42, 958]], 'c');
  }
  s.arch(cx - 48, 936, 96, g - 936 - 16, 'a').arch(cx - 36, 948, 72, g - 948 - 16, 'c');
  s.line(cx - 36, 986, cx + 36, 986, 'b');
  for (const a of [-60, -30, 0, 30, 60]) s.line(cx, 986, cx + 34 * Math.sin(a * Math.PI / 180), 986 - 34 * Math.cos(a * Math.PI / 180), 'c');
  s.hatch(cx - 34, 990, 68, 120, 8).line(cx, 988, cx, g - 16, 'c');
  for (const dx of [-392, -238, -82, 82, 238, 392]) column(cx + dx, 848, g - 16, 17);
  s.rect(x0 - 14, g - 16, pw + 28, 16, 'a');

  // Steps, walk and the clipped hedges.
  s.repeat(5, i => s.rect(cx - 128 - i * 8, g + i * 13, 256 + i * 16, 13, 'b'));
  s.rect(cx - 208, g - 24, 40, 92, 'b').rect(cx + 168, g - 24, 40, 92, 'b');
  approach(s, cx, g + 65, 160, 330); lawn(s, g);
  s.line(0, g, x0 - 14, g, 'b').line(x0 + pw + 14, g, W, g, 'b');
  for (const [d, w, h] of [[300, 150, 104], [410, 190, 128], [548, 220, 142]])
    for (const k of [-1, 1]) s.shrub(cx + k * d, g + 24 + (d - 300) * 0.34, w, h * 0.86);
  return s;
};

/* ── BITS Pilani: the Clock Tower ──
   A tapering tower: three slit windows down its face, clock block with its own
   sill, an open arched belfry under an upturned eave; sloping shoulders fall to
   long two-storey wings with banded windows and small corner domes. */
const pilani = () => {
  const s = new Sheet({ seed: 1964, wash: { dark: '#1F1813', light: '#EDDFCB' } });
  const cx = 1610, g = 1150;
  s.tree(210, g, 300, 300, 'd').tree(1010, 960, 250, 260, 'd').tree(1130, 960, 210, 200, 'd').tree(2250, 960, 270, 270, 'd');

  const wing = (x0, x1, top) => {
    s.rect(x0, top, x1 - x0, g - top, 'b').cornice(x0, top - 9, x1 - x0, 9, 6).line(x0, top + 20, x1, top + 20, 'd');
    const span = 150, count = Math.floor((x1 - x0 - 20) / span), pad = (x1 - x0 - count * span) / 2;
    for (const y of [top + 38, top + 128]) {
      if (y + 48 > g) continue;
      s.cornice(x0, y - 10, x1 - x0, 6, 3, 'c');
      s.repeat(count, i => {
        const x = x0 + pad + i * span + 12;
        s.rect(x, y, span - 24, 46, 'b').hatch(x + 2, y + 2, span - 28, 15, 7);
        s.repeat(3, j => s.line(x + (j + 1) * (span - 24) / 4, y, x + (j + 1) * (span - 24) / 4, y + 46, 'c'));
        s.line(x, y + 17, x + span - 24, y + 17, 'd');
      });
      s.line(x0, y + 54, x1, y + 54, 'd');
    }
  };
  const chhatri = (x, y) => {
    s.rect(x - 34, y - 12, 68, 12, 'b');
    s.repeat(3, i => s.rect(x - 28 + i * 24, y - 56, 7, 44, 'c'));
    s.rect(x - 40, y - 63, 80, 7, 'b');
    s.path(`M${x - 30} ${y - 63}C${x - 30} ${y - 98} ${x - 8} ${y - 106} ${x} ${y - 112}C${x + 8} ${y - 106} ${x + 30} ${y - 98} ${x + 30} ${y - 63}Z`, 'b', 'wash');
    s.line(x, y - 112, x, y - 130, 'c');
  };
  wing(330, 1330, 960); wing(1890, 2400, 960);
  chhatri(420, 951); chhatri(2330, 951);
  wing(1190, 1420, 930); wing(1800, 2030, 930);

  // Shoulders: a low gable the tower rises out of.
  s.poly([[cx - 372, 948], [cx - 372, 918], [cx - 252, 900], [cx - 110, 846], [cx + 110, 846], [cx + 252, 900], [cx + 372, 918], [cx + 372, 948]], 'a');
  s.open([[cx - 366, 930], [cx - 250, 912], [cx - 110, 859]], 'd').open([[cx + 366, 930], [cx + 250, 912], [cx + 110, 859]], 'd');
  s.rect(cx - 262, 948, 524, g - 948, 'a').cornice(cx - 262, 938, 524, 10, 10);
  for (const k of [-1, 1]) {
    const x = cx + k * 152;
    s.rect(x - 24, 880, 48, 150, 'b');
    s.repeat(8, i => s.rect(x - 15, 890 + i * 17, 30, 9, 'c'));
    s.rect(cx + k * 214 - 28, 972, 56, 52, 'b').hatch(cx + k * 214 - 26, 974, 52, 20, 7).line(cx + k * 214, 972, cx + k * 214, 1024, 'c');
  }

  // The tower. Its sides lean in; every horizontal follows the taper.
  const half = y => 86 + (y - 470) * 0.052;
  s.poly([[cx - half(470), 470], [cx + half(470), 470], [cx + half(960), 960], [cx - half(960), 960]], 'a', 'wash');
  // Shade down the right face, so it stands up off the page.
  for (let i = 0; i < 5; i++) s.line(cx + half(480) - 8 - i * 7, 480, cx + half(950) - 8 - i * 7, 950, 'd');
  for (const dx of [-27, 0, 27]) {
    s.repeat(4, j => { const y = 530 + j * 78; s.rect(cx + dx - 7, y, 14, 66, 'b', 'paper').hatch(cx + dx - 6, y + 1, 12, 64, 6); });
  }
  s.open([[cx - 42, 850], [cx - 42, 520], [cx + 42, 520], [cx + 42, 850]], 'c');
  s.rect(cx - 56, 850, 112, 11, 'b').poly([[cx - 46, 861], [cx + 46, 861], [cx + 36, 874], [cx - 36, 874]], 'c');
  s.rect(cx - 40, 892, 80, 42, 'b'); s.repeat(4, i => s.line(cx - 24 + i * 16, 892, cx - 24 + i * 16, 934, 'c'));

  // Clock block.
  s.cornice(cx - 84, 462, 168, 12, 10, 'a');
  s.rect(cx - 84, 344, 168, 118, 'a', 'wash').cornice(cx - 84, 334, 168, 10, 7, 'a');
  for (let i = 0; i < 4; i++) s.line(cx + 76 - i * 6, 348, cx + 76 - i * 6, 458, 'd');
  s.clock(cx, 403, 45);
  // Belfry.
  s.rect(cx - 52, 318, 104, 16, 'b').rect(cx - 42, 236, 84, 82, 'a');
  s.arch(cx - 21, 248, 42, 70, 'b').hatch(cx - 19, 268, 38, 48, 7);
  s.line(cx - 32, 240, cx - 32, 316, 'c').line(cx + 32, 240, cx + 32, 316, 'c');
  s.path(`M${cx - 68} 246Q${cx - 50} 236 ${cx - 46} 222H${cx + 46}Q${cx + 50} 236 ${cx + 68} 246Q${cx} 230 ${cx - 68} 246Z`, 'a', 'paper');
  s.path(`M${cx - 44} 222C${cx - 44} 180 ${cx - 16} 168 ${cx} 158C${cx + 16} 168 ${cx + 44} 180 ${cx + 44} 222Z`, 'a', 'wash');
  s.path(`M${cx + 14} 220C${cx + 16} 192 ${cx + 6} 176 ${cx} 160M${cx - 14} 220C${cx - 16} 192 ${cx - 6} 176 ${cx} 160`, 'd');
  s.circle(cx, 152, 5, 'b').line(cx, 147, cx, 112, 'b');

  // Porch.
  s.rect(cx - 132, 1046, 264, 14, 'a').rect(cx - 112, 1060, 224, g - 1060, 'b').hatch(cx - 110, 1062, 220, 34, 8);
  s.repeat(4, i => s.rect(cx - 112 + i * 70, 1060, 14, g - 1060, 'b'));
  s.line(0, g, W, g, 'b');
  approach(s, cx, g, 112, 300); lawn(s, g);
  for (const [d, w, h] of [[190, 96, 62], [300, 130, 74], [450, 110, 52], [640, 170, 70]])
    for (const k of [-1, 1]) s.shrub(cx + k * d, g + 14 + d * 0.05, w, h);
  s.tree(730, g + 26, 330, 270, 'c').tree(2230, g + 30, 350, 270, 'c');
  return s;
};

export const DRAWINGS = {
  'iit-bombay': bombay, 'iit-delhi': delhi, 'iit-madras': madras, 'iit-kanpur': kanpur,
  'iit-kharagpur': kharagpur, 'iit-roorkee': roorkee, 'iit-guwahati': guwahati,
  'iit-hyderabad': hyderabad, 'iit-bhu': bhu, 'iit-indore': indore,
  'bits-pilani': pilani, 'bits-goa': goa, 'bits-hyderabad': bitsHyderabad,
  'nit-trichy': trichy, 'nit-warangal': warangal,
};
