/* ── Ask Alpha ──
   A floating glass panel over any tab, opened by the slime (a sheet from the bottom on a phone),
   built like Learn's Discover: LiquidGlass, a light unblurred scrim as its
   sibling, the list scrolling on an inner wrapper.

   Reads AppState and never writes it. The facts are worked out at the moment
   of sending, so a session logged mid-chat is in the next answer. A message
   that shows signs of self-harm is never sent anywhere: the fixed help
   message answers it here. A private test for now, so numbers with no source
   are pointed out, and "What Alpha sees" shows exactly what is sent. */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Overlay } from '../ui/kit';
import LiquidGlass from '../ui/LiquidGlass';
import { generateId } from '../utils';
import type { AppState } from '../types';
import { askAlpha, FAILURE_COPY, type Ask, type Failure } from './api';
import { loadChat, MAX_CHARS, readReply, saveChat, toSend, type Turn } from './chat';
import { HELP_MESSAGE, needsHelp, strayNumbers } from './check';
import { buildFacts } from './facts';
import { Mascot } from './Mascot';
import './assistant.css';

const STARTERS = ['How am I doing?', 'What should I study now?', 'Am I on track?', 'I have 1 hour. What do I do?'];

interface Props {
  state: AppState;
  dark: boolean;
  /** The account id: chats are kept per account on this device. */
  owner: string;
  onClose: () => void;
  /** Swapped by the debug screen. */
  ask?: Ask;
}

export default function ChatPanel({ state, dark, owner, onClose, ask = askAlpha }: Props) {
  const [turns, setTurns] = useState<Turn[]>(() => loadChat(owner));
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [showFacts, setShowFacts] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const busyRef = useRef(false);

  const keep = (next: Turn[]) => { setTurns(next); saveChat(owner, next); };

  // `list` ends with the student's message.
  const run = async (list: Turn[]) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setFailure(null);
    const facts = buildFacts(stateRef.current);
    const sent = toSend(list);
    const res = await ask(facts, sent).catch(() => ({ ok: false as const, reason: 'error' as const, reply: undefined, remaining: undefined }));
    busyRef.current = false;
    setLoading(false);
    if (!res.ok) { setFailure(res.reason); return; }
    const { text, help } = readReply(res.reply);
    const stray = help ? [] : strayNumbers(text, [facts, ...sent.map(m => m.content)]);
    keep([...list, { id: generateId(), role: 'assistant', text, at: Date.now(), ...(help ? { help } : {}), ...(stray.length ? { stray } : {}) }]);
    if (res.remaining !== null) setRemaining(res.remaining);
  };

  const say = (raw: string) => {
    const text = raw.trim().slice(0, MAX_CHARS);
    if (!text || busyRef.current) return;
    setDraft('');
    setShowFacts(false);
    const list: Turn[] = [...turns, { id: generateId(), role: 'user', text, at: Date.now() }];
    if (needsHelp(text)) {
      setFailure(null);
      keep([...list, { id: generateId(), role: 'assistant', text: HELP_MESSAGE, at: Date.now(), help: true }]);
      return;
    }
    keep(list);
    void run(list);
  };

  useEffect(() => {
    // Not on a touch screen: the keyboard would cover the chat before it is read.
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    /* The box is at the bottom, where a phone's keyboard opens: the panel is
       laid out in what is left of the screen. */
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv || !rootRef.current) return;
      rootRef.current.style.height = `${vv.height}px`;
      rootRef.current.style.top = `${vv.offsetTop}px`;
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = showFacts ? 0 : el.scrollHeight;
  }, [turns, loading, failure, showFacts]);

  // The box grows with the message, to a point.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [draft]);

  const last = turns[turns.length - 1];
  // Also after a reload that lost the answer.
  const unanswered = !loading && last?.role === 'user';
  const copy = failure ? FAILURE_COPY[failure] : null;

  return (
    <Overlay>
      <div ref={rootRef} className="as" data-theme={dark ? 'dark' : 'light'} role="dialog" aria-modal="true" aria-label="Ask Alpha">
        <div className="as-scrim" onClick={onClose} />
        <LiquidGlass dark={dark} radius={24} variant="panel" bezel={18} strength={20} className="as-panel lg-pop">
          <div className="as-head">
            <Mascot className="as-slime" />
            <span className="as-title">Ask Alpha</span>
            <span className="as-tag">Test</span>
            <span className="as-gap" />
            {turns.length > 0 && (
              <button type="button" className="as-link" disabled={loading} onClick={() => { keep([]); setFailure(null); setShowFacts(false); inputRef.current?.focus(); }}>New chat</button>
            )}
            <button type="button" className="as-x" onClick={onClose} aria-label="Close">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>

          <div ref={listRef} className="as-body">
            {showFacts ? (
              <div className="as-facts">
                <p>This goes with every message, plus the last few messages. No name, email or notes.</p>
                <pre>{buildFacts(state)}</pre>
              </div>
            ) : (
              <>
                {turns.length === 0 && (
                  <div className="as-empty">
                    <p className="as-hello">What do you want to know?</p>
                    <p className="as-sub">Alpha can see your hours, tasks, plan, syllabus and mocks. It can't change anything, and it won't solve questions.</p>
                    <div className="as-chips">
                      {STARTERS.map(s => <button key={s} type="button" onClick={() => say(s)}>{s}</button>)}
                    </div>
                  </div>
                )}
                <div role="log" aria-live="polite" className="as-log">
                  {turns.map(t => (
                    <div key={t.id} className={`as-turn as-${t.role}${t.help ? ' as-help' : ''}`}>
                      <p>{t.text}</p>
                      {t.help && (
                        <div className="as-calls">
                          <a href="tel:14416">Call 14416</a>
                          <a href="tel:112">Call 112</a>
                        </div>
                      )}
                      {!!t.stray?.length && (
                        <small>Not in your data: {t.stray.join(', ')}. Could be advice, could be made up.</small>
                      )}
                    </div>
                  ))}
                  {loading && <div className="as-turn as-assistant as-wait" aria-label="Alpha is answering"><Mascot doing="read" /></div>}
                </div>
                {unanswered && (
                  <div className="as-fail" role="status">
                    <span>{copy?.text ?? "This one didn't get an answer."}</span>
                    {(copy?.retry ?? true) && <button type="button" onClick={() => void run(turns)}>Try again</button>}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="as-foot">
            <div className="as-box">
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                maxLength={MAX_CHARS}
                placeholder="Ask about your studying"
                aria-label="Message"
                onChange={e => setDraft(e.target.value)}
                onKeyDown={e => {
                  // Not mid-word in a Hindi or other composing keyboard.
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); say(draft); }
                }}
              />
              <button type="button" className="as-send" disabled={!draft.trim() || loading} onClick={() => say(draft)} aria-label="Send">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
              </button>
            </div>
            <div className="as-note">
              <span>Groq writes the answers. Chats are saved only on this device.{remaining !== null ? ` ${remaining} left today.` : ''}</span>
              <button type="button" className="as-link" onClick={() => setShowFacts(v => !v)}>{showFacts ? 'Back to chat' : 'What Alpha sees'}</button>
            </div>
          </div>
        </LiquidGlass>
      </div>
    </Overlay>
  );
}
