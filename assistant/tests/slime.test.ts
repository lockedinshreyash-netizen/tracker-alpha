import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, GRID_H, GRID_W, REST, cells, idle, pickAction, restMs, script, type Action } from '../slime';

const seeded = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

test('every action plays, on different lengths, and never leaves the grid or freezes', () => {
  for (const a of ACTIONS) for (let s = 1; s < 30; s++) {
    const steps = script(a, seeded(s));
    assert.ok(steps.length > 0, a);
    const total = steps.reduce((n, x) => n + x.ms, 0);
    assert.ok(total > 200 && total < 25_000, `${a} ${total}`);
    for (const { pose, ms } of steps) {
      assert.ok(ms >= 60, a);
      for (const c of cells(pose)) assert.ok(c.x >= 0 && c.x < GRID_W && c.y >= 0 && c.y < GRID_H);
    }
  }
  assert.ok(new Set(Array.from({ length: 20 }, (_, s) => script('read', seeded(s + 1)).length)).size > 1);
});

test('the head is never cut off, even at the top of a jump', () => {
  for (const { pose } of script('jump', () => 0.9)) {
    const outline = cells(pose).filter(c => c.c === '#4d0503').map(c => c.y);
    const rows = Math.max(...outline) - Math.min(...outline) + 1;
    assert.ok(rows >= 8 && Math.min(...outline) >= 0, JSON.stringify(pose));
    assert.equal(cells({ ...pose, up: 0 }).length - cells(pose).length >= 0, true);
  }
});

test('everything gets picked, no show twice running, and a session keeps it quiet', () => {
  const rand = seeded(7);
  const seen = new Set<Action>(), quiet = new Set<Action>();
  let last: Action | null = null;
  for (let i = 0; i < 3000; i++) {
    const a = pickAction(last, false, rand);
    if (a !== 'blink') assert.notEqual(a, last);
    seen.add(a); last = a;
    quiet.add(pickAction(null, true, rand));
  }
  assert.deepEqual([...seen].sort(), [...ACTIONS].sort());
  assert.deepEqual([...quiet].sort(), ['blink', 'coffee', 'look', 'read']);
});

test('rests are random and never still for long', () => {
  const rests = Array.from({ length: 50 }, (_, i) => restMs(seeded(i + 1)));
  assert.ok(Math.min(...rests) >= 1200 && Math.max(...rests) <= 5000 && new Set(rests).size > 40);
  assert.ok(idle(4000).every(s => s.pose.eyes === REST.eyes));
});
