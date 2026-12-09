/* Alpha MCP: your syllabus, task board, plan and study hours, for ChatGPT.

   Source for the Vercel function at /api/mcp/<MCP_SECRET>. Vercel runs the
   bundle in api/mcp/[key].js, made from this file by `npm run build` in mcp/
   (esbuild; it also inlines the app's own helpers so the two cannot drift).
   Rebuild and commit the bundle after editing this file.

   One account only. It reads and writes user_profiles for MCP_USER_ID with a
   Supabase secret key, and touches nothing else: every query is pinned to that
   row. The open app picks up each write over Realtime. A write is conditional
   on updated_at, so an edit made in the app between our read and our write is
   never overwritten: we re-read and try again. */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { getActiveSubjects, getChaptersFor } from '../constants';
import { columnTasks, moveCard, nextOrder } from '../board/board';
import { addDays, calculateStreak, generateId, getISTDateString } from '../utils';
import {
  EMPTY_SCHEDULE, clampBlock, clashesWith, formatRange, fromClockValue, isInstanceId, materializeDay, parseInstanceId,
} from '../schedule/schedule';
import type { AppState, BlockKind, ChapterProgress, ScheduleBlock, ScheduleState, Subject, SyllabusStatus, Task, TaskColumn } from '../types';

const SECRET = process.env.MCP_SECRET ?? '';
const USER_ID = process.env.MCP_USER_ID ?? '';
const KEY = process.env.MCP_SUPABASE_SECRET_KEY ?? '';

