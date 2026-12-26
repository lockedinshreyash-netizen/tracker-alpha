import test from 'node:test';
import assert from 'node:assert/strict';
import { bank, capLabel, capLeft, capMsFor, capText, chooseCap, isClosed, nextOpen, readCap, timedOut, withCap } from '../cap';
import { GenInput, generatePaper, paperTitle, realShifts } from '../generate';
import { BankQuestion, CbtSubject, PaperSpec, Resp } from '../types';
import { STYLE_IDS, styleReady } from '../styles';
import { buildMock, checkPick, marksFor, outcomeOf, practiceMark, scorePaper } from '../score';

const SUBJECTS: CbtSubject[] = ['Maths', 'Physics', 'Chemistry'];

/** One NTA paper: 20 MCQs and `nums` numericals a subject. `tagged` files every question. */
const paper = (id: string, nums: number, tagged = true): BankQuestion[] => {
  let n = 0;
  return SUBJECTS.flatMap(subject => Array.from({ length: 20 + nums }, (_, i) => {
    n += 1;
    return {
      id: `${id}-${n}`, sourceId: 'pyq', number: String(n), kind: i < 20 ? 'mcq' : 'numerical', body: '', options: null, answer: null, figures: [],
      subject, classId: tagged ? 11 : null, chapter: tagged ? `${subject} ${i % 10}` : null, topic: null, year: Number(id.slice(0, 4)), shift: id,
      difficulty: null, confidence: null, status: 'ready', textHash: `${id}-${n}`,
    } as unknown as BankQuestion;
  }));
};
const make = (questions: BankQuestion[], spec: PaperSpec, o: Partial<GenInput> = {}) => generatePaper({
  pyq: true, questions, spec, lastSeen: new Map(), openErrors: new Set(), weakChapters: new Set(), allowedChapters: null, weightOf: () => 1, now: 0, seed: 3, ...o,
});
const BANK = [...paper('2026-0402-S1', 5), ...paper('2025-0402-S1', 5), ...paper('2024-0402-S1', 10)];
const r = (t: number): Resp => ({ a: null, s: 'na', t, v: 1 });

test('practice builds exactly the number asked for, from every subject', () => {
  for (const count of [1, 7, 10, 20, 45, 75, 90]) {
    const g = make(BANK, { kind: 'full', count });
    assert.equal(g.questionIds.length, count);
    assert.equal(new Set(g.questionIds).size, count);
    const one = make(BANK, { kind: 'subject', subject: 'Physics', count: Math.min(count, 60) });
    assert.equal(one.questionIds.length, Math.min(count, 60));
    assert.ok(one.blueprint.sections.every(s => s.subject === 'Physics'));
  }
  assert.deepEqual(new Set(make(BANK, { kind: 'full', count: 10 }).blueprint.sections.map(s => s.subject)), new Set(SUBJECTS));
});

test('without a count, papers keep NTA’s size', () => {
  const full = make(BANK, { kind: 'full' });
  assert.equal(full.questionIds.length, 75);
  assert.equal(full.blueprint.durationMins, 180);
  assert.equal(make(BANK, { kind: 'subject', subject: 'Maths' }).questionIds.length, 25);
});

test('a paper with 10 numericals is sat with the first 5, and says so', () => {
  const g = make(BANK, { kind: 'shift', paper: '2024-0402-S1' });
  assert.equal(g.questionIds.length, 75);
  const nums = g.blueprint.sections.filter(s => s.kind === 'numerical' && s.subject === 'Maths')[0].ids;
  assert.deepEqual(nums, [21, 22, 23, 24, 25].map(n => `2024-0402-S1-${n}`));
  assert.match(g.blueprint.notes.join(' '), /10 numericals/);
  assert.equal(make(BANK, { kind: 'shift', paper: '2026-0402-S1' }).blueprint.notes.length, 0);
  const shifts = realShifts(BANK);
  assert.deepEqual(shifts.map(s => [s.paper, s.count, s.asSet]), [['2026-0402-S1', 75, true], ['2025-0402-S1', 75, true], ['2024-0402-S1', 75, false]]);
});

test('unfiled questions from the old syllabus stay inside their own paper', () => {
  const old = paper('2021-0402-S1', 10, false);
  const mixed = make([...old, ...paper('2026-0402-S1', 5)], { kind: 'full', count: 60 });
  assert.ok(mixed.questionIds.every(id => id.startsWith('2026')));
  const own = make(old, { kind: 'shift', paper: '2021-0402-S1' });
  assert.equal(own.questionIds.length, 75);
  assert.match(own.blueprint.notes.join(' '), /no chapter in today/);
});

