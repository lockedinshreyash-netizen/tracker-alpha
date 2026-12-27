/* ── `?learn=sync` (DEV only) ──
   Two of a student's devices side by side, for learn/sync.ts and
   books/transfer.ts without a database. The board plays the server: it holds
   the sealed rows with learn_push/learn_pull's own rules and passes the
   transfer's messages along. The frames are the real shelf, the real reading
   room, real IndexedDB and a real WebRTC connection.

   The frames load from two addresses (localhost and 127.0.0.1), so each has
   its own storage, as two devices do. "Offline" cuts one off from the server;
   its changes wait and cross when it is back. */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_STATE } from '../state';
import { LearnStore } from './store';
import { LearnSync, type PullRow, type PushResult, type PushRow, type SyncApi } from './sync';
import { useLearnStore } from './useLearnStore';
import { fingerprintOf } from '../books/files';
import { startFileHub, type Signal } from '../books/transfer';
import BooksShelf from '../books/BooksShelf';

const BookRoom = React.lazy(() => import('../books/BookRoom'));
const OWNER = 'dev-sync';

type ToBoard = { sync: 1; dev: string } & (
  | { t: 'rpc'; n: number; fn: 'push' | 'pull'; args: unknown[] }
  | { t: 'signal'; m: unknown }
);

/* ── The board: the server and the line ── */

const Board = () => {
  const [log, setLog] = useState<string[]>([]);
  const [off, setOff] = useState<Record<string, boolean>>({});
  const offRef = useRef(off);
  offRef.current = off;
  const a = useRef<HTMLIFrameElement>(null);
  const b = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const rows = new Map<string, PullRow & { origin: string }>();
    let clock = Date.now() * 1000;
    const say = (s: string) => setLog(l => [`${new Date().toLocaleTimeString()} ${s}`, ...l].slice(0, 200));
    const frames = () => [a.current, b.current].map(f => f?.contentWindow).filter((w): w is Window => !!w);

    const heard = (e: MessageEvent) => {
      const m = e.data as ToBoard;
      if (!m || m.sync !== 1 || !e.source) return;
      const from = e.source as Window;
      if (m.t === 'signal') {
        if (offRef.current[m.dev]) return;
        say(`${m.dev} · ${(m.m as { t: string }).t}`);
        frames().filter(w => w !== from).forEach(w => w.postMessage({ sync: 1, t: 'signal', m: m.m }, '*'));
        return;
      }
      const answer = (result: unknown, error?: string) => from.postMessage({ sync: 1, t: 'rpc', n: m.n, result, error }, '*');
      if (offRef.current[m.dev]) { answer(null, 'offline'); return; }
      if (m.fn === 'pull') {
        const [since, after] = m.args as [string | null, PullRow | null];
        const all = [...rows.values()].sort((x, y) => (x.at < y.at ? -1 : 1));
        const page = all.filter(r => (after ? r.at > after.at : !since || Number(r.at) > Number(since) - 60_000_000)).slice(0, 500);
        say(`${m.dev} pulled ${page.length}`);
        answer(page);
        return;
      }
      const [sent, origin] = m.args as [PushRow[], string];
      const results = sent.map((r): PushResult => {
        const k = `${r.kind}:${r.id}`;
        const cur = rows.get(k);
        if ((cur?.rev ?? 0) !== r.base) {
          if (cur) return { kind: r.kind, id: r.id, status: 'conflict', rev: cur.rev, data: cur.data };
        }
        const rev = (cur?.rev ?? 0) + 1;
        rows.set(k, { kind: r.kind, id: r.id, data: r.data, rev, at: String(++clock), origin });
        return { kind: r.kind, id: r.id, status: 'ok', rev };
      });
      say(`${m.dev} pushed ${results.map(r => `${r.kind} ${r.status}`).join(', ')}`);
      answer(results);
      frames().forEach(w => w.postMessage({ sync: 1, t: 'ring', origin }, '*'));
    };
    window.addEventListener('message', heard);
    return () => window.removeEventListener('message', heard);
  }, []);

  const port = location.port ? `:${location.port}` : '';
  const frame = (dev: 'laptop' | 'phone', host: string, w: string, ref: React.RefObject<HTMLIFrameElement | null>) => (
    <div style={{ flex: w, minWidth: 0 }}>
      <p style={{ display: 'flex', gap: 12, margin: '0 0 6px' }}>
        <b>{dev}</b>
        <label><input type="checkbox" checked={!!off[dev]} onChange={e => {
          const next = { ...off, [dev]: e.target.checked };
          setOff(next);
          offRef.current = next;
          if (!e.target.checked) ref.current?.contentWindow?.postMessage({ sync: 1, t: 'ring', origin: '' }, '*');
        }} /> Offline</label>
      </p>
      <iframe ref={ref} title={dev} src={`${location.protocol}//${host}${port}/?learn=sync&device=${dev}`} allow="screen-wake-lock *" style={{ width: '100%', height: '72vh', border: '1px solid #ccc', borderRadius: 12 }} />
    </div>
  );
  return (
    <div style={{ padding: 16, fontFamily: 'system-ui', fontSize: 13 }}>
      <div style={{ display: 'flex', gap: 16 }}>
        {frame('laptop', 'localhost', '1 1 0', a)}
        {frame('phone', '127.0.0.1', '0 0 390px', b)}
      </div>
      <pre style={{ height: 140, overflow: 'auto', marginTop: 12, fontSize: 11 }}>{log.join('\n')}</pre>
    </div>
  );
};

