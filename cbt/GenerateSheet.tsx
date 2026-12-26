/* ── Build a paper ──
   Three shapes, the same three Mocks already classifies by: a full JEE Main
   paper (75 questions, 3 hours), one subject (25, an hour), or chosen chapters
   (any count, Main's pace). The paper is generated live as the choices change,
   so what the sheet says it will build is what Start builds — including the
   notes about anything the bank was too thin for.

   With `pyq` (the shared NTA bank) there is a fourth shape, a real shift sat
   as NTA set it, and mixed papers draw from every shift.

   Practice also chooses how many questions (whole syllabus and one subject;
   chapters always could), and both modes can carry a time cap per question. */

import React, { useMemo, useState } from 'react';
import { ChapterProgress } from '../types';
import { getWeight } from '../content';
import { Chip, Segmented, Sheet, btn, subjectDot, tokens } from '../mocks/ui';
import { BankQuestion, Cap, ChapterRef, CbtSubject, MixExam, PaperMode, PaperSpec, Section, StyleId } from './types';
import { GenInput, JEE_MAIN, chapterOf, generatePaper, newSeed, paperTitle, realShifts, refKey } from './generate';
import { MIX, MIX_EXAMS, STYLES, examOf } from './styles';
import { CAPS, capLabel, withCap } from './cap';

interface Props {
  questions: BankQuestion[];
  progress: ChapterProgress[];
  lastSeen: Map<string, number>;
  openErrors: Set<string>;
  weakChapters: Set<string>;
  dark: boolean;
  busy: boolean;
  /** The shared NTA bank: real shifts on offer, untagged questions allowed in mixed papers. */
  pyq?: boolean;
  /** Open on this kind of paper, with the kind picker hidden (a tile already chose it). */
  kind?: Kind;
  /** The mode to open on. */
  mode?: PaperMode;
  /** The real paper to open on, by id. */
  paper?: string;
  /** A mock in another exam's pattern: that and nothing else to choose but the cap. */
  style?: StyleId;
  /** A test that mixes exams: how many from each, then subjects or chapters. */
  custom?: boolean;
  onStart: (spec: PaperSpec, seed: number, generated: ReturnType<typeof generatePaper>) => void;
  onClose: () => void;
}

type Kind = Exclude<PaperSpec['kind'], 'style' | 'custom'>;
const COUNTS = [10, 20, 30, 45, 60, 75, 90];
/** The database refuses a bigger paper. */
const MAX_COUNT = 150;

const KIND_TITLE: Record<Kind, string> = { full: 'Mixed paper', subject: 'One subject', chapters: 'Chapters', shift: 'Real paper' };

/** One line per subject and exam, its question types added up. */
const perExam = (sections: Section[]): Section[] => sections.reduce<Section[]>((out, s) => {
  const at = out.findIndex(x => x.subject === s.subject && x.from === s.from);
  if (at < 0) return [...out, s];
  return out.map((x, i) => (i === at ? { ...x, want: x.want + s.want, ids: [...x.ids, ...s.ids] } : x));
}, []);

