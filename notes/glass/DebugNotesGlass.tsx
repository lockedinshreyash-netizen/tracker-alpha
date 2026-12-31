/* ── `?notesglass=debug`: Notes on glass, every look on one board ──
   DEV only, tree-shaken from production (index.tsx). The frames are iframes of
   a stage at real device sizes: the real rail, the real campus layer and the
   real Notes workspace, on a notebook of its own (boardNotes.ts). Nothing is
   synced and AppState is never touched. Settings travel by postMessage, so a
   slider moves the glass without reloading anything. */

import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar from '../../Sidebar';
import CampusLayer from '../../campus/CampusLayer';
import { CAMPUSES, campusById } from '../../campus/catalog';
import LiquidGlass from '../../ui/LiquidGlass';
import type { ChapterProgress, Subject } from '../../types';
import '../notes.css';
import GlassRoom from './GlassRoom';
import { LOOKS, NOTES_GLASS, NOTES_GLASS_ID, lookById, type GlassLook, type GlassShape } from './looks';
import { BOARD_OWNER, FULL_PAGE, ensureBoardNotes } from './boardNotes';

const Workspace = lazy(() => import('../NotesWorkspace'));

type Screen = 'page' | 'home' | 'empty';
interface Scene { dark: boolean; campus: string; screen: Screen; scroll: boolean; look: GlassLook | null }

const MSG = 'notes-glass-scene';
const READY = 'notes-glass-ready';
const SUBJECTS: Subject[] = ['Physics', 'Chemistry', 'Maths'];
const PROGRESS = [
  { classId: 11, subject: 'Physics', chapter: 'Laws of Motion', status: 'completed' },
  { classId: 11, subject: 'Physics', chapter: 'System of Particles & Rotational Motion', status: 'in_progress' },
] as ChapterProgress[];
const noop = () => {};

/* ═══ The stage: the app, wearing one look ═══ */

const Corner = ({ dock, button, dark, d }: { dock: string; button: string; dark: boolean; d: string }) => (
  <div className={dock}>
    <LiquidGlass as="button" dark={dark} radius={24} variant="bar" bezel={12} strength={12} className={`${button} flex items-center justify-center ${dark ? 'text-white' : 'text-zinc-900'}`}>
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </LiquidGlass>
  </div>
);

function Stage() {
  const [scene, setScene] = useState<Scene | null>(null);
  const [ready, setReady] = useState(false);
  const [collapsed, setCollapsed] = useState(true);

  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.type === MSG) setScene(e.data.scene as Scene); };
    window.addEventListener('message', on);
    window.parent.postMessage({ type: READY }, location.origin);
    void ensureBoardNotes().then(() => setReady(true));
    return () => window.removeEventListener('message', on);
  }, []);

  const dark = scene?.dark ?? true;
  useEffect(() => {
    document.documentElement.dataset.ntTheme = dark ? 'dark' : 'light';
    document.body.style.background = dark ? '#0B0B0D' : '#F2F0EC';
  }, [dark]);

  // "Mid-page" is where text crosses the drawing's landmark.
  const scroll = scene?.scroll ?? false;
  const screen = scene?.screen;
  const shape = scene?.look?.shape;
  useEffect(() => {
    if (!ready) return;
    const go = () => {
      const top = scroll ? 560 : 0;
      document.querySelector('.ng-scroll')?.scrollTo({ top });
      window.scrollTo({ top });
    };
    go();
    const late = [500, 1500, 3000].map(ms => window.setTimeout(go, scroll ? ms : 60));
    return () => late.forEach(clearTimeout);
  }, [scroll, screen, shape, ready]);

  if (!scene) return null;
  const campus = campusById(scene.campus);
  const rail = collapsed ? 72 : 212;
  const notes = ready && (
    <Suspense fallback={null}>
      <Workspace
        user={null} theme={dark ? 'dark' : 'light'} examPreference="JEE" progress={PROGRESS} activeSubjects={SUBJECTS}
        railPx={rail} onDisable={noop} onAddTask={noop} onOpenSyllabus={noop} request={null} onRequestHandled={noop}
        board={{ owner: BOARD_OWNER, page: scene.screen === 'home' ? null : scene.screen === 'empty' ? '' : FULL_PAGE }}
      />
    </Suspense>
  );
  return (
    <div className={`min-h-screen relative ${dark ? 'bg-[#0B0B0D] text-white' : 'bg-[#F2F0EC] text-[#17150F]'}`}>
      {campus && <CampusLayer campus={campus} dark={dark} />}
      <Sidebar
        activeTab="Notes" onTabChange={noop} theme={dark ? 'dark' : 'light'} collapsed={collapsed} onToggleCollapsed={() => setCollapsed(c => !c)}
        isAdmin={false} ownProfile={null} onOpenAccount={noop} currentClass={12} onClassChange={noop}
      />
      <div className={`shell-offset ${collapsed ? 'md:ml-[72px]' : 'md:ml-[212px]'}`}>
        <main className="max-w-5xl mx-auto w-full relative z-20 px-4 md:px-6 pt-8 md:pt-16 pb-16">
          {scene.look ? <GlassRoom look={scene.look} dark={dark} railPx={rail}>{notes}</GlassRoom> : notes}
        </main>
      </div>
      <div style={{ display: 'contents', ['--rail' as string]: `${rail}px` }}>
        <Corner dock="fb-dock" button="fb-button" dark={dark} d="M21 11.5a8.4 8.4 0 0 1-9 8.4 9.3 9.3 0 0 1-3.3-.6L3 21l1.8-4.5A8.1 8.1 0 0 1 3.6 11.5 8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4z" />
      </div>
      <Corner dock="qs-dock" button="qs-button" dark={dark} d="M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4" />
    </div>
  );
}

