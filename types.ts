import type { ReadingState } from './reader/model';
import type { ExamTarget } from './content/exams';

export type Subject = 'Physics' | 'Chemistry' | 'Maths' | 'Biology' | 'General';

/** The stream, under its old name: 'JEE' is PCM, 'NEET' is PCB. Which exams
    a student writes, and when, is `AppState.exams` (content/exams.ts). */
export type ExamPreference = 'JEE' | 'NEET';

export type SyllabusStatus = 'not_started' | 'in_progress' | 'practice_pending' | 'completed' | 'revision_pending';

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export type QSubject = 'physics' | 'chemistry' | 'math' | 'biology';

/**
 * Where a log came from.
 *
 * `timer` and `pomodoro` were measured by the app as the time passed;
 * `manual` was typed in after the fact. The leaderboard counts only the first
 * two, so the distinction has to survive on the log itself.
 */
export type LogSource = 'timer' | 'pomodoro' | 'manual';

export interface DailyLog {
  id: string;
  date: string; // YYYY-MM-DD (IST)
  subject: Subject;
  hours: number;
  quality: number; // 1-5
  distractions: number; // Count of tab switches/blur events
  /* Absent on logs written before this existed. Treated as `manual`, because
     an unverifiable origin must never count towards a public ranking. */
  source?: LogSource;
  /* What was actually studied. Optional because the timer can be started
     without picking one, and every log predating this field has none. Turns
     "4h of Physics" into "4h on Thermodynamics", which is the only way the
     coach can notice a chapter you are stuck on. */
  chapter?: string;
  /* The planned block this session was started from, if it was started from
     one. The only way adherence can know a block was honoured rather than
     guess it — a log carries no start time, so without this the best the
     Plan tab can do is match on subject and hours. */
  blockId?: string;

  /* When the session actually happened. Epoch ms UTC, not ISO strings: ~13
     bytes rather than 24 inside the synced blob, no parse step, and every
     consumer already converts through `getISTDateString(new Date(ms))`.

     Present ONLY on sessions the app measured itself. A manual backfill has no
     clock behind it, and inventing one would put fiction into every
     time-of-day average — so these stay absent there, and absent on every log
     written before the fields existed. Deliberately never backfilled: see
     `isObserved` in insight/buckets.ts, which is the single predicate deciding
     what the analysis is allowed to look at.

     Both or neither. A log with one of the two is treated as having neither. */
  startedAt?: number;
  endedAt?: number;
}

/**
 * One batch of questions, as it was entered.
 *
 * `DailyQuestionsLog.counts` is a running per-day tally and cannot say *when*
 * anything was solved, so questions-per-hour by time of day is unanswerable
 * from it. These entries are collected silently from the moment the field
 * exists — the metric they enable is not surfaced yet, but data you did not
 * start collecting is data you cannot analyse later.
 *
 * Bounded per day by `MAX_QUESTION_ENTRIES` in state.ts, so a user tapping +1
 * two hundred times cannot grow the synced blob without limit.
 */
export interface QuestionEntry {
  at: number; // epoch ms
  subject: QSubject;
  count: number;
}

export interface DailyQuestionsLog {
  date: string; // YYYY-MM-DD (IST)
  counts: Partial<Record<QSubject, number>>;
  /* Absent on every day logged before this existed. `counts` stays
     authoritative for every total the app already prints — these are additive
     detail, never a replacement, so an old day keeps working and a partially
     recorded day cannot under-report. */
  entries?: QuestionEntry[];
}

export type WeeklyGoalBySubject = Partial<Record<QSubject, number | null>>;

export interface QuestionTrackingState {
  weeklyGoalTotal: number | null;
  weeklyGoalBySubject: WeeklyGoalBySubject;
  dailyQuestionsLog: DailyQuestionsLog[];
  weakSubject: QSubject | null;
  goalStartDate: string | null; // ISO date when current goal was set (IST)
}

/** The three columns of the board, left to right. */
export type TaskColumn = 'todo' | 'doing' | 'done';

