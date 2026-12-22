/* ── The student's ink on one page ──
   Three layers over a drawn page (books/BookRoom.tsx PageView):
   - a canvas with the pen and highlighter strokes, painted by the
     whiteboard's own code (books/boardDraw.ts), blended into the page
     (multiplied on a light page, screened on a dark one, room.css) so a
     highlighter never greys the words under it;
   - the text boxes, as real text;
   - while the tools are out, an input sheet that takes the pointer.

   Gestures never touch React: the live stroke lives in a ref and the canvas
   is repainted on a frame. One commit on release, like the board.

   The pen and highlighter snap like the board's (books/quickshape.ts): hold
   still at the end of a stroke for HOLD_MS and a bent line becomes straight,
   a loop a circle or an ellipse, corners a triangle or a rectangle. While
   still held the shape follows the hand; Shift makes it exact. Released
   without the pause, nothing changes, so handwriting is never touched.

   Touch: a finger draws until a stylus has been seen on this device (then
   fingers scroll the book and only the stylus draws: palm rejection). Two
   fingers scroll the book either way. */

import React, { memo, useEffect, useLayoutEffect, useRef } from 'react';
import { pushPoint, roundPts, simplify } from './board';
import { drawStroke, SHEETS, inkOf, type SheetColor } from './boardDraw';
import { centreOf, moveEnd, perfect, recognize, scaleShape, shapePoints, type Shape } from './quickshape';
import { ANNOT_SIZES, MAX_TEXT_LENGTH, PAGE_W, asStroke, erasedOn, type Annot, type InkAnnot, type TextAnnot } from './annotate';
import type { AnnotPrefs } from './useAnnotations';

export const HOLD_MS = 450;
const HOLD_SLOP = 4;

/** A text box being written: a new one, or a copy of one on the page. */
export type TextDraft = TextAnnot & { isNew: boolean };

/** What the room does with a page's gestures. One stable object, so pages stay memoised. */
export interface InkApi {
  add: (a: Annot) => void;
  remove: (ids: Set<string>) => void;
  replace: (a: Annot) => void;
  /** Start writing in a box (or stop, with null). */
  edit: (d: TextDraft | null) => void;
  updateDraft: (patch: Partial<TextAnnot>) => void;
  /** Keep the box being written (or drop it when empty). */
  finishDraft: () => void;
  /** A stroke snapped: while held (no `done`), and once kept, with the way back to the freehand. */
  snapped: (label: string, done?: { id: string; orig: InkAnnot }) => void;
  /** Two fingers scrolled the book by this much. */
  pan: (dx: number, dy: number) => void;
  stylusSeen: () => boolean;
  sawStylus: () => void;
  newId: () => string;
}

interface Props {
  n: number;
  width: number;
  height: number;
  items: Annot[];
  /** The tools, while they are out. */
  prefs: AnnotPrefs | null;
  sheet: SheetColor;
  draft: TextDraft | null;
  api: InkApi;
}

type Gesture =
  | { mode: 'draw'; id: number; k: number; rect: DOMRect; stroke: InkAnnot; hx: number; hy: number; timer: number;
      snapped?: { base: Shape; shape: Shape; label: string; orig: InkAnnot; c: [number, number]; d0: number } }
  | { mode: 'erase'; id: number; k: number; rect: DOMRect; x: number; y: number; r: number }
  | { mode: 'pan'; x: number; y: number };