/* ═══ The board ═══ */

function Frame({ scene, w, h, width, still, title }: { scene: Scene; w: number; h: number; width: number; still?: boolean; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const latest = useRef(scene);
  latest.current = scene;
  const send = useCallback(() => ref.current?.contentWindow?.postMessage({ type: MSG, scene: latest.current }, location.origin), []);
  useEffect(send, [scene, send]);
  useEffect(() => {
    const on = (e: MessageEvent) => { if (e.data?.type === READY && e.source === ref.current?.contentWindow) send(); };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [send]);
  const k = width / w;
  return (
    <div className="overflow-hidden rounded-[14px] border border-white/10 bg-black" style={{ width, height: Math.round(h * k) }}>
      <iframe ref={ref} src="/?notesglass=debug&stage=1" title={title} loading={still ? 'lazy' : undefined} tabIndex={still ? -1 : undefined}
        style={{ width: w, height: h, border: 0, display: 'block', transform: `scale(${k})`, transformOrigin: '0 0', pointerEvents: still ? 'none' : undefined }} />
    </div>
  );
}

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex p-1 rounded-lg border border-white/10 bg-white/[0.03]">
      {options.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={`px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${value === id ? 'bg-white text-zinc-900' : 'text-zinc-400 hover:text-white'}`}>{label}</button>
      ))}
    </div>
  );
}

type NumKey = { [K in keyof GlassLook]: GlassLook[K] extends number ? K : never }[keyof GlassLook];
interface Knob { key: NumKey; label: string; min: number; max: number; step: number; unit: string; only?: GlassShape[] }
const KNOBS: Knob[] = [
  { key: 'tint', label: 'Opacity', min: 0.1, max: 1, step: 0.02, unit: '%' },
  { key: 'blur', label: 'Blur', min: 0, max: 40, step: 1, unit: 'px' },
  { key: 'width', label: 'Glass width', min: 720, max: 1400, step: 20, unit: 'px', only: ['tablet', 'sheet', 'feather'] },
  { key: 'gap', label: 'Gap around it', min: 0, max: 60, step: 2, unit: 'px', only: ['tablet'] },
  { key: 'radius', label: 'Corners', min: 0, max: 60, step: 2, unit: 'px', only: ['tablet', 'sheet'] },
  { key: 'bend', label: 'Liquid bend', min: 0, max: 60, step: 2, unit: 'px', only: ['tablet'] },
  { key: 'rim', label: 'Rim thickness', min: 6, max: 60, step: 2, unit: 'px', only: ['tablet'] },
  { key: 'chroma', label: 'Rainbow edge', min: 0, max: 1, step: 0.05, unit: '%', only: ['tablet'] },
  { key: 'frame', label: 'Glass frame', min: 0, max: 40, step: 2, unit: 'px', only: ['tablet'] },
  { key: 'dim', label: 'Dim the campus', min: 0, max: 0.9, step: 0.05, unit: '%' },
];
const show = (k: Knob, v: number) => (k.key === 'width' && v === 0 ? 'Full' : k.unit === '%' ? `${Math.round(v * 100)}%` : `${v}px`);

