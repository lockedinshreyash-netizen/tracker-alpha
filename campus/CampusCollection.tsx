import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as sfx from '../audio';
import LiquidGlass from '../ui/LiquidGlass';
import { Overlay } from '../ui/kit';
import { CAMPUSES, campusArt, campusById, campusGroups, searchCampuses, type Campus, type CampusGroup } from './catalog';
import './collection.css';

/* ── The collection ──
   Two steps, one component. The gallery: Alpha dimmed right down, one framed
   drawing at a time. The preview: the gallery steps away and the real app
   shows with the campus behind it, over a small bar that asks. Nothing is
   saved until "Set as my campus".

   Back, Escape and the close button go one step at a time. App pushed a
   history entry when it opened this, so closing pops it. */

interface Props {
  dark: boolean;
  /** False while the collection is switched off: only the campus already chosen, to keep or drop. */
  picking: boolean;
  saved: string | null;
  preview: string | null;
  /** How the artwork behind the app is doing, for the preview bar. */
  art: 'loading' | 'ready' | 'failed';
  onPreview: (id: string | null) => void;
  onRetry: () => void;
  onChoose: (id: string | null) => void;
  onClose: () => void;
}

const Glyph = ({ d }: { d: string }) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const LEFT = 'M15 18l-6-6 6-6', RIGHT = 'M9 18l6-6-6-6', CLOSE = 'M18 6L6 18M6 6l12 12', LENS = 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4';

/** The drawing, or its name if the file never arrives. */
const Plate = ({ campus, dark, load }: { campus: Campus; dark: boolean; load: boolean }) => {
  const [bad, setBad] = useState(false);
  const src = campusArt(campus, dark);
  useEffect(() => setBad(false), [src]);
  return (
    <span className={`cc-plate ${dark ? 'is-dark' : 'is-light'}`} style={{ ['--fx' as string]: campus.focusX }}>
      {load && !bad && <img src={src} alt="" draggable={false} decoding="async" onError={() => setBad(true)} />}
      {bad && <span className="cc-bad">Couldn’t load this drawing</span>}
    </span>
  );
};

