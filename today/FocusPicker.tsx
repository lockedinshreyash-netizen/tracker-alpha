import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as sfx from '../audio';
import { Overlay, btn, tokens } from '../ui/kit';

/* ── Focus length picker ──
   A barrel you roll with a finger, a trackpad, the wheel or the arrow keys,
   plus two boxes for typing the length outright. Opens in the middle of the
   screen when Focus is tapped in the Pomodoro settings.

   The barrel is a cylinder of 5-minute detents from 5 min to 3 h. A typed
   length that is not on a detent (47 min) is slotted in as its own row, so
   what the barrel shows is always what will be saved.

   A gesture never re-renders React: one rAF loop writes `transform` to each
   row, and the value is handed up once the barrel comes to rest. Nothing is
   written to AppState until the picker closes. */

export const FOCUS_MIN = 5;
export const FOCUS_MAX = 180;
const STEP = 5;

const ROW = 40;                 // px per detent at the front of the barrel
const DEG = 20;                 // degrees of barrel per detent
const RADIUS = ROW / 2 / Math.tan((DEG / 2) * Math.PI / 180);
const HEIGHT = 216;
const TAU = 325;                // glide time constant, ms (iOS's decay)
const SAMPLE_MS = 90;           // finger velocity is read over this window

export const formatFocus = (m: number): string => {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
};

const clampFocus = (m: number) => Math.min(FOCUS_MAX, Math.max(FOCUS_MIN, Math.round(m)));

const GRID: number[] = [];
for (let m = FOCUS_MIN; m <= FOCUS_MAX; m += STEP) GRID.push(m);

const listFor = (value: number) =>
  GRID.includes(value) ? GRID : [...GRID, value].sort((a, b) => a - b);

const tick = (() => {
  let last = 0;
  return (touch: boolean) => {
    const t = performance.now();
    if (t - last < 35) return;
    last = t;
    sfx.play('tap', { gain: 0.7 });
    if (touch) { try { navigator.vibrate?.(4); } catch { /* not a phone */ } }
  };
})();

/* ── Barrel ── */

interface BarrelProps {
  value: number;
  dark: boolean;
  onChange: (m: number) => void;
}

