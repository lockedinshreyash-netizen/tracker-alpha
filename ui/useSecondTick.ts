import { useEffect, useState } from 'react';

/**
 * The time, redrawn once a second while `active`, on the beat of `anchor`.
 *
 * For a clock that shows whole seconds. A clock redrawn every 100 or 250ms
 * re-renders whatever holds it four to ten times for each change anyone can
 * see; this re-renders once, just after the digit flips. `anchor` is the
 * instant the shown figure is counted from or to (a start, a deadline), so the
 * redraw lands on its second boundaries rather than the wall clock's.
 *
 * `win` is the window whose timers to use: the pop-out timer passes its own,
 * because a hidden tab's timers are slowed.
 *
 * Keep the component that calls this small: everything under it redraws every
 * second.
 */
export const useSecondTick = (active: boolean, anchor = 0, win: Window = window): number => {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    let id = 0;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      const phase = ((n - anchor) % 1000 + 1000) % 1000;
      id = win.setTimeout(tick, 1000 - phase + 8);
    };
    id = win.setTimeout(tick, 1000 - ((((Date.now() - anchor) % 1000) + 1000) % 1000) + 8);
    // A throttled background tab is put right the moment it is looked at.
    const onVisible = () => { if (!win.document.hidden) setNow(Date.now()); };
    win.document.addEventListener('visibilitychange', onVisible);
    win.addEventListener('focus', onVisible);
    return () => {
      win.clearTimeout(id);
      win.document.removeEventListener('visibilitychange', onVisible);
      win.removeEventListener('focus', onVisible);
    };
  }, [active, anchor, win]);
  return now;
};
