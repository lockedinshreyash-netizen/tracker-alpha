/* ── Dev-only: `?assistant=debug` ──
   The chat on made-up students with canned answers: no key, no network.
   Type "limit", "full", "busy", "offline", "setup" or "error" for that
   failure, "wrong" for a made-up number, "help" for the model asking for the
   help message. Close it to see every slime animation on a loop.
   `&theme=light`. */

import React, { useState } from 'react';
import ChatPanel from './ChatPanel';
import MascotButton, { Mascot } from './Mascot';
import { ACTIONS } from './slime';
import type { Ask, Failure } from './api';
import { students } from './fixtures';

const FAILS: Record<string, Failure> = { limit: 'limit', full: 'full', busy: 'busy', offline: 'offline', setup: 'not-set-up', error: 'error' };
const once = new Set<string>();

const fake: Ask = async (facts, messages) => {
  await new Promise(r => setTimeout(r, 700));
  const said = messages[messages.length - 1].content.toLowerCase().trim();
  const reason = FAILS[said];
  // Fails the first time, works on Try again.
  if (reason && !once.has(said)) { once.add(said); return { ok: false, reason }; }
  if (said === 'help') return { ok: true, reply: '[[HELP]]', remaining: 41 };
  if (said === 'wrong') return { ok: true, reply: 'You studied 93 hours last week and did 412 questions.', remaining: 41 };
  const today = /TODAY: (.*?)\./.exec(facts.replace(/(\d)\.(\d)/g, '$1·$2'))?.[1].replace(/·/g, '.') ?? '';
  return { ok: true, reply: `Today: ${today}.\n\nThat is where you stand. Start with the first pick, finish it, then come back and tell me.`, remaining: 41 };
};

export default function DebugAssistant() {
  const all = students();
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(true);
  const dark = new URLSearchParams(location.search).get('theme') !== 'light';
  return (
    <div style={{ minHeight: '100vh', padding: 24, background: dark ? '#0B0B0D' : '#F2F0EC', color: dark ? '#fff' : '#111', fontFamily: 'system-ui' }}>
      <h1 className="font-display" style={{ fontSize: 40 }}>Today</h1>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '16px 0' }}>
        {all.map((s, n) => <button key={s.name} onClick={() => { setI(n); setOpen(true); }} style={{ padding: '8px 14px', border: '1px solid #888', borderRadius: 8, fontWeight: n === i ? 700 : 400 }}>{s.name}</button>)}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, marginTop: 48, ['--px' as any]: 4 }}>
        {ACTIONS.map(a => <div key={a}><Mascot doing={a} />{a}</div>)}
      </div>
      {!open && <MascotButton dark={dark} calm={false} shifted={false} onOpen={() => setOpen(true)} />}
      {open && <ChatPanel key={i} state={all[i].state} dark={dark} owner={`debug-${i}`} ask={fake} onClose={() => setOpen(false)} />}
    </div>
  );
}