test('the cap shortens a paper and never lengthens it', () => {
  const b = make(BANK, { kind: 'full' }).blueprint;
  assert.equal(withCap(b, 90).durationMins, 113);
  assert.equal(withCap(b, 180).durationMins, 180);
  assert.equal(withCap(b, null), b);
  assert.equal(withCap(b, { Physics: 60, Chemistry: 60, Maths: 120 }).durationMins, 100);
  assert.equal(capText({ Physics: 120, Maths: 180 }, ['Physics', 'Maths']), '2 min Physics, 3 min Maths');
  assert.equal(capMsFor({ Maths: 180 }, 'Maths'), 180_000);
  assert.equal(capLabel(50), '50 sec');
  assert.deepEqual([60, 90, 120, 150].map(capLabel), ['1 min', '1½ min', '2 min', '2½ min']);
});

test('a real shift takes its cap from the start screen, and gives it back', () => {
  const b = make(BANK, { kind: 'shift', paper: '2026-0402-S1' }).blueprint;
  assert.equal(b.durationMins, 180);
  const on = chooseCap(b, 90);
  assert.equal(on.capSecs, 90);
  assert.equal(on.durationMins, 113);
  assert.deepEqual(chooseCap(on, null), b);
  assert.equal(chooseCap(on, 120).durationMins, 150);
  assert.equal(chooseCap(b, undefined), b);
  assert.deepEqual(on.sections, b.sections);
  // Practice and built papers keep what they were made with.
  const p = { ...b, mode: 'practice' as const };
  assert.equal(chooseCap(p, 90), p);
  const full = make(BANK, { kind: 'full' }).blueprint;
  assert.equal(chooseCap(full, 90), full);
});

test('a stored cap is checked on the way back in', () => {
  assert.equal(readCap(120), 120);
  assert.equal(readCap(null), null);
  assert.deepEqual(readCap({ Physics: 120, Maths: 180, x: 4 }), { Physics: 120, Maths: 180 });
  for (const bad of [undefined, 0, -5, NaN, '90', {}, [], { Maths: 'x' }]) assert.equal(readCap(bad), undefined);
});

test('a question closes when its time is served, and the next open one follows', () => {
  assert.equal(capLeft(r(30_000), 90_000, 20_000), 40_000);
  assert.equal(capLeft(undefined, 90_000), 90_000);
  assert.ok(isClosed(r(90_000), 90_000));
  assert.ok(!isClosed(r(90_000), null));
  const shut = [false, true, false, true];
  assert.equal(nextOpen(4, 0, i => shut[i]), 2);
  assert.equal(nextOpen(4, 3, i => shut[i]), 0);
  assert.equal(nextOpen(4, 1, () => true), -1);
  // Leaving a question never closes it, however long the stretch: only running out on screen does.
  assert.ok(!isClosed(bank(r(80_000), 50_000, 90_000), 90_000));
  assert.equal(bank(r(90_000), 5_000, 90_000).t, 90_000);
  assert.equal(bank(r(80_000), 50_000, null).t, 130_000);
});

test('timed-out questions are told apart from skipped ones', () => {
  const b = withCap(make(BANK, { kind: 'full', count: 3 }).blueprint, { Physics: 60, Chemistry: 60, Maths: 90 });
  const by = Object.fromEntries(b.sections.map(s => [s.subject, s.ids[0]]));
  assert.deepEqual(timedOut(b, { [by.Physics]: r(60_000), [by.Maths]: r(60_000), [by.Chemistry]: r(5) }), [by.Physics]);
});

test('practice titles say what they are', () => {
  assert.equal(paperTitle({ kind: 'full', count: 30 }), 'Full syllabus · 30 Qs');
  assert.equal(paperTitle({ kind: 'full' }), 'JEE Main full paper');
});

/* ── Other exams' patterns ── */