const supabase = createClient('https://ipwmgkctxkopuszkuebh.supabase.co', KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

/* ── state ───────────────────────────────────────────────────────── */
async function load() {
  const id = USER_ID;
  const { data, error } = await supabase.from('user_profiles').select('state, updated_at').eq('id', id).single();
  if (error) throw new Error('Could not read your data: ' + error.message);
  return { id, state: data.state as AppState, updatedAt: data.updated_at as string };
}


async function mutate(change: (s: AppState) => AppState | string): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { id, state, updatedAt } = await load();
    const next = change(state);
    if (typeof next === 'string') return next; // a refusal or a no-op, nothing written
    const { data, error } = await supabase
      .from('user_profiles')
      .update({ state: { ...next, lastUpdated: Math.max(Date.now(), (state.lastUpdated || 0) + 1) }, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('updated_at', updatedAt)
      .select('id');
    if (error) throw new Error('Could not save: ' + error.message);
    if (data?.length) return 'ok';
  }
  throw new Error('Your data kept changing while saving. Try again.');
}

/* ── helpers ─────────────────────────────────────────────────────── */
const norm = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const STATUSES = ['not_started', 'in_progress', 'practice_pending', 'completed', 'revision_pending'] as const;
const COLS = ['todo', 'doing', 'done'] as const;

type Ref = { classId: 11 | 12; subject: Subject; chapter: string };
function chapters(s: AppState, subject?: string, classId?: number): Ref[] {
  const exam = s.examPreference ?? 'JEE';
  const subjects = getActiveSubjects(exam).filter(x => x !== 'General' && (!subject || norm(x) === norm(subject)));
  const out: Ref[] = [];
  for (const c of [11, 12] as const) {
    if (classId && c !== classId) continue;
    for (const sub of subjects) for (const ch of getChaptersFor(exam, c, sub)) out.push({ classId: c, subject: sub, chapter: ch });
  }
  return out;
}
function findChapter(s: AppState, q: string, subject?: string, classId?: number): Ref | string {
  const all = chapters(s, subject, classId);
  const n = norm(q);
  const exact = all.filter(r => norm(r.chapter) === n);
  const hits = exact.length ? exact : all.filter(r => norm(r.chapter).includes(n) || n.includes(norm(r.chapter)));
  if (hits.length === 1) return hits[0];
  if (!hits.length) return `No chapter matches "${q}". Call get_syllabus to see the names.`;
  return `"${q}" matches several chapters, be specific:\n` + hits.map(r => `- ${r.chapter} (${r.subject}, class ${r.classId})`).join('\n');
}
const statusOf = (s: AppState, r: Ref): SyllabusStatus =>
  s.progress.find(p => p.classId === r.classId && p.subject === r.subject && p.chapter === r.chapter)?.status ?? 'not_started';

const KINDS = ['study', 'revision', 'test', 'class', 'sleep', 'meal', 'gym', 'break', 'travel', 'other'] as const;
const STUDY_KINDS = new Set<BlockKind>(['study', 'revision', 'test']);
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('YYYY-MM-DD study day (a day runs 4 AM to 4 AM IST). Default today.');
const scheduleOf = (s: AppState): ScheduleState => ({ ...EMPTY_SCHEDULE, ...(s.schedule ?? {}) });
const r1 = (n: number) => Math.round(n * 10) / 10;
const blockLine = (b: ScheduleBlock) =>
  `- [${b.id}] ${formatRange(b.start, b.durationMins)} · ${b.kind}` +
  (b.subject ? ` · ${b.subject}` : '') + (b.chapter ? ` · ${b.chapter}` : '') + (b.label ? ` · ${b.label}` : '');

const columnOf = (t: Task): TaskColumn => t.column ?? (t.completed ? 'done' : 'todo');
const text = (t: string) => ({ content: [{ type: 'text' as const, text: t }] });

/* ── tools ───────────────────────────────────────────────────────── */
function build() {
  const mcp = new McpServer({ name: 'alpha', version: '1.0.0' });

  mcp.registerTool('get_syllabus', {
    description: 'List syllabus chapters and their status (not_started, in_progress, practice_pending, completed, revision_pending). Optionally filter by subject and class.',
    inputSchema: { subject: z.string().optional(), class: z.number().int().min(11).max(12).optional() },
    annotations: { readOnlyHint: true },
  }, async ({ subject, class: classId }) => {
    const { state } = await load();
    const rows = chapters(state, subject, classId);
    let head = '';
    return text(rows.map(r => {
      const h = `Class ${r.classId} ${r.subject}`;
      const line = `- ${r.chapter}: ${statusOf(state, r)}`;
      if (h === head) return line;
      head = h;
      return `\n${h}\n${line}`;
    }).join('\n').trim() || 'No chapters.');
  });

  mcp.registerTool('set_chapter_status', {
    description: 'Set a syllabus chapter status. Chapter names match loosely; pass subject/class if a name is ambiguous.',
    inputSchema: {
      chapter: z.string(),
      status: z.enum(STATUSES),
      subject: z.string().optional(),
      class: z.number().int().min(11).max(12).optional(),
    },
  }, async ({ chapter, status, subject, class: classId }) => {
    let done = '';
    const r = await mutate(s => {
      const ref = findChapter(s, chapter, subject, classId);
      if (typeof ref === 'string') return ref;
      const existing = s.progress.find(p => p.classId === ref.classId && p.subject === ref.subject && p.chapter === ref.chapter);
      if (existing?.status === status) return `${ref.chapter} is already ${status}.`;
      const today = getISTDateString();
      const entry: ChapterProgress = {
        ...ref, status, notes: existing?.notes,
        completedAt: status === 'completed' ? today : existing?.completedAt,
        lastRevisedAt: status === 'revision_pending' ? today : existing?.lastRevisedAt,
      };
      done = `${ref.chapter} (${ref.subject}, class ${ref.classId}): ${existing?.status ?? 'not_started'} → ${status}`;
      return { ...s, progress: [...s.progress.filter(p => p !== existing), entry] };
    });
    return text(r === 'ok' ? done : r);
  });

  mcp.registerTool('list_tasks', {
    description: 'List the task board (Todo, Doing, Done) with task ids.',
    inputSchema: { include_done: z.boolean().optional().describe('Include Done (last 15). Default false.') },
    annotations: { readOnlyHint: true },
  }, async ({ include_done }) => {
    const { state } = await load();
    const tasks = state.tasks ?? [];
    const cols: TaskColumn[] = include_done ? ['todo', 'doing', 'done'] : ['todo', 'doing'];
    return text(cols.map(c => {
      let list = columnTasks(tasks.map(t => ({ ...t, column: columnOf(t) })), c);
      if (c === 'done') list = list.slice(-15);
      return `${c.toUpperCase()} (${list.length})\n` + (list.map(t => `- [${t.id}] ${t.text}${t.subject ? ` · ${t.subject}` : ''}${t.dueAt ? ` · due ${t.dueAt}` : ''}`).join('\n') || '- none');
    }).join('\n\n'));
  });

  mcp.registerTool('add_task', {
    description: 'Add a task to the board (Todo by default).',
    inputSchema: {
      text: z.string().min(1).max(300),
      subject: z.string().optional().describe('Physics, Chemistry, Maths, Biology or General'),
      column: z.enum(COLS).optional(),
    },
  }, async ({ text: t, subject, column = 'todo' }) => {
    let id = '';
    const r = await mutate(s => {
      const subjects = getActiveSubjects(s.examPreference ?? 'JEE');
      const sub = subjects.find(x => norm(x) === norm(subject ?? 'General')) ?? 'General';
      const tasks = (s.tasks ?? []).map(x => ({ ...x, column: columnOf(x) }));
      const task: Task = {
        id: generateId(), text: t.trim(), subject: sub, column, order: nextOrder(tasks, column),
        completed: column === 'done', ...(column === 'done' ? { completedAt: getISTDateString() } : {}),
      };
      id = task.id;
      return { ...s, tasks: [...(s.tasks ?? []), task] };
    });
    return text(r === 'ok' ? `Added [${id}] to ${column}.` : r);
  });

  mcp.registerTool('move_task', {
    description: 'Move a task to todo, doing or done (done = ticked off). Use the id from list_tasks.',
    inputSchema: { id: z.string(), to: z.enum(COLS) },
  }, async ({ id, to }) => {
    let label = '';
    const r = await mutate(s => {
      const tasks = (s.tasks ?? []).map(x => ({ ...x, column: columnOf(x) }));
      const task = tasks.find(x => x.id === id);
      if (!task) return `No task with id ${id}. Call list_tasks.`;
      if (task.column === to) return `"${task.text}" is already in ${to}.`;
      label = `"${task.text}" → ${to}`;
      return { ...s, tasks: moveCard(tasks, id, to, columnTasks(tasks, to).length) };
    });
    return text(r === 'ok' ? label : r);
  });

  mcp.registerTool('delete_task', {
    description: 'Delete a task from the board. Use the id from list_tasks.',
    inputSchema: { id: z.string() },
    annotations: { destructiveHint: true },
  }, async ({ id }) => {
    let label = '';
    const r = await mutate(s => {
      const task = (s.tasks ?? []).find(x => x.id === id);
      if (!task) return `No task with id ${id}.`;
      label = `Deleted "${task.text}".`;
      return { ...s, tasks: s.tasks.filter(x => x.id !== id) };
    });
    return text(r === 'ok' ? label : r);
  });

  mcp.registerTool('get_hours', {
    description: 'Study hours: today by subject against the daily goal, the streak, and each of the last N days.',
    inputSchema: { days: z.number().int().min(1).max(90).optional().describe('Days to look back, default 7.') },
    annotations: { readOnlyHint: true },
  }, async ({ days = 7 }) => {
    const { state } = await load();
    const logs = state.logs ?? [];
    const today = getISTDateString();
    const bySubject = (date: string) => {
      const m = new Map<string, number>();
      for (const l of logs) if (l.date === date) m.set(l.subject, (m.get(l.subject) ?? 0) + l.hours);
      return m;
    };
    const fmt = (m: Map<string, number>) => [...m].map(([k, v]) => `${k} ${r1(v)}h`).join(', ') || 'nothing logged';
    const sum = (m: Map<string, number>) => r1([...m.values()].reduce((a, b) => a + b, 0));
    const t = bySubject(today);
    const lines = [
      `Today (${today}): ${sum(t)}h of ${state.dailyGoalHours ?? '?'}h goal · ${fmt(t)}`,
      `Streak: ${calculateStreak(logs)} days`,
      '',
      `Last ${days} days:`,
    ];
    let total = 0;
    for (let i = days - 1; i >= 0; i--) {
      const d = addDays(today, -i);
      const m = bySubject(d);
      total += sum(m);
      lines.push(`- ${d}: ${sum(m)}h${m.size ? ` · ${fmt(m)}` : ''}`);
    }
    lines.push(`Total ${r1(total)}h · average ${r1(total / days)}h a day`);
    return text(lines.join('\n'));
  });

  mcp.registerTool('get_plan', {
    description: 'The plan for a day: every block (study, class, sleep, meals…) with ids, plus planned vs logged study hours.',
    inputSchema: { date: DATE },
    annotations: { readOnlyHint: true },
  }, async ({ date }) => {
    const { state } = await load();
    const day = date ?? getISTDateString();
    const blocks = materializeDay(scheduleOf(state), day);
    const planned = blocks.filter(b => STUDY_KINDS.has(b.kind)).reduce((a, b) => a + b.durationMins, 0) / 60;
    const logged = (state.logs ?? []).filter(l => l.date === day).reduce((a, l) => a + l.hours, 0);
    return text(
      `Plan for ${day}${day === getISTDateString() ? ' (today)' : ''}:\n` +
      (blocks.map(blockLine).join('\n') || '- nothing planned') +
      `\n\nStudy planned ${r1(planned)}h · logged ${r1(logged)}h` +
      (blocks.some(b => isInstanceId(b.id)) ? '\nIds with @ are repeating blocks; deleting one removes only that day.' : ''),
    );
  });

  mcp.registerTool('add_plan_block', {
    description: 'Add a one-off block to a day\'s plan. Times are 24-hour IST "HH:MM". Study kinds (study, revision, test) need a subject. Past days cannot be changed. A block cannot run past 4 AM.',
    inputSchema: {
      date: DATE,
      start: z.string().describe('"HH:MM", 24-hour'),
      end: z.string().optional().describe('"HH:MM". Give end or duration_mins.'),
      duration_mins: z.number().int().min(10).max(1440).optional(),
      kind: z.enum(KINDS),
      subject: z.string().optional(),
      chapter: z.string().optional(),
      label: z.string().max(80).optional().describe('Name for non-study blocks, e.g. "Coaching"'),
    },
  }, async ({ date, start, end, duration_mins, kind, subject, chapter, label }) => {
    let done = '';
    const r = await mutate(s => {
      const day = date ?? getISTDateString();
      if (day < getISTDateString()) return 'Past days are read-only.';
      const from = fromClockValue(start);
      if (from === null) return `Bad start time "${start}", use HH:MM.`;
      let mins = duration_mins;
      if (end) {
        const to = fromClockValue(end);
        if (to === null) return `Bad end time "${end}", use HH:MM.`;
        mins = to - from;
        if (mins <= 0) return 'End must be after start (the day ends at 4 AM).';
      }
      if (!mins) return 'Give an end time or duration_mins.';
      const study = STUDY_KINDS.has(kind);
      const sub = study ? getActiveSubjects(s.examPreference ?? 'JEE').find(x => norm(x) === norm(subject ?? '')) : undefined;
      if (study && !sub) return `A ${kind} block needs a subject (${getActiveSubjects(s.examPreference ?? 'JEE').join(', ')}).`;
      const geo = clampBlock(from, mins);
      const block: ScheduleBlock = {
        id: generateId(), date: day, kind, ...geo,
        ...(sub ? { subject: sub } : {}),
        ...(study && chapter ? { chapter } : {}),
        ...(!study && label ? { label } : {}),
      };
      const sched = scheduleOf(s);
      const clash = clashesWith(block, materializeDay(sched, day));
      done = `Added [${block.id}] ${day} ${formatRange(geo.start, geo.durationMins)} ${kind}${sub ? ` · ${sub}` : ''}` +
        (geo.durationMins !== mins ? ' (clamped: a block cannot run past 4 AM)' : '') +
        (clash.length ? `\nOverlaps: ${clash.map(c => c.label || c.subject || c.kind).join(', ')}` : '');
      return { ...s, schedule: { ...sched, blocks: [...sched.blocks, block] } };
    });
    return text(r === 'ok' ? done : r);
  });

  mcp.registerTool('delete_plan_block', {
    description: 'Remove a block from a day\'s plan (id from get_plan). A repeating block is removed for that day only.',
    inputSchema: { id: z.string() },
    annotations: { destructiveHint: true },
  }, async ({ id }) => {
    const r = await mutate(s => {
      const sched = scheduleOf(s);
      const today = getISTDateString();
      if (!isInstanceId(id)) {
        const b = sched.blocks.find(x => x.id === id);
        if (!b) return `No block with id ${id}. Call get_plan.`;
        if (b.date < today) return 'Past days are read-only.';
        return { ...s, schedule: { ...sched, blocks: sched.blocks.filter(x => x.id !== id) } };
      }
      const p = parseInstanceId(id);
      if (!p || !sched.rules.some(x => x.id === p.ruleId)) return `No block with id ${id}. Call get_plan.`;
      if (p.date < today) return 'Past days are read-only.';
      return {
        ...s,
        schedule: { ...sched, overrides: [...sched.overrides.filter(o => o.id !== id), { id, ruleId: p.ruleId, date: p.date, skipped: true }] },
      };
    });
    return text(r === 'ok' ? 'Removed.' : r);
  });

  return mcp;
}

/* ── HTTP: stateless streamable HTTP, one server per request ─────── */
const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  const key = decodeURIComponent((req.url ?? '').split('?')[0].split('/').pop() ?? '');
  if (SECRET.length < 24 || !USER_ID || !KEY || !same(key, SECRET)) { res.writeHead(404).end(); return; }
  if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }).end(); return; }
  let body = req.body;
  if (body === undefined) {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    body = raw ? JSON.parse(raw) : undefined;
  }
  try {
    const mcp = build();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); mcp.close(); });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500).end();
  }
}