export interface Task {
  id: string;
  text: string;
  /* Still the authoritative flag even though `column` now carries the same
     truth. share/stats.ts counts `completed && completedAt`, the voice grammar
     sets it, and every task saved before the board existed has nothing else.
     The two are always written together, through one code path: `column ===
     'done'` if and only if `completed`. normalizeTasks forces them to agree,
     because a sync merge between an old client and a new one can produce a row
     where they do not. */
  completed: boolean;
  subject?: Subject;
  /* The study day the box was ticked, stamped the same way and for the same
     reason as `ChapterProgress.completedAt`. A task carries no other clock, so
     without this "what did I finish today" is unanswerable — the boolean alone
     is a running total that silently rewrites its own history.

     Absent on every task completed before this existed, and deliberately not
     backfilled: a task finished at an unknown time must not be credited to
     today. Anything counting per-period completions has to tolerate that
     (see `share/stats.ts`, which falls through to another metric rather than
     report a zero it cannot stand behind). */
  completedAt?: string; // YYYY-MM-DD (IST)

  /* Absent on every task that predates the board. `normalizeTasks` derives it
     from `completed`, so an existing list opens as a populated Todo/Done board
     rather than an empty one. */
  column?: TaskColumn;

  /* Position within its own column. Reindexed 0..n across the affected columns
     on every drop, rather than fractional ranks: a board holds tens of cards,
     not thousands, and a whole-column reindex is one pass over an array the
     user is already looking at. Ties are possible after a sync merge unions two
     devices' tasks, so the sort resolves them by id — see board/board.ts. */
  order?: number;

  /* `#rrggbb` only. Absent means the card wears its subject's colour, which is
     the case for almost every card — the override is for the user who wants
     "red = the thing I keep avoiding". */
  color?: string;

  /* The study day this is due. Absent means no deadline, and a task with no
     deadline never produces a notification of any kind. */
  dueAt?: string; // YYYY-MM-DD (IST study day)

  /* Where in that day it lands, on the study-day minute axis (0 = 04:00 IST) —
     the same axis as ScheduleBlock.start, so toClockValue/fromClockValue bridge
     it to an <input type="time"> with no new conversion code. Absent means "use
     the user's default hour", so changing that default moves every task that
     never asked for a specific time and none of the ones that did. */
  dueMinute?: DayMinute;

  /* The fire key of the reminder already delivered for this task — not a
     boolean. The key contains the due instant, so moving a deadline changes the
     key and re-arms the reminder by itself, with no separate "clear the flag"
     path to forget in one of the several places tasks are mutated.

     Lives on the task, inside the synced blob, deliberately: a reminder fired
     on the laptop must not fire again on the phone an hour later. A
     device-local ledger would double-fire across devices, which is the one
     duplicate the user must never see. */
  remindedKey?: string;
}

export interface ChapterProgress {
  classId: 11 | 12;
  subject: Subject;
  chapter: string;
  status: SyllabusStatus;
  notes?: string;
  /* Absent on entries written before these existed, and deliberately not
     backfilled — a chapter completed at an unknown time must not be treated as
     freshly revised. The coach reads `undefined` as "age unknown" and leans on
     weightage instead of decay for those. */
  completedAt?: string;   // YYYY-MM-DD (IST)
  lastRevisedAt?: string; // YYYY-MM-DD (IST)
}

/* `Observatory` was removed (it added clutter for little use). A saved
   `lastUsedTab` of 'Observatory' falls back to Today on load (App.tsx). Its
   data (`analysis`, `sleep`, `ai`) still rides AppState untouched, so nothing
   anybody recorded is lost. */
/* `Admin` is the one member of this union that is not a place in the product.
   It is the staff console, it is absent from the rail for everybody else, and
   — because a tab in a union is not a permission — every query it makes is
   re-authorized in the database against the caller's own JWT. A saved
   `lastUsedTab` of 'Admin' on an account that is no longer an administrator
   falls back to Today; see App. */
/* `Groups` is server state end to end — nothing about a group lives in
   AppState, so nothing about it rides the synced blob. */
/* `Mocks` took the Questions tab's slot in the rail. A saved `lastUsedTab` of
   'Questions' is mapped to it on load (App.tsx). */
/* `Decks` (spaced-repetition flashcards) is server state end to end, like
   Groups: decks, cards and review history live in supabase/decks.sql, never in
   AppState. */
/* `Store` and `Profile` belong to the Alpha Store (store/launch.ts). Once it
   launches, Store takes Review's slot in the rail and Review's contents move
   into the student's own page, Profile, opened from the account button at the
   bottom of the rail. Until then the rail is as it was, with Review. A saved
   `lastUsedTab` is mapped to whichever of the two is drawn (App.tsx). */
export type TabType = 'Today' | 'Plan' | 'Syllabus' | 'Streak' | 'Mocks' | 'Ranks' | 'Review' | 'Store' | 'Groups' | 'Decks' | 'Notes' | 'Learn' | 'Profile' | 'Admin' | 'Support';

