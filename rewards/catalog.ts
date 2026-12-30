/**
 * What the streak pays out, and when.
 *
 * The whole reward system reads from this array — the vault, the unlock
 * interstitial, the progress-to-next line. Adding a tier is one entry here and
 * nothing else, provided its `kind` already has a way to be opened.
 */

export type RewardKind = 'wallpaper' | 'book' | 'hamper';

export interface RewardDef {
  id: string;
  /** Streak length, in days, that unlocks it. */
  day: number;
  kind: RewardKind;
  /** Shown once unlocked. */
  title: string;
  /** One blunt line under the title. */
  tagline: string;
  /** Shown while still locked — says what it is without giving it away. */
  lockedHint: string;
  /**
   * Whether the streak has to be made of days the app measured itself.
   *
   * False for the wallpapers and the book: they cost nothing to hand over, so
   * the number on the Streak tab is the number that counts, firewood and typed
   * hours included. True only for the hamper, which is bought and posted.
   */
  requiresVerified: boolean;
  /** What it takes, one plain line each. Listed on the card while locked. */
  rules?: string[];
}

export const REWARDS: RewardDef[] = [
  {
    id: 'wallpaper-30',
    day: 30,
    kind: 'wallpaper',
    title: 'The 30 Pack',
    tagline: 'Thirty days straight. Your screen should say so.',
    lockedHint: 'Wallpapers for the app. Earned, not downloaded.',
    requiresVerified: false,
  },
  {
    id: 'book-100',
    day: 100,
    kind: 'book',
    title: 'The Book',
    tagline: 'A hundred days in. Read it here, free, forever.',
    lockedHint: 'A book. The whole thing, inside the app.',
    requiresVerified: false,
  },
  {
    id: 'hamper-365',
    day: 365,
    kind: 'hamper',
    title: 'Year One',
    tagline: 'Three hundred and sixty five. Almost nobody gets here.',
    lockedHint: 'Something physical. Sent to you. That is all you get for now.',
    requiresVerified: true,
    rules: [
      'Study with the Alpha timer every day, 365 days in a row.',
      'One session a day is enough. Stopwatch, Pomodoro and Sprint all count.',
      'Hours you type in by hand do not count.',
      'Firewood does not work here. Miss one day and you start again from 0.',
    ],
  },
];

export const rewardById = (id: string): RewardDef | undefined =>
  REWARDS.find(r => r.id === id);

/** Ascending by day — the vault and the "next up" line both depend on this. */
export const REWARDS_IN_ORDER: RewardDef[] = [...REWARDS].sort((a, b) => a.day - b.day);
