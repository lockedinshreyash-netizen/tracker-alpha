import React, { useEffect, useRef, useState } from 'react';
import * as sfx from '../audio';
import { Overlay } from '../ui/kit';
import { campusArt, campusById, type Campus } from './catalog';
import './hello.css';

/* ── A note from the founder ──
   Full screen, once per student, the next time they open Alpha after the
   collection is switched on (App, `showCampusHello`). A page, not a card: the
   letter on paper, and the campuses drawing themselves in behind it, one after
   another. Leaving it any way counts as read; the collection stays in
   Settings, and the page says so. */

const REEL = ['iit-bhu', 'iit-bombay', 'bits-pilani', 'iit-madras', 'nit-trichy', 'iit-roorkee', 'bits-goa', 'iit-kharagpur']
  .map(campusById).filter((c): c is Campus => !!c);
const HOLD_MS = 5600;

interface Props {
  dark: boolean;
  /** Their first name, if they have a profile. */
  name: string | null;
  onOpen: () => void;
  onClose: () => void;
}

const CampusHello = ({ dark, name, onOpen, onClose }: Props) => {
  const root = useRef<HTMLDivElement>(null);
  /* Only drawings that have arrived are ever shown; the next one is fetched
     while the current one is on screen, so a turn never shows an empty page. */
  const [at, setAt] = useState(0);
  const [ready, setReady] = useState<Set<number>>(() => new Set());
  const next = (at + 1) % REEL.length;
  const calm = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches).current;

  useEffect(() => {
    if (calm || !ready.has(next)) return;
    const id = window.setTimeout(() => setAt(next), HOLD_MS);
    return () => window.clearTimeout(id);
  }, [calm, next, ready]);

  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    root.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab' || !root.current) return;
      const stops = Array.from(root.current.querySelectorAll<HTMLElement>('button'));
      const i = stops.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      if (from?.isConnected) from.focus({ preventScroll: true });
    };
  }, []);

  const shown = REEL[at];
  const drawn = calm ? [at] : [at, next, (at - 1 + REEL.length) % REEL.length];
  return (
    <Overlay>
      <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="ch-title" className={`ch safe-top font-ui ${dark ? 'is-dark' : 'is-light'}`}>
        <div className="ch-art" aria-hidden="true">
          {REEL.map((c, i) => drawn.includes(i) && (i !== (at - 1 + REEL.length) % REEL.length || ready.has(i)) && (
            <img
              key={c.id}
              src={campusArt(c, dark)}
              alt=""
              draggable={false}
              className={i === at && ready.has(i) ? 'is-on' : ''}
              style={{ ['--fx' as string]: c.focusX }}
              onLoad={() => setReady(prev => new Set(prev).add(i))}
            />
          ))}
        </div>

        <header className="ch-top">
          <span className="ch-mark" aria-hidden="true">α</span>
          <button type="button" className="ch-x" aria-label="Close" onClick={onClose}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
          </button>
        </header>

        <article className="ch-page">
          <p className="ch-kicker">A little surprise</p>
          <h1 id="ch-title" className="font-display">You know where you’re <em>going.</em></h1>
          <div className="ch-letter">
            <p>{name ? `${name}, thank you` : 'Thank you'} for keeping Alpha with you all through your prep. You did the work. I’m glad Alpha was there for it.</p>
            <p>So I made you something. Your dream campus, drawn line by line, to sit behind everything you do here. Pick yours and keep it in sight until you walk in.</p>
          </div>
          <div className="ch-sign">
            <span className="ch-name">Shreyash</span>
            <span>Founder, Tracker Alpha</span>
          </div>
          <div className="ch-act">
            <button type="button" className="ch-go" onClick={() => { sfx.select(); onOpen(); }}>
              Find your campus
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
            <button type="button" className="ch-later" onClick={onClose}>Later. It’s in Settings.</button>
          </div>
        </article>

        <p className="ch-cap" aria-hidden="true"><i>Dream Campus Collection ’27</i>{ready.has(at) && <span key={shown.id}>{shown.name}{shown.name.includes(shown.city) ? '' : `, ${shown.city}`}</span>}</p>
      </div>
    </Overlay>
  );
};

export default CampusHello;