const PageInk = memo(({ n, width, height, items, prefs, sheet, draft, api }: Props) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const G = useRef<Gesture | null>(null);
  const live = useRef<InkAnnot | null>(null);
  const hidden = useRef(new Set<string>());
  const raf = useRef(0);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const textTap = useRef<{ id: number; hadDraft: boolean } | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  const inks = items.filter((a): a is InkAnnot => a.type === 'ink');
  const texts = items.filter((a): a is TextAnnot => a.type === 'text');
  const k = width / PAGE_W;
  const tool = prefs?.tool ?? null;
  const needsCanvas = inks.length > 0 || tool === 'pen' || tool === 'highlighter';

  /* ── Painting ── */

  const paint = () => {
    raf.current = 0;
    const c = canvasRef.current;
    if (!c) return;
    let ratio = Math.min(window.devicePixelRatio || 1, 2);
    const MAX = 4_000_000;
    if (width * height * ratio * ratio > MAX) ratio = Math.sqrt(MAX / (width * height));
    const cw = Math.max(1, Math.round(width * ratio)), ch = Math.max(1, Math.round(height * ratio));
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    const s = (cw / width) * (width / PAGE_W);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const look = SHEETS[sheet];
    for (const a of itemsRef.current) {
      if (a.type === 'ink' && !hidden.current.has(a.id)) drawStroke(ctx, asStroke(a), look);
    }
    if (live.current) drawStroke(ctx, asStroke(live.current), look);
  };
  const request = () => { if (!raf.current) raf.current = requestAnimationFrame(paint); };

  useLayoutEffect(() => { paint(); }); // every render: the items, the size or the page colour changed
  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    if (G.current?.mode === 'draw') window.clearTimeout(G.current.timer);
  }, []);

  /* The tools were put away mid-gesture: drop the half-made stroke. */
  useEffect(() => {
    if (prefs) return;
    if (G.current?.mode === 'draw') window.clearTimeout(G.current.timer);
    G.current = null;
    live.current = null;
    hidden.current.clear();
    request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs]);

  /* ── Hold to snap ── */

  const holdFor = (g: Extract<Gesture, { mode: 'draw' }>) => {
    window.clearTimeout(g.timer);
    if (!prefsRef.current?.snap || g.snapped) return;
    g.timer = window.setTimeout(() => trySnap(g), HOLD_MS);
  };

  const trySnap = (g: Extract<Gesture, { mode: 'draw' }>) => {
    if (G.current !== g || g.snapped) return;
    const rec = recognize(g.stroke.pts, 16 * g.k);
    if (!rec) return;
    const c = centreOf(rec.shape);
    const hx = g.hx * g.k, hy = g.hy * g.k;
    g.snapped = { base: rec.shape, shape: rec.shape, label: rec.label, orig: { ...g.stroke, pts: g.stroke.pts.slice() }, c, d0: Math.max(g.k, Math.hypot(hx - c[0], hy - c[1])) };
    live.current = { ...g.stroke, pts: shapePoints(rec.shape, 0.5) };
    api.snapped(rec.label);
    try { navigator.vibrate?.(8); } catch { /* not on this device */ }
    request();
  };

  /* ── Gestures ── */

  const local = (e: { clientX: number; clientY: number }, rect: DOMRect): [number, number] => [e.clientX - rect.left, e.clientY - rect.top];

  const cancelLive = () => {
    const g = G.current;
    if (g?.mode === 'draw') window.clearTimeout(g.timer);
    live.current = null;
    if (hidden.current.size) restoreText(hidden.current);
    hidden.current.clear();
    request();
  };

  const fadeText = (ids: Iterable<string>, faded: boolean) => {
    for (const id of ids) {
      const el = boxRef.current?.querySelector<HTMLElement>(`[data-annot="${CSS.escape(id)}"]`);
      if (el) el.style.opacity = faded ? '0.25' : '';
    }
  };
  const restoreText = (ids: Iterable<string>) => fadeText(ids, false);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = prefsRef.current;
    if (!p) return;
    if (e.pointerType === 'pen') api.sawStylus();
    // Palm rejection: once a stylus has drawn here, a finger scrolls (touch-action lets the browser have it).
    if (e.pointerType === 'touch' && api.stylusSeen()) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();

    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        // A second finger: this was a scroll, not a stroke.
        cancelLive();
        const pts = [...touches.current.values()];
        G.current = { mode: 'pan', x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        return;
      }
    }

    if (p.tool === 'text') {
      // A tap away from the box being written finishes it; a tap on clear page starts a new box, on the click
      // (after the browser has moved the focus), so the new box keeps it.
      textTap.current = { id: e.pointerId, hadDraft: !!draft };
      if (draft) api.finishDraft();
      return;
    }

    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
    const rect = e.currentTarget.getBoundingClientRect();
    const kk = PAGE_W / rect.width;
    const [x, y] = local(e, rect);

    if (p.tool === 'eraser') {
      const r = ANNOT_SIZES.eraser[p.size.eraser] * kk;
      const g: Gesture = { mode: 'erase', id: e.pointerId, k: kk, rect, x: x * kk, y: y * kk, r };
      G.current = g;
      eraseTo(g, x * kk, y * kk);
      return;
    }

    const kind = p.tool === 'highlighter' ? 'marker' : 'pen';
    const color = p.tool === 'highlighter' ? p.color.highlighter : p.color.pen;
    const stroke: InkAnnot = { id: api.newId(), page: n, type: 'ink', kind, color, w: ANNOT_SIZES[p.tool][p.size[p.tool]], pts: [x * kk, y * kk, 0.5] };
    const g: Gesture = { mode: 'draw', id: e.pointerId, k: kk, rect, stroke, hx: x, hy: y, timer: 0 };
    G.current = g;
    live.current = stroke;
    holdFor(g);
    request();
  };

  const eraseTo = (g: Extract<Gesture, { mode: 'erase' }>, x: number, y: number) => {
    const ids = erasedOn(itemsRef.current, n, g.x, g.y, x, y, g.r, hidden.current);
    g.x = x; g.y = y;
    if (!ids.length) return;
    for (const id of ids) hidden.current.add(id);
    fadeText(ids, true);
    request();
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = G.current;
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (g?.mode === 'pan') {
        const pts = [...touches.current.values()];
        if (pts.length < 2) return;
        const mx = (pts[0].x + pts[1].x) / 2, my = (pts[0].y + pts[1].y) / 2;
        api.pan(g.x - mx, g.y - my);
        g.x = mx; g.y = my;
        return;
      }
    }
    if (!g || g.mode === 'pan' || g.id !== e.pointerId) return;
    const [x, y] = local(e, g.rect);

    if (g.mode === 'erase') { eraseTo(g, x * g.k, y * g.k); return; }

    if (g.snapped) {
      const sn = g.snapped;
      const px = x * g.k, py = y * g.k;
      let shape: Shape;
      if (sn.base.type === 'line') shape = moveEnd(sn.base, [px, py], e.shiftKey);
      else {
        shape = scaleShape(sn.base, Math.max(0.05, Math.hypot(px - sn.c[0], py - sn.c[1]) / sn.d0));
        if (e.shiftKey) shape = perfect(shape);
      }
      sn.shape = shape;
      live.current = { ...g.stroke, pts: shapePoints(shape, 0.5) };
      request();
      return;
    }

    // Every sample the browser kept, not only the last.
    const coalesced = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of coalesced.length ? coalesced : [e.nativeEvent]) {
      const [ex, ey] = local(ev, g.rect);
      pushPoint(g.stroke.pts, Math.min(PAGE_W, Math.max(0, ex * g.k)), Math.max(0, ey * g.k), 0.5, 0.75 * g.k);
    }
    // The pen moved on: the wait to snap starts again from here.
    if (Math.hypot(x - g.hx, y - g.hy) > HOLD_SLOP) { g.hx = x; g.hy = y; holdFor(g); }
    request();
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    touches.current.delete(e.pointerId);
    const g = G.current;
    if (!g) return;
    if (g.mode === 'pan') { if (!touches.current.size) G.current = null; return; }
    if (g.id !== e.pointerId) return;
    G.current = null;
    if (e.type === 'pointercancel') { cancelLive(); return; }

    if (g.mode === 'erase') {
      if (hidden.current.size) {
        const gone = new Set(hidden.current);
        hidden.current.clear();
        api.remove(gone); // the boxes leave the page with the commit; nothing to un-fade
      }
      return;
    }

    window.clearTimeout(g.timer);
    live.current = null;
    if (g.snapped) {
      // Kept as the pen that drew it, so a snapped highlighter line is still a highlighter.
      const shaped: InkAnnot = { ...g.stroke, pts: roundPts(shapePoints(g.snapped.shape, 0.5)) };
      const orig: InkAnnot = { ...g.snapped.orig, pts: roundPts(simplify(g.snapped.orig.pts, 0.35 * g.k)) };
      api.add(shaped);
      api.snapped(g.snapped.label, { id: shaped.id, orig });
      return;
    }
    api.add({ ...g.stroke, pts: roundPts(simplify(g.stroke.pts, 0.35 * g.k)) });
  };

  /* The text tool's tap: a new box where the page was tapped. */
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const p = prefsRef.current;
    const tap = textTap.current;
    textTap.current = null;
    if (!p || p.tool !== 'text' || !tap || tap.hadDraft) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const kk = PAGE_W / rect.width;
    const [x, y] = local(e, rect);
    const size = ANNOT_SIZES.text[p.size.text];
    const w = 320;
    api.edit({
      id: api.newId(), page: n, type: 'text', isNew: true,
      x: Math.min(PAGE_W - w, Math.max(0, x * kk - 6)), y: Math.max(0, y * kk - size * 0.65),
      w, h: 0, text: '', color: p.color.text, size,
    });
  };

  return (
    <div ref={boxRef} className="bk-ink" data-tool={tool ?? undefined}>
      {needsCanvas && <canvas ref={canvasRef} className="bk-ink-canvas" aria-hidden="true" />}
      {texts.map(t => (draft && draft.id === t.id ? null : (
        <TextBox key={t.id} a={t} k={k} sheet={sheet} live={tool === 'text'} api={api} />
      )))}
      {prefs && (
        <div
          className="bk-ink-input"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={onClick}
          onContextMenu={e => e.preventDefault()}
        />
      )}
      {draft && draft.page === n && <TextEditor d={draft} k={k} sheet={sheet} api={api} />}
    </div>
  );
});

