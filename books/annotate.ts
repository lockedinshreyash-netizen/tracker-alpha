/* ── Drawing on the page: the model ──
   Pure and tested (npm run test:books). A student's own ink on a book's
   pages: a pen, highlighters in several colours, and text boxes. Kept on
   this device only, one row per book in `alpha-books-<owner>` (books/files.ts
   `annotations`), like the whiteboard.

   Everything is in PAGE UNITS: the page is 1000 wide and as tall as its
   shape makes it (an A4 page is 1000 × 1414). Both axes use the same unit,
   so a circle drawn on the page stays a circle whatever the zoom, and the
   pen's hold-to-snap (books/quickshape.ts) judges a shape on the page as it
   judges one on the board. Screen px = units × (page width in px / 1000).

   Ink is stored exactly as the whiteboard stores a stroke (books/board.ts
   `Stroke`: kind, colour, width, flat [x, y, p, …] points), so the board's
   drawing code paints it and its eraser test hits it. The pen is the
   board's `pen`; the highlighter is the board's `marker` (see-through,
   multiplied into the page). */

import { hits, type Stroke } from './board';

export const PAGE_W = 1000;

export type AnnotTool = 'pen' | 'highlighter' | 'text' | 'eraser';

export interface InkAnnot {
  id: string;
  page: number;
  type: 'ink';
  kind: 'pen' | 'marker';
  /** '#rrggbb', or 'ink': the page's own ink (dark on a light page, light on a dark one). */
  color: string;
  /** Width in page units. */
  w: number;
  pts: number[];
}

export interface TextAnnot {
  id: string;
  page: number;
  type: 'text';
  /** Top-left corner and width, page units. */
  x: number;
  y: number;
  w: number;
  /** Height as last laid out, page units: what the eraser tests against. */
  h: number;
  text: string;
  color: string;
  /** Font size, page units. */
  size: number;
}

export type Annot = InkAnnot | TextAnnot;

export interface AnnotDoc { bookId: string; items: Annot[]; updatedAt: number }

/* ── The tools' choices ── */

/** The pen and text colours: the page's ink first, then the board's inks. No #E10600, Alpha's action red. */
export const PEN_COLORS = ['ink', '#e5484d', '#1c7ed6', '#2f9e44', '#7048e8', '#f08c00'] as const;
/** Highlighters: the reader's four highlight colours, then orange and violet. */
export const HL_COLORS = ['#F5C400', '#3FB45A', '#3D8EEB', '#E8578A', '#FF922B', '#9775FA'] as const;

/** Three sizes per tool, in page units (the eraser's is its radius in screen px). */
export const ANNOT_SIZES: Record<AnnotTool, [number, number, number]> = {
  pen: [1.8, 3, 5.5],
  highlighter: [10, 16, 26],
  text: [14, 18, 26],
  eraser: [8, 16, 28],
};

/** A new text box's width, page units (about a third of the page). */
export const TEXT_W = 320;

export const MAX_ANNOTS = 8000;
const MAX_PTS = 20_000;
const MAX_TEXT = 2000;
const HEX = /^#[0-9a-f]{6}$/i;

/* ── Units ── */

/** Page units per screen px for a page drawn `widthPx` wide. */
export const unitsPerPx = (widthPx: number): number => PAGE_W / Math.max(1, widthPx);

/** A point on the page box (client px relative to its top-left) in page units, kept on the page. */
export const toUnits = (x: number, y: number, widthPx: number, heightPx: number): [number, number] => {
  const k = unitsPerPx(widthPx);
  return [Math.min(PAGE_W, Math.max(0, x * k)), Math.min(heightPx * k, Math.max(0, y * k))];
};

/* ── The eraser ── */

/** The ink as the board's stroke, for its drawing and hit tests. */
export const asStroke = (a: InkAnnot): Stroke => ({ id: a.id, kind: a.kind, color: a.color, w: a.w, pts: a.pts });

const inText = (a: TextAnnot, x: number, y: number, r: number): boolean =>
  x >= a.x - r && x <= a.x + a.w + r && y >= a.y - r && y <= a.y + Math.max(a.h, a.size * 1.3) + r;

