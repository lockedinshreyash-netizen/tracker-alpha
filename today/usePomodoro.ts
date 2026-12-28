import { useCallback, useEffect, useRef, useState } from 'react';
import { DailyLog, PomodoroRuntime, PomodoroSettings, Subject } from '../types';
import { generateId, getISTDateString } from '../utils';
import * as sfx from '../audio';
import { deliver } from '../notify/deliver';
import { onEngineWake } from './wake';
import { holdTitle, idleTitle } from '../ui/tabTitle';
import {
  MIN_LOGGABLE_MS,
  PHASE_LABEL,
  STALE_PHASE_MS,
  advancePhase,
  beginPhase,
  clearPhase,
  creditFor,
  formatCountdown,
  formatDuration,
  hasElapsed,
  isIdle,
  isPaused,
  leftMs,
  pausePhase,
  phaseDurationMs,
  servedMs,
} from './pomodoro';
import { pausePomodoroForCheck, pomodoroCheckAt } from './presence';
import { getSittingMs, useSittingMs } from './sitting';

/**
 * The Pomodoro engine.
 *
 * Mounted once, at the top of the app — deliberately not inside the timer
 * component. A block used to stop existing the moment the user opened another
 * tab of the app: the component unmounted, nothing was watching the clock, and
 * the bell never rang. The countdown on screen is a *view* of this; this is
 * what actually runs.
 *
 * Two rules the whole thing is built around:
 *
 *  1. **Time served is never lost.** A block's log is written the instant the
 *     block ends — bell, early stop, reset, mode switch, whichever — at a
 *     neutral quality, and rating it afterwards only amends that log. Nothing
 *     study-shaped waits on a user action that may never come.
 *  2. **Everything is derived from the wall clock.** No decrementing counters.
 *     A throttled tab, a slept laptop or a reload changes how often the screen
 *     redraws and nothing else.
 */

/** Quality a block is logged at before the user rates it. */
export const DEFAULT_QUALITY = 4;

/** A bell this overdue means the tab was in the background, not on screen. */
const LATE_THRESHOLD_MS = 5_000;

/** Ratings are consumed one at a time; a backlog past this is just clutter. */
const MAX_PENDING_RATINGS = 4;

export interface PomodoroCommit {
  log?: DailyLog;
  rate?: { logId: string; quality: number };
  /** The log came from the bell, which has already made its sound. */
  rang?: boolean;
  /** Logs to remove: blocks an unanswered "Still studying?" took back. */
  drop?: string[];
}

export interface EndResult {
  /** Hours written to the log. Zero when nothing met the minimum. */
  hours: number;
  /** Whether the block was long enough to fill a dot in the set. */
  counted: boolean;
}

interface Options {
  runtime: PomodoroRuntime;
  settings: PomodoroSettings;
  /** Live state, so a handler never acts on a stale render. */
  read: () => { pomodoro: PomodoroRuntime; settings: PomodoroSettings };
  /** One atomic write: runtime change, plus any log it earned. */
  commit: (update: Partial<PomodoroRuntime>, extra?: PomodoroCommit) => void;
  /**
   * True while Pomodoro is the mode on screen. The engine keeps running either
   * way — a block already in flight is still a block — but the tab title is
   * shared with the rest of the app and must not nag about a phase the user
   * has switched away from.
   */
  active: boolean;
  /**
   * False until the initial cloud pull has landed. A pull that wins the merge
   * replaces `logs` wholesale, so a block settled before then would be written
   * and then thrown away. Overdue blocks wait; they are not going anywhere.
   */
  ready: boolean;
}

export interface PomodoroApi {
  /** Start an idle phase, or resume a paused one. */
  start: (subject?: Subject) => boolean;
  pause: () => boolean;
  toggle: () => void;
  /** End the current phase now: banks the focus served, moves the cycle on. */
  end: () => EndResult;
  /** Bank whatever is served, then start the set over. */
  reset: () => EndResult;
  setSubject: (subject: Subject) => void;
  rate: (logId: string, quality: number) => void;
  dismissRating: (logId: string) => void;
  /** How overdue the last bell was, when it rang out of sight. */
  lateBy: number | null;
  clearLate: () => void;
  /** Set when a phase was too old to settle and was dropped instead. */
  staleDrop: string | null;
  clearStaleDrop: () => void;
}

