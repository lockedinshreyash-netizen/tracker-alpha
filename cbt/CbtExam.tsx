/* ── The exam ──
   NTA's computer-based test, closely enough that the real one feels familiar:
   subject tabs, a numbered palette in NTA's five states, Save & Next, Mark for
   Review & Next, Clear Response, an on-screen keypad for numericals and a
   clock that auto-submits at zero.

   The rule that matters most is NTA's own: **an answer counts only once it is
   saved.** Picking an option and moving on with Next or the palette drops it,
   exactly as it does in the hall. Getting that habit wrong in practice is how
   marks go missing in the exam.

   The clock counts time on screen, not wall time. A paper reopened with no
   time left is submitted on the spot.

   With a time cap (`blueprint.capSecs`, cap.ts) every question also has its
   own clock. When it runs out, the pick on screen is saved and the question
   closes for good. A mock then opens the next one; practice stays put and
   shows the answer (`onReveal`, which the server only answers for practice).

   Practice works differently on purpose. A pick is kept as it is made, and
   **Check answer** marks it on the spot: the answer is fetched first, and only
   then is the question locked, so a dropped connection leaves the pick free
   and says so. A checked question keeps its outcome (`Resp.c`) and its clock
   stops. There is no saving and no marking for review.

   Responses are written to localStorage on every change (a refresh or a
   crashed tab loses nothing) and handed to `onProgress` every minute, on a
   subject change and when the tab hides. The paper is written to the database
   in full once, at submit. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BankQuestion, Cap, CbtPaper, CbtSubject, Marking, MixExam, QAnswer, QKind, Resp, RespStatus, markingOf, modeOf } from './types';
import { EMPTY_RESP, PracticeMark, answerText, checkPick, clock, isRightOption, outcomeOf, practiceMark, statusCounts } from './score';
import Credits from './Credits';
import { MIX, STYLES } from './styles';
import { CAPS, bank, canChooseCap, capLabel, capLeft, capMsFor, capText, chooseCap, isClosed, nextOpen } from './cap';
import Tex, { LooseFigures } from './Tex';
import { usePreload } from './figures';
import { Chip, Overlay, Switch, btn, subjectDot, tokens } from '../mocks/ui';
import { OPTION_LETTERS } from '../mocks/model';

interface Props {
  paper: CbtPaper;
  questions: Map<string, BankQuestion>;
  dark: boolean;
  /** Periodic save while the paper runs. `usedMs` is the clock: time on screen. */
  onProgress: (responses: Record<string, Resp>, startedAt: string, usedMs: number, cap?: Cap | null) => void;
  onSubmit: (responses: Record<string, Resp>, startedAt: string, usedMs: number, cap?: Cap | null) => void;
  /** Leave without submitting. The clock stops until the paper is opened again. */
  onLeave: () => void;
  /** One question's answer, in practice: checked, or out of time. Absent: it is read off the question. */
  onReveal?: (questionId: string) => Promise<QAnswer | null>;
}

interface Slot { id: string; subject: CbtSubject; n: number; section: SectionLetter; marking: Marking; from?: MixExam }
type SectionLetter = 'A' | 'B' | 'C';
type Pick = Resp['a'];

const KIND_LABEL: Record<QKind, string> = { mcq: 'Single correct', multi: 'One or more correct', numerical: 'Numerical value' };
/** "+4 / -1", "+1, no negatives", "+4 / -2, partial marks". */
const marksLabel = (m: Marking) => `+${m.right}${m.wrong ? ` / ${m.wrong}` : ', no negatives'}${m.partial ? ', partial marks' : ''}`;
const samePick = (a: Pick, b: Pick) => a === b || (Array.isArray(a) && Array.isArray(b) && a.join() === b.join())

const runKey = (id: string) => `cbt_run_v1:${id}`;
const readRun = (id: string): { responses: Record<string, Resp>; idx: number; startedAt?: string; usedMs?: number; cap?: Cap | null } | null => {
  try { const raw = localStorage.getItem(runKey(id)); return raw ? JSON.parse(raw) : null; } catch { return null; }
};
export const clearRun = (id: string) => { try { localStorage.removeItem(runKey(id)); } catch { /* nothing to clear */ } };

const NUMERIC = /^-?\d{0,7}(\.\d{0,3})?$/;

/* ── Palette marks, in NTA's shapes ── */

const STATUS_LABEL: Record<RespStatus, string> = {
  nv: 'Not visited',
  na: 'Not answered',
  ans: 'Answered',
  mr: 'Marked for review',
  amr: 'Answered & marked (counts)',
};

const markStyle = (s: RespStatus, dark: boolean): React.CSSProperties => {
  const base: React.CSSProperties = { width: 40, height: 36, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, position: 'relative' };
  switch (s) {
    case 'ans': return { ...base, background: '#16a34a', color: '#fff', clipPath: 'polygon(50% 0, 100% 28%, 100% 100%, 0 100%, 0 28%)' };
    case 'na': return { ...base, background: '#e11d48', color: '#fff', clipPath: 'polygon(0 0, 100% 0, 100% 72%, 50% 100%, 0 72%)' };
    case 'mr':
    case 'amr': return { ...base, width: 36, background: '#7c3aed', color: '#fff', borderRadius: 999 };
    default: return { ...base, borderRadius: 6, background: dark ? 'rgba(255,255,255,0.06)' : '#f4f4f5', color: dark ? '#a1a1aa' : '#52525b', border: `1px solid ${dark ? 'rgba(255,255,255,0.1)' : '#e4e4e7'}` };
  }
};