const CampusCollection = ({ dark, picking, saved, preview, art, onPreview, onRetry, onChoose, onClose }: Props) => {
  const list = useMemo(() => (picking ? CAMPUSES : CAMPUSES.filter(c => c.id === saved)), [picking, saved]);
  const [group, setGroup] = useState<CampusGroup | 'All'>('All');
  const [query, setQuery] = useState('');
  const shown = useMemo(() => (group === 'All' ? list : list.filter(c => c.group === group)), [list, group]);
  const found = useMemo(() => searchCampuses(query, list), [query, list]);
  const searching = query.trim() !== '';
  const [at, setAt] = useState(() => Math.max(0, list.findIndex(c => c.id === saved)));
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  /* Switched off, a dropped campus can't be picked again: ask once more. */
  const [dropping, setDropping] = useState(false);
  const campus = campusById(preview);

  /* Only the drawing in front and its neighbours are fetched. */
  useEffect(() => {
    setLoaded(prev => {
      const next = new Set(prev);
      for (const c of shown.slice(Math.max(0, at - 1), at + 2)) next.add(c.id);
      return next.size === prev.size ? prev : next;
    });
  }, [at, shown]);

  const goTo = useCallback((i: number, smooth = true) => {
    const el = track.current, card = el?.children[i] as HTMLElement | undefined;
    if (!el || !card) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2, behavior: smooth && !calm ? 'smooth' : 'instant' as ScrollBehavior });
  }, []);

  /* Where the gallery stands is read from the scroll, whoever moved it. */
  const frame = useRef(0);
  const onScroll = () => {
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const el = track.current;
      if (!el) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0, gap = Infinity;
      Array.from(el.children).forEach((c, i) => {
        const d = Math.abs((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2 - mid);
        if (d < gap) { gap = d; best = i; }
      });
      setAt(best);
    });
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // Back from a preview or a search, or a new shelf: stand where we stood.
  const atRef = useRef(at);
  atRef.current = at;
  useEffect(() => { if (!preview && !searching) goTo(atRef.current, false); }, [preview, searching, group, goTo]);
  const pickGroup = (g: CampusGroup | 'All') => { sfx.select(); atRef.current = 0; setAt(0); setGroup(g); };

  /* ── Leaving, one step at a time ── */
  const leaving = useRef(false);
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const live = useRef({ onPreview, onClose });
  live.current = { onPreview, onClose };
  const close = useCallback(() => {
    leaving.current = true;
    if (window.history.state?.campus) window.history.back();
    else live.current.onClose();
  }, []);
  const back = useCallback(() => (previewRef.current ? live.current.onPreview(null) : close()), [close]);
  useEffect(() => {
    const onPop = () => {
      if (previewRef.current && !leaving.current) {
        live.current.onPreview(null);
        try { window.history.pushState({ ...(window.history.state ?? {}), campus: true }, ''); } catch { /* sandboxed */ }
      } else live.current.onClose();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.tagName === 'INPUT';
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (typing && query && !previewRef.current) setQuery(''); else back();
      } else if (!previewRef.current && !typing && !searching && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        goTo(Math.min(shown.length - 1, Math.max(0, atRef.current + (e.key === 'ArrowRight' ? 1 : -1))));
      } else if (e.key === 'Tab' && !previewRef.current && root.current) {
        const stops = Array.from(root.current.querySelectorAll<HTMLElement>('button:not([disabled]):not([tabindex="-1"]), input'));
        const [first, last] = [stops[0], stops[stops.length - 1]];
        if (!first) return;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === root.current)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [back, goTo, query, searching, shown.length]);

  // The page behind holds still in the gallery and scrolls freely in a preview.
  useEffect(() => {
    if (preview) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [preview]);

  // Focus comes in, and goes back where it was.
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    return () => { if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { root.current?.focus({ preventScroll: true }); }, [preview]);

  const open = (c: Campus) => { sfx.select(); onPreview(c.id); };
  const set = () => { if (!campus) return; sfx.play('target-hit'); onChoose(campus.id); close(); };
  const clear = () => { sfx.select(); if (!picking && !dropping) { setDropping(true); return; } onChoose(null); close(); };

  if (preview && campus) {
    const mine = campus.id === saved;
    return (
      <Overlay>
        <div ref={root} tabIndex={-1} role="dialog" aria-label={`${campus.name} behind Alpha`} className="cc-dock font-ui">
          <LiquidGlass dark={dark} radius={24} className={`cc-bar lg-pop ${dark ? 'text-white' : 'text-zinc-900'}`}>
            <div className="cc-bar-in">
              <div className="cc-bar-text" role="status">
                <b>{campus.name}</b>
                <span>{art === 'failed' ? 'Couldn’t load. Check your connection.' : art === 'loading' ? 'Loading…' : mine ? 'This is your campus.' : 'This is how Alpha will look.'}</span>
              </div>
              <button type="button" className="cc-ghost" onClick={back}>Back</button>
              {art === 'failed'
                ? <button type="button" className="cc-go" onClick={onRetry}>Try again</button>
                : <button type="button" className="cc-go" disabled={art !== 'ready'} onClick={mine ? close : set}>{mine ? 'Keep it' : 'Set as my campus'}</button>}
            </div>
          </LiquidGlass>
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay>
      <div ref={root} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Dream Campus Collection ’27" className="cc safe-top font-ui">
        <header className="cc-head">
          <div>
            <h2 className="font-display">Dream Campus Collection ’27</h2>
            <p>{picking ? 'Pick where you’re going. See it every day.' : 'The collection is closed. Your campus is yours to keep.'}</p>
          </div>
          <button type="button" className="cc-round" onClick={close} aria-label="Close"><Glyph d={CLOSE} /></button>
        </header>

        {picking && (
          <div className="cc-tools">
            <label className="cc-search">
              <Glyph d={LENS} />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search a college or city" aria-label="Search a college or city" autoComplete="off" spellCheck={false} enterKeyHint="search" />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><Glyph d={CLOSE} /></button>}
            </label>
            {!searching && (
              <div className="cc-chips" role="group" aria-label="Show">
                {(['All', ...campusGroups(list)] as const).map(g => (
                  <button key={g} type="button" aria-pressed={group === g} onClick={() => pickGroup(g)}>{g === 'IIT' || g === 'NIT' || g === 'IIIT' ? `${g}s` : g}</button>
                ))}
              </div>
            )}
            <span className="sr-only" role="status">{searching ? `${found.length} found` : ''}</span>
          </div>
        )}

        {searching ? (
          <div className="cc-results">
            {found.length === 0 ? (
              <div className="cc-none">
                <b>No campus found.</b>
                <p>Try a short name like “IITB”, or a city.</p>
                <button type="button" className="cc-ghost" onClick={() => setQuery('')}>See all {list.length}</button>
              </div>
            ) : (
              <ul>
                {found.map(c => (
                  <li key={c.id}>
                    <button type="button" onClick={() => open(c)} aria-label={`Preview ${c.name}, ${c.city}, ${c.state}`}>
                      <Plate campus={c} dark={dark} load />
                      <b>{c.name}</b>
                      <span>{c.id === saved ? 'Your campus' : `${c.city}, ${c.state}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="cc-stage">
            <ul ref={track} className="cc-track" onScroll={onScroll}>
              {shown.map((c, i) => (
                <li key={c.id} className={i === at ? 'is-on' : ''} aria-current={i === at || undefined}>
                  <button type="button" tabIndex={i === at ? 0 : -1} onClick={() => (i === at ? open(c) : goTo(i))} aria-label={`Preview ${c.name}, ${c.landmark}, ${c.city}, ${c.state}${c.id === saved ? '. Your campus' : ''}`}>
                    <Plate campus={c} dark={dark} load={loaded.has(c.id)} />
                  </button>
                  <div className="cc-label">
                    <div>
                      <h3>{c.name}</h3>
                      <p>{c.landmark} <i>·</i> {c.city}, {c.state}</p>
                    </div>
                    <button type="button" className="cc-go" tabIndex={i === at ? 0 : -1} onClick={() => open(c)}>{c.id === saved ? 'Your campus' : 'Preview'}</button>
                  </div>
                </li>
              ))}
            </ul>
            {shown.length > 1 && (
              <nav className="cc-nav" aria-label="Campuses">
                <button type="button" className="cc-round" disabled={at === 0} onClick={() => goTo(at - 1)} aria-label="Previous campus"><Glyph d={LEFT} /></button>
                <span aria-live="polite">{at + 1} <i>of</i> {shown.length}</span>
                <button type="button" className="cc-round" disabled={at >= shown.length - 1} onClick={() => goTo(at + 1)} aria-label="Next campus"><Glyph d={RIGHT} /></button>
              </nav>
            )}
          </div>
        )}

        <footer className="cc-foot">
          {saved && <button type="button" className="cc-ghost" onClick={clear}>{dropping ? 'Yes, remove it' : 'Use default background'}</button>}
          <p role="status">{dropping ? <b>The collection is closed, so you can’t pick again. Remove {campusById(saved)?.name}?</b> : <>Drawn for Alpha. Not affiliated with these institutions.</>}</p>
        </footer>
      </div>
    </Overlay>
  );
};

export default CampusCollection;