/** Opt-in, per account. Nothing is published until `enabled` is true. */
export interface LeaderboardPrefs {
  enabled: boolean;
  displayName: string;
  /* Race notifications — losing a place, a lead being eaten into. Separate
     from `enabled`: being on the board and wanting to be interrupted about it
     are two different decisions. Only ever true alongside browser permission,
     which can be revoked without the app being told. */
  notifications?: boolean;
}

export interface TimerState {
  isRunning: boolean;
  /* Start of the run on the clock now — the latest resume, not the session. */
  startTime: number | null;
  /* Time banked by earlier runs. Non-zero while not running means paused. */
  accumulatedMs: number;
  /* When the clock was paused: where a paused session's log ends. */
  pausedAt?: number;
  subject: Subject;
  /* Set when the session was launched from a block on the Plan tab, and
     stamped onto the log when it stops. Device-local like the rest of the
     timer — a block engaged on the laptop is not running on the phone. */
  blockId?: string;
  /* Carried alongside blockId so the log can say what was actually studied,
     not just which subject. */
  chapter?: string;
  /* Set when the "Still studying?" check paused this run (today/presence.ts):
     the instant it fired. Cleared by Continue or End. */
  checkAt?: number;
}

export type TimerMode = 'stopwatch' | 'pomodoro' | 'sprint';

/* ── Alpha Sprints (today/sprint.ts) ──
   Finish one or two named things inside a time limit you set yourself. */

/** One thing a sprint is for: a board card, or something typed for this sprint only. */
export interface SprintItem {
  id: string;
  /** As it read when the sprint began. A card renamed later keeps its old name here. */
  text: string;
  /** The board card it was started from. The card may since have been deleted. */
  taskId?: string;
  subject?: Subject;
  /** When the student ticked it. Absent = not done. */
  doneAt?: number;
  /** The column the sprint moved its card out of, so an untick or Undo puts it back. */
  movedFrom?: TaskColumn;
}

/** How a sprint ended. Only `on_time` and `late` mean the work was finished. */
export type SprintOutcome = 'on_time' | 'late' | 'expired' | 'abandoned';

/**
 * The sprint armed on this device. Device-local in every merge path, like
 * `timer` and `pomodoro`. Every figure is derived from timestamps: nothing
 * counts down.
 */
export interface SprintRuntime {
  id: string;
  items: SprintItem[];
  note?: string;
  /** What its time is logged as. */
  subject: Subject;
  /** The time the student gave themselves at the start. Never changes. */
  allowedMs: number;
  /** Added by extensions. The deadline is `allowedMs + extendedMs` of working time. */
  extendedMs: number;
  extensions: number;
  /** When the first run began. */
  startedAt: number;
  /** Start of the run on the clock now. Null = paused. */
  runStartedAt: number | null;
  /** Working time banked at the last pause. Stale while running by design. */
  workedMs: number;
  /** Where the clock stopped, while paused. */
  pausedAt?: number;
  /** Total time spent paused, for the history. */
  pausedMs: number;
  /** Working time already written to `logs` (a pause that crossed 04:00 IST). */
  bankedMs: number;
  /** The deadline (as total ms of work) the bell last rang for, so a reload cannot ring it twice. */
  rangFor?: number;
}

/** A sprint that has ended. Immutable once written. */
export interface SprintRecord {
  id: string;
  items: SprintItem[];
  note?: string;
  subject: Subject;
  allowedMs: number;
  /** The deadline it ended against: the allowance plus every extension. */
  finalMs: number;
  extensions: number;
  workedMs: number;
  pausedMs: number;
  startedAt: number;
  endedAt: number;
  outcome: SprintOutcome;
}

export type PomodoroPhase = 'work' | 'short_break' | 'long_break';

export interface PomodoroSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  blocksBeforeLongBreak: number;
  autoStartNext: boolean;
  /* A bell only helps if you can hear it in another tab. Opt-in, and only ever
     true alongside browser permission — which can be revoked without the app
     being told, so every send is still guarded. */
  notify?: boolean;
  /* Hold the screen awake while a block runs. Phones dim mid-block otherwise,
     and a timer you have to keep waking is a timer you stop trusting. */
  keepAwake?: boolean;
}

/**
 * A Pomodoro block that has already been written to `logs` and is only waiting
 * for its focus rating.
 *
 * The log is written the moment the block ends, at a neutral quality; rating
 * amends it. Study time is never held hostage by a rating the user may never
 * give — the old shape parked an unlogged block here, and anything that
 * cleared it (a second block finishing, a wipe, a closed tab) took real hours
 * with it.
 */