const Mark: React.FC<{ s: RespStatus; dark: boolean; children: React.ReactNode; current?: boolean }> = ({ s, dark, children, current }) => (
  <span className="relative inline-flex">
    <span style={markStyle(s, dark)}>{children}</span>
    {s === 'amr' && <span className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full bg-[#16a34a] border-2" style={{ borderColor: dark ? '#111114' : '#fff' }} />}
    {current && <span className="absolute -inset-1 rounded-lg border-2 pointer-events-none" style={{ borderColor: dark ? '#fff' : '#18181b' }} />}
  </span>
);

/* ── Practice's own palette: how each question went ── */

const PRACTICE_LABEL: Record<PracticeMark, string> = {
  right: 'Right', wrong: 'Wrong', partial: 'Partly right', ans: 'Not checked', na: 'Not answered', nv: 'Not seen',
};

const PracticeTile = ({ m, dark, children, current }: { m: PracticeMark; dark: boolean; children?: React.ReactNode; current?: boolean }) => {
  const fill = { right: '#16a34a', wrong: '#e11d48', partial: '#b45309' }[m as string];
  const line = dark ? 'rgba(255,255,255,0.1)' : '#e4e4e7';
  const strong = dark ? '#ffffff' : '#18181b';
  return (
    <span className="relative inline-flex">
      <span
        className="inline-flex items-center justify-center w-10 h-9 rounded-md text-[12px] font-extrabold tabular-nums"
        style={fill ? { background: fill, color: '#fff' }
          : m === 'ans' ? { border: `2px solid ${strong}`, color: strong }
            : { border: `1px ${m === 'na' ? 'dashed' : 'solid'} ${m === 'na' ? (dark ? '#71717a' : '#a1a1aa') : line}`, background: m === 'nv' ? (dark ? 'rgba(255,255,255,0.06)' : '#f4f4f5') : 'transparent', color: dark ? '#a1a1aa' : '#52525b' }}
      >
        {children}
      </span>
      {current && <span className="absolute -inset-1 rounded-lg border-2 pointer-events-none" style={{ borderColor: strong }} />}
    </span>
  );
};

/** Check and Next share one place on screen: a double tap on Check must not skip the result. */
const RESULT_HOLD_MS = 450;
/** A check that gets no reply gives the question back. */
const CHECK_WAIT_MS = 12_000;

const CbtExam: React.FC<Props> = ({ paper: built, questions, dark, onProgress, onSubmit, onLeave, onReveal }) => {
  const t = tokens(dark);

  /* A real shift picks its time cap on the start screen. This device's choice
     wins, unless the paper was already started somewhere else. */
  const saved = useMemo(() => readRun(built.id), [built.id]);
  const [capChoice, setCapChoice] = useState<Cap | null | undefined>(() =>
    (built.startedAt && !saved?.startedAt) || saved?.cap === undefined ? built.capChoice : saved.cap);
  const paper = useMemo<CbtPaper>(() => ({ ...built, blueprint: chooseCap(built.blueprint, capChoice) }), [built, capChoice]);

  /* ── The paper, flattened ── */
  const slots = useMemo<Slot[]>(() => {
    const out: Slot[] = [];
    const multi = paper.blueprint.sections.some(s => s.kind === 'multi');
    const letter: Record<QKind, SectionLetter> = { mcq: 'A', multi: 'B', numerical: multi ? 'C' : 'B' };
    const nBySubject = new Map<CbtSubject, number>();
    paper.blueprint.sections.forEach(sec => sec.ids.forEach(id => {
      const n = (nBySubject.get(sec.subject) ?? 0) + 1;
      nBySubject.set(sec.subject, n);
      out.push({ id, subject: sec.subject, n, section: letter[sec.kind], marking: markingOf(paper.blueprint, sec), from: sec.from });
    }));
    return out;
  }, [paper]);
  const subjects = useMemo(() => Array.from(new Set(slots.map(s => s.subject))), [slots]);

  /* ── State ── */
  const [phase, setPhase] = useState<'instructions' | 'exam' | 'confirm'>(paper.startedAt || saved?.startedAt ? 'exam' : 'instructions');
  const [startedAt, setStartedAt] = useState<string | null>(paper.startedAt ?? saved?.startedAt ?? null);
  const [responses, setResponses] = useState<Record<string, Resp>>(() => ({ ...paper.responses, ...(saved?.responses ?? {}) }));
  const [idx, setIdx] = useState(() => Math.min(saved?.idx ?? 0, Math.max(0, slots.length - 1)));
  const draftFor = (i: number): Pick => (slots[i] ? responses[slots[i].id]?.a ?? null : null);
  const [draft, setDraft] = useState<Pick>(() => draftFor(idx));
  const [now, setNow] = useState(() => Date.now());
  const practice = modeOf(paper) === 'practice';
  const durationMs = paper.blueprint.durationMins * 60_000;
  const cap = paper.blueprint.capSecs;
  const capById = useMemo(() => new Map(slots.map(s => [s.id, capMsFor(cap, s.subject)])), [slots, cap]);
  const closedIn = (r: Record<string, Resp>, id: string) => isClosed(r[id], capById.get(id) ?? null);
  /** Nothing left to do on it: out of time, or checked. */
  const doneIn = (r: Record<string, Resp>, id: string) => !!r[id]?.c || closedIn(r, id);
  /** The question whose answer is being fetched. Its clock waits. */
  const [checking, setChecking] = useState<string | null>(null);
  const checkingRef = useRef<string | null>(null);
  const [checkFailed, setCheckFailed] = useState<string | null>(null);
  const checkedAt = useRef(0);
  const draftRef = useRef<Pick>(draft);
  draftRef.current = draft;

  /* ── The clock: time on screen, not wall time ──
     `banked` is time already counted; `segment` is when the current stretch
     on screen began (null while hidden, left or not started). Hiding the tab,
     closing it or leaving the paper banks the stretch and saves, so the clock
     stands still until the student is back. On disk every 5 s, so a tab the
     browser kills without warning loses at most that. Papers from before this
     (no usedMs) count their wall time once, capped at the paper's length. */
  const banked = useRef<number>(Math.max(
    saved?.usedMs ?? 0,
    paper.usedMs ?? (paper.startedAt ? Math.min(durationMs, Math.max(0, Date.now() - Date.parse(paper.startedAt))) : 0),
  ));
  const segment = useRef<number | null>(null);
  const used = (at = Date.now()) => banked.current + (segment.current === null ? 0 : Math.max(0, at - segment.current));
  const pauseClock = () => { banked.current = used(); segment.current = null; };
  const runClock = () => { if (segment.current === null) segment.current = Date.now(); };
  const [paletteOpen, setPaletteOpen] = useState(false);
  const enteredAt = useRef(Date.now());
  const submitted = useRef(false);
  const responsesRef = useRef(responses);
  responsesRef.current = responses;
  const idxRef = useRef(idx);
  idxRef.current = idx;

  // Every figure in the paper, fetched while the instructions are read.
  const allFigures = useMemo(() => slots.flatMap(s => questions.get(s.id)?.figures ?? []), [slots, questions]);
  const preload = usePreload(allFigures);

  const slot = slots[idx];
  const capMs = slot ? capById.get(slot.id) ?? null : null;
  const q = slot ? questions.get(slot.id) : undefined;
  const resp = slot ? responses[slot.id] ?? EMPTY_RESP : EMPTY_RESP;
  const spentMs = used(now);
  const left = durationMs - spentMs;

  /* Timed halves (MHT CET). Which half you are in is read off the clock, so it
     survives leaving and reopening with nothing stored; starting the next one
     early moves the clock to its start. A subject outside it can't be opened. */
  const { parts } = paper.blueprint;
  const ends = useMemo(() => (parts ?? []).map((_, i, ps) => ps.slice(0, i + 1).reduce((a, p) => a + p.mins, 0) * 60_000), [parts]);
  const part = Math.max(0, Math.min(ends.length - 1, ends.filter(e => spentMs >= e).length));
  const inPart = (i: number) => !parts || !slots[i] || parts[part].subjects.includes(slots[i].subject);
  const partLeft = parts ? ends[part] - spentMs : left;
  const nextPart = parts?.[part + 1];

  /* Opening a question shows its saved answer; anything picked and not saved
     is gone the moment you look away — NTA's rule. Set in the same update as
     the move, never in an effect after it: a fast double-press of "Mark for
     Review & Next" would otherwise land on the next question while it still
     held the last one's pick, and save it there. */
  const moveTo = (i: number) => {
    setIdx(i);
    setDraft(draftFor(i));
    enteredAt.current = Date.now();
  };
  useEffect(() => { enteredAt.current = Date.now(); }, [phase]);

  // First visit turns "not visited" into "not answered".
  useEffect(() => {
    if (phase !== 'exam' || !slot) return;
    setResponses(r => {
      const cur = r[slot.id] ?? EMPTY_RESP;
      return { ...r, [slot.id]: { ...cur, s: cur.s === 'nv' ? 'na' : cur.s, v: cur.v + 1 } };
    });
  }, [idx, phase, slot]);

  // Every change is on disk before the next paint.
  useEffect(() => {
    try { localStorage.setItem(runKey(paper.id), JSON.stringify({ responses, idx, startedAt, usedMs: used(), cap: capChoice })); } catch { /* storage full or blocked: the minute save still runs */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [responses, idx, startedAt, paper.id, capChoice]);

  /* Time on the current question is taken once, outside any state updater —
     StrictMode runs updaters twice, and a clock read inside one would bank
     the time on the first run and nothing on the second. */
  const takeSpent = (): number => {
    const spent = Date.now() - enteredAt.current;
    enteredAt.current = Date.now();
    // Time on the submit screen belongs to no question.
    return phase === 'exam' ? Math.max(0, spent) : 0;
  };
  const addTime = (r: Record<string, Resp>, id: string | undefined, ms: number): Record<string, Resp> => {
    if (!id || !ms || checkingRef.current === id) return r;
    return { ...r, [id]: bank(r[id] ?? EMPTY_RESP, ms, capById.get(id) ?? null) };
  };

  const submit = useCallback(() => {
    if (submitted.current || !startedAt) return;
    submitted.current = true;
    const spent = takeSpent();
    pauseClock();
    onSubmit(addTime(responsesRef.current, slot?.id, spent), startedAt, banked.current, capChoice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSubmit, startedAt, slot, phase, capChoice]);

  // The clock: a tick to redraw, the run on disk every 5 s, and a stop while the paper is out of sight.
  useEffect(() => {
    if (phase === 'instructions') return;
    if (document.visibilityState === 'visible') runClock();
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const disk = window.setInterval(() => {
      try { localStorage.setItem(runKey(paper.id), JSON.stringify({ responses: responsesRef.current, idx, startedAt, usedMs: used(), cap: capChoice })); } catch { /* the next save tries again */ }
    }, 5000);
    return () => { window.clearInterval(tick); window.clearInterval(disk); pauseClock(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, idx]);

  /* The question's own clock. A timeout lands on the exact end, so the seconds
     between ticks never eat into the paper's total. Runs before the submit
     effect: at the end of a capped paper the last pick is saved, then handed in. */
  const checked = !!resp.c;
  const liveMs = phase === 'exam' && segment.current !== null && !checked && checking !== slot?.id ? Math.max(0, now - enteredAt.current) : 0;
  const closed = isClosed(resp, capMs);
  const done = closed || checked;
  const questionLeft = capMs === null ? 0 : capLeft(resp, capMs, liveMs);
  useEffect(() => {
    if (capMs === null || phase !== 'exam' || !slot || segment.current === null) return;
    const cur = responsesRef.current[slot.id];
    if (cur?.c || checkingRef.current === slot.id || isClosed(cur, capMs)) return;
    const rest = capLeft(cur, capMs, Date.now() - enteredAt.current);
    if (rest > 0) {
      const id = rest < 1500 ? window.setTimeout(() => setNow(Date.now()), rest + 5) : 0;
      return () => window.clearTimeout(id);
    }
    closeQuestion();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, phase, idx, capMs, checking]);
  useEffect(() => {
    if (practice || phase === 'instructions' || !startedAt || left > 0) return;
    if (capMs !== null && phase === 'exam') responsesRef.current = keepPick(responsesRef.current);
    submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, left, phase, practice, startedAt, submit]);

  // A half that ends takes its questions with it. An unsaved pick is dropped, as always.
  useEffect(() => {
    if (phase === 'instructions' || inPart(idx)) return;
    const ms = takeSpent();
    setResponses(r => addTime(r, slot?.id, ms));
    const to = slots.findIndex((_, i) => inPart(i));
    if (to >= 0) moveTo(to);
    setPaletteOpen(false);
    setPhase('exam');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [part, phase, idx]);

  // A save a minute, and one whenever the tab hides (which also stops the clock, and the question's own timer).
  useEffect(() => {
    if (phase === 'instructions' || !startedAt) return;
    const save = () => onProgress(responsesRef.current, startedAt, used(), capChoice);
    const id = window.setInterval(save, 60_000);
    const hide = () => {
      if (segment.current === null) return;
      const ms = takeSpent();
      responsesRef.current = addTime(responsesRef.current, slots[idxRef.current]?.id, ms);
      setResponses(responsesRef.current);
      pauseClock();
      save();
    };
    const show = () => { enteredAt.current = Date.now(); runClock(); setNow(Date.now()); };
    const onVisibility = () => (document.visibilityState === 'hidden' ? hide() : show());
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', hide);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', hide); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, startedAt, onProgress, capChoice]);

  // The body behind does not scroll.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  /* ── Actions ── */
  const go = (to: number) => {
    if (to < 0 || to >= slots.length || !inPart(to)) return;
    const from = slot?.subject;
    const ms = takeSpent();
    setResponses(r => addTime(r, slot?.id, ms));
    moveTo(to);
    setPaletteOpen(false);
    if (from && slots[to].subject !== from && startedAt) onProgress(responsesRef.current, startedAt, used(), capChoice);
  };

  const hasDraft = draft !== null && draft !== '' && draft !== '-' && draft !== '.' && draft !== '-.' && !(Array.isArray(draft) && !draft.length);
  const write = (next: (cur: Resp) => Resp) => {
    const ms = takeSpent();
    setResponses(r => {
      const withTime = addTime(r, slot.id, ms);
      return { ...withTime, [slot.id]: next(withTime[slot.id] ?? EMPTY_RESP) };
    });
  };

  /** The pick on screen, saved on the student's behalf. Only under a cap: without one, NTA's rule stands. */
  const keepPick = (r: Record<string, Resp>): Record<string, Resp> => {
    if (!slot || !hasDraft || r[slot.id]?.c || isClosed(r[slot.id], capMs)) return r;
    const cur = r[slot.id] ?? EMPTY_RESP;
    return { ...r, [slot.id]: { ...cur, a: draft, s: cur.s === 'mr' || cur.s === 'amr' ? 'amr' : 'ans' } };
  };
  const closeQuestion = () => {
    if (!slot || capMs === null) return;
    takeSpent();
    const kept = keepPick(responsesRef.current);
    const next = { ...kept, [slot.id]: { ...(kept[slot.id] ?? EMPTY_RESP), t: capMs } };
    responsesRef.current = next;
    setResponses(next);
    setDraft(next[slot.id].a);
    if (!practice) toNextOpen(next);
  };
  const toNextOpen = (r: Record<string, Resp> = responsesRef.current) => {
    const to = nextOpen(slots.length, idx, i => doneIn(r, slots[i].id) || !inPart(i));
    setPaletteOpen(false);
    if (to < 0) setPhase('confirm'); else moveTo(to);
  };
  /** On after a save: the next question, or under a cap the next one still open. */
  const onward = () => {
    let to = idx + 1;
    while (to < slots.length && closedIn(responses, slots[to].id)) to += 1;
    if (to < slots.length && inPart(to)) moveTo(to);
  };

  const saveNext = () => {
    if (!slot || closed) return;
    write(cur => (hasDraft ? { ...cur, a: draft, s: 'ans' } : { ...cur, a: null, s: cur.s === 'mr' ? 'mr' : 'na' }));
    onward();
  };
  const markNext = () => {
    if (!slot || closed) return;
    write(cur => (hasDraft ? { ...cur, a: draft, s: 'amr' } : { ...cur, a: null, s: 'mr' }));
    onward();
  };
  const clearResponse = () => {
    if (!slot || done || checking) return;
    setDraft(null);
    write(cur => ({ ...cur, a: null, s: 'na' }));
  };
  const begin = () => {
    const at = startedAt ?? new Date().toISOString();
    setStartedAt(at);
    setNow(Date.now());
    setPhase('exam');
    if (document.visibilityState === 'visible') runClock();
    onProgress(responsesRef.current, at, used(), capChoice);
  };
  const toConfirm = () => {
    const ms = takeSpent();
    setResponses(r => addTime(r, slot?.id, ms));
    setPhase('confirm');
  };
  /** On to the next half before its time. */
  const startNextPart = () => {
    banked.current = Math.max(used(), ends[part]);
    segment.current = document.visibilityState === 'visible' ? Date.now() : null;
    setNow(Date.now());
    setPhase('exam');
  };
  const leave = () => {
    pauseClock();
    if (startedAt) onProgress(addTime(responsesRef.current, slot?.id, takeSpent()), startedAt, banked.current, capChoice);
    onLeave();
  };

  /** The pick on screen changes. Read from the ref, so taps faster than a render are never dropped.
      Practice keeps it at once; a mock waits for Save & Next. */
  const change = (f: (prev: Pick) => Pick) => {
    if (!slot || done || checkingRef.current === slot.id) return;
    const next = f(draftRef.current);
    draftRef.current = next;
    setDraft(next);
    setCheckFailed(null);
    if (!practice) return;
    const a = next === '-' || next === '.' || next === '-.' ? null : next;
    setResponses(r => ({ ...r, [slot.id]: { ...(r[slot.id] ?? EMPTY_RESP), a, s: a === null ? 'na' : 'ans' } }));
  };

  /** A single-correct pick replaces; a multi-correct one toggles, kept in A–D order. */
  const pick = (i: number) => change(prev => {
    if (q?.kind !== 'multi') return i;
    const cur = Array.isArray(prev) ? prev : [];
    const next = cur.includes(i) ? cur.filter(x => x !== i) : [...cur, i].sort();
    return next.length ? next : null;
  });

  const key = (k: string) => change(prev => {
    const cur = prev === null ? '' : String(prev);
    const next = k === 'back' ? cur.slice(0, -1)
      : k === 'clear' ? ''
        : k === '-' ? (cur.startsWith('-') ? cur.slice(1) : `-${cur}`)
          : cur + k;
    if (next === '') return null;
    return NUMERIC.test(next) ? next : prev;
  });

  /* ── Pieces ── */
  const timer = practice ? (
    <div className={`text-right ${t.heading}`}>
      <p className={`text-[9px] font-ui font-bold uppercase tracking-[0.1em] ${t.muted}`}>Time</p>
      <p className="num-timer text-[20px] md:text-[22px] leading-none tabular-nums">{clock(spentMs)}</p>
    </div>
  ) : (
    <div className={`text-right ${partLeft < 5 * 60_000 ? 'text-rose-500' : t.heading}`}>
      <p className={`text-[9px] font-ui font-bold uppercase tracking-[0.1em] ${t.muted}`}>{parts ? `Part ${part + 1} of ${parts.length}` : 'Time left'}</p>
      <p className="num-timer text-[20px] md:text-[22px] leading-none tabular-nums">{clock(Math.max(0, partLeft))}</p>
    </div>
  );

  /* Practice shows the answer once a question is checked or out of time. Asked
     for again when one is opened after a reload; `failed` offers a retry. */
  const [revealed, setRevealed] = useState<Record<string, QAnswer | 'failed'>>({});
  /** Null when it could not be had: offline, refused, or no reply in time. */
  const answerFor = async (id: string): Promise<QAnswer | null> => {
    const own = questions.get(id)?.answer ?? null;
    if (own || !onReveal) return own;
    let timer = 0;
    const late = new Promise<null>(resolve => { timer = window.setTimeout(() => resolve(null), CHECK_WAIT_MS); });
    try { return await Promise.race([onReveal(id), late]); } catch { return null; } finally { window.clearTimeout(timer); }
  };
  const shown = slot ? revealed[slot.id] : undefined;
  const revealId = practice && phase === 'exam' && done && slot && !shown ? slot.id : null;
  useEffect(() => {
    if (!revealId) return;
    let live = true;
    answerFor(revealId).then(a => {
      if (!live) return;
      setRevealed(x => ({ ...x, [revealId]: a ?? 'failed' }));
      const asked = questions.get(revealId);
      // Out of time with a pick saved: the palette shows how it went.
      if (a && asked) setResponses(r => {
        const cur = r[revealId];
        const marked = cur && !cur.c && cur.a !== null ? checkPick(asked, a, cur, cur.a) : null;
        return marked ? { ...r, [revealId]: marked } : r;
      });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealId]);

  /** Marks the pick on screen. The question locks only once its answer is here. */
  const check = async () => {
    if (!slot || !q || done || !hasDraft || checkingRef.current) return;
    const { id } = slot;
    const picked = draft;
    const ms = takeSpent();
    setResponses(r => addTime(r, id, ms));
    checkingRef.current = id;
    setChecking(id);
    setCheckFailed(null);
    const a = await answerFor(id);
    checkingRef.current = null;
    setChecking(null);
    if (slots[idxRef.current]?.id === id) enteredAt.current = Date.now();
    const usable = a && checkPick(q, a, EMPTY_RESP, picked) ? a : null;
    if (!usable) { setCheckFailed(id); return; }
    checkedAt.current = Date.now();
    setRevealed(x => ({ ...x, [id]: usable }));
    setResponses(r => ({ ...r, [id]: checkPick(q, usable, r[id] ?? EMPTY_RESP, picked) ?? r[id] }));
  };
  const nextAfterCheck = () => {
    if (Date.now() - checkedAt.current < RESULT_HOLD_MS) return;
    toNextOpen();
  };
  const answer = shown && shown !== 'failed' ? shown : null;

  const urgent = !done && questionLeft <= 15_000;
  const capTimer = capMs !== null && phase === 'exam' && (
    <div className={`text-right ${done ? t.faint : urgent ? 'text-rose-500' : t.heading}`} role="timer" aria-label={closed ? 'This question is closed' : checked ? 'This question is checked' : `${clock(questionLeft + 999)} left on this question`}>
      <p className={`text-[9px] font-ui font-bold uppercase tracking-[0.1em] ${t.muted}`}>This one</p>
      <p className="num-timer text-[20px] md:text-[22px] leading-none tabular-nums">{closed ? 'Closed' : checked ? 'Done' : clock(questionLeft + 999)}</p>
    </div>
  );

  const style = paper.blueprint.spec.kind === 'style' ? STYLES[paper.blueprint.spec.style] : null;
  const shell = (children: React.ReactNode) => (
    <Overlay>
      <div className={`safe-top fixed inset-0 z-[140] flex flex-col font-ui mk-fade ${dark ? 'bg-[#0B0B0D] text-white' : 'bg-[#FAFAF9] text-zinc-900'}`} role="dialog" aria-modal="true" aria-label={paper.name}>
        <div className={`shrink-0 flex items-center gap-3 px-4 md:px-6 h-14 border-b ${t.rule}`}>
          <button onClick={leave} aria-label="Leave the paper" title="Leave. The clock stops until you're back" className={`w-9 h-9 -ml-2 rounded-full flex items-center justify-center ${t.hover} ${t.muted}`}>✕</button>
          <div className="min-w-0 flex-1">
            <p className={`text-[9px] font-bold uppercase tracking-[0.1em] ${t.muted}`}>{practice ? 'Practice' : 'Mock'} · {cap !== undefined ? (typeof cap === 'number' ? `${capLabel(cap)} a question` : capLabel(cap)) : practice ? 'no time limit' : style ? `${style.name} pattern` : paper.blueprint.spec.kind === 'custom' ? 'your mix' : 'JEE Main pattern'}</p>
            <p className={`text-[14px] font-bold truncate ${t.heading}`}>{paper.name}</p>
          </div>
          {capTimer}
          {phase !== 'instructions' && timer}
        </div>
        {capMs !== null && phase === 'exam' && (
          <div className={`shrink-0 h-[3px] ${dark ? 'bg-white/[0.05]' : 'bg-zinc-100'}`} aria-hidden="true">
            <div className={`h-full ${urgent ? 'bg-rose-500' : dark ? 'bg-white/60' : 'bg-zinc-800'}`} style={{ width: `${(questionLeft / capMs) * 100}%` }} />
          </div>
        )}
        {children}
      </div>
    </Overlay>
  );

  /* ── Instructions ── */
  if (phase === 'instructions') {
    // One line per section letter and marking: "Section A · 60 single correct · +4 / -1".
    const lines = Array.from(slots.reduce((m, s) => {
      const kind = questions.get(s.id)?.kind ?? 'mcq';
      const key = `${s.section}|${marksLabel(s.marking)}|${s.from ?? ''}`;
      const cur = m.get(key) ?? { section: s.section, kind, marks: marksLabel(s.marking), from: s.from, n: 0, subjects: new Set<CbtSubject>() };
      cur.n += 1;
      cur.subjects.add(s.subject);
      return m.set(key, cur);
    }, new Map<string, { section: SectionLetter; kind: QKind; marks: string; from?: MixExam; n: number; subjects: Set<CbtSubject> }>()).values()).sort((a, b) => (a.section < b.section ? -1 : 1));
    const split = !lines.some(l => l.from) && lines.some(l => l.subjects.size < subjects.length);
    return shell(
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-5 md:px-8 py-8 md:py-12 mk-rise">
          <p className={`font-display text-[32px] md:text-[42px] leading-[1.05] ${t.heading}`}>{slots.length} questions. {!practice ? `${paper.blueprint.durationMins} minutes.` : cap !== undefined ? (typeof cap === 'number' ? `${capLabel(cap)} each.` : 'JEE pace.') : 'No time limit.'}</p>
          <p className={`font-accent text-[19px] mt-2 ${t.muted}`}>{!practice ? 'Treat it like the real one.' : cap !== undefined ? 'Beat the clock.' : 'Take your time. Check each answer as you go.'}</p>
          <div className={`mt-8 rounded-2xl border p-5 md:p-6 space-y-3 text-[13px] ${t.card}`}>
            {lines.map(l => (
              <p key={l.section + l.marks + (l.from ?? '')} className={t.body}>
                <b className={t.heading}>Section {l.section}</b> · {l.from ? `${MIX[l.from].name} · ` : ''}{split ? `${Array.from(l.subjects).join(' and ')} · ` : ''}{l.n} {KIND_LABEL[l.kind].toLowerCase()} · <b className={t.heading}>{l.marks}</b>
              </p>
            ))}
            {slots.some(s => s.marking.partial) && <p className={t.body}>Partial marks: +1 for each right option you pick, if you pick no wrong one. All of them right gets the full +4.</p>}
            {parts && <p className={t.body}>{parts.map((p, i) => `${i ? 'then ' : ''}${p.mins} minutes for ${p.subjects.join(' and ')}`).join(', ')}. When a part ends you can’t go back to it.</p>}
            {practice ? (
              <p className={t.body}>Pick an answer, then tap <b className={t.heading}>Check answer</b>. You see right away if you got it, and the right answer. Once checked, it’s locked. Stuck? Move on and come back.</p>
            ) : <p className={t.body}>An answer counts only after <b className={t.heading}>Save & Next</b> or <b className={t.heading}>Mark for Review & Next</b>. Moving away without saving drops it, just like NTA.</p>}
            {cap !== undefined && <p className={t.body}>Time per question: <b className={t.heading}>{capText(cap, subjects)}</b>. When it’s up, your pick is saved and the question closes for good{practice ? ', and you see the answer' : ''}. Leave early and the time left on it waits for you.</p>}
            <p className={t.body}>The clock only runs while this paper is on your screen. Switch away or close it and the clock stops until you're back.{practice ? '' : ' At zero, the paper submits itself.'}</p>
          </div>
          {canChooseCap(paper.blueprint) && (
            <div className={`mt-4 rounded-2xl border p-5 md:p-6 ${t.card}`}>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <p className={`text-[14px] font-bold ${t.heading}`}>Time cap per question</p>
                  <p className={`text-[12px] mt-1 ${t.muted}`}>{cap === undefined ? 'Off. Split the 3 hours your way, like the real exam.' : 'Time’s up? The next question opens.'}</p>
                </div>
                <Switch on={cap !== undefined} dark={dark} label="Time cap per question" onToggle={on => setCapChoice(on ? 120 : null)} />
              </div>
              {cap !== undefined && (
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {CAPS.map(c => <Chip key={capLabel(c.cap)} on={capLabel(cap) === capLabel(c.cap)} onClick={() => setCapChoice(c.cap)} dark={dark}>{capLabel(c.cap)}</Chip>)}
                </div>
              )}
            </div>
          )}
          {paper.blueprint.notes.length > 0 && (
            <div className={`mt-4 rounded-2xl border p-5 space-y-1.5 ${dark ? 'border-amber-400/20 bg-amber-400/[0.06]' : 'border-amber-200 bg-amber-50'}`}>
              <p className={`text-[10px] font-bold uppercase tracking-[0.06em] ${dark ? 'text-amber-300' : 'text-amber-700'}`}>About this paper</p>
              {paper.blueprint.notes.map((n, i) => <p key={i} className={`text-[12px] ${dark ? 'text-amber-100/80' : 'text-amber-900'}`}>{n}</p>)}
            </div>
          )}
          <div className={`mt-6 grid grid-cols-2 sm:grid-cols-3 gap-3 text-[11px] ${t.body}`}>
            {practice ? (['right', 'wrong', 'ans', 'na', 'nv'] as PracticeMark[]).map(m => (
              <span key={m} className="flex items-center gap-2"><PracticeTile m={m} dark={dark} />{PRACTICE_LABEL[m]}</span>
            )) : (['nv', 'na', 'ans', 'mr', 'amr'] as RespStatus[]).map(s => (
              <span key={s} className="flex items-center gap-2"><Mark s={s} dark={dark}>{s === 'nv' ? 1 : ''}</Mark>{STATUS_LABEL[s]}</span>
            ))}
          </div>
          {preload.total > 0 && (
            <div className="mt-6">
              <div className={`h-1 rounded-full overflow-hidden ${dark ? 'bg-white/[0.06]' : 'bg-zinc-100'}`}>
                <div className={`h-full transition-all ${preload.done >= preload.total ? 'bg-emerald-500' : dark ? 'bg-white/40' : 'bg-zinc-400'}`} style={{ width: `${(preload.done / preload.total) * 100}%` }} />
              </div>
              <p className={`text-[11px] mt-1.5 tabular-nums ${t.muted}`}>
                {preload.done >= preload.total ? 'Every question is loaded. A dropped connection won’t stop you.' : `Loading the questions… ${Math.round((preload.done / preload.total) * 100)}%`}
              </p>
            </div>
          )}
          {paper.bank === 'pyq' && <Credits questions={slots.map(s => questions.get(s.id))} className={`mt-4 text-[11px] ${t.faint}`} />}
          <button onClick={begin} className={`${btn} w-full mt-8 py-4 text-[11px] ${t.primary}`}>I’m ready. Start the clock.</button>
          <button onClick={onLeave} className={`${btn} w-full mt-2 py-3 ${t.muted}`}>Not now</button>
        </div>
      </div>,
    );
  }

  /* ── Submit summary ── */
  const practiceCols = (['right', 'partial', 'wrong', 'ans', 'na', 'nv'] as PracticeMark[]).filter(m => m !== 'partial' || slots.some(s => questions.get(s.id)?.kind === 'multi'));
  if (phase === 'confirm') {
    return shell(
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-2xl mx-auto px-5 md:px-8 py-8 md:py-12 mk-rise">
          <p className={`font-display text-[30px] md:text-[38px] leading-[1.05] ${t.heading}`}>{practice ? 'Finish practice?' : nextPart ? `Done with ${parts![part].subjects.join(' and ')}?` : 'Submit the paper?'}</p>
          <p className={`text-[13px] mt-2 ${t.muted}`}>{practice ? `${clock(spentMs)} spent. Picks you didn’t check still count. You see every answer right after.` : nextPart ? `${clock(Math.max(0, partLeft))} left in this part. Start ${nextPart.subjects.join(' and ')} and you can’t come back. In the real exam you’d wait for the clock.` : `${clock(Math.max(0, left))} still on the clock. You can’t change anything after this.`}</p>
          <div className={`mt-6 rounded-2xl border overflow-x-auto ${t.card}`}>
            <table className="w-full text-[12px] tabular-nums">
              <thead>
                <tr className={`${t.muted} text-left`}>
                  <th className="px-4 py-3 font-bold">Section</th>
                  {practice ? practiceCols.map(m => <th key={m} className="px-3 py-3 font-bold text-center">{PRACTICE_LABEL[m]}</th>) : (['ans', 'na', 'mr', 'amr', 'nv'] as RespStatus[]).map(s => <th key={s} className="px-3 py-3 font-bold text-center">{STATUS_LABEL[s].replace(' (counts)', '')}</th>)}
                </tr>
              </thead>
              <tbody>
                {subjects.map(s => {
                  const ids = slots.filter(x => x.subject === s).map(x => x.id);
                  const c = statusCounts(ids, responses);
                  return (
                    <tr key={s} className={`border-t ${t.rule}`}>
                      <td className={`px-4 py-3 font-bold ${t.heading}`}><span className="inline-block w-1.5 h-1.5 rounded-full mr-2 align-middle" style={{ background: subjectDot(s) }} />{s}</td>
                      {practice ? practiceCols.map(m => <td key={m} className={`px-3 py-3 text-center ${t.body}`}>{ids.filter(id => practiceMark(responses[id]) === m).length}</td>) : (['ans', 'na', 'mr', 'amr', 'nv'] as RespStatus[]).map(k => <td key={k} className={`px-3 py-3 text-center ${t.body}`}>{c[k]}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 mt-8">
            <button onClick={nextPart ? startNextPart : submit} className={`${btn} flex-1 py-4 ${t.primary}`}>{practice ? 'Finish and review' : nextPart ? `Start ${nextPart.subjects.join(' and ')}` : 'Submit paper'}</button>
            <button onClick={() => setPhase('exam')} className={`${btn} flex-1 py-4 ${t.ghost}`}>Go back</button>
          </div>
        </div>
      </div>,
    );
  }

  /* ── The exam ── */
  const palette = (
    <div className="space-y-5">
      {cap !== undefined && <p className={`text-[11px] ${t.muted}`}>Faded questions are closed. You can look, not change.</p>}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[10px]">
        {practice ? practiceCols.map(m => (
          <span key={m} className={`flex items-center gap-2 ${t.body}`}>
            <PracticeTile m={m} dark={dark}>{slots.filter(x => x.subject === slot?.subject && practiceMark(responses[x.id]) === m).length}</PracticeTile>{PRACTICE_LABEL[m]}
          </span>
        )) : (['ans', 'na', 'nv', 'mr', 'amr'] as RespStatus[]).map(s => {
          const c = statusCounts(slots.filter(x => x.subject === slot?.subject).map(x => x.id), responses)[s];
          return (
            <span key={s} className={`flex items-center gap-2 ${s === 'amr' ? 'col-span-2' : ''} ${t.body}`}>
              <Mark s={s} dark={dark}>{c}</Mark>{STATUS_LABEL[s]}
            </span>
          );
        })}
      </div>
      {(['A', 'B', 'C'] as const).map(sec => {
        const here = slots.map((s, i) => ({ s, i })).filter(x => x.s.subject === slot?.subject && x.s.section === sec);
        if (!here.length) return null;
        return (
          <div key={sec}>
            <p className={`text-[10px] font-bold uppercase tracking-[0.06em] mb-2 ${t.muted}`}>{slot?.subject} · Section {sec}</p>
            <div className="flex flex-wrap gap-2">
              {here.map(({ s, i }) => (
                <button key={s.id} onClick={() => go(i)} aria-label={`Question ${s.n}, ${practice ? PRACTICE_LABEL[practiceMark(responses[s.id])] : STATUS_LABEL[(responses[s.id] ?? EMPTY_RESP).s]}${closedIn(responses, s.id) ? ', closed' : ''}`} style={{ opacity: closedIn(responses, s.id) && i !== idx ? 0.45 : 1 }}>
                  {practice
                    ? <PracticeTile m={practiceMark(responses[s.id])} dark={dark} current={i === idx}>{s.n}</PracticeTile>
                    : <Mark s={(responses[s.id] ?? EMPTY_RESP).s} dark={dark} current={i === idx}>{s.n}</Mark>}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  return shell(
    <>
      {/* Subject tabs */}
      <div className={`shrink-0 flex items-center gap-1 px-3 md:px-6 border-b overflow-x-auto ${t.rule}`}>
        {subjects.map(s => {
          const on = slot?.subject === s;
          const first = slots.findIndex(x => x.subject === s);
          return (
            <button key={s} disabled={!inPart(first)} title={inPart(first) ? undefined : 'Not open in this part'} onClick={() => go(first)} className={`disabled:opacity-40 px-4 py-3 text-[12px] font-bold border-b-2 -mb-px whitespace-nowrap transition-colors ${on ? (dark ? 'border-white text-white' : 'border-zinc-900 text-zinc-900') : `border-transparent ${t.muted}`}`}>
              <span className="inline-block w-1.5 h-1.5 rounded-full mr-2 align-middle" style={{ background: subjectDot(s) }} />{s}
            </button>
          );
        })}
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* Question */}
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 overflow-y-auto">
            {slot && (
              <div key={slot.id} className="max-w-3xl px-5 md:px-8 py-6 md:py-8">
                <div className="flex items-center gap-2 flex-wrap mb-4">
                  <span className={`text-[15px] font-bold ${t.heading}`}>Question {slot.n}</span>
                  <span className={`text-[11px] px-2 py-0.5 rounded-full border ${dark ? 'border-white/[0.08] text-zinc-400' : 'border-zinc-200 text-zinc-600'}`}>
                    {slot.from ? `${MIX[slot.from].name} · ` : ''}Section {slot.section} · {KIND_LABEL[q?.kind ?? 'mcq']}
                  </span>
                  <span className={`text-[11px] ${t.faint}`}>{marksLabel(slot.marking)}</span>
                </div>
                {!q ? (
                  <p className={`text-[14px] ${t.muted}`}>This question was deleted from your bank. Skip it.</p>
                ) : (
                  <>
                    <div className={`text-[16px] md:text-[17px] leading-relaxed ${t.heading}`}>
                      <Tex text={q.body} figures={q.figures} />
                      <LooseFigures body={q.body} options={q.options} figures={q.figures} />
                    </div>
                    {q.kind !== 'numerical' && q.options ? (
                      <div className="mt-6 space-y-2.5">
                        {q.options.map((o, i) => {
                          const on = Array.isArray(draft) ? draft.includes(i) : draft === i;
                          const isRight = isRightOption(answer, i);
                          const isMiss = !!answer && on && !isRight;
                          return (
                            <button
                              key={i}
                              type="button"
                              onClick={() => pick(i)}
                              disabled={done || checking === slot.id}
                              aria-pressed={on}
                              className={`w-full flex items-start gap-3.5 p-3.5 rounded-xl border text-left transition-all ${isRight
                                ? dark ? 'border-emerald-400/60 bg-emerald-400/10' : 'border-emerald-400 bg-emerald-50'
                                : isMiss ? dark ? 'border-rose-400/60 bg-rose-400/10' : 'border-rose-300 bg-rose-50'
                                : on
                                ? dark ? 'border-white bg-white/[0.06]' : 'border-zinc-900 bg-zinc-50'
                                : dark ? 'border-white/[0.08] bg-[#111114] hover:border-white/[0.2]' : 'border-zinc-200 bg-white hover:border-zinc-400 shadow-sm'}`}
                            >
                              <span className={`w-7 h-7 shrink-0 ${q.kind === 'multi' ? 'rounded-md' : 'rounded-full'} border-2 flex items-center justify-center text-[11px] font-black ${on ? (dark ? 'border-white bg-white text-black' : 'border-zinc-900 bg-zinc-900 text-white') : dark ? 'border-white/[0.18] text-zinc-400' : 'border-zinc-300 text-zinc-500'}`}>
                                {OPTION_LETTERS[i]}
                              </span>
                              <span className={`text-[15px] pt-0.5 ${t.heading}`}><Tex text={o} figures={q.figures} compact /></span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="mt-6 max-w-[280px]">
                        <div className={`px-4 py-3 rounded-xl border text-[22px] num-stat tabular-nums min-h-[54px] ${dark ? 'border-white/[0.12] bg-[#111114]' : 'border-zinc-300 bg-white'}`}>
                          {draft === null || draft === '' ? <span className={t.faint}>Your answer</span> : String(draft)}
                        </div>
                        <div className="grid grid-cols-3 gap-2 mt-3">
                          {['7', '8', '9', '4', '5', '6', '1', '2', '3', '-', '0', '.'].map(k => (
                            <button key={k} type="button" disabled={done || checking === slot.id} onClick={() => key(k)} className={`py-3 rounded-lg border text-[16px] font-bold active:scale-95 transition-transform ${t.ghost}`}>{k === '-' ? '±' : k}</button>
                          ))}
                          <button type="button" disabled={done || checking === slot.id} onClick={() => key('back')} className={`col-span-2 py-3 rounded-lg border text-[12px] font-bold ${t.ghost}`}>⌫ Backspace</button>
                          <button type="button" disabled={done || checking === slot.id} onClick={() => key('clear')} className={`py-3 rounded-lg border text-[12px] font-bold ${t.ghost}`}>Clear</button>
                        </div>
                      </div>
                    )}
                    {closed && (
                      <p className={`text-[12px] mt-4 ${t.muted}`}>Time’s up. {answer && resp.a !== null && q ? ({ right: 'You had it right. ', partial: 'Partly right. ', wrong: 'Not this time. ', skipped: '' }[outcomeOf({ ...q, answer }, resp)]) : ''}{resp.a === null ? 'No answer saved.' : `Your saved answer is ${answerText(resp.a)}.`}</p>
                    )}
                    {done && practice && (
                      answer ? closed && (
                        <p className={`text-[15px] font-bold mt-2 ${dark ? 'text-emerald-300' : 'text-emerald-700'}`} role="status">Answer: {answerText(answer)}</p>
                      ) : shown === 'failed' ? (
                        <p className={`text-[12px] mt-2 ${t.muted}`} role="status">
                          The answer didn’t load. You’ll see it when you finish.{' '}
                          <button type="button" className="font-bold underline underline-offset-2" onClick={() => setRevealed(({ [slot.id]: _, ...rest }) => rest)}>Try again</button>
                        </p>
                      ) : <p className={`text-[12px] mt-2 ${t.muted}`}>Getting the answer…</p>
                    )}
                    {!practice && !closed && resp.a !== null && !samePick(draft, resp.a) && (
                      <p className={`text-[11px] mt-4 ${dark ? 'text-amber-300' : 'text-amber-700'}`}>Not saved. Your saved answer is still {answerText(resp.a)}.</p>
                    )}
                    {!practice && !closed && resp.a === null && hasDraft && (
                      <p className={`text-[11px] mt-4 ${dark ? 'text-amber-300' : 'text-amber-700'}`}>Not saved yet.</p>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Actions. Phone: the two saves on top, navigation under them. */}
          <div className={`shrink-0 border-t px-3 md:px-6 py-3 grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center ${t.rule} ${dark ? 'bg-[#0B0B0D]' : 'bg-[#FAFAF9]'}`}>
            {practice && (checked || checkFailed === slot?.id) && (
              <p role="status" className={`col-span-2 md:w-full text-[14px] font-bold ${!checked ? (dark ? 'text-amber-300' : 'text-amber-700') : resp.c === 'right' ? (dark ? 'text-emerald-300' : 'text-emerald-700') : resp.c === 'partial' ? (dark ? 'text-amber-300' : 'text-amber-700') : dark ? 'text-rose-300' : 'text-rose-700'}`}>
                {!checked ? 'Couldn’t check it. Your pick is still here. Try again.'
                  : `${resp.c === 'right' ? 'Right.' : resp.c === 'partial' ? 'Partly right.' : 'Wrong.'}${answer && resp.c !== 'right' ? ` The answer is ${answerText(answer)}.` : ''}`}
              </p>
            )}
            {practice ? (done
              ? <button onClick={nextAfterCheck} className={`${btn} col-span-2 px-6 py-3 ${t.primary}`}>{slots.every(s => doneIn(responses, s.id)) ? 'Finish' : 'Next question'}</button>
              : <button onClick={check} disabled={!hasDraft || !q || !!checking} className={`${btn} col-span-2 px-6 py-3 disabled:opacity-40 ${t.primary}`}>{checking ? 'Checking…' : 'Check answer'}</button>
            ) : closed ? <button onClick={() => toNextOpen()} className={`${btn} col-span-2 px-6 py-3 ${t.primary}`}>Next question</button> : <>
            <button onClick={saveNext} className={`${btn} px-4 py-3 bg-[#16a34a] text-white hover:bg-[#15803d]`}>Save & Next</button>
            <button onClick={markNext} className={`${btn} px-4 py-3 bg-[#7c3aed] text-white hover:bg-[#6d28d9]`}>
              <span className="md:hidden">Mark & Next</span><span className="hidden md:inline">Mark for Review & Next</span>
            </button>
            </>}
            <div className="col-span-2 flex items-center gap-2 md:contents">
              <button onClick={clearResponse} disabled={done || !!checking} className={`${btn} px-3 md:px-4 py-3 ${t.ghost}`}>
                <span className="md:hidden">Clear</span><span className="hidden md:inline">Clear Response</span>
              </button>
              <div className="flex-1" />
              <button onClick={() => setPaletteOpen(true)} className={`md:hidden ${btn} px-3 py-3 ${t.ghost}`}>Palette</button>
              <button onClick={() => go(idx - 1)} disabled={idx === 0 || !inPart(idx - 1)} aria-label="Back" className={`${btn} px-3 py-3 ${t.ghost}`}>‹<span className="hidden md:inline"> Back</span></button>
              <button onClick={() => go(idx + 1)} disabled={idx >= slots.length - 1 || !inPart(idx + 1)} aria-label="Next" className={`${btn} px-3 py-3 ${t.ghost}`}><span className="hidden md:inline">Next </span>›</button>
              <button onClick={toConfirm} className={`md:hidden ${btn} px-4 py-3 ${practice ? t.ghost : t.primary}`}>{practice ? 'Finish' : nextPart ? 'Next part' : 'Submit'}</button>
            </div>
          </div>
        </div>

        {/* Palette, desktop */}
        <aside className={`hidden md:flex flex-col w-[300px] shrink-0 border-l ${t.rule}`}>
          <div className="flex-1 overflow-y-auto p-5">{palette}</div>
          <div className={`shrink-0 border-t p-4 ${t.rule}`}>
            <button onClick={toConfirm} className={`${btn} w-full py-3.5 ${practice ? t.ghost : t.primary}`}>{practice ? 'Finish practice' : nextPart ? 'Next part' : 'Submit'}</button>
          </div>
        </aside>
      </div>

      {/* Palette, phone */}
      {paletteOpen && (
        <div className="md:hidden fixed inset-0 z-[150] flex items-end" onClick={() => setPaletteOpen(false)}>
          <div className="absolute inset-0 bg-black/60" />
          <div className={`relative w-full max-h-[80vh] overflow-y-auto rounded-t-2xl border p-5 ${dark ? 'bg-[#111114] border-white/[0.08]' : 'bg-white border-zinc-100'}`} onClick={e => e.stopPropagation()}>
            {palette}
          </div>
        </div>
      )}
    </>,
  );
};

export default CbtExam;