const GenerateSheet: React.FC<Props> = ({ questions, progress, lastSeen, openErrors, weakChapters, dark, busy, pyq, kind: fixedKind, mode: firstMode, paper: firstPaper, style, custom, onStart, onClose }) => {
  const t = tokens(dark);
  const shifts = useMemo(() => (pyq ? realShifts(questions) : []), [pyq, questions]);
  const [kind, setKind] = useState<Kind>(() => fixedKind ?? (shifts.length && firstMode !== 'practice' ? 'shift' : 'full'));
  const [shift, setShift] = useState<string | null>(() => firstPaper ?? shifts[0]?.paper ?? null);
  const [mix, setMix] = useState<Record<MixExam, number>>({ mains: 20, advanced: 10 });
  const [subjects, setSubjects] = useState<CbtSubject[]>(JEE_MAIN.subjects);
  const [byChapter, setByChapter] = useState(false);
  const [subject, setSubject] = useState<CbtSubject>('Physics');
  const [chosen, setChosen] = useState<ChapterRef[]>([]);
  const [count, setCount] = useState(20);
  const [typed, setTyped] = useState('');
  const [cap, setCap] = useState<Cap | null>(null);
  const [onlyStarted, setOnlyStarted] = useState(false);
  const [seed, setSeed] = useState(newSeed);
  const [mode, setMode] = useState<PaperMode>(firstMode ?? 'mock');

  // Every question that can go in a paper; `tagged` are the ones with a chapter.
  const ready = useMemo(() => questions.filter(q => q.status === 'ready' && (pyq || (q.chapter && q.classId))), [questions, pyq]);
  const tagged = useMemo(() => ready.filter(q => q.chapter && q.classId), [ready]);

  const started = useMemo(() => new Set(
    progress.filter(p => p.status !== 'not_started').map(p => `${p.classId}|${p.subject}|${p.chapter}`),
  ), [progress]);

  // Chapters you can actually pick: the ones with ready questions, heaviest first.
  const chapterChoices = useMemo(() => {
    const m = new Map<string, { ref: ChapterRef; n: number }>();
    // Only an exam that is in the paper counts towards a chapter's number.
    tagged.filter(q => (custom ? mix[examOf(q)] > 0 : examOf(q) === 'mains')).forEach(q => {
      const k = chapterOf(q);
      const cur = m.get(k) ?? { ref: { classId: q.classId as 11 | 12, subject: q.subject, chapter: q.chapter as string }, n: 0 };
      cur.n += 1;
      m.set(k, cur);
    });
    return Array.from(m.values());
  }, [tagged, custom, mix]);

  const plan = style ? STYLES[style] : null;
  const spec: PaperSpec = style ? { kind: 'style', style }
    : custom ? { kind: 'custom', mix, subjects, chapters: byChapter ? chosen : [] }
    : kind === 'shift' ? { kind, paper: shift ?? '' }
    : kind === 'chapters' ? { kind, chapters: chosen, count }
      : kind === 'full' ? (mode === 'practice' ? { kind, count } : { kind })
        : mode === 'practice' ? { kind, subject, count } : { kind, subject };

  const generated = useMemo(() => {
    if (custom ? !(mix.mains + mix.advanced) || !(byChapter ? chosen : subjects).length : kind === 'chapters' ? !chosen.length : kind === 'shift' && !shift) return null;
    const input: GenInput = {
      pyq,
      questions: ready,
      spec,
      lastSeen,
      openErrors,
      weakChapters,
      allowedChapters: onlyStarted && !pyq && kind !== 'chapters' ? started : null,
      weightOf: q => (q.classId && q.chapter ? getWeight('JEE', q.classId, q.subject, q.chapter)?.percent ?? 1.5 : 1.5),
      now: Date.now(),
      seed,
    };
    const made = generatePaper(input);
    return { ...made, blueprint: withCap(made.blueprint, cap) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, style, custom, mix, subjects, byChapter, kind, subject, chosen, count, onlyStarted, seed, lastSeen, openErrors, weakChapters, started, shift, pyq, mode, cap]);

  const total = generated?.questionIds.length ?? 0;
  const want = generated?.blueprint.sections.reduce((a, s) => a + s.want, 0) ?? 0;

  const setMixOf = (e: MixExam, n: number) => setMix(m => {
    const others = MIX_EXAMS.reduce((a, x) => a + (x === e ? 0 : m[x]), 0);
    return { ...m, [e]: Math.max(0, Math.min(MAX_COUNT - others, n)) };
  });

  const toggle = (ref: ChapterRef) => setChosen(cs => (cs.some(c => refKey(c) === refKey(ref)) ? cs.filter(c => refKey(c) !== refKey(ref)) : [...cs, ref]));

  const header = (
    <div className="px-5 md:px-7 pt-6 pb-5 flex items-start justify-between gap-4">
      <div>
        <p className={`text-[10px] font-ui font-bold uppercase tracking-[0.08em] ${t.muted}`}>{custom ? 'Mix exams' : plan ? 'Another exam’s pattern' : pyq ? 'NTA papers' : 'CBT'}</p>
        <p className={`font-display text-[22px] leading-tight mt-1.5 ${t.heading}`}>{custom ? 'Custom test' : plan ? plan.name : fixedKind ? KIND_TITLE[fixedKind] : 'Build a paper'}</p>
      </div>
      <button onClick={onClose} aria-label="Close" className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${t.hover} ${t.muted}`}>✕</button>
    </div>
  );

  const footer = (
    <div className="flex items-center gap-3">
      <span className={`flex-1 text-[12px] font-ui ${t.muted}`}>
        {generated ? `${total} questions · ${[mode === 'mock' ? `${generated.blueprint.durationMins} min` : cap ? '' : 'no time limit', cap ? (typeof cap === 'number' ? `${capLabel(cap)} each` : capLabel(cap)) : ''].filter(Boolean).join(' · ')}` : custom && !(mix.mains + mix.advanced) ? 'Add some questions.' : custom && !byChapter ? 'Pick a subject.' : kind === 'shift' && !custom ? 'Pick a shift.' : 'Pick at least one chapter.'}
      </span>
      {(custom || kind !== 'shift') && <button onClick={() => setSeed(newSeed())} disabled={!generated} className={`${btn} px-3 py-3.5 ${t.ghost}`} title="Same rules, different questions">Reshuffle</button>}
      <button onClick={() => generated && onStart(spec, seed, { ...generated, blueprint: { ...generated.blueprint, mode } })} disabled={!generated || !total || busy} className={`${btn} px-6 py-3.5 ${t.primary}`}>
        {busy ? 'Building…' : mode === 'practice' ? 'Start practice' : 'Start paper'}
      </button>
    </div>
  );

  return (
    <Sheet dark={dark} onClose={onClose} label="Build a paper" header={header} footer={footer} width="md:w-[600px]">
      <div className="px-5 md:px-7 py-6 space-y-7 font-ui">
        {plan ? <p className={`text-[13px] leading-relaxed ${t.body}`}>{plan.about}</p> : <div>
          <Segmented
            full
            value={mode}
            onChange={v => setMode(v as PaperMode)}
            dark={dark}
            label="Mode"
            options={[{ value: 'mock', label: 'Mock' }, { value: 'practice', label: 'Practice' }]}
          />
          <p className={`text-[12px] mt-2.5 ${t.muted}`}>
            {mode === 'mock' ? 'Against the clock. Answers after you submit. Counts in your mock trends.' : 'Your size, your topics. Check each answer as you go. Mistakes can go to your notebook, but it isn’t counted as a mock.'}
          </p>
        </div>}
        {custom && (
          <>
            <div>
              <p className={`text-[10px] font-bold uppercase tracking-[0.06em] mb-2 ${t.muted}`}>How many from each exam</p>
              <div className={`rounded-xl border divide-y ${t.card} ${dark ? 'divide-white/[0.06]' : 'divide-zinc-100'}`}>
                {MIX_EXAMS.map(e => (
                  <div key={e} className="flex items-center gap-3 px-4 py-3">
                    <div className="flex-1 min-w-0">
                      <p className={`text-[14px] font-bold ${t.heading}`}>{MIX[e].name}</p>
                      <p className={`text-[12px] tabular-nums ${t.muted}`}>{ready.filter(q => examOf(q) === e).length.toLocaleString('en-IN')} in the bank</p>
                    </div>
                    <button type="button" aria-label={`Fewer ${MIX[e].name}`} disabled={!mix[e]} onClick={() => setMixOf(e, mix[e] - 5)} className={`w-10 h-10 rounded-full border text-[18px] disabled:opacity-40 ${t.ghost}`}>−</button>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={mix[e]}
                      aria-label={`${MIX[e].name} questions`}
                      onFocus={ev => ev.target.select()}
                      onChange={ev => setMixOf(e, Number(ev.target.value.replace(/\D/g, '').slice(0, 3)))}
                      className={`w-12 bg-transparent text-center text-[18px] num-stat tabular-nums outline-none ${t.heading}`}
                    />
                    <button type="button" aria-label={`More ${MIX[e].name}`} disabled={mix.mains + mix.advanced >= MAX_COUNT} onClick={() => setMixOf(e, mix[e] + 5)} className={`w-10 h-10 rounded-full border text-[18px] disabled:opacity-40 ${t.ghost}`}>+</button>
                  </div>
                ))}
              </div>
              <p className={`text-[12px] mt-2.5 ${t.muted}`}>Up to {MAX_COUNT} in all. Each question keeps its own exam’s marking.</p>
            </div>
            <Segmented
              full
              value={byChapter ? 'chapters' : 'subjects'}
              onChange={v => setByChapter(v === 'chapters')}
              dark={dark}
              label="Topics"
              options={[{ value: 'subjects', label: 'Whole subjects' }, { value: 'chapters', label: 'Chapters' }]}
            />
            {byChapter && mix.advanced > 0 && <p className={`text-[12px] -mt-4 ${t.muted}`}>Only about a third of the Advanced questions are sorted into chapters so far.</p>}
            {!byChapter && (
              <div className="flex flex-wrap gap-2 -mt-3">
                {JEE_MAIN.subjects.map(s => (
                  <Chip key={s} on={subjects.includes(s)} onClick={() => setSubjects(x => (x.includes(s) ? x.filter(y => y !== s) : [...x, s]))} dark={dark} color={subjectDot(s)}>{s}</Chip>
                ))}
              </div>
            )}
          </>
        )}

        {!fixedKind && !plan && !custom && <Segmented
          full
          value={kind}
          onChange={v => setKind(v as Kind)}
          dark={dark}
          label="Paper"
          options={[
            ...(shifts.length ? [{ value: 'shift' as Kind, label: 'Real paper', hint: 'As NTA set it' }] : []),
            { value: 'full', label: mode === 'practice' ? 'Full syllabus' : pyq ? 'Mixed paper' : 'Full paper', hint: mode === 'practice' ? 'Every chapter' : '75 questions · 3 hours' },
            { value: 'subject', label: 'One subject', hint: mode === 'practice' ? 'All its chapters' : '25 questions · 1 hour' },
            { value: 'chapters', label: 'Chapters', hint: 'Your pick' },
          ]}
        />}

        {kind === 'shift' && !plan && !custom && (
          <div className="space-y-5">
            {Array.from(new Set(shifts.map(x => x.year))).map(year => (
              <div key={year}>
                <p className={`text-[10px] font-bold uppercase tracking-[0.06em] mb-2 ${t.muted}`}>{year}</p>
                <div className="flex flex-wrap gap-1.5">
                  {shifts.filter(x => x.year === year).map(x => (
                    <Chip key={x.paper} on={shift === x.paper} onClick={() => setShift(x.paper)} dark={dark}>{x.label.replace(` ${year}`, '')}</Chip>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {kind === 'subject' && !plan && !custom && (
          <div className="flex flex-wrap gap-2">
            {JEE_MAIN.subjects.map(s => (
              <Chip key={s} on={subject === s} onClick={() => setSubject(s)} dark={dark} color={subjectDot(s)}>{s}</Chip>
            ))}
          </div>
        )}

        {(custom ? byChapter : kind === 'chapters') && (
          <div className="space-y-5">
            {JEE_MAIN.subjects.map(s => {
              const here = chapterChoices.filter(c => c.ref.subject === s).sort((a, b) => a.ref.classId - b.ref.classId || (a.ref.chapter < b.ref.chapter ? -1 : 1));
              if (!here.length) return null;
              return (
                <div key={s}>
                  <p className={`text-[10px] font-bold uppercase tracking-[0.06em] mb-2 ${t.muted}`}>{s}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {here.map(c => (
                      <Chip key={refKey(c.ref)} on={chosen.some(x => refKey(x) === refKey(c.ref))} onClick={() => toggle(c.ref)} dark={dark} color={subjectDot(s)}>
                        {c.ref.chapter} <span className="opacity-50 tabular-nums">{c.n}</span>
                      </Chip>
                    ))}
                  </div>
                </div>
              );
            })}
            {!chapterChoices.length && <p className={`text-[13px] ${t.muted}`}>{pyq ? 'No chapter-tagged questions yet.' : 'No ready questions yet. Import a bundle first.'}</p>}
          </div>
        )}

        {!plan && !custom && (kind === 'chapters' || (mode === 'practice' && kind !== 'shift')) && (
          <div>
            <p className={`text-[10px] font-bold uppercase tracking-[0.06em] mb-2 ${t.muted}`}>How many questions</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {COUNTS.map(n => <Chip key={n} on={!typed && count === n} onClick={() => { setTyped(''); setCount(n); }} dark={dark}>{n}</Chip>)}
              <input
                type="text"
                inputMode="numeric"
                value={typed}
                placeholder="Other"
                aria-label={`Your own number, up to ${MAX_COUNT}`}
                onChange={e => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
                  const n = Math.min(MAX_COUNT, Number(digits));
                  setTyped(n ? String(n) : '');
                  if (n) setCount(n);
                }}
                className={`w-[72px] rounded-full border px-3 py-1.5 text-center text-[12px] font-bold tabular-nums outline-none ${typed ? (dark ? 'bg-white text-black border-white' : 'bg-zinc-900 text-white border-zinc-900') : dark ? 'bg-transparent border-white/[0.1] text-white placeholder:text-zinc-500' : 'bg-white border-zinc-200 text-zinc-900 placeholder:text-zinc-400'}`}
              />
            </div>
          </div>
        )}

        <div>
          <p className={`text-[10px] font-bold uppercase tracking-[0.06em] mb-2 ${t.muted}`}>Time cap per question</p>
          <div className="flex flex-wrap gap-1.5">
            <Chip on={cap === null} onClick={() => setCap(null)} dark={dark}>Off</Chip>
            {CAPS.map(c => <Chip key={capLabel(c.cap)} on={cap === c.cap} onClick={() => setCap(c.cap)} dark={dark}>{capLabel(c.cap)}</Chip>)}
          </div>
          <p className={`text-[12px] mt-2.5 ${t.muted}`}>
            {cap ? `${CAPS.find(c => c.cap === cap)?.hint ? `${CAPS.find(c => c.cap === cap)?.hint}. ` : ''}Time’s up? Your pick is saved and the question closes. ${mode === 'practice' ? 'Then you see the answer.' : 'Then the next one opens.'}` : plan || custom ? 'Off means you split the time yourself.' : 'JEE Main gives you about 2 min 24 sec a question.'}
          </p>
        </div>

        {kind !== 'chapters' && !pyq && (
          <label className={`flex items-center justify-between gap-3 cursor-pointer select-none rounded-xl border px-4 py-3 ${t.inset}`}>
            <span>
              <span className={`block text-[13px] font-bold ${t.heading}`}>Only chapters I’ve started</span>
              <span className={`block text-[11px] mt-0.5 ${t.muted}`}>From your Syllabus tab. Off means the whole syllabus.</span>
            </span>
            <input type="checkbox" checked={onlyStarted} onChange={e => setOnlyStarted(e.target.checked)} className="w-4 h-4 accent-[#E10600]" />
          </label>
        )}

        {generated && (
          <div className={`rounded-xl border p-4 space-y-3 ${t.card}`}>
            <div className="flex items-baseline justify-between gap-3">
              <p className={`text-[13px] font-bold ${t.heading}`}>{paperTitle(spec)}</p>
              <p className={`text-[12px] tabular-nums ${total < want ? 'text-amber-500' : t.muted}`}>{total} / {want}</p>
            </div>
            <div className="space-y-1.5">
              {(custom ? perExam(generated.blueprint.sections) : generated.blueprint.sections).map(s => (
                <div key={`${s.subject}${s.kind}${s.from ?? ''}`} className={`flex items-center gap-2 text-[12px] ${t.body}`}>
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: subjectDot(s.subject) }} />
                  <span className="flex-1">{s.subject} · {s.from ? MIX[s.from].name : plan ? { mcq: 'one correct', multi: 'one or more correct', numerical: 'numerical' }[s.kind] : s.kind === 'mcq' ? 'Section A (MCQ)' : 'Section B (numerical)'}</span>
                  <span className={`tabular-nums ${s.ids.length < s.want ? 'text-amber-500' : t.muted}`}>{s.ids.length} / {s.want}</span>
                </div>
              ))}
            </div>
            {generated.blueprint.notes.length > 0 && (
              <div className={`pt-3 border-t space-y-1 ${t.rule}`}>
                {generated.blueprint.notes.map((n, i) => <p key={i} className={`text-[11px] ${dark ? 'text-amber-300/90' : 'text-amber-700'}`}>{n}</p>)}
              </div>
            )}
            <p className={`text-[11px] ${t.faint}`}>
              {custom ? `Questions you haven’t met come first.${mode === 'mock' ? ' Counts in your mock trends as “Custom test”.' : ''}` : plan ? 'Questions you haven’t met come first. Counts in your mock trends under its own name.' : kind === 'shift' ? 'NTA’s questions, in NTA’s order. Every answer shows after you submit.'
                : pyq ? 'Drawn from every shift by JEE weightage, fresh questions first. Every answer shows after you submit.'
                  : 'Picked by JEE weightage, fresh questions first, your open notebook errors back after a week.'}
            </p>
          </div>
        )}
      </div>
    </Sheet>
  );
};

export default GenerateSheet;
