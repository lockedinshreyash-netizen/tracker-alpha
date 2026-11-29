/* ── When the app is allowed to speak ──

   The old rule, which lived at the top of leaderboard/notify.ts, was absolute:
   a notification reports a race that is actually happening, or it is nothing.
   No daily reminder, no "time to study", no nudge fired because the app noticed
   you were idle. Deadlines move where that line sits, so it is worth restating
   exactly — the line is the product, and it is the thing that gets eroded one
   reasonable-sounding feature at a time.

   The app never invents a reason to interrupt you. What it may now do is hold
   you to something you wrote down yourself, or, if you asked for it, remind you
   once a day of a time you chose, only on a day you haven't finished.

   A deadline reminder is not the app having an opinion about your evening. It
   is a commitment you typed, on a date you chose, read back at an hour you set.
   If you never set a due date, nothing here ever fires. Nothing is scheduled on
   your behalf, nothing is inferred from a gap in the logs, and there is no
   daily digest and no "you haven't opened the app in three days".

   The one exception is the nudge channel, and it is opt-in by design: the
   student says when they study and asks to be reminded. Then, and only then,
   up to three a day (reminders/nudges.ts): at their own start time if nothing
   is logged, an evening check if the goal they set is not met ("7.5H TO GO"),
   and a last call if a streak is about to go. A goal met silences the rest of
   the day, a running session silences all of it, the three replace each other
   on the lock screen, and a student who stops opening the app stops being
   nudged within four days, because the server only ever holds what the app
   last handed it. The day this app sends something the user did not author is the
   day it gets muted, and every one of the channels below stops working at once.
   There is no way to earn that permission back.

   Seven channels, seven identities, each traceable to a real event:
     race       — a place changing hands, on a board you asked to join.
     pomodoro   — a bell for a block you started. Asked for, by starting it.
     reminder   — a due date you wrote, on a task you wrote.
     plan       — a block you put on your own timeline, about to begin.
     nudge      — a time you chose to study, on a day not yet done. Opt-in.
     check      — "Still studying?" after 3.5h (up to 5h by choice) of a timer you started with no
                  tap (today/presence.ts). Like the bell, it is the session
                  itself, so gate 1 does not apply to it.
     moderation — a person removed you from a group or the race, and said why.
                  Not the app's opinion: somebody else's decision about you,
                  which you are owed hearing about from the app rather than
                  finding a group missing from your list.

   Four gates, in order:
     1. Never while a session is running. Focus is the product; interrupting it
        to talk about anything else is self-defeating. The Pomodoro bell is the
        one exception, because it *is* the end of the session.
     2. Never twice for the same thing. Race events are keyed by rung and gap
        (see raceDay.ts); a reminder is keyed by task and due instant, so moving
        a deadline re-arms it and nothing else can.
     3. Never as a burst. Several things landing together are merged into one
        message rather than queued — an app that fires six notifications at once
        has already lost the argument.
     4. Never a fire the user has already been shown, wherever it was shown. A
        local fire and a push carrying the same key are one notification; see
        seen.ts, the per-task tag below, and PUSH_LAG_MS in reminders/publish.ts.

   Delivery is split by where the user is looking: a visible tab gets a toast, a
   hidden one gets a system notification, a closed app gets a push. Exactly one
   of the three. Never two. */

export type Channel = 'race' | 'pomodoro' | 'sprint' | 'reminder' | 'plan' | 'nudge' | 'moderation' | 'check';

export interface ChannelDef {
  /** Notifications sharing a tag replace one another instead of stacking. */
  tag: (key: string) => string;
  /* A deadline that auto-dismissed after five seconds while the user was away
     is the whole feature failing. A bell you missed is a block you already
     finished. */
  requireInteraction: boolean;
}

export const CHANNELS: Record<Channel, ChannelDef> = {
  /* Tags unchanged from the strings the two old call sites used, so an unread
     notification written by the previous build is REPLACED by the next one
     rather than joined by a second copy of itself. */
  race: { tag: () => 'tracker-alpha-race', requireInteraction: false },
  pomodoro: { tag: () => 'tracker-alpha-pomodoro', requireInteraction: false },
  /* A deadline the student set themselves. One at a time, so one tag. */
  sprint: { tag: () => 'tracker-alpha-sprint', requireInteraction: false },
  plan: { tag: () => 'tracker-alpha-plan', requireInteraction: false },
  /* One per study day: the evening check replaces the start nudge on the lock
     screen rather than joining it. Matches the sender's tag for `nudge:` rows. */
  nudge: { tag: key => `tracker-alpha-nudge:${key.split(':')[2]?.split('@')[0] ?? ''}`, requireInteraction: false },
  /* Must be answered, so it stays on the lock screen. Matches the sender. */
  check: { tag: () => 'tracker-alpha-check', requireInteraction: true },
  /* Per notice: two removals are two different things to be told. */
  moderation: { tag: key => `tracker-alpha-moderation:${key}`, requireInteraction: false },

  /* Per task, not per channel. Two deadlines are two different commitments;
     collapsing them under one tag would silently eat one of them, and the one
     eaten is invisible — there is no "you missed a notification" surface to
     find it in afterwards. The key is `taskId@instant`, so the tag is stable
     across a local fire and a push for the same task. */
  reminder: {
    tag: key => `tracker-alpha-reminder:${key.split('@')[0]}`,
    requireInteraction: true,
  },
};

/** Title and body. Same shape leaderboard/messages.ts already produces. */
export interface NotificationCopy {
  title: string;
  body: string;
}
