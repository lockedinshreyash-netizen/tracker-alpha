import { CSSProperties, ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AppState, Subject, TaskColumn } from '../types';
import PopoutTasks from '../board/PopoutTasks';
import { SUBJECT_COLORS } from '../schedule/colors';
import { useSecondTick } from '../ui/useSecondTick';
import * as pom from './pomodoro';
import * as sp from './sprint';
import { ANSWER_MS, pomodoroCheckAt, stopwatchCheckAt } from './presence';
import { useSittingMs } from './sitting';
import { elapsedMs, isArmed, isPaused } from './stopwatch';
import { PomodoroApi } from './usePomodoro';
import { SprintApi } from './useSprint';
import { StopwatchApi } from './useStopwatch';
import { Ask } from './useStillThere';
import { PopoutView } from './usePopout';
import { wakeEngines } from './wake';

/* The pop-out: the timer, or the board as a tick-box list (board/PopoutTasks)
   with the clock in its footer. The timer half is one more view over the three engines in App, drawn into
   the window usePopout opened. It holds no time of its own and closing it
   changes nothing. Styles in popoutCss.ts. Explicit prop types, not React.FC. */

interface Props {
  win: Window;
  view: PopoutView;
  onView: (view: PopoutView) => void;
  onAddTask: (text: string, subject: Subject, column?: TaskColumn) => void;
  onMoveTask: (id: string, column: TaskColumn, index: number) => void;
  state: AppState;
  dark: boolean;
  activeSubjects: Subject[];
  stopwatch: StopwatchApi;
  pomodoro: PomodoroApi;
  sprint: SprintApi;
  ask: Ask | null;
  onContinue: () => void;
  onDone: () => void;
  /** Bring the app itself forward, on Today. */
  onOpenAlpha: () => void;
}

const dot = (s: Subject) => (SUBJECT_COLORS[s] ?? SUBJECT_COLORS.General).dot;

const clock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
};

const RESULT = { on_time: 'Done on time', late: 'Done, late', expired: 'Time ran out', abandoned: 'Sprint given up' } as const;

interface Face {
  label: string;
  color: string;
  time?: string;
  dim?: boolean;
  red?: boolean;
  /** 0–1, the line along the bottom. */
  progress?: number;
  set?: { filled: number; of: number };
  message?: string;
  tasks?: ReactNode;
  buttons: ReactNode;
  /** The buttons matter more than the clock: keep them at any size. */
  must?: boolean;
  space?: () => void;
}

