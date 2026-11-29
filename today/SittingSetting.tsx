import { useState } from 'react';
import { Card, Segmented, btn, tokens } from '../ui/kit';
import { formatDuration } from './pomodoro';
import { SITTING_MS } from './presence';
import { SITTING_CHOICES, setSittingMs, useSittingMs } from './sitting';

/* The "Still studying?" limit, at the very bottom of All settings and folded
   away behind a quiet "Advanced" line on purpose: the 3.5h check is what keeps
   forgotten timers off Ranks and Groups, so raising it should take looking for.

   Raising asks once more. Lowering applies at once, except while a session is
   armed: a shorter limit could land the check in the past and remove the
   session on the spot (today/presence.ts). */

const label = (ms: number) => `${ms / 3_600_000}h`;

export const SittingSetting = ({ dark, sessionArmed, delay = 400 }: {
  dark: boolean;
  sessionArmed: boolean;
  delay?: number;
}) => {
  const t = tokens(dark);
  const current = useSittingMs();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [blocked, setBlocked] = useState(false);

  if (!open) {
    return (
      <div className="pt-10 pb-2 flex justify-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`px-3 h-9 text-[12px] font-semibold font-ui ${t.faint} ${dark ? 'hover:text-zinc-400' : 'hover:text-zinc-600'} transition-colors`}
        >
          Advanced
        </button>
      </div>
    );
  }

  const pick = (value: string) => {
    const ms = Number(value);
    setBlocked(false);
    if (ms === current) { setPending(null); return; }
    if (ms > current) { setPending(ms); return; }
    setPending(null);
    if (sessionArmed) { setBlocked(true); return; }
    setSittingMs(ms);
  };

  return (
    <div className="pt-6 pb-16">
      <Card dark={dark} delay={delay} className="p-6 md:p-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="min-w-0">
            <p className={`text-[15px] font-ui font-bold ${t.heading}`}>“Still studying?” check</p>
            <div className={`text-[13px] font-ui mt-1 ${t.muted}`}>
              Your timer pauses and asks after {formatDuration(current)} with no tap.
              {current === SITTING_MS ? ' 5h is the most.' : ' Default is 3h 30m.'} On this device only.
            </div>
          </div>
          <div className="shrink-0">
            <Segmented
              dark={dark}
              label="Ask after"
              value={String(pending ?? current)}
              options={SITTING_CHOICES.map(ms => ({ value: String(ms), label: label(ms) }))}
              onChange={pick}
            />
          </div>
        </div>

        {pending !== null && (
          <div className={`mt-5 p-4 rounded-lg border ${t.inset}`}>
            <p className={`text-[13px] font-ui ${t.body}`}>
              Let a timer run {formatDuration(pending)} before Alpha checks? A timer you forget runs longer before it gets caught.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => { setSittingMs(pending); setPending(null); }} className={`${btn} px-4 py-2.5 ${t.primary}`}>
                Raise to {label(pending)}
              </button>
              <button type="button" onClick={() => setPending(null)} className={`${btn} px-4 py-2.5 ${t.ghost}`}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {blocked && (
          <p className={`mt-4 text-[13px] font-ui ${t.muted}`}>
            A session is running. Stop it first, then lower this.
          </p>
        )}
      </Card>
    </div>
  );
};