export default PageInk;

/* ── A text box on the page ──
   With the text tool out: tap to write in it, drag to move it. Otherwise it
   is part of the page and takes no pointer, so the words under it can still
   be selected and highlighted. */

const textStyle = (a: TextAnnot, k: number, sheet: SheetColor): React.CSSProperties => ({
  left: a.x * k,
  top: a.y * k,
  width: a.w * k,
  fontSize: a.size * k,
  color: inkOf(a.color, SHEETS[sheet]),
});

const TextBox = ({ a, k, sheet, live, api }: { a: TextAnnot; k: number; sheet: SheetColor; live: boolean; api: InkApi }) => {
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  return (
    <div
      className="bk-ink-text"
      data-annot={a.id}
      data-live={live ? 'true' : undefined}
      style={textStyle(a, k, sheet)}
      onPointerDown={e => {
        if (!live) return;
        e.stopPropagation();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ }
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        e.currentTarget.style.transform = `translate(${dx}px, ${dy}px)`;
      }}
      onPointerUp={e => {
        const d = drag.current;
        drag.current = null;
        if (!d || d.id !== e.pointerId) return;
        e.currentTarget.style.transform = '';
        dragged.current = d.moved;
        if (!d.moved) return; // a tap: the click opens it

        const x = a.x + (e.clientX - d.x) / k, y = a.y + (e.clientY - d.y) / k;
        api.replace({ ...a, x: Math.min(PAGE_W - 20, Math.max(0, x)), y: Math.max(0, y) });
      }}
      onPointerCancel={e => { drag.current = null; dragged.current = true; e.currentTarget.style.transform = ''; }}
      onClick={e => {
        if (!live) return;
        e.stopPropagation();
        if (dragged.current) { dragged.current = false; return; }
        api.edit({ ...a, isNew: false });
      }}
    >
      {a.text}
    </div>
  );
};