export interface PendingRating {
  /** id of the DailyLog already recorded for this block. */
  logId: string;
  subject: Subject;
  hours: number;
  /** Ended by hand before the bell, rather than run to full length. */
  partial: boolean;
}

export interface PomodoroRuntime {
  phase: PomodoroPhase;
  /* Absolute epoch ms, never a decrementing counter — background tabs throttle
     timers, so remaining time must always be derived from the clock. Null
     whenever the phase is not actively running. */
  phaseEndsAt: number | null;
  isRunning: boolean;
  /* Full length of the phase currently armed, captured when it started. Null
     means nothing is armed (idle). Stored rather than recomputed from settings
     so editing the block length mid-phase cannot retroactively change how long
     the running block was, or how much time it earns. */
  phaseTotalMs: number | null;
  /* Time already served in the armed phase, banked at the last pause. While
     running it is stale by design — the live figure comes off the clock. */
  servedMs: number;
  completedBlocks: number; // within the current set; resets after a long break
  subject: Subject;
  /* Finished blocks awaiting a rating. A queue, because a second block can
     finish before the first is rated. */
  pendingRating: PendingRating[];
  /* @deprecated Pre-queue shape: a finished block that was measured but never
     logged. Never written any more — flushed to `logs` once on load, then
     dropped. Kept only so state saved by an older build loses nothing. */
  pendingBlock?: { subject: Subject; hours: number } | null;
  /* The "Still studying?" check (today/presence.ts). `presenceAt` is the last
     tap on the timer (auto-start is not one); `unattended` the ids of blocks
     auto-logged since then, removed if the check goes unanswered; `checkAt`
     marks a phase paused by the check. */
  presenceAt?: number;
  unattended?: string[];
  checkAt?: number;
}

/**
 * Just enough memory for the coach to stop repeating itself.
 *
 * Deliberately not a history: `served` keeps one date per task id so the coach
 * rotates through a chapter's topics instead of serving the same one daily, and
 * `dismissed` is cleared whenever `dismissedOn` is not today. Both are bounded
 * by the number of authored topics, so this cannot grow without limit inside
 * the synced state blob.
 */
export interface CoachState {
  dismissed: string[];
  dismissedOn: string | null; // YYYY-MM-DD (IST)
  served: Record<string, string>; // task id -> YYYY-MM-DD last served
  /* Muted for good, for people who already know what they're doing. Lives in
     synced state rather than localStorage so it holds across devices — being
     told what to study on your phone after muting it on your laptop would be
     the whole point missed. Never auto-unmutes. */
  muted?: boolean;
}

/**
 * Everything the user has earned by showing up.
 *
 * Unlocks are permanent and monotone. A reward is a receipt for days already
 * survived, so breaking a streak never takes one back — and that one-way
 * property is what lets two devices merge their rewards by union rather than
 * by whichever wrote last.
 *
 * The high-water marks are stored rather than recomputed because logs can be
 * deleted. A user who clears old logs has still done the days; the receipt
 * stands.
 */
export interface RewardsState {
  /** reward id -> YYYY-MM-DD (IST) it was unlocked. Presence means unlocked. */
  unlocked: Record<string, string>;
  /** Unlocks whose interstitial has been shown, so it fires exactly once. */
  acknowledged: string[];
  /** Selected wallpaper id, or null for the plain app background. */
  wallpaper: string | null;
  bestStreak: number;
  /** Best streak counting only days with a timer/pomodoro log. See LogSource. */
  bestVerifiedStreak: number;
  /** Chapter index the in-app book is open at. */
  bookChapter?: number;
  /** YYYY-MM-DD the user asked to claim the year-one hamper. */
  hamperClaimedOn?: string | null;
}

/**
 * Result of a topic's question in a chapter mastery test.
 *
 * `shaky` exists because the rule is "confidently get all of these right".
 * A right answer the student flagged as a guess is not mastery — it is a gap
 * that happened to land, and treating it as solid would certify a chapter on
 * luck. Only `solid` counts towards completing a chapter.
 */
export type TopicResult = 'solid' | 'shaky' | 'gap';

export interface TopicMastery {
  result: TopicResult;
  date: string; // YYYY-MM-DD (IST)
}

/* ────────────────────────────────────────────────────────────────
   THE ANALYSIS — the student's experiment on themselves
   ──────────────────────────────────────────────────────────────── */