function Barrel({ value, dark, onChange }: BarrelProps) {
  const values = useMemo(() => listFor(value), [value]);
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);

  const pos = useRef(values.indexOf(value));
  const raf = useRef(0);
  const glide = useRef<{ from: number; to: number; t0: number } | null>(null);
  const drag = useRef<{ y0: number; p0: number; moved: boolean; touch: boolean; samples: { t: number; y: number }[] } | null>(null);
  const lastDetent = useRef(Math.round(pos.current));
  const touchy = useRef(false);
  const wheelTimer = useRef(0);
  const valuesRef = useRef(values);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const max = () => valuesRef.current.length - 1;

  const paint = () => {
    const p = pos.current;
    const rows = rowRefs.current;
    for (let i = 0; i < rows.length; i++) {
      const el = rows[i];
      if (!el) continue;
      const d = i - p;
      const a = d * DEG;
      if (Math.abs(a) > 88) { el.style.visibility = 'hidden'; continue; }
      el.style.visibility = 'visible';
      el.style.transform = `rotateX(${-a}deg) translateZ(${RADIUS}px)`;
      el.style.opacity = String(0.18 + 0.82 * Math.pow(Math.cos((a * Math.PI) / 180), 2));
    }
    const k = Math.round(Math.min(max(), Math.max(0, p)));
    if (k !== lastDetent.current) {
      lastDetent.current = k;
      tick(touchy.current);
    }
  };

  const settle = () => {
    const k = Math.round(Math.min(max(), Math.max(0, pos.current)));
    pos.current = k;
    paint();
    const v = valuesRef.current[k];
    if (v !== undefined) onChangeRef.current(v);
  };

  const loop = () => {
    raf.current = 0;
    const g = glide.current;
    if (!g) return;
    const t = performance.now() - g.t0;
    const left = (g.to - g.from) * Math.exp(-t / TAU);
    if (Math.abs(left) < 0.004) {
      glide.current = null;
      pos.current = g.to;
      settle();
      return;
    }
    pos.current = g.to - left;
    paint();
    raf.current = requestAnimationFrame(loop);
  };

  const glideTo = (to: number) => {
    const target = Math.min(max(), Math.max(0, Math.round(to)));
    glide.current = { from: pos.current, to: target, t0: performance.now() };
    if (!raf.current) raf.current = requestAnimationFrame(loop);
  };

  const stop = () => {
    glide.current = null;
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
  };

  /* The list changes when an off-detent length comes or goes. Keep the same
     length on the line without animating, or the rows shifting by one would
     read as the barrel moving by itself. Then follow a typed value. */
  useLayoutEffect(() => {
    const prev = valuesRef.current;
    valuesRef.current = values;
    if (drag.current) return;
    const k = values.indexOf(value);
    if (prev !== values) {
      const centred = prev[Math.round(pos.current)];
      if (centred === value || glide.current === null) {
        const wasAt = centred === value ? k : values.indexOf(centred ?? value);
        if (wasAt >= 0) pos.current = wasAt;
        lastDetent.current = Math.round(pos.current);
      }
    }
    if (Math.abs(pos.current - k) > 0.01 && (!glide.current || glide.current.to !== k)) glideTo(k);
    else paint();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, values]);

  useEffect(() => () => { stop(); window.clearTimeout(wheelTimer.current); }, []);

  /* Wheel and trackpad: roll directly, settle on a detent once it stops. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stop();
      touchy.current = false;
      const dy = e.deltaMode === 1 ? e.deltaY * ROW : e.deltaY;
      const p = pos.current + dy / ROW * 0.6;
      pos.current = Math.min(max() + 0.4, Math.max(-0.4, p));
      paint();
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current = window.setTimeout(() => glideTo(pos.current), 110);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    stop();
    touchy.current = e.pointerType === 'touch';
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { y0: e.clientY, p0: pos.current, moved: false, touch: touchy.current, samples: [{ t: performance.now(), y: e.clientY }] };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = e.clientY - d.y0;
    if (!d.moved && Math.abs(dy) < 4) return;
    d.moved = true;
    let p = d.p0 - dy / ROW;
    // Past either end the barrel gives, and gives less the further you pull.
    if (p < 0) p = -Math.min(1.2, -p * 0.35);
    else if (p > max()) p = max() + Math.min(1.2, (p - max()) * 0.35);
    pos.current = p;
    const now = performance.now();
    d.samples.push({ t: now, y: e.clientY });
    while (d.samples.length > 2 && now - d.samples[0].t > SAMPLE_MS) d.samples.shift();
    paint();
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      // A tap on a row above or below the line rolls it to the line.
      const box = rootRef.current?.getBoundingClientRect();
      if (box) {
        const off = (e.clientY - (box.top + box.height / 2)) / ROW;
        if (Math.abs(off) >= 0.5) { glideTo(pos.current + Math.round(off)); return; }
      }
      glideTo(pos.current);
      return;
    }
    const s = d.samples;
    const first = s[0];
    const last = s[s.length - 1];
    const dt = Math.max(1, last.t - first.t);
    const v = -(last.y - first.y) / dt / ROW;       // detents per ms
    const fresh = performance.now() - last.t < 60;  // a finger that stopped before lifting
    glideTo(pos.current + (fresh ? v * TAU : 0));
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const k = Math.round(glide.current ? glide.current.to : pos.current);
    let to: number | null = null;
    if (e.key === 'ArrowDown') to = k + 1;
    else if (e.key === 'ArrowUp') to = k - 1;
    else if (e.key === 'PageDown') to = k + 6;
    else if (e.key === 'PageUp') to = k - 6;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = max();
    if (to === null) return;
    e.preventDefault();
    touchy.current = false;
    glideTo(to);
  };

  const ink = dark ? 'text-white' : 'text-zinc-900';
  const notch = dark ? 'bg-white/25' : 'bg-zinc-400/60';

  return (
    <div
      ref={rootRef}
      role="slider"
      tabIndex={0}
      aria-label="Focus block length"
      aria-valuemin={FOCUS_MIN}
      aria-valuemax={FOCUS_MAX}
      aria-valuenow={value}
      aria-valuetext={formatFocus(value)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      className={`relative select-none outline-none rounded-xl overflow-hidden cursor-grab active:cursor-grabbing focus-visible:ring-2 ${dark ? 'bg-[#0b0b0d] focus-visible:ring-white/30' : 'bg-zinc-100 focus-visible:ring-zinc-400'}`}
      style={{ height: HEIGHT, touchAction: 'none', perspective: 900 }}
    >
      {/* The line the value sits on. */}
      <div
        aria-hidden
        className={`absolute left-2 right-2 rounded-lg border ${dark ? 'bg-white/[0.06] border-white/[0.10]' : 'bg-white border-zinc-200 shadow-sm'}`}
        style={{ top: HEIGHT / 2 - ROW / 2, height: ROW }}
      />
      <div className="absolute inset-0" style={{ transformStyle: 'preserve-3d' }}>
        {values.map((m, i) => (
          <div
            key={m}
            ref={el => { rowRefs.current[i] = el; }}
            aria-hidden
            className="absolute left-0 right-0 flex items-center justify-between px-4 will-change-transform"
            style={{ top: HEIGHT / 2 - ROW / 2, height: ROW, backfaceVisibility: 'hidden', visibility: 'hidden' }}
          >
            <span className={`h-[2px] w-3 rounded-full ${notch}`} />
            <span className={`num-stat text-[20px] tabular-nums ${ink}`}>{formatFocus(m)}</span>
            <span className={`h-[2px] w-3 rounded-full ${notch}`} />
          </div>
        ))}
      </div>
      {/* Shade towards the top and bottom so it reads as a drum turning away. */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none"
        style={{
          background: dark
            ? 'linear-gradient(#0b0b0d 0%, rgba(11,11,13,0.55) 28%, rgba(11,11,13,0) 44%, rgba(11,11,13,0) 56%, rgba(11,11,13,0.55) 72%, #0b0b0d 100%)'
            : 'linear-gradient(#f4f4f5 0%, rgba(244,244,245,0.55) 28%, rgba(244,244,245,0) 44%, rgba(244,244,245,0) 56%, rgba(244,244,245,0.55) 72%, #f4f4f5 100%)',
        }}
      />
    </div>
  );
}