/* ── Writing in a box ──
   A textarea laid exactly over where the text will sit. It grows with what
   is written, and its width can be dragged (the corner handle). Kept however
   it is left: a tap elsewhere, Escape, ⌘↵, or putting the tools away. */

const TextEditor = ({ d, k, sheet, api }: { d: TextDraft; k: number; sheet: SheetColor; api: InkApi }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const grow = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  useLayoutEffect(grow, [d.text, d.size, k, d.w]);
  // Focused during the commit of the tap that made it, so a phone still treats it as the tap's and opens the keyboard.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    // Its width, when the student drags the corner, is the box's width.
    if (typeof ResizeObserver === 'undefined') return;
    let w0 = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (Math.abs(el.offsetWidth - w0) < 1) return;
      w0 = el.offsetWidth;
      api.updateDraft({ w: Math.min(PAGE_W, Math.max(40, el.offsetWidth / k)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d.id]);
  return (
    <textarea
      ref={ref}
      className="bk-ink-edit"
      data-annot-edit={d.id}
      value={d.text}
      maxLength={MAX_TEXT_LENGTH}
      rows={1}
      spellCheck
      placeholder="Type here"
      aria-label="Text box"
      style={{ ...textStyle(d, k, sheet), maxWidth: PAGE_W * k - d.x * k }}
      onPointerDown={e => e.stopPropagation()}
      onChange={e => api.updateDraft({ text: e.target.value, h: (ref.current?.scrollHeight ?? 0) / k })}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); api.finishDraft(); }
      }}
      onBlur={() => {
        const el = ref.current;
        if (el) api.updateDraft({ h: el.scrollHeight / k });
        api.finishDraft();
      }}
    />
  );
};