function Board() {
  const [width, setWidth] = useState(window.innerWidth);
  const [mode, setMode] = useState<'dark' | 'light'>('dark');
  const [campus, setCampus] = useState('iit-bombay');
  const [screen, setScreen] = useState<Screen>('page');
  const [at, setAt] = useState<'top' | 'mid'>('top');
  const [picked, setPicked] = useState<string>(NOTES_GLASS_ID);
  const [look, setLook] = useState<GlassLook>(NOTES_GLASS);
  const [compare, setCompare] = useState(false);
  const [copied, setCopied] = useState(false);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.body.style.background = '#08080A';
    const on = () => setWidth(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);

  const shared = useMemo(() => ({ dark: mode === 'dark', campus, screen, scroll: at === 'mid' }), [mode, campus, screen, at]);
  const main = useMemo<Scene>(() => ({ ...shared, look: compare ? null : look }), [shared, look, compare]);
  const grid = useMemo<Scene[]>(() => LOOKS.map(l => ({ ...shared, look: l.look })), [shared]);

  const pick = (id: string) => {
    setPicked(id); setLook(lookById(id)!); setCompare(false);
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const preset = LOOKS.find(l => l.id === picked)!;
  const tuned = JSON.stringify(look) !== JSON.stringify(preset.look);
  const inApp = `/?notesglass=${tuned ? encodeURIComponent(JSON.stringify(look)) : picked}${campus === 'none' ? '' : `&campus=${campus}`}&access=open`;

  const col = Math.min(1760, width - 48);
  const wide = col >= 1000;
  const panel = 280;
  const phone = wide ? Math.min(230, col * 0.17) : 220;
  const desk = wide ? col - panel - phone - 48 : col;
  const cols = col >= 1200 ? 3 : col >= 760 ? 2 : 1;
  const tile = (col - (cols - 1) * 24) / cols;

  return (
    <div className="min-h-screen text-white font-ui">
      <header className="sticky top-0 z-[100] border-b border-white/[0.06] bg-[#08080A]">
        <div className="mx-auto py-3 flex flex-wrap items-center gap-3" style={{ width: col }}>
          <h1 className="font-display text-xl mr-3">Notes on glass</h1>
          <Seg<'dark' | 'light'> value={mode} options={[['dark', 'Dark'], ['light', 'Light']]} onChange={setMode} />
          <Seg<Screen> value={screen} options={[['page', 'A page'], ['home', 'All notes'], ['empty', 'New page']]} onChange={setScreen} />
          <Seg<'top' | 'mid'> value={at} options={[['top', 'Top'], ['mid', 'Scrolled']]} onChange={setAt} />
          <select value={campus} onChange={e => setCampus(e.target.value)} aria-label="Wallpaper" className="h-[38px] px-3 rounded-lg border border-white/10 bg-[#141418] text-[12px] font-semibold text-zinc-200">
            {CAMPUSES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="none">No wallpaper</option>
          </select>
        </div>
      </header>

      <div className="mx-auto py-6" style={{ width: col }}>
        <div ref={top} className="scroll-mt-20" />
        <div className="flex items-baseline gap-3 mb-4">
          <h2 className="font-display text-2xl">{compare ? 'No glass at all' : preset.name}{tuned && !compare && <span className="text-zinc-500"> · adjusted</span>}</h2>
          <p className="text-[14px] text-zinc-400">{compare ? 'What students see now.' : preset.line}</p>
        </div>
        <div className={`flex gap-6 ${wide ? 'items-start' : 'flex-col'}`}>
          <Frame scene={main} w={1440} h={900} width={desk} title="Laptop" />
          <Frame scene={main} w={390} h={844} width={phone} title="Phone" />
          <aside style={{ width: wide ? panel : '100%' }} className="shrink-0 rounded-[14px] border border-white/10 bg-[#111114] p-4">
            <label className="flex items-center justify-between text-[13px] text-zinc-300 mb-3">Shape
              <select value={look.shape} onChange={e => setLook({ ...look, shape: e.target.value as GlassShape })} className="h-8 px-2 rounded-md border border-white/10 bg-[#1b1b20] text-[12px]">
                <option value="tablet">Tablet</option><option value="sheet">Long sheet</option><option value="feather">Soft column</option><option value="screen">Whole screen</option>
              </select>
            </label>
            {KNOBS.map(k => {
              const off = !!k.only && !k.only.includes(look.shape);
              return (
                <label key={k.key} className={`block mb-2.5 text-[13px] ${off ? 'opacity-30' : ''}`}>
                  <span className="flex justify-between text-zinc-300">{k.label}<span className="tabular-nums text-zinc-500">{show(k, look[k.key])}</span></span>
                  <input type="range" disabled={off} min={k.min} max={k.max} step={k.step} value={k.key === 'width' && !look.width ? k.max : look[k.key]}
                    onChange={e => { const v = Number(e.target.value); setCompare(false); setLook({ ...look, [k.key]: k.key === 'width' && v >= k.max ? 0 : v }); }}
                    className="w-full accent-white" />
                </label>
              );
            })}
            <label className="flex items-center justify-between text-[13px] text-zinc-300 mb-4">Halo round letters
              <input type="checkbox" checked={look.halo} onChange={e => setLook({ ...look, halo: e.target.checked })} className="accent-white w-4 h-4" />
            </label>
            <div className="grid grid-cols-2 gap-2 text-[12px] font-semibold">
              <button type="button" aria-pressed={compare} onClick={() => setCompare(c => !c)} className="h-9 rounded-lg border border-white/15">{compare ? 'Show glass' : 'Compare no glass'}</button>
              <button type="button" disabled={!tuned} onClick={() => setLook(preset.look)} className="h-9 rounded-lg border border-white/15 disabled:opacity-30">Reset</button>
              <button type="button" className="h-9 rounded-lg border border-white/15" onClick={() => {
                void navigator.clipboard.writeText(`${preset.name}${tuned ? ' (adjusted)' : ''}: ${JSON.stringify(look)}`).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }).catch(noop);
              }}>{copied ? 'Copied' : 'Copy settings'}</button>
              <a href={inApp} target="_blank" rel="noreferrer" className="h-9 rounded-lg bg-white text-zinc-900 grid place-items-center">Try in the app</a>
            </div>
          </aside>
        </div>

        <h2 className="font-display text-2xl mt-14 mb-1">All nine</h2>
        <p className="text-[14px] text-zinc-400 mb-6">Click one to open it above and adjust it.</p>
        <div className="grid gap-x-6 gap-y-9" style={{ gridTemplateColumns: `repeat(${cols}, ${tile}px)` }}>
          {LOOKS.map((l, i) => (
            <button key={l.id} type="button" onClick={() => pick(l.id)} className={`text-left rounded-[14px] outline-offset-4 ${picked === l.id ? 'outline outline-2 outline-white' : ''}`}>
              <Frame still scene={grid[i]} w={1440} h={900} width={tile} title={l.name} />
              <span className="block mt-3 text-[15px] font-bold">{i + 1}. {l.name}</span>
              <span className="block mt-0.5 text-[13px] text-zinc-400">{l.line}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function DebugNotesGlass() {
  return new URLSearchParams(location.search).get('stage') === '1' ? <Stage /> : <Board />;
}