/* ── Typed length ── */

function TypedLength({ value, dark, onChange }: { value: number; dark: boolean; onChange: (m: number) => void }) {
  const [h, setH] = useState(String(Math.floor(value / 60)));
  const [m, setM] = useState(String(value % 60));
  const [error, setError] = useState<string | null>(null);
  const editing = useRef(false);

  // Follow the barrel, but never rewrite a box someone is typing in.
  useEffect(() => {
    if (editing.current) return;
    setH(String(Math.floor(value / 60)));
    setM(String(value % 60));
    setError(null);
  }, [value]);

  const read = (hs: string, ms: string): number | null => {
    const hh = hs.trim() === '' ? 0 : Number(hs);
    const mm = ms.trim() === '' ? 0 : Number(ms);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh < 0 || mm < 0) return null;
    return Math.round(hh * 60 + mm);
  };

  const push = (hs: string, ms: string) => {
    const total = read(hs, ms);
    if (total === null) { setError('Numbers only.'); return; }
    if (total < FOCUS_MIN) { setError('At least 5 minutes.'); return; }
    if (total > FOCUS_MAX) { setError('3 hours is the most.'); return; }
    setError(null);
    onChange(total);
  };

  const finish = () => {
    editing.current = false;
    const total = read(h, m);
    const v = total === null ? value : clampFocus(total);
    onChange(v);
    setH(String(Math.floor(v / 60)));
    setM(String(v % 60));
    setError(null);
  };

  const box = `w-16 h-11 rounded-lg border text-center num-stat text-[18px] outline-none transition-colors ${
    dark ? 'bg-white/[0.03] border-white/[0.08] text-white focus:border-white/30' : 'bg-white border-zinc-200 text-zinc-900 focus:border-zinc-400'
  }`;
  const unit = `text-[12px] font-ui ${dark ? 'text-zinc-500' : 'text-zinc-400'}`;

  const field = (val: string, set: (s: string) => void, label: string, other: () => [string, string]) => (
    <input
      inputMode="numeric"
      aria-label={label}
      value={val}
      onFocus={e => { editing.current = true; e.currentTarget.select(); }}
      onBlur={finish}
      onKeyDown={e => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }}
      onChange={e => {
        const s = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
        set(s);
        const [hs, ms] = other();
        push(label === 'Hours' ? s : hs, label === 'Hours' ? ms : s);
      }}
      className={box}
    />
  );

  return (
    <div>
      <div className="flex items-center gap-2">
        {field(h, setH, 'Hours', () => [h, m])}
        <span className={unit}>h</span>
        {field(m, setM, 'Minutes', () => [h, m])}
        <span className={unit}>min</span>
      </div>
      <p className={`mt-2 text-[11px] font-ui h-4 ${error ? 'text-[#E10600]' : dark ? 'text-zinc-600' : 'text-zinc-400'}`}>
        {error ?? '5 min to 3 h'}
      </p>
    </div>
  );
}

/* ── The popover ── */

interface PickerProps {
  value: number;
  dark: boolean;
  onClose: (value: number) => void;
}

export function FocusPicker({ value, dark, onClose }: PickerProps) {
  const [draft, setDraft] = useState(clampFocus(value));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const t = tokens(dark);

  const close = () => onClose(draftRef.current);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const panel = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Focus block length"
      className={`lg-pop relative font-ui border p-5 w-full max-w-[340px] rounded-2xl ${dark ? 'bg-[#111114] border-white/[0.08] shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)]' : 'bg-white border-zinc-100 shadow-2xl'}`}
    >
      <div className="flex items-baseline justify-between mb-4">
        <p className={`text-[10px] font-bold uppercase tracking-[0.06em] ${dark ? 'text-zinc-500' : 'text-zinc-400'}`}>Focus block</p>
        <p className={`num-stat text-[22px] tabular-nums ${dark ? 'text-white' : 'text-zinc-900'}`}>{formatFocus(draft)}</p>
      </div>

      <Barrel value={draft} dark={dark} onChange={setDraft} />

      <p className={`mt-5 mb-2 text-[10px] font-bold uppercase tracking-[0.06em] ${dark ? 'text-zinc-500' : 'text-zinc-400'}`}>Or type it</p>
      <TypedLength value={draft} dark={dark} onChange={setDraft} />

      <button onClick={close} className={`${btn} ${t.primary} w-full h-11 mt-3`}>
        Set {formatFocus(draft)}
      </button>
    </div>
  );

  return (
    <Overlay>
      <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
        <div className="absolute inset-0 mk-fade bg-black/50" onClick={close} />
        {panel}
      </div>
    </Overlay>
  );
}