/* ── A device ── */

/* Both devices hold the same key, as learn_keys would give them. */
const KEY = async () => Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 255);

const board = (dev: string) => {
  let n = 0;
  const waiting = new Map<number, (r: { result: unknown; error?: string }) => void>();
  const rings = new Set<(origin: string) => void>();
  const signals = new Set<(m: unknown) => void>();
  window.addEventListener('message', e => {
    const m = e.data as { sync?: 1; t: string; n: number; result: unknown; error?: string; origin: string; m: unknown };
    if (m?.sync !== 1) return;
    if (m.t === 'rpc') { waiting.get(m.n)?.(m); waiting.delete(m.n); }
    if (m.t === 'ring') rings.forEach(f => f(m.origin));
    if (m.t === 'signal') signals.forEach(f => f(m.m));
  });
  const call = <T,>(fn: 'push' | 'pull', args: unknown[]): Promise<T> => new Promise((resolve, reject) => {
    waiting.set(++n, r => (r.error ? reject(new Error(r.error)) : resolve(r.result as T)));
    parent.postMessage({ sync: 1, dev, t: 'rpc', n, fn, args }, '*');
  });
  const api: SyncApi = {
    push: (rows, origin) => call<PushResult[]>('push', [rows, origin]),
    pull: (since, after) => call<PullRow[]>('pull', [since, after]),
    listen: (origin, ring) => {
      const f = (o: string) => { if (o !== origin) ring(); };
      rings.add(f);
      return () => { rings.delete(f); };
    },
  };
  const signal: Signal = {
    open: heard => { signals.clear(); signals.add(heard); },
    send: m => { parent.postMessage({ sync: 1, dev, t: 'signal', m }, '*'); return true; },
    close: () => signals.clear(),
  };
  return { api, signal };
};