/**
 * One night, keyed by the study day the user **woke into**.
 *
 * Keying on the wake day rather than the sleep day is the whole reason this
 * shape works: "sleep versus that day's output" becomes a direct join with no
 * off-by-one, and "the night of the 5th" — which means different things to
 * different people — never has to be resolved.
 *
 * Duration is NEVER stored. It is `wakeAt - bedAt`, and a stored copy is a
 * second source of truth that two devices can disagree about after one edit.
 */
export interface SleepLog {
  date: string;      // YYYY-MM-DD (IST study day woken into)
  bedAt: number;     // epoch ms
  wakeAt: number;    // epoch ms
  quality?: number;  // 1–5
  energy?: number;   // 1–5, morning readiness
}

/**
 * Sleep tracking. Off until explicitly asked for, like everything here that
 * touches something personal.
 *
 * Bedtimes and wake times are a behavioural record of a minor's home life, so
 * this is the one part of the analysis that collects nothing at all until the
 * switch is thrown — and turning it back off offers to delete what was
 * gathered. It never reaches the leaderboard or a share card.
 */
export interface SleepState {
  enabled: boolean;
  logs: SleepLog[];
}

/**
 * The experiment itself.
 *
 * `startedAt` is the psychological anchor and the analytical boundary at once:
 * the student can point at a date and say "that is when I started measuring
 * how I study", and nothing recorded before that instant is ever counted as an
 * observation. History is not retroactively conscripted into an experiment it
 * was not part of — which is also the only way "DAY 04 OF OBSERVATION" can be
 * a true statement rather than a decoration.
 *
 * `introSeen` is separate from `startedAt` because the first-run sequence and
 * the experiment are two different things: a user can reach the end of the
 * introduction and not press begin.
 */
export interface AnalysisState {
  /** Epoch ms the user pressed BEGIN, or null while the experiment is unstarted. */
  startedAt: number | null;
  /** The IST study day that instant fell in. Day 1 of observation. */
  startedOn: string | null;
  /** The opening sequence has been played through at least once. */
  introSeen: boolean;
}

/**
 * One generated interpretation, as it came back.
 *
 * Cached rather than re-derived because it is the one thing on this page that
 * costs real money to produce. Everything else the Observatory shows is
 * arithmetic and is recomputed on every render.
 */
export interface AiInsight {
  headline: string;
  paragraphs: string[];
  caveat: string;
  /** Epoch ms it was generated, so the UI can say how fresh it is. */
  at: number;
}

/**
 * AI preferences. Off, and off means *nothing* — see the guarantee below.
 *
 * Separate from every other switch on purpose. Being willing to have your
 * numbers analysed on your own device and being willing to have them sent to a
 * third party are two different decisions, and the second one is the only one
 * that has a cost and a privacy cost attached. Same split `LeaderboardPrefs`
 * makes between `enabled` and `notifications`, and `ReminderPrefs` between
 * `enabled` and `push`.
 *
 * While `enabled` is false: no packet is built, no request is made, no cache is
 * written, and the packet builder is not even downloaded — it is a dynamic
 * import. Ten thousand users who never turn this on cost exactly nothing.
 */
export interface AiPrefs {
  enabled: boolean;
  /**
   * packetHash -> insight. The hash covers the statistics *and* the prompt
   * version, so a week that has not changed never regenerates, and editing the
   * prompt correctly invalidates everything at once.
   *
   * Bounded by `MAX_AI_CACHE` in state.ts — this rides in the synced blob.
   */
  cache: Record<string, AiInsight>;
}

/* ────────────────────────────────────────────────────────────────
   SCHEDULING — the Plan tab
   ──────────────────────────────────────────────────────────────── */

/**
 * Minutes since the start of the study day, which is 04:00 IST — not
 * midnight. See DAY_START_HOUR in utils.ts.
 *
 * So minute 0 is 04:00, minute 1199 is 23:59, and minute 1200 is 00:00 the
 * following calendar morning while still belonging to the same study day.
 * Range 0 … 1439.
 */
export type DayMinute = number;

/**
 * What a block actually is.
 *
 * A day is not only study. Sleep, meals, school and the gym are what decide
 * when studying can happen at all, so they belong on the same grid — but only
 * the first three count as planned study, and only those are measured against
 * `logs`. See `countsAsStudy`.
 */
