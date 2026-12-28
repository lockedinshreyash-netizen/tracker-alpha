import { useRef, useState } from 'react';
import { LogSource, Subject, TimerState } from '../types';
import * as sfx from '../audio';
import { CLEARED, isArmed, isPaused, pauseRun, resumeRun, sessionSpan } from './stopwatch';

/* The stopwatch's controls. Held at App root because two views press them: the
   card on Today and the pop-out timer, which stays open while the student is
   on any other tab of the app. The focus quality picked on the card lives here
   too, so ending from the pop-out logs the figure that was picked. */

const DEFAULT_QUALITY = 4;

interface Options {
  read: () => TimerState;
  update: (u: Partial<TimerState>) => void;
  log: (
    subject: Subject, hours: number, quality: number, distractions: number, source?: LogSource,
    chapter?: string, blockId?: string, startedAt?: number, endedAt?: number,
  ) => void;
}

export interface StopwatchApi {
  quality: number;
  setQuality: (q: number) => void;
  start: (subject: Subject) => void;
  pause: () => void;
  resume: () => void;
  end: () => void;
}

export const useStopwatch = ({ read, update, log }: Options): StopwatchApi => {
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const qualityRef = useRef(quality);
  qualityRef.current = quality;

  /* Started by hand, so it belongs to no planned block — clear any stamp a
     previous engaged session left behind. */
  const start = (subject: Subject) => {
    if (isArmed(read())) return;
    update({ isRunning: true, startTime: Date.now(), subject, chapter: undefined, blockId: undefined });
  };

  /* Nothing is logged on a pause — the session is still open, and End logs it
     once with everything served. */
  const pause = () => {
    const t = read();
    if (!t.isRunning) return;
    sfx.select();
    update(pauseRun(t));
  };

  const resume = () => {
    const t = read();
    if (!isPaused(t)) return;
    const { bank, update: next } = resumeRun(t);
    if (bank) {
      log(t.subject, bank.hours, qualityRef.current, 0, 'timer', t.chapter, t.blockId, bank.startedAt, bank.endedAt);
    }
    update(next);
  };

  /* Measured by the stopwatch, so it counts towards the leaderboard. The
     chapter and block ride along when the session was started from a plan —
     that stamp is the only thing that lets adherence say a block was honoured
     rather than infer it from subject and hours.

     `sessionSpan` places it on the clock: ending where the clock last ran (the
     pause, for a paused session) and spanning exactly the time served, so a
     pause in the middle is never counted as study. */
  const end = () => {
    const t = read();
    if (!isArmed(t)) return;
    const { hours, startedAt, endedAt } = sessionSpan(t);
    log(t.subject, hours, qualityRef.current, 0, 'timer', t.chapter, t.blockId, startedAt, endedAt);
    update(CLEARED);
    setQuality(DEFAULT_QUALITY);
  };

  return { quality, setQuality, start, pause, resume, end };
};