/** A small real PDF, padded with an unused object to weigh `mb`. */
const samplePdf = (name: string, pages: number, mb: number): File => {
  const parts: (string | Uint8Array)[] = [];
  const at: number[] = [];
  let size = 0;
  const add = (x: string | Uint8Array) => { parts.push(x); size += x.length; };
  const obj = (body: string) => { at.push(size); add(`${at.length} 0 obj\n${body}\nendobj\n`); };
  add('%PDF-1.4\n');
  obj('<</Type/Catalog/Pages 2 0 R>>');
  obj(`<</Type/Pages/Count ${pages}/Kids[${Array.from({ length: pages }, (_, i) => `${4 + i * 2} 0 R`).join(' ')}]>>`);
  obj('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>');
  for (let i = 0; i < pages; i++) {
    const text = `BT /F1 28 Tf 60 700 Td (${name}, page ${i + 1}) Tj 0 -60 Td (A body at rest stays at rest.) Tj ET`;
    obj(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`);
    obj(`<</Length ${text.length}>>stream\n${text}\nendstream`);
  }
  const pad = new Uint8Array(Math.round(mb * 1024 * 1024));
  for (let i = 0; i < pad.length; i += 65536) crypto.getRandomValues(pad.subarray(i, Math.min(pad.length, i + 65536)));
  at.push(size);
  add(`${at.length} 0 obj\n<</Length ${pad.length}>>stream\n`);
  add(pad);
  add('\nendstream\nendobj\n');
  const xref = size;
  add(`xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${at.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new File(parts as BlobPart[], `${name}.pdf`, { type: 'application/pdf' });
};

/** Gives the shelf's own file picker a file, as a student choosing one would. */
const pick = (file: File) => {
  const input = document.querySelector<HTMLInputElement>('input[type=file]');
  if (!input) return;
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
};

const Opened = ({ store }: { store: LearnStore }) => {
  React.useSyncExternalStore(store.subscribe, store.getVersion);
  const [reading, setReading] = useState<{ id: string; page?: number } | null>(null);
  const lib = store.getLibrary();
  const book = reading ? lib.books[reading.id] : null;
  return (
    <>
      <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', fontSize: 12, marginBottom: 12 }}>
        <b>{store.getStatus().sync}</b>
        <button type="button" onClick={() => pick(samplePdf('Newton', 12, 0.1))}>Small PDF</button>
        <button type="button" onClick={() => pick(samplePdf('Halliday', 60, 80))}>80 MB PDF</button>
        <span>marks {Object.values(lib.bookMarks).filter(m => !m.deletedAt).length} · {Object.values(lib.bookProgress).map(p => `p.${p.page}`).join(' ')}</span>
      </p>
      <BooksShelf store={store} dark={false} examPreference="JEE" currentClass={11} switcher={null} onOpen={(id, page) => setReading({ id, page })} />
      {book && !book.deletedAt && (
        <React.Suspense fallback={null}>
          <BookRoom
            key={book.id} store={store} book={book} startPage={reading?.page} dark={false} onClose={() => setReading(null)}
            timer={DEFAULT_STATE.timer} otherSession={null as never} onStartClock={() => false} onOpenToday={() => undefined} onWatching={() => undefined}
          />
        </React.Suspense>
      )}
    </>
  );
};

const Device = ({ dev }: { dev: string }) => {
  const line = useMemo(() => board(dev), [dev]);
  const { opened } = useLearnStore(OWNER, KEY, line.api);
  useEffect(() => startFileHub(OWNER, line.signal), [line]);
  return (
    <div style={{ padding: 16 }}>
      {opened.kind === 'open' ? <Opened store={opened.store} /> : <p>{opened.kind}</p>}
    </div>
  );
};

/* ── The engine under pressure ──
   `&stress=1`: three stores on one fake server, random edits, one of them
   often offline. They must end up identical, and quiet. */

const Stress = () => {
  const [out, setOut] = useState('running');
  useEffect(() => { void stress().then(setOut, e => setOut(`FAILED ${e?.stack ?? e}`)); }, []);
  return <pre id="stress">{out}</pre>;
};

const stress = async (): Promise<string> => {
  const { canon, ROW_KINDS } = await import('./merge');
  const rows = new Map<string, PullRow>();
  const rings = new Map<string, () => void>();
  const down = new Set<number>();
  let clock = 1_000_000_000;
  let pushes = 0;
  const api = (i: number): SyncApi => ({
    push: async (sent, origin) => {
      await new Promise(r => setTimeout(r, Math.random() * 30));
      if (down.has(i)) throw new Error('offline');
      pushes++;
      const res = sent.map((r): PushResult => {
        const cur = rows.get(`${r.kind}:${r.id}`);
        if (cur && cur.rev !== r.base) return { kind: r.kind, id: r.id, status: 'conflict', rev: cur.rev, data: cur.data };
        const rev = (cur?.rev ?? 0) + 1;
        rows.set(`${r.kind}:${r.id}`, { kind: r.kind, id: r.id, data: r.data, rev, at: String(++clock) });
        return { kind: r.kind, id: r.id, status: 'ok', rev };
      });
      rings.forEach((f, o) => { if (o !== origin) f(); });
      return res;
    },
    pull: async (since, after) => {
      await new Promise(r => setTimeout(r, Math.random() * 30));
      if (down.has(i)) throw new Error('offline');
      return [...rows.values()].sort((a, b) => Number(a.at) - Number(b.at))
        .filter(r => (after ? Number(r.at) > Number(after.at) : !since || Number(r.at) > Number(since) - 50)).slice(0, 500);
    },
    listen: (origin, ring) => { rings.set(origin, ring); return () => { rings.delete(origin); }; },
  });
  const run = Math.random().toString(36).slice(2, 8);
  const stores = await Promise.all([0, 1, 2].map(i => LearnStore.open(`dev-stress-${run}-${i}`, KEY)));
  const syncs = stores.map((s, i) => new LearnSync(s, api(i)));
  syncs.forEach(s => s.start());
  const pickOne = <T,>(xs: T[]): T | undefined => xs[Math.floor(Math.random() * xs.length)];
  const vids = Array.from({ length: 12 }, (_, i) => `vid${String(i).padStart(8, '0')}`);
  const prints = await Promise.all(Array.from({ length: 6 }, (_, i) => fingerprintOf(new Blob([`f${i}`]))));
  for (let step = 0; step < 400; step++) {
    const i = Math.floor(Math.random() * 3);
    const s = stores[i];
    const lib = s.getLibrary();
    const l = pickOne(Object.values(lib.lectures).filter(x => !x.deletedAt));
    const b = pickOne(Object.values(lib.books).filter(x => !x.deletedAt));
    const dice = Math.floor(Math.random() * 9);
    if (dice === 0) s.addLecture({ videoId: pickOne(vids)!, title: `T${step}`, titleSource: 'student', subject: 'Physics' });
    else if (dice === 1 && l) s.updateLecture(l.id, { title: `E${step}` });
    else if (dice === 2 && l && Math.random() < 0.4) s.deleteLecture(l.id);
    else if (dice === 3 && l) s.recordWatch(l.id, { from: step, to: step + 40, position: step + 40, duration: 1000 });
    else if (dice === 4) s.addBook({ title: `B${step}`, kind: 'module', subject: 'Physics', cover: { design: 'x', finish: 'ink' }, fingerprint: pickOne(prints)!, pages: 100, bytes: 1000 } as never);
    else if (dice === 5 && b) s.addBookMark({ bookId: b.id, page: 1 + (step % 90), kind: 'bookmark' } as never);
    else if (dice === 6 && b) s.recordReading(b.id, { page: 1 + (step % 90), offset: 0, seen: [1, 1 + (step % 90)] });
    else if (dice === 7 && b && Math.random() < 0.3) s.deleteBook(b.id);
    else if (dice === 8) { if (down.has(i)) down.delete(i); else if (down.size < 2) down.add(i); }
    await new Promise(r => setTimeout(r, Math.random() * 40));
  }
  down.clear();
  const text = () => stores.map(s => canon(ROW_KINDS.map(k => s.getLibrary()[k])));
  const until = Date.now() + 45_000;
  for (;;) {
    rings.forEach(f => f());
    await new Promise(r => setTimeout(r, 2500));
    const t = text();
    if (t[0] === t[1] && t[1] === t[2] && !stores.some(s => s.hasUnsent())) break;
    if (Date.now() > until) {
      const bad: string[] = [];
      for (const k of ROW_KINDS) {
        for (const id of new Set(stores.flatMap(s => Object.keys(s.getLibrary()[k])))) {
          const v = stores.map(s => canon((s.getLibrary()[k] as unknown as Record<string, unknown>)[id]));
          if (new Set(v).size > 1) bad.push([`${k}:${id} server rev ${rows.get(`${k}:${id}`)?.rev}`, ...v.map((x, i) => `${stores[i].knownRev(k, id)} ${x}`)].join('\n  '));
        }
      }
      return `FAILED: shelves differ (${stores.map(s => s.hasUnsent())})\n${bad.slice(0, 6).join('\n')}`;
    }
  }
  const before = pushes;
  await new Promise(r => setTimeout(r, 3000));
  await Promise.all(stores.map(s => s.flush()));
  // What is on disk must be what is on screen.
  await Promise.all(syncs.map(s => s.stop()));
  const last = text()[0];
  stores.forEach(s => s.close());
  const again = await LearnStore.open(`dev-stress-${run}-0`, KEY);
  const same = canon(ROW_KINDS.map(k => again.getLibrary()[k])) === last;
  const unsent = again.hasUnsent();
  again.close();
  const lib = again.getLibrary();
  const numbers = Object.values(lib.lectures).filter(x => !x.deletedAt).map(x => x.catalogueNo);
  const ok = same && !unsent && pushes === before && new Set(numbers).size === numbers.length;
  return `${ok ? 'PASSED' : 'FAILED'}: identical, reopened same ${same}, unsent ${unsent}, quiet ${pushes === before}, rows ${rows.size}, pushes ${pushes}, numbers unique ${new Set(numbers).size === numbers.length}`;
};

const DebugSync = () => {
  const q = new URLSearchParams(location.search);
  const dev = q.get('device');
  return q.get('stress') ? <Stress /> : dev ? <Device dev={dev} /> : <Board />;
};

export default DebugSync;
