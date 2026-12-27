/* ── What the assistant is told ──
   Pure. Turns AppState into one short block of plain facts, sent with every
   message. Every number the assistant may say about the student's work is
   worked out HERE, by the same functions the tabs use; the model only words
   them. It is told not to do sums, so anything worth saying (hours to go,
   this week against last) is already done.

   Kept near 900 tokens on purpose: the free tier is counted in tokens.
   Never in it: name, email, profile, notes, chats, or the words of notebook
   errors. Task text is the student's own and is in it, cut short, as data. */

import { getActiveSubjects, getChaptersFor } from '../constants';
import { examDateFor, normalizeTarget, streamOf, targetLabel } from '../content/exams';
import { leakName, leaks, summarize, takenMocks, topLeaks } from '../mocks/insights';
import { isCleared, normalizeMocks, paperKey, paperShort } from '../mocks/model';
import { DAY_LABELS, blockEnd, computeAdherence, formatClock, materializeDay, nowMinute } from '../schedule/schedule';
import { countsAsStudy } from '../schedule/colors';
import { normalizeSchedule } from '../state';
import { buildRecommendations } from '../today/recommend';
import type { AppState, DailyLog, Subject } from '../types';
import { addDays, dateValue, getISTDateString, streakLedger, weekdayOf } from '../utils';

const MAX_TASKS = 8;
const TASK_CHARS = 70;

/** 2.5 → "2.5h", 3 → "3h". One rounding everywhere, so facts never disagree. */
const h = (hours: number): string => `${Number(hours.toFixed(1))}h`;
const pct = (n: number): string => `${Math.round(n)}%`;
const sum = (logs: DailyLog[]): number => logs.reduce((a, l) => a + l.hours, 0);
const clip = (s: string, n: number): string => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
};
const between = (logs: DailyLog[], from: string, to: string) => logs.filter(l => l.date >= from && l.date <= to);
const daysTo = (from: string, to: string): number => Math.round((dateValue(to) - dateValue(from)) / 86_400_000);

const bySubject = (logs: DailyLog[], subjects: Subject[]): string =>
  subjects.map(s => `${s} ${h(sum(logs.filter(l => l.subject === s)))}`).join(', ');

