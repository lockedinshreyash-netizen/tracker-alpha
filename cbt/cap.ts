/* ── A time cap per question ──
   Pure. Optional in both modes and fixed when the paper is built
   (`blueprint.capSecs`): one number for every question, or one per subject.
   Each question has its own clock, and it is the time the exam already banks
   on it (`Resp.t`), so a cap survives leaving, hiding the tab and reopening
   with nothing extra stored.

   When a question's time is up it closes and the option on screen is saved.
   A mock moves on to the next open question; practice stays and shows the
   answer. A closed question can be looked at, never changed. Closed and timed
   out are the same thing, which is why nothing records a timeout: the exam
   never lets `t` reach the cap any other way (`bank`). */

import { Blueprint, Cap, CbtSubject, Resp } from './types';

/** The choices offered. JEE Main's own pace is 144 seconds (180 minutes, 75 questions). */
export const CAPS: { cap: Cap; hint?: string }[] = [
  { cap: 50, hint: 'BITSAT and MHT CET speed' },
  { cap: 60 },
  { cap: 90 },
  { cap: 120 },
  { cap: 150 },
  { cap: 180 },
  { cap: { Physics: 120, Chemistry: 120, Maths: 180 }, hint: '2 min for Physics and Chemistry, 3 min for Maths' },
];

/** 90 → "1½ min", 120 → "2 min", 50 → "50 sec". A per-subject cap is the JEE pace. */
export const capLabel = (cap: Cap): string => {
  if (typeof cap !== 'number') return 'JEE pace';
  const m = Math.floor(cap / 60), half = cap % 60 === 30;
  if (cap % 60 && !half) return `${cap} sec`;
  return `${m || ''}${half ? '½' : ''} min`;
};

/** "2 min each", or "2 min Physics, 2 min Chemistry, 3 min Maths" for the subjects in the paper. */
export const capText = (cap: Cap, subjects: CbtSubject[]): string =>
  typeof cap === 'number' ? `${capLabel(cap)} each` : subjects.map(s => `${capLabel(cap[s] ?? 120)} ${s}`).join(', ');

export const capMsFor = (cap: Cap | undefined, subject: CbtSubject): number | null =>
  cap === undefined ? null : (typeof cap === 'number' ? cap : cap[subject] ?? 120) * 1000;

/** The blueprint with a cap on it. The whole paper never runs longer than its questions can. */
export const withCap = (b: Blueprint, cap: Cap | null): Blueprint => {
  if (!cap) return b;
  const ms = b.sections.reduce((a, s) => a + s.ids.length * (capMsFor(cap, s.subject) as number), 0);
  const parts = b.parts?.map(p => ({
    ...p,
    mins: Math.min(p.mins, Math.max(1, Math.ceil(b.sections.filter(s => p.subjects.includes(s.subject)).reduce((a, s) => a + s.ids.length * (capMsFor(cap, s.subject) as number), 0) / 60_000))),
  }));
  const mins = Math.min(b.durationMins, Math.max(1, Math.ceil(ms / 60_000)));
  return { ...b, capSecs: cap, durationMins: parts ? parts.reduce((a, p) => a + p.mins, 0) : mins, ...(parts ? { parts } : {}) };
};

/** A real shift is NTA's three hours, whatever cap it was built with. */
const SHIFT_MINS = 180;

/** Real shifts choose their cap on the start screen, after the server has fixed the
    blueprint, so the choice replaces whatever cap the paper was built with. Only
    mocks: a practice shift picks its cap in the sheet that builds it. */
export const canChooseCap = (b: Blueprint): boolean => b.spec.kind === 'shift' && b.mode !== 'practice';

/** The blueprint with the start screen's choice on it. `undefined` is no choice made. */
export const chooseCap = (b: Blueprint, choice: Cap | null | undefined): Blueprint => {
  if (choice === undefined || !canChooseCap(b)) return b;
  const { capSecs: _built, ...rest } = b;
  return withCap({ ...rest, durationMins: SHIFT_MINS }, choice);
};

/** A stored choice, read back field by field: it lives in a column the student can write. */
export const readCap = (raw: unknown): Cap | null | undefined => {
  if (raw === null) return null;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 5 && n <= 3600;
  if (ok(raw)) return raw;
  if (typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  const kept = (['Physics', 'Chemistry', 'Maths'] as CbtSubject[]).filter(s => ok(o[s])).map(s => [s, o[s]]);
  return kept.length ? Object.fromEntries(kept) as Cap : undefined;
};

/** What is left on a question, in ms. `live` is the stretch on screen not yet banked. */
export const capLeft = (r: Resp | undefined, capMs: number, live = 0): number => Math.max(0, capMs - (r?.t ?? 0) - live);

/** Time added to a question. It stops 1 ms short of the cap, so only running out on screen closes one.
    A checked question takes no more: reading the answer is not solving it. */
export const bank = (r: Resp, ms: number, capMs: number | null): Resp =>
  r.c ? r : ({ ...r, t: capMs === null ? r.t + ms : Math.max(r.t, Math.min(capMs - 1, r.t + ms)) });

export const isClosed = (r: Resp | undefined, capMs: number | null): boolean => capMs !== null && (r?.t ?? 0) >= capMs;

/** The next question still open after `from`, wrapping round; -1 when every one is closed. */
export const nextOpen = (n: number, from: number, closed: (i: number) => boolean): number => {
  for (let k = 1; k < n; k++) {
    const i = (from + k) % n;
    if (!closed(i)) return i;
  }
  return -1;
};

/** The questions whose time ran out, in paper order. */
export const timedOut = (b: Blueprint, responses: Record<string, Resp>): string[] =>
  b.sections.flatMap(s => s.ids.filter(id => isClosed(responses[id], capMsFor(b.capSecs, s.subject))));