const round2 = (n: number) => parseFloat(n.toFixed(2));

export const usePomodoro = ({ runtime, settings, read, commit, active, ready }: Options): PomodoroApi => {
  const [lateBy, setLateBy] = useState<number | null>(null);
  const [staleDrop, setStaleDrop] = useState<string | null>(null);
  const sitting = useSittingMs();

  const readRef = useRef(read);
  const commitRef = useRef(commit);
  const readyRef = useRef(ready);
  useEffect(() => { readRef.current = read; }, [read]);
  useEffect(() => { commitRef.current = commit; }, [commit]);
  useEffect(() => { readyRef.current = ready; }, [ready]);

  /* Bells are settled once each, no matter how many watchers notice. The
     timeout, the safety interval and the visibility handler all race to call
     the same function the moment a phase is due. */
  const settledEndsAt = useRef<number | null>(null);

  /* A second settle this soon after the last one is always a double-fire — a
     double-tap, or a click racing a voice command against a state update that
     has not been applied yet. Nothing legitimate can end twice inside half a
     second: the shortest phase the settings allow is a minute. */
  const lastSettleAt = useRef(0);

  /**
   * End the current phase and move the cycle on.
   *
   * `at` is the instant the phase ended — the bell time for a phase that
   * finished while the tab was hidden, so its hours land on the study day it
   * was actually served, not the day the user happened to come back.
   */
  const settle = useCallback((opts: { at: number; autoStart: boolean; rang?: boolean }): EndResult => {
    const { pomodoro: p, settings: s } = readRef.current();
    if (isIdle(p)) return { hours: 0, counted: false };

    const since = Date.now() - lastSettleAt.current;
    if (since < 500) return { hours: 0, counted: false };
    lastSettleAt.current = Date.now();

    const credit = creditFor(p, opts.at);
    const pendingRating = [...p.pendingRating];
    let log: DailyLog | undefined;

    if (credit.loggable) {
      const hours = round2(credit.hours);
      /* The block's real interval. `opts.at` is the instant the phase ended —
         the bell time for one that finished while the tab was hidden, so the
         hours land on the study day they were served — and the credited
         duration is what was actually served rather than the phase length, so
         a block ended early is recorded at its true span.

         This is exact rather than inferred: nothing here reconstructs a start
         time from a date and an hours figure, which is the one thing the
         analysis must never be fed. */
      const endedAt = Math.floor(opts.at);
      const startedAt = endedAt - Math.round(credit.hours * 3_600_000);

      log = {
        id: generateId(),
        date: getISTDateString(new Date(opts.at)),
        subject: p.subject,
        hours,
        quality: DEFAULT_QUALITY,
        distractions: 0,
        source: 'pomodoro',
        startedAt,
        endedAt,
      };
      pendingRating.push({ logId: log.id, subject: p.subject, hours, partial: credit.partial });
      while (pendingRating.length > MAX_PENDING_RATINGS) pendingRating.shift();
    }

    commitRef.current(
      {
        ...advancePhase(p, s, { counted: credit.counted, autoStart: opts.autoStart, now: opts.at }),
        pendingRating,
        /* Blocks logged since the last tap: an unanswered "Still studying?"
           removes these (today/presence.ts). A start clears the list. */
        unattended: log ? [...(p.unattended ?? []), log.id].slice(-24) : p.unattended,
        checkAt: undefined,
        // The legacy field is dead the moment this engine writes anything.
        pendingBlock: null,
      },
      log ? { log, rang: opts.rang } : undefined,
    );

    return { hours: log?.hours ?? 0, counted: credit.counted };
  }, []);

  /* ── The bell ──
     Called by everything that might have noticed the phase is due. Idempotent
     per phase. */
  const bell = useCallback(() => {
    const { pomodoro: p, settings: s } = readRef.current();
    const now = Date.now();

    /* "Still studying?" comes before the bell when it is due first: the chain
       stops at the check instant, so no block is settled past it. */
    const checkAt = pomodoroCheckAt(p, getSittingMs());
    if (p.isRunning && !p.checkAt && checkAt !== null && now >= checkAt
      && (p.phaseEndsAt === null || checkAt <= p.phaseEndsAt)) {
      if (!readyRef.current) return;
      commitRef.current(pausePomodoroForCheck(p, checkAt));
      return;
    }

    if (!hasElapsed(p, now) || p.phaseEndsAt === null) return;
    if (settledEndsAt.current === p.phaseEndsAt) return;
    // Logs written before the cloud pull lands can be overwritten by it.
    if (!readyRef.current) return;
    settledEndsAt.current = p.phaseEndsAt;

    const overdue = now - p.phaseEndsAt;

    /* Too old to be believable. The browser was closed for half a day; the
       user was not sitting through a 25 minute block that whole time. Drop the
       phase rather than mint hours against a day that has already been
       counted. */
    if (overdue > STALE_PHASE_MS) {
      const wasWork = p.phase === 'work';
      commitRef.current({ ...clearPhase(), pendingBlock: null });
      setStaleDrop(
        wasWork
          ? 'A block was still running when this device last closed, more than 12 hours ago. It was dropped rather than logged as focus you may not have done.'
          : 'A break left running more than 12 hours ago was dropped.',
      );
      return;
    }

    const late = overdue > LATE_THRESHOLD_MS;
    const wasWork = p.phase === 'work';

    /* Usually already rung, on time, by the audio clock (see the schedule
       effect below) — this path is the one that notices late in a throttled
       background tab. If the scheduled sound has rung, it stays quiet; if the
       clock stopped (a sleeping laptop), it rings now instead. */
    if (!sfx.claimScheduled(`pomodoro@${p.phaseEndsAt}`)) {
      if (wasWork) sfx.phaseComplete(); else sfx.breakOver();
    }

    if (s.notify) {
      /* Through the shared router rather than a private `new Notification`.
         That constructor throws outright on Android Chrome, so this bell has
         never once rung on a phone — the only device where a bell in a
         backgrounded tab actually matters. notify/system.ts uses the service
         worker registration where there is one, which works everywhere.

         The `document.hidden` check is gone with it: the router already says a
         visible tab gets a toast and a hidden one gets a system notification,
         and a finished block is worth seeing on screen too.

         Keyed by the instant the phase ended, which is already the identity
         `settle` dedupes on — so the doubled bell that a timeout, a safety
         interval and a visibility handler all race to produce can only ever be
         delivered once. */
      void deliver({
        channel: 'pomodoro',
        key: `pomodoro@${p.phaseEndsAt}`,
        icon: wasWork ? '🔔' : '⏱️',
        copy: {
          title: wasWork ? 'Block done' : 'Break over',
          body: wasWork
            ? `${formatDuration(p.phaseTotalMs ?? 0)} of ${p.subject} logged. Take the break.`
            : 'Back to it. Start the next block.',
        },
      });
    }

    /* A phase that ended out of sight is reported, not silently rolled
       forward — chaining on from a bell nobody heard would fabricate a run of
       phases the user never sat through. */
    setLateBy(late ? overdue : null);
    settle({ at: p.phaseEndsAt, autoStart: s.autoStartNext && !late, rang: true });
  }, [settle]);

  const bellRef = useRef(bell);
  useEffect(() => { bellRef.current = bell; }, [bell]);

  /* ── Watchers ──
     A timeout for the exact moment, an interval because background tabs hold
     timeouts well past their due time, and visibility/focus because a slept
     device fires neither until it wakes. */
  useEffect(() => {
    if (!runtime.isRunning || runtime.phaseEndsAt === null) return;

    const fire = () => bellRef.current();
    const timeout = window.setTimeout(fire, Math.max(0, runtime.phaseEndsAt - Date.now()) + 50);
    const checkAt = pomodoroCheckAt(runtime, sitting);
    const check = checkAt === null ? 0 : window.setTimeout(fire, Math.max(0, checkAt - Date.now()) + 50);
    const interval = window.setInterval(fire, 5_000);
    const onWake = () => { if (!document.hidden) fire(); };

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onWake);

    const offWake = onEngineWake(fire);

    // Covers the mount case: a phase already past its bell when the app opens.
    fire();

    return () => {
      window.clearTimeout(timeout);
      window.clearTimeout(check);
      offWake();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onWake);
    };
  }, [runtime.isRunning, runtime.phaseEndsAt, runtime.presenceAt, ready, sitting]);

  /* ── The bell, on the audio clock ──
     Desktop Chrome slows timers in a tab hidden for five minutes to one a
     minute, so the watchers above can notice a finished block up to a minute
     late — and the bell rang when they noticed. The sound is now placed on
     the audio clock the moment a phase starts, which nothing throttles. A
     pause or an early end withdraws it before it plays; the watchers still
     settle the phase and log the hours exactly as before. */
  useEffect(() => {
    if (!runtime.isRunning || runtime.phaseEndsAt === null) return;
    const key = `pomodoro@${runtime.phaseEndsAt}`;
    sfx.scheduleAt(runtime.phase === 'work' ? 'block-done' : 'break-over', runtime.phaseEndsAt, key);
    return () => sfx.cancelScheduled(key);
  }, [runtime.isRunning, runtime.phaseEndsAt, runtime.phase]);

  /* ── Screen wake lock ──
     Opt-in. Released whenever the phase stops, and re-taken on return to the
     foreground because the browser drops the lock whenever the page hides. */
  useEffect(() => {
    if (!settings.keepAwake || !runtime.isRunning) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<any> } };
    if (!nav.wakeLock) return;

    let sentinel: any = null;
    let cancelled = false;

    const acquire = async () => {
      if (cancelled || document.hidden || sentinel) return;
      try {
        sentinel = await nav.wakeLock!.request('screen');
        sentinel.addEventListener?.('release', () => { sentinel = null; });
      } catch {
        /* denied, unsupported, or the page is not visible — never fatal */
      }
    };

    const onVisible = () => { if (!document.hidden) void acquire(); };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      try { sentinel?.release?.(); } catch { /* already gone */ }
      sentinel = null;
    };
  }, [settings.keepAwake, runtime.isRunning]);

  /* ── Tab title ──
     The countdown belongs in the tab strip, where a backgrounded block is
     still visible. Written imperatively so a per-second redraw of the whole
     app is not the price of a ticking title. */
  useEffect(() => {
    const waiting = active && (isPaused(runtime) || (isIdle(runtime) && runtime.completedBlocks > 0));

    if (runtime.isRunning) {
      const paint = () => {
        const { pomodoro: p, settings: s } = readRef.current();
        if (!p.isRunning) return;
        document.title = `${formatCountdown(leftMs(p, s))} · ${PHASE_LABEL[p.phase]}`;
      };
      const release = holdTitle();
      paint();
      const id = window.setInterval(paint, 1000);
      return () => { window.clearInterval(id); release(); };
    }

    if (waiting) {
      const message = runtime.phase === 'work' ? '⏰ Back to work' : '⏰ Break time';
      let on = true;
      const release = holdTitle();
      document.title = message;
      const id = window.setInterval(() => {
        on = !on;
        document.title = on ? message : idleTitle();
      }, 1200);
      return () => { window.clearInterval(id); release(); };
    }
  }, [runtime.isRunning, runtime.phase, runtime.phaseTotalMs, runtime.completedBlocks, active]);

  /* ── Legacy flush ──
     A block measured by the previous build was parked, unlogged, waiting for a
     rating. Write it once — at a neutral quality, since nobody is going to
     rate it now — and be rid of the field.

     Deliberately written with no `startedAt`/`endedAt`. The old shape recorded
     only a subject and an hours figure, so when this block ran is genuinely
     unknown; the analysis will ignore it rather than be handed a start time
     reconstructed from today's clock. The hours still count everywhere hours
     count. */
  const legacyFlushed = useRef(false);
  useEffect(() => {
    if (!ready || legacyFlushed.current) return;
    legacyFlushed.current = true;
    const pending = readRef.current().pomodoro.pendingBlock;
    if (!pending || !(pending.hours > 0)) return;
    commitRef.current(
      { pendingBlock: null },
      {
        log: {
          id: generateId(),
          date: getISTDateString(),
          subject: pending.subject,
          hours: round2(pending.hours),
          quality: DEFAULT_QUALITY,
          distractions: 0,
          source: 'pomodoro',
        },
      },
    );
  }, [ready]);

  /* ── Controls ──
     Every one of them reads live state, so the voice command fired a moment
     after a tap still sees what the tap did. */

  const start = useCallback((subject?: Subject): boolean => {
    const { pomodoro: p, settings: s } = readRef.current();
    if (p.isRunning) return false;
    setLateBy(null);
    setStaleDrop(null);
    if (p.phase === 'work') sfx.play('session-start'); else sfx.select();
    const subjectUpdate = subject && p.phase === 'work' ? { subject } : {};
    // A start is a tap: a new sitting for the "Still studying?" check.
    commitRef.current({ ...beginPhase(p, s), ...subjectUpdate, presenceAt: Date.now(), unattended: [], checkAt: undefined });
    return true;
  }, []);

  const pause = useCallback((): boolean => {
    const { pomodoro: p } = readRef.current();
    if (!p.isRunning) return false;
    sfx.select();
    // Nothing is logged here: the block is still armed and can be resumed.
    commitRef.current(pausePhase(p));
    return true;
  }, []);

  const toggle = useCallback(() => {
    const { pomodoro: p } = readRef.current();
    if (p.isRunning) pause(); else start();
  }, [pause, start]);

  const end = useCallback((): EndResult => {
    const { pomodoro: p } = readRef.current();
    if (isIdle(p)) return { hours: 0, counted: false };
    sfx.select();
    setLateBy(null);
    // Never auto-chain off a deliberate stop — the user just asked to stop.
    return settle({ at: Date.now(), autoStart: false });
  }, [settle]);

  const reset = useCallback((): EndResult => {
    const { pomodoro: p } = readRef.current();
    sfx.select();
    setLateBy(null);
    setStaleDrop(null);
    // Bank first: resetting the set is not a reason to lose focus already done.
    const result = isIdle(p) ? { hours: 0, counted: false } : settle({ at: Date.now(), autoStart: false });
    commitRef.current({ ...clearPhase(), phase: 'work', completedBlocks: 0 });
    return result;
  }, [settle]);

  const setSubject = useCallback((subject: Subject) => {
    const { pomodoro: p } = readRef.current();
    if (p.subject === subject) return;
    sfx.select();
    /* Retagging mid-block is allowed: what a block earns is read off the
       runtime when it ends, so the subject showing is the subject logged. */
    commitRef.current({ subject });
  }, []);

  const rate = useCallback((logId: string, quality: number) => {
    const { pomodoro: p } = readRef.current();
    sfx.select();
    commitRef.current(
      {
        pendingRating: p.pendingRating.filter(r => r.logId !== logId),
        // Rating is a tap: somebody is here.
        ...(p.isRunning ? { presenceAt: Date.now(), unattended: [] } : {}),
      },
      { rate: { logId, quality } },
    );
  }, []);

  const dismissRating = useCallback((logId: string) => {
    const { pomodoro: p } = readRef.current();
    // The log stays exactly as written, at the neutral quality.
    commitRef.current({ pendingRating: p.pendingRating.filter(r => r.logId !== logId) });
  }, []);

  return {
    start,
    pause,
    toggle,
    end,
    reset,
    setSubject,
    rate,
    dismissRating,
    lateBy,
    clearLate: useCallback(() => setLateBy(null), []),
    staleDrop,
    clearStaleDrop: useCallback(() => setStaleDrop(null), []),
  };
};

/* Re-exported so callers need only one import for "the Pomodoro". */
export { MIN_LOGGABLE_MS, servedMs, phaseDurationMs, isIdle, isPaused };
