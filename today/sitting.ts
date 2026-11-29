import { useSyncExternalStore } from 'react';
import { MAX_SITTING_MS, SITTING_MS } from './presence';

/* How long a timer runs without a tap before "Still studying?" asks.
   3.5h unless the student raised it, at most 5h, in half hours.

   Device-local, like sound: the timer it governs is device-local too, and a
   setting in AppState would fire a sync on change for no one else's benefit.
   Deliberately tucked away at the very bottom of All settings. */

const KEY = 'alpha_sitting_v1';
const STEP = 30 * 60_000;

/** The choices offered, in ms: 3.5h, 4h, 4.5h, 5h. */
export const SITTING_CHOICES: number[] = [];
for (let ms = SITTING_MS; ms <= MAX_SITTING_MS; ms += STEP) SITTING_CHOICES.push(ms);

const clamp = (ms: number) =>
  Number.isFinite(ms) ? Math.min(MAX_SITTING_MS, Math.max(SITTING_MS, Math.round(ms / STEP) * STEP)) : SITTING_MS;

const read = (): number => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw === null ? SITTING_MS : clamp(Number(raw));
  } catch {
    return SITTING_MS;
  }
};

let current = read();
const listeners = new Set<() => void>();

export const getSittingMs = () => current;

export const setSittingMs = (ms: number) => {
  current = clamp(ms);
  try {
    if (current === SITTING_MS) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(current));
  } catch { /* this visit only */ }
  listeners.forEach(l => l());
};

/* Another tab on this device changing it. */
if (typeof window !== 'undefined') {
  window.addEventListener('storage', e => {
    if (e.key !== KEY && e.key !== null) return;
    const next = read();
    if (next === current) return;
    current = next;
    listeners.forEach(l => l());
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => { listeners.delete(l); };
};

export const useSittingMs = () => useSyncExternalStore(subscribe, getSittingMs, getSittingMs);