const styled = (): BankQuestion[] => SUBJECTS.flatMap(subject => Array.from({ length: 120 }, (_, i) => {
  const adv = i >= 90;
  return {
    id: `${subject}-${i}`, sourceId: 'pyq', kind: adv ? (['mcq', 'multi', 'numerical'] as const)[i % 3] : 'mcq', body: '', options: null, answer: null, figures: [],
    subject, classId: adv ? null : i % 4 ? 12 : 11, chapter: adv ? null : `C${i % 12}`, year: 2025, shift: null, status: 'ready', textHash: '',
    exams: adv ? ['advanced'] : ['mains', 'bitsat', 'mhtcet'],
  } as unknown as BankQuestion;
}));
const byOf = (qs: BankQuestion[]) => new Map(qs.map(q => [q.id, q]));

test('each style mock has its exam’s shape, and no question twice', () => {
  const qs = styled(), by = byOf(qs);
  const bits = make(qs, { kind: 'style', style: 'bitsat' });
  assert.deepEqual(bits.blueprint.sections.map(s => [s.subject, s.ids.length]), [['Physics', 30], ['Chemistry', 30], ['Maths', 40]]);
  const mht = make(qs, { kind: 'style', style: 'mhtcet' });
  assert.equal(new Set(mht.questionIds).size, 150);
  mht.blueprint.sections.forEach(s => assert.equal(s.ids.filter(id => by.get(id)!.classId === 11).length, 10));
  assert.deepEqual(mht.blueprint.parts!.map(p => p.mins), [90, 90]);
  const adv = make(qs, { kind: 'style', style: 'advanced' });
  assert.equal(adv.questionIds.length, 48);
  assert.ok(adv.questionIds.every(id => by.get(id)!.exams!.includes('advanced')));
  assert.ok(STYLE_IDS.every(id => styleReady(qs, id)));
  assert.ok(!styleReady(qs.filter(q => q.classId !== 11), 'mhtcet'));
});

test('JEE Advanced questions never reach a JEE Main paper', () => {
  const g = make(styled(), { kind: 'full', count: 90 });
  assert.ok(g.questionIds.every(id => byOf(styled()).get(id)!.exams!.includes('mains')));
});

test('a style mock uses every new question before one you have met, and says when they run out', () => {
  const qs = styled();
  const seen = new Map(qs.filter(q => q.subject === 'Physics').slice(0, 70).map(q => [q.id, -1e12]));
  const g = make(qs, { kind: 'style', style: 'bitsat' }, { lastSeen: seen });
  const phys = g.blueprint.sections[0].ids;
  assert.equal(phys.filter(id => !seen.has(id)).length, 20);
  assert.match(g.blueprint.notes.join(' '), /10 of the Physics MCQs you’ve met before/);
});

test('multi-corrects are marked the way JEE Advanced marks them', () => {
  const q = { id: 'm', kind: 'multi', subject: 'Physics', answer: { options: [0, 1, 3] } } as unknown as BankQuestion;
  const m = { right: 4, wrong: -2, partial: true as const };
  const mark = (a: number[] | null) => { const x: Resp = { a, s: a ? 'ans' : 'na', t: 0, v: 1 }; return marksFor(outcomeOf(q, x), x, m); };
  assert.deepEqual([[0, 1, 3], [0, 1], [3], [0, 2], [2], [0, 1, 2, 3], null].map(mark), [4, 2, 1, -2, -2, -2, 0]);
});

test('sections score by their own marks, and the mock keeps its own name', () => {
  const qs = styled().map(q => ({ ...q, answer: { option: 1 as const } }));
  const g = make(qs, { kind: 'style', style: 'mhtcet' });
  const responses = Object.fromEntries(g.questionIds.map((id, i) => [id, { a: i % 2 ? 1 : 0, s: 'ans', t: 0, v: 1 } as Resp]));
  const s = scorePaper({ blueprint: g.blueprint, responses }, byOf(qs));
  assert.equal(s.max, 200);
  assert.equal(s.marks, 100);
  const mock = buildMock({ paper: { id: 'x', kind: 'style', blueprint: g.blueprint } as never, score: s, verdicts: {}, reasons: {}, lines: [], tests: [], date: '2026-12-25' });
  assert.deepEqual([mock.exam, mock.paperName, mock.maxMarks], ['other', 'MHT CET-style', 200]);
});

test('a cap shortens each half', () => {
  const b = withCap(make(styled(), { kind: 'style', style: 'mhtcet' }).blueprint, 50);
  assert.deepEqual(b.parts!.map(p => p.mins), [84, 42]);
  assert.equal(b.durationMins, 126);
});

/* ── Custom tests ── */