export const buildFacts = (state: AppState, now: Date = new Date()): string => {
  const today = getISTDateString(now);
  const minute = nowMinute(now);
  const pref = state.examPreference || 'JEE';
  const subjects = getActiveSubjects(pref);
  const core = subjects.filter(s => s !== 'General');
  const out: string[] = [];

  out.push(`NOW: ${DAY_LABELS[weekdayOf(today)]} ${today}, ${formatClock(minute)}. A study day runs 4 AM to 4 AM.`);

  // ── The exam ──
  const target = normalizeTarget(state.exams, streamOf(pref), state.currentClass, now);
  const exam = examDateFor(target.primary, target.year);
  // Noon, so neither a local midnight nor the 4 AM rollover can move the day.
  const examDay = getISTDateString(new Date(exam.date.getTime() + 12 * 3_600_000));
  const left = daysTo(today, examDay);
  out.push(`EXAM: ${targetLabel(target.primary, target.year)}${left > 0 ? `, ${left} days left` : ''}${exam.official ? '' : ' (date not announced yet, this is an estimate)'}. Class ${state.currentClass}.`);

  // ── Hours ──
  const todayLogs = state.logs.filter(l => l.date === today);
  const done = sum(todayLogs);
  const goal = state.dailyGoalHours;
  out.push(`TODAY: ${h(done)} done of a ${h(goal)} goal, ${done >= goal ? 'goal met' : `${h(goal - done)} to go`}.${done > 0 ? ` ${bySubject(todayLogs, subjects.filter(s => todayLogs.some(l => l.subject === s)))}.` : ''}`);

  // The seven full days before today against the seven before those: today is not over, so it is in neither.
  const w1 = between(state.logs, addDays(today, -7), addDays(today, -1));
  const w2 = between(state.logs, addDays(today, -14), addDays(today, -8));
  const [a, b] = [sum(w1), sum(w2)];
  const daysOn = (logs: DailyLog[]) => new Set(logs.map(l => l.date)).size;
  if (!state.logs.length) out.push('HOURS: nothing logged yet, ever. This student is new.');
  else {
    out.push(`LAST 7 DAYS (before today): ${h(a)} in total, ${h(a / 7)} a day, studied on ${daysOn(w1)} of 7 days. ${bySubject(w1, core)}.`);
    out.push(`THE 7 DAYS BEFORE THAT: ${h(b)} in total, on ${daysOn(w2)} of 7 days. ${bySubject(w2, core)}.`);
    const diff = a - b;
    out.push(`CHANGE: ${Math.abs(diff) < 0.05 ? 'about the same' : `${h(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than the week before`}.`);
    const daily = Array.from({ length: 7 }, (_, i) => addDays(today, i - 7));
    out.push(`DAY BY DAY: ${daily.map(d => `${DAY_LABELS[weekdayOf(d)]} ${h(sum(state.logs.filter(l => l.date === d)))}`).join(', ')}.`);
    const last = core.map(s => {
      const d = state.logs.filter(l => l.subject === s).map(l => l.date).sort().pop();
      return !d ? `${s} never` : d >= today ? `${s} today` : d === addDays(today, -1) ? `${s} yesterday` : `${s} ${daysTo(d, today)} days ago`;
    });
    out.push(`LAST STUDIED: ${last.join(', ')}.`);
  }

  // ── Streak ──
  const ledger = streakLedger(state.logs, { today });
  out.push(`STREAK: ${ledger.streak} days, best ${ledger.longest}. Firewood saved: ${ledger.bank} (each one covers one missed day).${ledger.holding ? ' Yesterday was missed and firewood is holding the streak.' : ''}`);

  // ── Today's plan ──
  const schedule = normalizeSchedule(state.schedule);
  const plan = materializeDay(schedule, today).filter(x => countsAsStudy(x.kind) && x.subject).sort((x, y) => x.start - y.start);
  if (plan.length) {
    const ad = computeAdherence(plan, state.logs, today, minute);
    const rows = plan.slice(0, 8).map(x => {
      const did = ad.perBlock[x.id]?.minutes ?? 0;
      const status = did >= x.durationMins * 0.9 ? 'done' : did > 0 ? 'partly done' : blockEnd(x) <= minute ? 'missed' : x.start <= minute ? 'on now' : 'still ahead';
      return `${formatClock(x.start)} ${x.subject}${x.chapter ? ` (${x.chapter})` : ''} ${h(x.durationMins / 60)}, ${status}`;
    });
    out.push(`PLAN TODAY: ${rows.join('; ')}.`);
  } else out.push('PLAN TODAY: no study blocks planned.');
  let planned = 0, kept = 0;
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, -i);
    const ad = computeAdherence(materializeDay(schedule, d), state.logs, d, null);
    planned += ad.plannedMins; kept += ad.honouredMins;
  }
  if (planned > 0) out.push(`PLAN, LAST 7 DAYS: ${h(kept / 60)} done of ${h(planned / 60)} planned, ${pct((kept / planned) * 100)}.`);

  // ── Tasks ──
  const open = state.tasks.filter(x => !x.completed);
  const doneToday = state.tasks.filter(x => x.completed && x.completedAt === today).length;
  const ranked = [...open].sort((x, y) =>
    (x.dueAt ?? '9999').localeCompare(y.dueAt ?? '9999') || Number(y.column === 'doing') - Number(x.column === 'doing'));
  const due = (d?: string) => (!d ? 'no deadline' : d < today ? `overdue since ${d}` : d === today ? 'due today' : d === addDays(today, 1) ? 'due tomorrow' : `due ${d}`);
  out.push(`TASKS: ${open.length} open, ${doneToday} finished today.${ranked.slice(0, MAX_TASKS).map(x => `\n- "${clip(x.text, TASK_CHARS).replace(/"/g, "'")}"${x.subject && x.subject !== 'General' ? ` [${x.subject}]` : ''}, ${due(x.dueAt)}${x.column === 'doing' ? ', doing now' : ''}`).join('')}`);

  // ── Syllabus, the class being studied ──
  out.push(`SYLLABUS, CLASS ${state.currentClass}:${core.map(s => {
    const chapters = getChaptersFor(pref, state.currentClass, s as Exclude<Subject, 'General'>);
    const rows = state.progress.filter(p => p.classId === state.currentClass && p.subject === s && chapters.includes(p.chapter));
    const finished = rows.filter(p => p.status === 'completed' || p.status === 'revision_pending').length;
    const going = rows.filter(p => p.status === 'in_progress' || p.status === 'practice_pending');
    return `\n- ${s}: ${finished} of ${chapters.length} chapters done, ${going.length} in progress${going.length ? ` (${going.slice(0, 4).map(p => p.chapter).join(', ')})` : ''}, ${chapters.length - finished - going.length} not started`;
  }).join('')}`);

  // ── Mocks ──
  const mocks = normalizeMocks(state.mocks);
  const taken = takenMocks(mocks.tests);
  const next = mocks.tests.filter(m => !m.result && m.date >= today).sort((x, y) => x.date.localeCompare(y.date))[0];
  if (!taken.length) out.push('MOCKS: none logged.');
  else {
    const s = summarize(taken);
    const recent = taken.slice(-4).map(m => `${paperShort(m.test)} ${m.test.scope} ${pct(m.pct)} on ${m.test.date}`);
    // Like with like only: the same paper and the same kind of mock.
    const end = taken[taken.length - 1];
    const prev = taken.slice(0, -1).filter(m => paperKey(m.test) === paperKey(end.test) && m.test.scope === end.test.scope).pop();
    const diff = prev ? Math.round(end.pct) - Math.round(prev.pct) : 0;
    const moved = !prev ? '' : diff === 0 ? ' The latest is the same as the one before it.' : ` The latest is ${Math.abs(diff)} points ${diff > 0 ? 'higher' : 'lower'} than the one before it.`;
    const bs = Object.entries(s.last!.bySubject).map(([k, v]) => `${k} ${pct(v as number)}`);
    out.push(`MOCKS: ${taken.length} taken. Latest scores, oldest first: ${recent.join('; ')}.${moved}${bs.length ? ` Last one by subject: ${bs.join(', ')}.` : ''}`);
    const weak = topLeaks(leaks(taken, pref), 5);
    if (weak.length) out.push(`WEAK IN MOCKS: ${weak.map(l => `${leakName(l)} (${l.subject})`).join(', ')}.`);
  }
  if (next) out.push(`NEXT MOCK: ${paperShort(next)} in ${daysTo(today, next.date)} days.`);
  const errors = mocks.errors.filter(e => !isCleared(e)).length;
  if (errors) out.push(`ERROR NOTEBOOK: ${errors} mistakes not cleared yet.`);

  // ── What Alpha itself would pick next ──
  const picks = buildRecommendations({ state, exam: pref, activeSubjects: subjects, now }).slice(0, 3);
  if (picks.length) out.push(`ALPHA'S PICKS FOR WHAT TO STUDY NEXT, best first:${picks.map(p => `\n- ${p.headline} [${p.subject}, ${p.chapter}], ${p.minutes} minutes. Why: ${p.reason}`).join('')}`);

  return out.join('\n');
};
