/* A nudge for the timer engines (usePomodoro, useSprint, useStillThere).

   A tab hidden for five minutes has its timers slowed to one a minute, so the
   engines can notice a finished block that late. The pop-out timer is a window
   of its own, on screen, and its timers are not slowed: while it is open it
   sends this event at each instant an engine is waiting for. The engines treat
   it like coming back to the tab. */

const EVENT = 'alpha:timer-wake';

export const wakeEngines = () => { window.dispatchEvent(new Event(EVENT)); };

export const onEngineWake = (fn: () => void): (() => void) => {
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
};
