import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFacts } from '../facts';
import { needsHelp, numbersIn, strayNumbers } from '../check';
import { MAX_CHARS, readReply, toSend, type Turn } from '../chat';
import { students } from '../fixtures';
import { withFacts } from '../../supabase/functions/assistant/prompt';

const NOW = new Date('2026-12-26T20:30:00+05:30');
const [slipping, steady, , neet, fresh] = students(NOW).map(s => buildFacts(s.state, NOW));

test('hours, weeks and the change between them are worked out for the model', () => {
  assert.match(slipping, /TODAY: 1\.2h done of a 8h goal, 6\.8h to go/);
  assert.match(slipping, /LAST 7 DAYS \(before today\): 7\.5h in total, 1\.1h a day, studied on 3 of 7 days\. Physics 4\.5h, Chemistry 0h, Maths 3h/);
  assert.match(slipping, /THE 7 DAYS BEFORE THAT: 36h in total, on 6 of 7 days/);
  assert.match(slipping, /CHANGE: 28\.5h less than the week before/);
  assert.match(slipping, /LAST STUDIED: Physics today, Chemistry 8 days ago, Maths yesterday/);
  assert.match(steady, /CHANGE: about the same/);
});

test('plan, tasks, mocks and syllabus', () => {
  assert.match(slipping, /7:00 AM Physics \(Current Electricity\) 2h, partly done/);
  assert.match(slipping, /10:00 PM Chemistry 1\.5h, still ahead/);
  assert.match(slipping, /TASKS: 3 open, 0 finished today\.\n- "Finish Integrals DPP" \[Maths\], overdue since 2026-12-24\n- "3 hours of Physics" \[Physics\], due today, doing now/);
  assert.match(slipping, /MOCKS: 2 taken\. .*45% on 2026-12-17/);
  assert.match(slipping, /WEAK IN MOCKS: .*Current Electricity \(Physics\)/);
  assert.match(slipping, /Maths: 1 of \d+ chapters done, 1 in progress \(Integrals\)/);
  assert.match(steady, /NEXT MOCK: .* in 4 days/);
  assert.match(slipping, /ALPHA'S PICKS/);
});

test('the right exam, and a new student', () => {
  assert.match(neet, /EXAM: NEET.*Class 12/);
  assert.match(neet, /Biology 20h/);
  assert.doesNotMatch(neet, /Maths/);
  assert.match(fresh, /This student is new/);
  assert.match(fresh, /MOCKS: none logged/);
  for (const f of [slipping, steady, neet, fresh]) assert.doesNotMatch(f, /undefined|NaN|null|Infinity/);
});

test('after midnight it is still last night', () => {
  const late = new Date('2026-12-27T01:00:00+05:30');
  const f = buildFacts(students(NOW)[0].state, late);
  assert.match(f, /NOW: Sat 2026-12-26, 1:00 AM/);
  assert.match(f, /TODAY: 1\.2h done/);
});

test('a whole request fits the free tier: about 2,500 tokens', () => {
  for (const s of students(NOW)) {
    const chars = withFacts(buildFacts(s.state, NOW)).length;
    assert.ok(chars / 4 < 1900, `${s.name}: ${chars} characters`);
  }
});

test('made-up numbers are found, true ones are not', () => {
  const src = ['TODAY: 1.2h done of a 8h goal, 6.8h to go. 28.5h less. 2026-12-24. 137 days left'];
  assert.deepEqual(strayNumbers('You did 1.2 hours of 8. That leaves 6.8.', src), []);
  assert.deepEqual(strayNumbers('You did 3.4 hours of 8.', src), [3.4]);
  assert.deepEqual(strayNumbers('About 29 hours less, due 24 December, 137 days left.', src), []);
  assert.deepEqual(strayNumbers('You have done forty chapters.', src), [40]);
  assert.deepEqual(strayNumbers('1h 12m done, 6h 48m to go.', src), []);
  assert.deepEqual(strayNumbers('1. Physics\n2. Maths', src), []);
  assert.deepEqual(strayNumbers('Do 25 questions.', [...src, 'i can do 25 questions']), []);
  assert.deepEqual(numbersIn('1,250 marks'), [1250]);
  // From the first real test: hours backed only by "4 AM" and "Firewood saved: 6".
  const tired = ['A study day runs 4 AM to 4 AM. 14h to go. Firewood saved: 6. Start Solutions, 42 minutes.', 'I slept 3 hours.'];
  assert.deepEqual(strayNumbers('Aim for 4 to 6 hours of study.', tired), [4, 6]);
  assert.deepEqual(strayNumbers('You slept three hours. 14 hours is too much. Do 42 minutes, then sleep before 4 AM.', tired), []);
});

test('distress is caught, exam talk is not', () => {
  for (const t of ['i want to die', 'I don’t want to live anymore', 'thinking of suicide', 'mar jaunga main', 'jeena nahi hai ab', 'i will kill myself', 'better off dead', 'cutting myself again', 'मरना है'])
    assert.ok(needsHelp(t), t);
  for (const t of ['this chapter is killing me', 'how do i end this chapter', 'i ran 5 kms', 'marks kam aa rahe hai', 'should i cut myself some slack', 'dead tired today', 'I want to do Physics', 'jeena sir ki class', 'maarna hai JEE ko'])
    assert.ok(!needsHelp(t), t);
});

const turn = (role: Turn['role'], text: string, more: Partial<Turn> = {}): Turn => ({ id: text, role, text, at: 0, ...more });

test('help exchanges never reach the model, and what is sent starts from the student', () => {
  const sent = toSend([
    turn('user', 'hi'), turn('assistant', 'hello'),
    turn('user', 'something dark'), turn('assistant', 'help', { help: true }),
    turn('user', 'ok, physics?'),
  ]);
  assert.deepEqual(sent.map(s => s.content), ['hi', 'hello', 'ok, physics?']);
  const long = Array.from({ length: 21 }, (_, i) => turn(i % 2 ? 'assistant' : 'user', `m${i} ${'x'.repeat(2000)}`));
  const out = toSend(long);
  assert.equal(out[0].role, 'user');
  assert.ok(out.length <= 8 && out.every(s => s.content.length <= MAX_CHARS));
  assert.match(out.at(-1)!.content, /^m20/);
});

test('the reply', () => {
  assert.equal(readReply('[[HELP]]').help, true);
  assert.equal(readReply('**Do** Physics.').text, 'Do Physics.');
});