/**
 * Ids of this page's annotations an eraser of radius `r` (page units) touches
 * moving from (ax, ay) to (bx, by), sampled so a fast swipe misses nothing.
 */
export const erasedOn = (items: Annot[], page: number, ax: number, ay: number, bx: number, by: number, r: number, skip: Set<string>): string[] => {
  const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(0.5, r * 0.75)));
  const out: string[] = [];
  for (const a of items) {
    if (a.page !== page || skip.has(a.id)) continue;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (a.type === 'ink' ? hits(asStroke(a), x, y, r) : inText(a, x, y, r)) { out.push(a.id); break; }
    }
  }
  return out;
};

/* ── Undo ── */

export interface History<T> { past: T[][]; present: T[]; future: T[][] }
const KEEP = 100;

export const historyOf = <T,>(items: T[]): History<T> => ({ past: [], present: items, future: [] });
export const commit = <T,>(h: History<T>, next: T[]): History<T> =>
  next === h.present ? h : { past: [...h.past, h.present].slice(-KEEP), present: next, future: [] };
export const undo = <T,>(h: History<T>): History<T> =>
  h.past.length ? { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] } : h;
export const redo = <T,>(h: History<T>): History<T> =>
  h.future.length ? { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) } : h;

/* ── Edits ── */

export const addAnnot = (items: Annot[], a: Annot): Annot[] => [...items, a].slice(-MAX_ANNOTS);
export const removeAnnots = (items: Annot[], ids: Set<string>): Annot[] => (ids.size ? items.filter(a => !ids.has(a.id)) : items);
export const replaceAnnot = (items: Annot[], a: Annot): Annot[] => {
  const i = items.findIndex(x => x.id === a.id);
  if (i < 0) return addAnnot(items, a);
  const next = items.slice();
  next[i] = a;
  return next;
};

/** Pages that carry any annotation, in order (for the drawer's list). */
export const pagesWithAnnots = (items: Annot[]): number[] => [...new Set(items.map(a => a.page))].sort((a, b) => a - b);

/* ── Reading a saved row back ── */

const num = (v: unknown, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const colorOf = (v: unknown): string => (v === 'ink' || (typeof v === 'string' && HEX.test(v)) ? v : 'ink');

export const normalizeAnnotations = (raw: unknown, bookId: string): AnnotDoc => {
  const doc: AnnotDoc = { bookId, items: [], updatedAt: 0 };
  if (!raw || typeof raw !== 'object') return doc;
  const r = raw as Record<string, unknown>;
  doc.updatedAt = num(r.updatedAt, 0);
  const items = Array.isArray(r.items) ? r.items : [];
  const seen = new Set<string>();
  for (const it of items.slice(-MAX_ANNOTS)) {
    if (!it || typeof it !== 'object') continue;
    const o = it as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id)) continue;
    const page = num(o.page, 0);
    if (!Number.isInteger(page) || page < 1) continue;
    if (o.type === 'ink') {
      if (o.kind !== 'pen' && o.kind !== 'marker') continue;
      const pts = Array.isArray(o.pts) ? o.pts.filter((p): p is number => typeof p === 'number' && Number.isFinite(p)).slice(0, MAX_PTS) : [];
      if (pts.length < 3 || pts.length % 3) continue;
      doc.items.push({ id: o.id, page, type: 'ink', kind: o.kind, color: colorOf(o.color), w: clamp(num(o.w, 3), 0.2, 200), pts });
    } else if (o.type === 'text') {
      if (typeof o.text !== 'string' || !o.text.trim()) continue;
      doc.items.push({
        id: o.id, page, type: 'text',
        x: clamp(num(o.x, 0), 0, PAGE_W), y: Math.max(0, num(o.y, 0)),
        w: clamp(num(o.w, TEXT_W), 40, PAGE_W), h: Math.max(0, num(o.h, 0)),
        text: o.text.slice(0, MAX_TEXT), color: colorOf(o.color), size: clamp(num(o.size, 18), 6, 80),
      });
    } else continue;
    seen.add(o.id);
  }
  return doc;
};

export const MAX_TEXT_LENGTH = MAX_TEXT;
