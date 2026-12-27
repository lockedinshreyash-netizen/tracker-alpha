/* ── The shelf on every device ──
   Local first: the library in IndexedDB is the truth on each device and works
   with no connection. This sends the rows that changed and fetches the rows
   other devices changed (supabase/learn_sync.sql). Never a PDF: those go from
   device to device (books/transfer.ts).

   Send: rows marked unsent in the store, 100 at a time, each with the rev this
   device last saw. A row another device wrote in between comes back as a
   conflict, is merged here (merge.ts) and goes out again.

   Fetch: everything since a server timestamp, on opening, on coming back to
   the tab, and when Realtime rings. The ring carries no meaning of its own;
   there is one path in.

   It runs while the library is open, which is while the Learn tab is on
   screen, and sends what is left on the way out. Before learn_sync.sql is run
   the first call says so and sync stays off for the visit. */

import { supabase } from '../supabaseClient';
import { deleteFile, rekeyBook } from '../books/files';
import { mergeIncoming, rowKey, type RowKind } from './merge';
import type { LearnStore, Outgoing, Received } from './store';

export interface PushRow { kind: RowKind; id: string; data: string; base: number }
export interface PushResult { kind: RowKind; id: string; status: 'ok' | 'conflict' | 'refused'; rev?: number; data?: string }
export interface PullRow { kind: RowKind; id: string; data: string; rev: number; at: string }

/** The server, as this file needs it. The design board (DebugSync.tsx) passes one that lives in memory. */
export interface SyncApi {
  push: (rows: PushRow[], origin: string) => Promise<PushResult[]>;
  /** With `after`, the page following that row; without, from a minute before `since`. */
  pull: (since: string | null, after: PullRow | null) => Promise<PullRow[]>;
  /** Rings when another origin writes, and once whenever the line is (re)joined. */
  listen: (origin: string, ring: () => void) => () => void;
}

const BATCH = 100;
const PAGE = 500;
const PUSH_DELAY_MS = 1200;
const RING_DELAY_MS = 400;
const RETRY_MS = 15_000;
const RETURN_THROTTLE_MS = 5_000;

export const serverSync = (userId: string): SyncApi => ({
  push: async (rows, origin) => {
    const { data, error } = await supabase.rpc('learn_push', { p_rows: rows, p_origin: origin });
    if (error) throw error;
    return (data ?? []) as PushResult[];
  },
  pull: async (since, after) => {
    const { data, error } = await supabase.rpc('learn_pull', {
      p_since: after?.at ?? since, p_after_kind: after?.kind ?? null, p_after_id: after?.id ?? null,
    });
    if (error) throw error;
    return (data ?? []) as PullRow[];
  },
  listen: (origin, ring) => {
    const heard = (payload: { new: unknown }) => {
      if ((payload.new as { origin?: string } | null)?.origin !== origin) ring();
    };
    const on = { schema: 'public', table: 'learn_rows', filter: `user_id=eq.${userId}` } as const;
    // The origin is in the name: two tabs of one browser are two listeners.
    const channel = supabase
      .channel(`learn_${userId}_${origin}`)
      .on('postgres_changes', { ...on, event: 'INSERT' }, heard)
      .on('postgres_changes', { ...on, event: 'UPDATE' }, heard)
      .subscribe(state => { if (state === 'SUBSCRIBED') ring(); });
    return () => { void supabase.removeChannel(channel); };
  },
});

const isOffline = (): boolean => navigator.onLine === false;

const newOrigin = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

/** The function is not there (learn_sync.sql not run), or this account may not use it. Asking again will not help. */
const isClosed = (e: unknown): boolean => {
  const code = (e as { code?: string } | null)?.code;
  return code === 'PGRST202' || code === '42883' || code === '42501' || code === '28000';
};

export class LearnSync {
  private readonly store: LearnStore;
  private readonly api: SyncApi;
  /* One per open library, not per device: a second tab in this browser has its
     own copy in memory and must hear about this one's changes. */
  private readonly origin = newOrigin();
  private cursor: string | null = null;
  private refused = new Set<string>();
  private stopped = false;
  private off = false;
  private running: Promise<void> | null = null;
  private wantPull = false;
  private wantPush = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private timerAt = 0;
  private lastPull = 0;
  private disposers: (() => void)[] = [];

  constructor(store: LearnStore, api: SyncApi) {
    this.store = store;
    this.api = api;
  }

  start(): void {
    this.store.onDirty = () => this.want('push', PUSH_DELAY_MS);
    void (async () => {
      this.cursor = (await this.store.readCursor().catch(() => undefined)) ?? null;
      if (this.stopped) return;
      await this.moveDrawings(this.store.getLibrary().books);
      if (this.stopped) return;
      this.disposers.push(this.api.listen(this.origin, () => this.want('pull', RING_DELAY_MS)));
      this.want('pull', 0);
    })();

    const online = () => this.want('pull', 0);
    const offline = () => { if (!this.off) this.store.setSyncState('offline'); };
    const visible = () => {
      if (document.visibilityState === 'hidden') this.want('push', 0);
      else if (Date.now() - this.lastPull > RETURN_THROTTLE_MS) this.want('pull', 0);
    };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    this.disposers.push(
      () => window.removeEventListener('online', online),
      () => window.removeEventListener('offline', offline),
      () => document.removeEventListener('visibilitychange', visible),
    );
  }

