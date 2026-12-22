/* ── A book's page annotations, loaded and kept ──
   The reading room's one handle on books/annotate.ts: the items, an undo
   history (100 deep, like the board), and saving. Saving is debounced off
   the change (600 ms), then forced on hide, on pagehide and when the book
   closes, so a stroke is on disk before the tab can be gone.

   If the saved row cannot be read, nothing is ever written: an empty page
   saved over a row we failed to read would delete every drawing in the book.
   The room then turns the tools off and says so. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getAnnotations, saveAnnotations } from './files';
import { commit, historyOf, normalizeAnnotations, redo as redoH, undo as undoH, type Annot, type AnnotTool, type History } from './annotate';

export interface Annotations {
  items: Annot[];
  /** False until the saved row has been read. */
  loaded: boolean;
  /** The saved row could not be read: the tools stay off. */
  unreadable: boolean;
  apply: (fn: (items: Annot[]) => Annot[]) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

export function useAnnotations(owner: string, bookId: string, onSaveError?: (e: unknown) => void): Annotations {
  const [hist, setHist] = useState<History<Annot>>(() => historyOf([]));
  const [loaded, setLoaded] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const loadedItems = useRef<Annot[] | null>(null);
  const latest = useRef(hist.present);
  latest.current = hist.present;
  const dirty = useRef(false);
  const timer = useRef(0);
  const errRef = useRef(onSaveError);
  errRef.current = onSaveError;

  useEffect(() => {
    let live = true;
    setLoaded(false);
    setUnreadable(false);
    getAnnotations(owner, bookId).then(
      raw => {
        if (!live) return;
        const items = normalizeAnnotations(raw, bookId).items;
        loadedItems.current = items;
        setHist(historyOf(items));
        setLoaded(true);
      },
      () => { if (live) { setUnreadable(true); setLoaded(true); } },
    );
    return () => { live = false; };
  }, [owner, bookId]);

  const save = useCallback(() => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    saveAnnotations(owner, { bookId, items: latest.current, updatedAt: Date.now() } as { bookId: string })
      .catch(e => { dirty.current = true; errRef.current?.(e); });
  }, [owner, bookId]);
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    if (!loaded || unreadable || hist.present === loadedItems.current) return;
    dirty.current = true;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => saveRef.current(), 600);
  }, [hist.present, loaded, unreadable]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') saveRef.current(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      saveRef.current();
    };
  }, []);

  const apply = useCallback((fn: (items: Annot[]) => Annot[]) => {
    setHist(h => commit(h, fn(h.present)));
  }, []);
  const undo = useCallback(() => setHist(undoH), []);
  const redo = useCallback(() => setHist(redoH), []);

  return { items: hist.present, loaded, unreadable, apply, undo, redo, canUndo: hist.past.length > 0, canRedo: hist.future.length > 0 };
}

/* ── The tools' settings: this device's, like the board's ── */

export interface AnnotPrefs {
  tool: AnnotTool;
  color: { pen: string; highlighter: string; text: string };
  size: Record<AnnotTool, 0 | 1 | 2>;
  /** Hold at the end of a pen or highlighter stroke to snap it to the shape it meant. */
  snap: boolean;
}

const PREFS_KEY = 'bk_annot_prefs_v1';

export const DEFAULT_ANNOT_PREFS: AnnotPrefs = {
  tool: 'pen',
  color: { pen: 'ink', highlighter: '#F5C400', text: 'ink' },
  size: { pen: 1, highlighter: 1, text: 1, eraser: 1 },
  snap: true,
};

const TOOLS: AnnotTool[] = ['pen', 'highlighter', 'text', 'eraser'];
const COLOR = /^(ink|#[0-9a-f]{6})$/i;
const sizeOf = (v: unknown): 0 | 1 | 2 => (v === 0 || v === 1 || v === 2 ? v : 1);

export const readAnnotPrefs = (): AnnotPrefs => {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<AnnotPrefs> | null;
    if (!raw || typeof raw !== 'object') return DEFAULT_ANNOT_PREFS;
    const d = DEFAULT_ANNOT_PREFS;
    const c = (raw.color ?? {}) as Partial<AnnotPrefs['color']>;
    const s = (raw.size ?? {}) as Partial<AnnotPrefs['size']>;
    const pick = (v: unknown, fallback: string) => (typeof v === 'string' && COLOR.test(v) ? v : fallback);
    return {
      tool: TOOLS.includes(raw.tool as AnnotTool) ? raw.tool as AnnotTool : d.tool,
      color: { pen: pick(c.pen, d.color.pen), highlighter: pick(c.highlighter, d.color.highlighter), text: pick(c.text, d.color.text) },
      size: { pen: sizeOf(s.pen), highlighter: sizeOf(s.highlighter), text: sizeOf(s.text), eraser: sizeOf(s.eraser) },
      snap: raw.snap !== false,
    };
  } catch { return DEFAULT_ANNOT_PREFS; }
};

export const writeAnnotPrefs = (p: AnnotPrefs): void => {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private */ }
};