export type BlockKind =
  | 'study' | 'revision' | 'test'
  | 'class' | 'sleep' | 'meal' | 'gym' | 'break' | 'travel' | 'other';

/**
 * A planned block that exists on one date only.
 *
 * Instances of a weekly rule are NOT stored here — they are derived from
 * `TemplateRule` at render time. See `materializeDay`.
 */
export interface ScheduleBlock {
  id: string;
  date: string; // YYYY-MM-DD (IST study day)
  /* Only study kinds carry one. Sleep has no subject, and pretending it does
     would put it in the adherence maths. */
  subject?: Subject;
  chapter?: string;
  start: DayMinute;
  durationMins: number;
  kind: BlockKind;
  label?: string;
  /* The board card this block is time for, if any. A reference, not a copy —
     the block shows the task's current text, so renaming the card renames the
     block. `normalizeSchedule` drops it when no such task exists, the same
     stance it takes on an override whose rule is gone, which is what keeps
     these references from accumulating.

     Deliberately one-directional: finishing the block does not tick the task.
     Sitting down to work on something is not finishing it, and auto-ticking
     would make the board lie. */
  taskId?: string;
}

/**
 * One repeating slot in the weekly template.
 *
 * `from`/`until` are what keep history honest. Editing a rule closes the old
 * one at yesterday and opens a new one from today, rather than mutating it in
 * place — otherwise moving your Monday slot would retroactively change what
 * last Monday's adherence was measured against.
 */
export interface TemplateRule {
  id: string;
  days: number[]; // 0=Sun … 6=Sat, in study-day terms
  subject?: Subject;
  chapter?: string;
  start: DayMinute;
  durationMins: number;
  kind: BlockKind;
  label?: string;
  /** As on ScheduleBlock. A repeating slot can be time for a standing task. */
  taskId?: string;

  from: string;          // inclusive YYYY-MM-DD; nothing materializes before this
  until?: string | null; // inclusive last day, or null while the rule is live
}

/**
 * One instance of a rule, moved or dropped for a single date.
 *
 * The id is `${ruleId}@${date}` so re-editing the same instance replaces its
 * override instead of stacking a second one.
 */
export interface BlockOverride {
  id: string;
  ruleId: string;
  date: string;
  skipped?: boolean;
  start?: DayMinute;
  durationMins?: number;
  subject?: Subject;
  chapter?: string;
}

/**
 * The plan.
 *
 * Rules plus overrides rather than materialized rows: seven rows a week
 * written forever would grow the synced blob without bound, and every edit to
 * the template would rewrite days already spent. Overrides accrue only where
 * the user actually deviated, so this stays small.
 */
export interface ScheduleState {
  blocks: ScheduleBlock[];
  rules: TemplateRule[];
  overrides: BlockOverride[];
  /**
   * Per-activity colour overrides, `#rrggbb`, keyed by `BlockKind`.
   *
   * Study kinds are never keyed here: a study block wears its subject's colour,
   * and those are fixed so a subject stays recognisable everywhere it appears.
   * Absent means "whatever the app ships" — see `ACTIVITY_BASE`.
   */
  colors?: Partial<Record<BlockKind, string>>;
}

/**
 * Deadline reminders. Off until asked for, like every other thing here that can
 * interrupt.
 */
export interface ReminderPrefs {
  enabled: boolean;
  /* The hour a dated task speaks at when it was not given one, on the study-day
     axis: 300 is 09:00. Set once, in settings — a time picker on every task is
     a tax on the ninety percent of tasks that just want "some time on
     Thursday". */
  defaultMinute: DayMinute;
  /** Minutes before the due instant. 0 fires at the moment itself. */
  leadMinutes: number;
  /* Closed-app delivery, opted into separately. Being willing to be reminded
     while the app is open and being willing to hand a push endpoint to a server
     are two different decisions — the same split LeaderboardPrefs already makes
     between `enabled` and `notifications`. */
  push: boolean;
  /** "Coaching in 10 minutes", from the Plan timeline. Off by default. */
  planBlocks: boolean;
  /* Daily nudges (reminders/nudges.ts): at the time the student said they
     study, an evening goal check, and a last call for the streak. Opt-in, and
     independent of `enabled`, which is deadline reminders. */
  nudge?: boolean;
  /** When the student usually sits down to study, on the study-day axis. */
  studyMinute?: DayMinute;
  /* Nudge keys already said somewhere, newest last and bounded. Synced on
     purpose, like Task.remindedKey: a nudge shown on the laptop must not
     arrive again as a push on the phone. */
  nudged?: string[];
}