  /** Sends what is left, then lets go. The store is closed after this resolves. */
  async stop(): Promise<void> {
    this.stopped = true;
    this.store.onDirty = null;
    if (this.timer) clearTimeout(this.timer);
    this.disposers.forEach(d => d());
    await this.running?.catch(() => undefined);
    if (!this.off && !isOffline()) await this.push().catch(() => undefined);
  }

  /* One run at a time, a fetch before a send: sending on top of news not yet
     read only earns conflicts. */
  private want(what: 'pull' | 'push', ms: number): void {
    if (this.stopped || this.off) return;
    if (what === 'pull') this.wantPull = true; else this.wantPush = true;
    if (this.running) return;
    const at = Date.now() + ms;
    // An earlier appointment stands. Typing does not push it back for ever.
    if (this.timer && this.timerAt <= at) return;
    if (this.timer) clearTimeout(this.timer);
    this.timerAt = at;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.running = this.run().finally(() => {
        this.running = null;
        if (this.wantPull || this.wantPush) this.want(this.wantPull ? 'pull' : 'push', RING_DELAY_MS);
      });
    }, ms);
  }

  private async run(): Promise<void> {
    if (isOffline()) {
      // `online` brings it back.
      this.wantPull = this.wantPush = false;
      this.store.setSyncState('offline');
      return;
    }
    const pull = this.wantPull;
    this.wantPull = this.wantPush = false;
    try {
      if (this.store.getStatus().sync !== 'synced') this.store.setSyncState('syncing');
      if (pull) await this.pull();
      await this.push();
      this.store.setSyncState('synced');
    } catch (e) {
      if (isClosed(e)) {
        this.off = true;
        this.store.setSyncState('off');
        return;
      }
      this.store.setSyncState(isOffline() ? 'offline' : 'error');
      setTimeout(() => this.want('pull', 0), RETRY_MS);
    }
  }

  private async pull(): Promise<void> {
    this.lastPull = Date.now();
    let after: PullRow | null = null;
    let newest = this.cursor;
    for (;;) {
      const page: PullRow[] = await this.api.pull(this.cursor, after);
      const fresh = page.filter(r => r.rev !== this.store.knownRev(r.kind, r.id));
      const rows = (await Promise.all(fresh.map(r => this.store.openRemote(r.kind, r.id, r.data, r.rev)))).filter((r): r is Received => !!r);
      if (this.stopped) return;
      await this.receive(rows);
      after = page[page.length - 1] ?? null;
      if (after) newest = after.at;
      if (page.length < PAGE) break;
    }
    // Only once every page is in: half a fetch must be fetched again.
    if (newest && newest !== this.cursor) {
      this.cursor = newest;
      await this.store.writeCursor(newest);
    }
  }

  private async push(): Promise<void> {
    // Bounded: a conflict that never settles must not spin.
    for (let round = 0; round < 1000; round++) {
      const out = await this.store.outgoing(BATCH, this.refused);
      if (!out.length) return;
      const results = await this.api.push(out.map(({ kind, id, data, base }) => ({ kind, id, data, base })), this.origin);
      const byKey = new Map<string, Outgoing>(out.map(o => [rowKey(o.kind, o.id), o]));
      const ok: { out: Outgoing; rev: number }[] = [];
      const theirs: Received[] = [];
      const answered = new Set<string>();
      for (const r of results) {
        const k = rowKey(r.kind, r.id);
        const mine = byKey.get(k);
        if (!mine) continue;
        answered.add(k);
        if (r.status === 'ok' && r.rev) ok.push({ out: mine, rev: r.rev });
        else {
          const row = r.status === 'conflict' && r.data && r.rev ? await this.store.openRemote(r.kind, r.id, r.data, r.rev) : null;
          // Refused, or a row that will not open: left alone for this visit rather than written over.
          if (row) theirs.push(row); else this.refused.add(k);
        }
      }
      for (const k of byKey.keys()) if (!answered.has(k)) this.refused.add(k);
      if (ok.length) await this.store.sent(ok);
      // Leaving: the conflicts stay unsent and are settled on the next visit.
      if (this.stopped && theirs.length) return;
      await this.receive(theirs);
    }
  }

  private async receive(rows: Received[]): Promise<void> {
    if (!rows.length) return;
    const now = Date.now();
    // Drawings move before the shelf changes, so the book that is kept opens with them.
    await this.moveDrawings(mergeIncoming(this.store.getLibrary(), rows, now).books);
    if (this.stopped) return;
    const before = this.store.getLibrary().books;
    this.store.receive(rows, now);
    const after = this.store.getLibrary().books;

    // Removed on another device: its file goes from here too.
    const kept = new Set(Object.values(after).filter(b => !b.deletedAt).map(b => b.fingerprint));
    for (const b of Object.values(after)) {
      if (b.deletedAt && before[b.id] && !before[b.id].deletedAt && !kept.has(b.fingerprint)) {
        void deleteFile(this.store.owner, b.fingerprint).catch(() => undefined);
      }
    }
  }

  private moved = new Set<string>();

  /** A book merged into another copy of itself: its page drawings and board on this device follow. */
  private async moveDrawings(books: Record<string, { id: string; mergedInto?: string }>): Promise<void> {
    for (const b of Object.values(books)) {
      if (!b.mergedInto || this.moved.has(b.id)) continue;
      this.moved.add(b.id);
      await rekeyBook(this.store.owner, b.id, b.mergedInto).catch(() => { this.moved.delete(b.id); });
    }
  }
}