export default function PopoutTimer(props: Props) {
  const { win, state, dark, stopwatch, pomodoro, sprint, ask, activeSubjects } = props;
  const { timer, pomodoro: p, pomodoroSettings } = state;
  const s = state.sprint ?? null;
  const mode = pom.effectiveMode(state);
  const sitting = useSittingMs();

  const running = !!ask || timer.isRunning || p.isRunning || (!!s && s.runStartedAt !== null);
  const anchor = ask ? ask.checkAt
    : mode === 'stopwatch' ? timer.startTime ?? 0
    : mode === 'sprint' ? (s && sp.deadlineAt(s)) ?? 0
    : p.phaseEndsAt ?? 0;
  /* Ticked by this window's own timers: the tab behind it is usually hidden,
     and hidden tabs are slowed to one tick a minute. */
  const now = useSecondTick(running, anchor, win);

  /* Wake the engines at each instant they are waiting for, for the same reason. */
  const checkAt = stopwatchCheckAt(timer, sitting) ?? pomodoroCheckAt(p, sitting);
  const due = [
    p.isRunning ? p.phaseEndsAt : null,
    s && sp.deadlineAt(s),
    s && sp.staleAt(s),
    checkAt,
    checkAt && checkAt + ANSWER_MS,
  ].filter((t): t is number => !!t).join();
  useEffect(() => {
    const ids = due.split(',').filter(Boolean).map(Number)
      .filter(t => t > Date.now())
      .map(t => win.setTimeout(wakeEngines, t - Date.now() + 60));
    return () => ids.forEach(id => win.clearTimeout(id));
  }, [due, win]);

  const face = ((): Face => {
    if (ask) {
      return {
        label: 'Still studying?', color: dot(ask.subject), red: true, must: true,
        time: pom.formatCountdown(Math.max(0, ask.checkAt + ANSWER_MS - now)),
        buttons: <>
          <button className="go" onClick={props.onContinue}>Continue</button>
          <button onClick={props.onDone}>I'm done</button>
        </>,
      };
    }

    if (mode === 'pomodoro') {
      const work = p.phase === 'work';
      const idle = pom.isIdle(p);
      const paused = pom.isPaused(p);
      const perSet = Math.max(1, pomodoroSettings.blocksBeforeLongBreak);
      const startLabel = paused ? 'Resume' : !work ? 'Start break' : p.completedBlocks ? 'Start next block' : 'Start';
      return {
        label: [pom.PHASE_LABEL[p.phase], work ? p.subject : null, paused ? 'Paused' : null].filter(Boolean).join(' · '),
        color: work ? dot(p.subject) : '#71717a',
        time: pom.formatCountdown(pom.leftMs(p, pomodoroSettings, now)),
        dim: paused,
        progress: pom.phaseProgress(p, now),
        set: { filled: p.completedBlocks % perSet, of: perSet },
        space: pomodoro.toggle,
        buttons: <>
          {p.isRunning
            ? <button onClick={() => pomodoro.pause()}>Pause</button>
            : <button className="go" onClick={() => pomodoro.start()}>{startLabel}</button>}
          {!idle && <button onClick={() => pomodoro.end()}>{work ? 'End block' : 'Skip break'}</button>}
        </>,
      };
    }

    if (mode === 'sprint') {
      if (!s) {
        return {
          label: 'Sprint', color: dot(timer.subject),
          message: sprint.result ? `${RESULT[sprint.result.outcome]}.` : 'No sprint running.',
          buttons: <button className="go" onClick={props.onOpenAlpha}>{sprint.result ? 'See it in Alpha' : 'Set one up in Alpha'}</button>,
        };
      }
      const status = sp.statusOf(s, now);
      const over = status === 'over' || status === 'stale';
      const paused = status === 'paused';
      const left = sp.leftMs(s, now);
      const canAdd = sp.extendRoomMs(s, now) >= 5 * 60_000;
      const open = s.items.filter(i => !i.doneAt).length;
      const done = open > 1 ? 'Both done' : 'Done';
      return {
        label: over ? "Time's up" : paused ? 'Sprint · Paused' : s.items.find(i => !i.doneAt)?.text ?? 'Sprint',
        color: dot(s.subject),
        time: over ? `+${pom.formatCountdown(-left)}` : pom.formatCountdown(left),
        dim: paused, red: over,
        progress: 1 - sp.leftFraction(s, now),
        space: over ? undefined : paused ? sprint.resume : sprint.pause,
        tasks: s.items.map(i => (
          <button key={i.id} role="checkbox" aria-checked={!!i.doneAt} onClick={() => sprint.toggle(i.id)}>
            <i>{i.doneAt && <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>}</i>
            <span>{i.text}</span>
          </button>
        )),
        buttons: <>
          {paused
            ? <button className="go" onClick={sprint.resume}>Resume</button>
            : <button className="go" onClick={sprint.completeAll}>{done}</button>}
          {over ? <button onClick={sprint.end}>End</button> : !paused && <button onClick={sprint.pause}>Pause</button>}
          {canAdd && <button className="slim" aria-label="Add 5 minutes" onClick={() => sprint.extend(5)}>+5</button>}
        </>,
      };
    }

    const armed = isArmed(timer);
    const paused = isPaused(timer);
    const subject = armed || activeSubjects.includes(timer.subject) ? timer.subject : activeSubjects[0];
    return {
      label: [subject, armed ? timer.chapter : null, paused ? 'Paused' : null].filter(Boolean).join(' · '),
      color: dot(subject),
      time: clock(elapsedMs(timer, now)),
      dim: paused,
      space: timer.isRunning ? stopwatch.pause : paused ? stopwatch.resume : () => stopwatch.start(subject),
      buttons: !armed
        ? <button className="go" onClick={() => stopwatch.start(subject)}>Start {subject}</button>
        : <>
          {timer.isRunning
            ? <button onClick={stopwatch.pause}>Pause</button>
            : <button className="go" onClick={stopwatch.resume}>Resume</button>}
          <button onClick={stopwatch.end}>End session</button>
        </>,
    };
  })();

  /* "Still studying?" takes the window over whatever it was showing. */
  const list = props.view === 'tasks' && !ask;

  /* Space pauses and resumes, as on the cards. A focused button keeps its own. */
  const spaceRef = useRef(face.space);
  spaceRef.current = list ? undefined : face.space;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== ' ' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!spaceRef.current || win.document.activeElement?.tagName === 'BUTTON') return;
      e.preventDefault();
      spaceRef.current();
    };
    win.addEventListener('keydown', onKey);
    return () => win.removeEventListener('keydown', onKey);
  }, [win]);

  if (list) {
    const inSession = isArmed(timer) || !pom.isIdle(p) || !!s;
    return createPortal(
      <div className={`po list${dark ? '' : ' light'}`} style={{ '--glow': 'transparent' } as CSSProperties}>
        <PopoutTasks
          tasks={state.tasks}
          onAdd={props.onAddTask}
          onMove={props.onMoveTask}
          footer={
            <button className="pl-f" onClick={() => props.onView('timer')} aria-label={inSession ? `Show timer. ${face.label}` : 'Show timer'}>
              {inSession
                ? <><i className="po-dot" style={{ background: face.color }} /><span>{face.label}</span><b className={face.red ? 'red' : undefined}>{face.time}</b></>
                : <span>Show timer</span>}
            </button>
          }
        />
      </div>,
      win.document.body,
    );
  }

  const cls = ['po', dark ? '' : 'light', face.must ? 'must' : '', face.tasks ? 'tasks' : ''].filter(Boolean).join(' ');
  return createPortal(
    <div
      className={cls}
      role={ask ? 'alertdialog' : undefined}
      aria-label={face.label}
      style={{ '--glow': `${face.color}${dark ? '3d' : '29'}`, '--n': face.time?.length ?? 8 } as CSSProperties}
    >
      {!ask && (
        <button className="po-x" onClick={() => props.onView('tasks')} aria-label="Show tasks" title="Show tasks">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6l1.5 1.5L7.5 4.5M3 17l1.5 1.5 3-3M12 6h9M12 17h9" /></svg>
        </button>
      )}
      <div className="po-k">
        <i className="po-dot" style={{ background: face.color }} />
        <span>{face.label}</span>
        {face.set && (
          <div className="po-set" aria-hidden="true">
            {Array.from({ length: face.set.of }, (_, i) => <i key={i} className={i < face.set!.filled ? 'on' : ''} />)}
          </div>
        )}
      </div>
      {face.time && <p className={`po-c${face.dim ? ' dim' : ''}${face.red ? ' red' : ''}`}>{face.time}</p>}
      {face.message && <p className="po-m">{face.message}</p>}
      {face.tasks && <div className="po-t">{face.tasks}</div>}
      <div className="po-b">{face.buttons}</div>
      {face.progress !== undefined && <div className="po-p" aria-hidden="true"><i style={{ width: `${face.progress * 100}%` }} /></div>}
    </div>,
    win.document.body,
  );
}