/* ────────────────────────────────────────────────────────────────
   MOCK TESTS — the Mocks tab
   ──────────────────────────────────────────────────────────────── */

/**
 * Which paper a mock imitates. The first axis of classification, and the one
 * every trend line is split by: a 55% in Advanced and a 55% in Mains are not
 * the same performance and must never share a line.
 */
export type MockExam = 'mains' | 'advanced' | 'neet' | 'other';

/** How much of the syllabus it covers. The second axis. */
export type MockScope = 'full' | 'part' | 'chapter';

/** Where a lost question went. Counted in questions, not marks. */
export type MockMistake = 'silly' | 'concept' | 'time' | 'unstudied';

/** How a chapter (or one topic in it) went in a taken mock. */
export type MockVerdict = 'strong' | 'okay' | 'weak';

/**
 * One chapter in a mock's syllabus.
 *
 * `topics` are names, not ids — a custom topic is whatever the student typed
 * ("Moment of inertia"), and an authored one (content/topics.ts) is matched
 * by name too, so both live in one list.
 */
export interface MockChapter {
  classId: 11 | 12;
  subject: Subject;
  chapter: string;
  topics?: string[];
}

export interface MockSubjectScore {
  subject: Subject;
  marks: number;
  max: number;
  /* Optional question breakdown. Accuracy and attempt rate exist only for the
     mocks that carry it; nothing is inferred for the ones that don't. */
  correct?: number;
  incorrect?: number;
  unattempted?: number;
}

export interface MockResult {
  scores: MockSubjectScore[];
  percentile?: number;
  rank?: number;
  mistakes?: Partial<Record<MockMistake, number>>;
  /* Keyed by `mockKey(...)` (mocks/model.ts): a chapter, or a topic within
     one. Only what the student actually marked — absence is "no opinion", not
     "fine". */
  verdicts?: Record<string, MockVerdict>;
  /** The one thing to fix before the next mock. */
  note?: string;
}

/**
 * A mock, planned or taken. Planned is simply "no result yet" — one row for
 * both, so logging a result is filling in the row the plan already made, and
 * the chapters picked while planning are the chapters reviewed afterwards.
 */
export interface MockTest {
  id: string;
  name: string;
  date: string; // YYYY-MM-DD (IST study day) — planned, then taken
  exam: MockExam;
  scope: MockScope;
  /** Coaching / test series, free text, e.g. "Allen AITS". */
  series?: string;
  /* `exam: 'other'` only — the student's own name for the paper ("BITSAT",
     "School pre-board") and what it is out of. A named paper is its own
     classification: its own filter chip, its own trend line. */
  paperName?: string;
  maxMarks?: number;
  /* Empty for a full-syllabus mock: "everything" is not a list. */
  chapters: MockChapter[];
  result?: MockResult;
  /** The CBT sitting this mock came from (`cbt_papers.id`), when it was taken in the app. */
  cbtPaperId?: string;
  /** Epoch ms; decides which copy wins when two devices edited one mock. */
  updatedAt: number;
}

/** Why a question went wrong — the error notebook's one required judgement. */
export type ErrorReason = 'concept' | 'silly' | 'calculation' | 'misread' | 'time' | 'unstudied';

/**
 * One question the student got wrong, kept to be re-attempted.
 *
 * Typed text, or a pasted picture of the question (`image`). The picture
 * itself never enters the synced jsonb blob, which would upload it again on
 * every change: it stays on the device that pasted it (mocks/images.ts).
 */
export interface ErrorEntry {
  id: string;
  question: string;
  options: [string, string, string, string];
  correct: 0 | 1 | 2 | 3;
  reason: ErrorReason;
  /** In the student's own words: what to remember next time. */
  why?: string;
  classId: 11 | 12;
  subject: Subject;
  chapter: string;
  topic?: string;
  /** The mock it came from, if it was logged from one. */
  mockId?: string;
  /* Set when the error came from a CBT paper. The text then carries LaTeX
     ($…$) and figure tokens ([[fig:N]] → figures[N]); the figures stay in the
     private `qbank` bucket and only their paths ride in the blob. */
  qbankId?: string;
  figures?: string[];
  /** A numerical-answer question. `options` are then four empty strings and `correct` is 0. */
  numeric?: number;
  /* A pasted picture of the question (and usually its options), kept on the
     device that pasted it (mocks/images.ts); only its id rides in the blob.
     `question` and `options` may then be empty: the picture is the question. */
  image?: string;
  /* Where it was found, when it came from a book on the student's Learn shelf
     (books/): the book's id and page, and the snip's rectangle as page
     fractions. Ids only; the book itself never leaves that device. */
  source?: { bookId: string; page: number; rect?: [number, number, number, number] };
  createdAt: number;
  updatedAt: number;
  /* Re-attempt history. Two right in a row clears it — once can be luck. */
  attempts: number;
  streak: number;
  lastResult?: 'right' | 'wrong';
  lastAttemptAt?: number;
}