const mixed = (): BankQuestion[] => styled().map(q => (q.exams!.includes('advanced') && Number(q.id.split('-')[1]) % 2 ? { ...q, classId: 12, chapter: 'C1' } as BankQuestion : q));
const custom = (mains: number, advanced: number, o: { subjects?: CbtSubject[]; chapters?: string[] } = {}): PaperSpec => ({
  kind: 'custom', mix: { mains, advanced }, subjects: o.subjects ?? SUBJECTS, chapters: (o.chapters ?? []).map(chapter => ({ classId: 12, subject: 'Physics', chapter })),
});

test('a custom test takes exactly what was asked from each exam', () => {
  const qs = mixed(), by = byOf(qs);
  for (const [m, a] of [[20, 10], [1, 1], [0, 7], [33, 0], [100, 50]]) {
    const g = make(qs, custom(m, a));
    const adv = g.questionIds.filter(id => by.get(id)!.exams!.includes('advanced')).length;
    assert.deepEqual([g.questionIds.length - adv, adv, new Set(g.questionIds).size], [m, a, m + a]);
    assert.equal(paperTitle(g.blueprint.spec), `Custom test · ${m + a} Qs`);
  }
  const phys = make(qs, custom(10, 5, { subjects: ['Physics'] }));
  assert.ok(phys.blueprint.sections.every(s => s.subject === 'Physics'));
});

test('every question in a mix keeps its own exam’s marking', () => {
  const qs = mixed(), by = byOf(qs);
  const g = make(qs, custom(30, 30));
  g.blueprint.sections.forEach(s => {
    s.ids.forEach(id => { assert.equal(by.get(id)!.kind, s.kind); assert.equal(by.get(id)!.exams!.includes('advanced') ? 'advanced' : 'mains', s.from); });
    assert.deepEqual(s.marking, s.from === 'mains' ? { right: 4, wrong: -1 }
      : { mcq: { right: 3, wrong: -1 }, multi: { right: 4, wrong: -2, partial: true }, numerical: { right: 4, wrong: 0 } }[s.kind]);
  });
  assert.equal(g.blueprint.durationMins, Math.round(30 * 2.4 + 30 * 3.75));
});

test('chapters narrow both exams, and a shortage is said', () => {
  const qs = mixed(), by = byOf(qs);
  const g = make(qs, custom(5, 40, { chapters: ['C1'] }));
  assert.ok(g.questionIds.every(id => by.get(id)!.chapter === 'C1' && by.get(id)!.subject === 'Physics'));
  assert.match(g.blueprint.notes.join(' '), /Only 15 of 40 JEE Advanced questions on these chapters/);
});

/* ── Practice: Check answer ── */

const pq = (kind: string) => ({ id: 'x', kind } as unknown as BankQuestion);

test('checking marks the pick, and the outcome is what the palette shows', () => {
  const seen = { a: null, s: 'na', t: 10, v: 1 } as const;
  assert.equal(checkPick(pq('mcq'), { option: 2 }, seen, 2)?.c, 'right');
  assert.equal(checkPick(pq('mcq'), { option: 2 }, seen, 0)?.c, 'wrong');
  assert.equal(checkPick(pq('multi'), { options: [0, 2] }, seen, [0])?.c, 'partial');
  assert.equal(checkPick(pq('multi'), { options: [0, 2] }, seen, [0, 1])?.c, 'wrong');
  assert.equal(checkPick(pq('numerical'), { value: 4 }, seen, '4.00')?.c, 'right');
  assert.equal(checkPick(pq('mcq'), { option: 2 }, seen, null), null);
  const wrong = checkPick(pq('mcq'), { option: 2 }, seen, 0)!;
  assert.deepEqual([wrong.a, wrong.s, wrong.t], [0, 'ans', 10]);
  assert.equal(practiceMark(wrong), 'wrong');
  assert.equal(practiceMark(undefined), 'nv');
  assert.equal(practiceMark(seen), 'na');
  assert.equal(practiceMark({ ...seen, a: 1, s: 'amr' }), 'ans');
});

test('a checked question stops its clock and never counts as out of time', () => {
  const done = { a: 0, s: 'ans', t: 30_000, v: 1, c: 'wrong' } as const;
  assert.equal(bank(done, 500_000, 60_000).t, 30_000);
  assert.equal(bank(done, 500_000, null).t, 30_000);
  assert.ok(!isClosed(bank(done, 500_000, 60_000), 60_000));
});
