/* ── Notes on glass ──
   Notes has no card under it, so a campus drawing runs straight through the
   words. NOTES_GLASS is the look students get; the rest are the ones it was
   picked from. Each look is one answer: how much of the screen becomes glass, how
   clear it is, how soft, how much its rim bends. All of them are one set of
   numbers read by GlassRoom.tsx, so the design board (`?notesglass=debug`)
   can tune any of them live. */

export type GlassShape = 'tablet' | 'sheet' | 'feather' | 'screen';

export interface GlassLook {
  /** tablet: a slab the page scrolls inside. sheet: glass as long as the page.
   *  feather: a column whose sides fade out. screen: everything. */
  shape: GlassShape;
  /** Widest the glass gets, px. 0 = all the room there is. */
  width: number;
  /** Air around a tablet, px. */
  gap: number;
  radius: number;
  /** How solid the glass is, 0–1. */
  tint: number;
  blur: number;
  /** How far the rim bends the drawing, px. 0 = plain frosted glass. */
  bend: number;
  /** Width of the curved rim, px. */
  rim: number;
  /** Rainbow at the rim's corners, 0–1. */
  chroma: number;
  /** A clear glass frame around a denser screen, px. 0 = one slab. */
  frame: number;
  /** Quiets the wallpaper outside the glass, 0–1. */
  dim: number;
  /** A halo of the page's colour round the letters: only clear glass needs it. */
  halo: boolean;
}

export interface NamedLook { id: string; name: string; line: string; look: GlassLook }

const base: GlassLook = {
  shape: 'tablet', width: 1060, gap: 14, radius: 30, tint: 0.64, blur: 6,
  bend: 22, rim: 22, chroma: 0.5, frame: 0, dim: 0, halo: false,
};

export const LOOKS: NamedLook[] = [
  { id: 'slate', name: 'Slate', line: 'A floating glass tablet. Balanced tint and blur.', look: base },
  { id: 'framed', name: 'Framed tablet', line: 'A clear, bending glass frame around a denser screen.', look: { ...base, width: 1100, radius: 38, tint: 0.8, blur: 10, bend: 30, rim: 26, chroma: 0.9, frame: 16 } },
  { id: 'clear', name: 'Clear', line: 'The most see-through. The drawing stays, softly.', look: { ...base, tint: 0.48, blur: 3, bend: 32, rim: 30, chroma: 0.8, halo: true } },
  { id: 'dense', name: 'Dense', line: 'Nearly solid. Easiest to read, least campus.', look: { ...base, tint: 0.9, blur: 20, bend: 18, rim: 18, chroma: 0.3 } },
  { id: 'slim', name: 'Slim', line: 'A narrow tablet, so more campus shows beside it.', look: { ...base, width: 820, gap: 20, radius: 34, tint: 0.66, blur: 5 } },
  { id: 'pane', name: 'Full pane', line: 'All the space beside the rail, like a second window.', look: { ...base, width: 0, gap: 8, radius: 22, tint: 0.68, blur: 8, bend: 18, rim: 16, chroma: 0.4 } },
  { id: 'screen', name: 'Whole screen', line: 'No edges. The whole campus steps back behind one pane.', look: { ...base, shape: 'screen', width: 0, gap: 0, radius: 0, tint: 0.7, blur: 4, bend: 0, chroma: 0 } },
  { id: 'sheet', name: 'Long sheet', line: 'Frosted paper that scrolls and grows with the page.', look: { ...base, shape: 'sheet', width: 880, radius: 28, tint: 0.74, blur: 10, bend: 0, chroma: 0 } },
  { id: 'feather', name: 'Soft column', line: 'Frost behind the words that fades out at the sides.', look: { ...base, shape: 'feather', width: 1120, gap: 0, radius: 0, tint: 0.78, blur: 14, bend: 0, chroma: 0 } },
];

export const lookById = (id: string | null | undefined): GlassLook | null => LOOKS.find(l => l.id === id)?.look ?? null;

/** The real one, whenever a campus or an earned wallpaper is behind Notes. */
export const NOTES_GLASS_ID = 'screen';
export const NOTES_GLASS = lookById(NOTES_GLASS_ID)!;

const SHAPES: GlassShape[] = ['tablet', 'sheet', 'feather', 'screen'];
/** A look from a URL: a preset's id, or the board's tuned numbers. */
export const parseLook = (raw: string | null): GlassLook | null => {
  if (!raw) return null;
  const preset = lookById(raw);
  if (preset) return preset;
  try {
    const v = JSON.parse(raw) as Partial<GlassLook>;
    const out = { ...base } as unknown as Record<string, unknown>;
    (Object.keys(base) as (keyof GlassLook)[]).forEach(k => {
      if (typeof v[k] === typeof base[k] && (typeof v[k] !== 'number' || Number.isFinite(v[k]))) out[k] = v[k];
    });
    if (!SHAPES.includes(out.shape as GlassShape)) out.shape = 'tablet';
    return out as unknown as GlassLook;
  } catch { return null; }
};

/* DEV only: `?notesglass=<id or numbers>` puts another look behind Notes in the
   real app for this tab, `?notesglass=off` goes back to the real one. Kept in sessionStorage
   (index.tsx writes it) because the app cleans its own URL. */
export const devLook = (): GlassLook | null => {
  if (!import.meta.env.DEV) return null;
  try { return parseLook(sessionStorage.getItem('dev_notesglass')); } catch { return null; }
};