export interface MocksState {
  tests: MockTest[];
  errors: ErrorEntry[];
  /**
   * The student's own topics, per chapter, remembered so the next mock offers
   * them back. Keyed `${classId}|${subject}|${chapter}`.
   */
  topics: Record<string, string[]>;
}

export interface AppState {
  currentClass: 11 | 12;
  examPreference?: ExamPreference;
  /** The exams the student is writing and the year, kept in step with the
      stream above (content/exams.ts). Absent in a blob from an older build:
      derived from the stream and class on load and on read. */
  exams?: ExamTarget;
  /** When this account was asked which exams it writes: onboarding (finished
      or skipped), Settings → Exam, or the one-time launch modal
      (exams/ExamLaunch.tsx). Absent = a student from before the exam list
      who has never been asked, which is what opens that modal. Only moves
      forward; every merge keeps the later one. */
  examsAskedAt?: number;
  /** When the student last saved an exam choice themselves: the onboarding
      exam step, Settings → Exam, or the launch modal. Skipping onboarding
      stamps `examsAskedAt` but not this. Absent, and no sign of a pick in
      `exams` (`examsChosen` in content/exams.ts), opens the launch modal once
      more. Only moves forward; every merge keeps the later one. */
  examsChosenAt?: number;
  /** Show the main exam and year as a chip on the public profile (Ranks,
      Groups). Absent means yes. Off writes nulls to the profile. */
  showExamOnProfile?: boolean;
  logs: DailyLog[];
  progress: ChapterProgress[];
  lastUsedTab: TabType;
  timer: TimerState;
  tasks: Task[];
  theme?: 'dark' | 'light';
  dailyGoalHours: number;
  lastUpdated: number; // Timestamp for sync resolution
  questionTracking: QuestionTrackingState;
  timerMode: TimerMode;
  pomodoroSettings: PomodoroSettings;
  pomodoro: PomodoroRuntime;
  /* Alpha Sprints (today/sprint.ts). The armed sprint is device-local like
     `timer`; the history unions by id in every merge path, because a record
     never changes once written. Both absent in older blobs. */
  sprint?: SprintRuntime | null;
  sprints?: SprintRecord[];
  leaderboard: LeaderboardPrefs;
  coach?: CoachState;
  rewards?: RewardsState;
  /* Keyed by Topic.id. Bounded by the number of authored topics, so it stays
     small inside the synced state blob. */
  topicMastery?: Record<string, TopicMastery>;
  /* Optional because it arrived after these users already had saved state.
     `normalizeSchedule` fills it on load. */
  schedule?: ScheduleState;
  /* Optional for the same reason `schedule` is — it arrived after these users
     already had saved state. `normalizeReminders` fills it on load. */
  reminders?: ReminderPrefs;
  /* Both optional for that same reason, and both filled on load by their
     normalizers in state.ts. */
  sleep?: SleepState;
  analysis?: AnalysisState;
  ai?: AiPrefs;
  /* Optional for the same reason as `schedule`; `normalizeMocks` fills it. */
  mocks?: MocksState;
  /* The day-100 book: highlights, notes, bookmarks, action steps ticked and
     where the student is. `normalizeReading` (reader/model.ts) fills it. */
  reading?: ReadingState;
  /* Notes is opt-in (notes/pref.ts): absent until the student turns it on.
     A dated decision so every merge path keeps the latest one. */
  notes?: import('./notes/pref').NotesPref;
  /* Learn is opt-in the same way (learn/pref.ts). Only this decision syncs:
     the lecture library is device-local and encrypted (learn/store.ts). */
  learn?: import('./learn/pref').LearnPref;
  /* Dream Campus Collection: the campus behind the app (campus/pref.ts). A
     dated decision too; `id: null` is "back to the default". */
  campus?: import('./campus/pref').CampusPref;
  /* When they read the founder's note about it (campus/CampusHello.tsx).
     Synced, so it greets a student once and not once per device. */
  campusHelloAt?: number;
}
