/* ── The chosen campus ──
   A dated decision riding AppState, like notes/pref.ts and for its reason:
   every merge path keeps whichever choice was made last, so "back to the
   default" on one device is not undone by an older pick on another.
   Kept import-free: App loads it in the main bundle. */

export interface CampusPref { id: string | null; at: number }

/** An id this build does not know is kept, not erased: a newer device may. */
export const normalizeCampus = (raw: unknown): CampusPref | undefined => {
  const p = raw as Partial<CampusPref> | null | undefined;
  if (!p || typeof p !== 'object' || typeof p.at !== 'number' || !Number.isFinite(p.at)) return undefined;
  if (p.id === null) return { id: null, at: p.at };
  return typeof p.id === 'string' && /^[a-z0-9-]{1,40}$/.test(p.id) ? { id: p.id, at: p.at } : undefined;
};

export const mergeCampus = (a: unknown, b: unknown): CampusPref | undefined => {
  const [x, y] = [normalizeCampus(a), normalizeCampus(b)];
  if (!x || !y) return x ?? y;
  return y.at > x.at ? y : x;
};
