/* ── A PDF, straight from one device to the other ──
   The record of a book syncs (learn/sync.ts); its file does not. When a book's
   file is missing here, this asks the student's other devices for it and
   receives it over WebRTC: browser to browser, encrypted in transit, stored on
   no server. Both devices need Alpha open, on any tab, until it has crossed.
   Once per book per device; after that the copy here is the device's own.

   Finding each other: a private Realtime channel per account
   (`learn-files:<uid>`, supabase/learn_sync.sql) carries a few small messages.
     want    who has this file?              (repeated until someone answers)
     have    I do
     pick    you, then; I already have this many bytes
     offer / answer   the two halves of a WebRTC handshake
   Handshakes wait for ICE to finish gathering and go as one message, so there
   is no stream of candidates to lose or reorder.

   The bytes: 64 KB pieces on one ordered data channel, the sender pausing
   while its buffer is full. The receiver keeps what arrived if the line drops
   and asks for the rest. Nothing is saved until the whole file's SHA-256 is
   the book's own fingerprint, so a wrong or damaged file cannot get in.

   No relay (TURN) is configured. Where neither network lets the other in, the
   connection never opens and the screen says to use the same Wi-Fi or add the
   PDF by hand. A relay is one more entry in ICE_SERVERS.

   This file loads with the app's Learn switch on (App.tsx), so it must stay
   small: no React, no pdf.js, no store. */

import { supabase } from '../supabaseClient';
import { StorageFullError, fingerprintOf, forgetThumbUrl, getFile, hasFile, saveFile, saveThumb } from './files';

const ICE_SERVERS: RTCIceServer[] = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

const ASK_EVERY_MS = 4_000;
const GATHER_MS = 3_000;
const CONNECT_MS = 20_000;
const STALL_MS = 15_000;
const GIVE_UP_MS = 15 * 60_000;
const PIECE = 64 * 1024;
const READ = 1024 * 1024;
const BUFFER_HIGH = 4 * 1024 * 1024;
const BUFFER_LOW = 1024 * 1024;
const FOLD = 8 * 1024 * 1024;
const MAX_FILE = 300 * 1024 * 1024;
const MAX_SENDS = 3;
const TRIES = 3;

const HASH_RE = /^[0-9a-f]{64}$/;

type Msg =
  | { t: 'want'; req: string; from: string; fp: string }
  | { t: 'have'; req: string; from: string; to: string }
  | { t: 'pick'; req: string; from: string; to: string; fp: string; offset: number }
  | { t: 'offer' | 'answer'; req: string; from: string; to: string; sdp: string }
  | { t: 'stop'; req: string; from: string; to: string };

/** The line two devices use to find each other. In memory on the design board. */
export interface Signal {
  open: (heard: (m: unknown) => void) => void;
  /** False while the line is down: asking again later is the retry. */
  send: (m: Msg) => boolean;
  close: () => void;
}

export type TransferPhase = 'looking' | 'connecting' | 'receiving' | 'checking' | 'done' | 'failed';
export type TransferFailure = 'nobody' | 'blocked' | 'damaged' | 'full' | 'unsupported' | 'error';
export interface TransferState { phase: TransferPhase; got: number; total: number; why?: TransferFailure }

interface Job {
  fp: string;
  req: string;
  state: TransferState;
  parts: Blob[];
  loose: ArrayBuffer[];
  looseBytes: number;
  got: number;
  holder: string | null;
  tries: number;
  since: number;
  pc: RTCPeerConnection | null;
  ask: ReturnType<typeof setInterval> | null;
  watch: ReturnType<typeof setTimeout> | null;
  lock: { release: () => Promise<void> } | null;
}

const rid = (): string => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => (b % 36).toString(36)).join('');

const serverSignal = (userId: string): Signal => {
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let joined = false;
  return {
    open: heard => {
      channel = supabase
        .channel(`learn-files:${userId}`, { config: { private: true, broadcast: { self: false, ack: false } } })
        .on('broadcast', { event: 'm' }, ({ payload }) => heard(payload));
      // A private channel is judged by the account's token, so the socket must hold it first.
      void supabase.realtime.setAuth().catch(() => undefined).then(() => {
        channel?.subscribe(state => { joined = state === 'SUBSCRIBED'; });
      });
    },
    send: m => {
      if (!channel || !joined) return false;
      void channel.send({ type: 'broadcast', event: 'm', payload: m });
      return true;
    },
    close: () => {
      joined = false;
      const c = channel;
      channel = null;
      if (c) void supabase.removeChannel(c);
    },
  };
};

/** Resolves once every way in has been listed, or after a few seconds with what there is. */
const gathered = (pc: RTCPeerConnection): Promise<string> => new Promise(resolve => {
  const finish = () => { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', check); resolve(pc.localDescription?.sdp ?? ''); };
  const check = () => { if (pc.iceGatheringState === 'complete') finish(); };
  const t = setTimeout(finish, GATHER_MS);
  pc.addEventListener('icegatheringstatechange', check);
  check();
});

export class FileHub {
  readonly owner: string;
  private readonly me = rid();
  private readonly signal: Signal;
  private jobs = new Map<string, Job>();
  private sends = new Map<string, RTCPeerConnection>();
  private listeners = new Set<() => void>();
  private closed = false;

  constructor(owner: string, signal: Signal) {
    this.owner = owner;
    this.signal = signal;
    signal.open(m => { void this.heard(m).catch(() => undefined); });
  }

  close(): void {
    this.closed = true;
    [...this.jobs.keys()].forEach(fp => this.cancel(fp));
    this.sends.forEach(pc => pc.close());
    this.sends.clear();
    this.signal.close();
  }

  subscribe = (fn: () => void): (() => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  stateOf = (fp: string): TransferState | null => this.jobs.get(fp)?.state ?? null;

  private set(job: Job, patch: Partial<TransferState>): void {
    job.state = { ...job.state, ...patch };
    this.listeners.forEach(fn => fn());
  }

  /* ── Receiving ── */

  /** Ask for a file. Asking again while it is on its way changes nothing. */
  request(fp: string): void {
    const cur = this.jobs.get(fp);
    if (this.closed || !HASH_RE.test(fp) || (cur && cur.state.phase !== 'failed' && cur.state.phase !== 'done')) return;
    const job: Job = {
      fp, req: rid(), state: { phase: 'looking', got: cur?.got ?? 0, total: cur?.state.total ?? 0 },
      // What crossed before a failure is still good; the check at the end judges the whole.
      parts: cur?.parts ?? [], loose: cur?.loose ?? [], looseBytes: cur?.looseBytes ?? 0, got: cur?.got ?? 0,
      holder: null, tries: 0, since: Date.now(), pc: null, ask: null, watch: null, lock: null,
    };
    this.jobs.set(fp, job);
    if (typeof RTCPeerConnection === 'undefined') { this.fail(job, 'unsupported'); return; }
    void this.keepAwake(job);
    this.look(job);
  }

  cancel(fp: string): void {
    const job = this.jobs.get(fp);
    if (!job) return;
    if (job.holder) this.signal.send({ t: 'stop', req: job.req, from: this.me, to: job.holder });
    this.rest(job);
    this.jobs.delete(fp);
    this.listeners.forEach(fn => fn());
  }

  private live = (job: Job): boolean => this.jobs.get(job.fp) === job;

  /* The screen going dark ends the transfer on a phone. */
  private async keepAwake(job: Job): Promise<void> {
    try {
      const lock = await (navigator as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen');
      if (!lock) return;
      if (this.live(job) && job.state.phase !== 'done' && job.state.phase !== 'failed') job.lock = lock;
      else void lock.release().catch(() => undefined);
    } catch { /* refused: the student keeps it awake */ }
  }

  private dropLine(job: Job): void {
    if (job.ask) clearInterval(job.ask);
    if (job.watch) clearTimeout(job.watch);
    job.ask = job.watch = null;
    const pc = job.pc;
    job.pc = null;
    pc?.close();
  }

  private rest(job: Job): void {
    this.dropLine(job);
    void job.lock?.release().catch(() => undefined);
    job.lock = null;
  }

  private fail(job: Job, why: TransferFailure): void {
    this.rest(job);
    if (why !== 'blocked' && why !== 'nobody') { job.parts = []; job.loose = []; job.looseBytes = 0; job.got = 0; }
    this.set(job, { phase: 'failed', why, got: job.got });
  }

  private look(job: Job): void {
    this.dropLine(job);
    job.holder = null;
    // A new name for each attempt: a late message from the last one is not mistaken for this one's.
    job.req = rid();
    this.set(job, { phase: 'looking' });
    const ask = () => {
      if (Date.now() - job.since > GIVE_UP_MS) { this.fail(job, 'nobody'); return; }
      this.signal.send({ t: 'want', req: job.req, from: this.me, fp: job.fp });
    };
    job.ask = setInterval(ask, ASK_EVERY_MS);
    ask();
  }

  private again(job: Job): void {
    if (!this.live(job)) return;
    job.tries++;
    if (job.tries >= TRIES) this.fail(job, 'blocked'); else this.look(job);
  }

  /* No progress for a while means the line is dead, whatever it says. */
  private watch(job: Job, ms: number): void {
    if (job.watch) clearTimeout(job.watch);
    job.watch = setTimeout(() => this.again(job), ms);
  }

  private async accept(job: Job, sdp: string): Promise<void> {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    job.pc = pc;
    const current = () => this.live(job) && job.pc === pc;
    pc.onconnectionstatechange = () => { if (current() && pc.connectionState === 'failed') this.again(job); };
    pc.ondatachannel = ({ channel }) => {
      channel.binaryType = 'arraybuffer';
      channel.onclose = () => { if (current() && job.state.phase === 'receiving') this.again(job); };
      channel.onmessage = ({ data }) => {
        if (!current()) return;
        if (typeof data === 'string') {
          const size = Number((JSON.parse(data) as { size?: number }).size);
          if (!Number.isInteger(size) || size <= 0 || size > MAX_FILE || job.got > size) { this.fail(job, 'damaged'); return; }
          this.set(job, { phase: 'receiving', total: size, got: job.got });
          this.watch(job, STALL_MS);
        } else if (data instanceof ArrayBuffer && job.state.phase === 'receiving') {
          this.take(job, data);
        }
      };
    };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    const answer = await gathered(pc);
    if (current() && job.holder) this.signal.send({ t: 'answer', req: job.req, from: this.me, to: job.holder, sdp: answer });
  }

  private take(job: Job, piece: ArrayBuffer): void {
    const before = Math.floor((job.got / job.state.total) * 100);
    job.loose.push(piece);
    job.looseBytes += piece.byteLength;
    job.got += piece.byteLength;
    // Folded into a Blob as it grows, which a browser can keep on disk: a phone need not hold 200 MB in memory.
    if (job.looseBytes >= FOLD || job.got >= job.state.total) {
      job.parts.push(new Blob(job.loose));
      job.loose = [];
      job.looseBytes = 0;
    }
    if (job.got > job.state.total) { this.fail(job, 'damaged'); return; }
    if (job.got === job.state.total) { void this.finish(job); return; }
    job.tries = 0;
    this.watch(job, STALL_MS);
    if (Math.floor((job.got / job.state.total) * 100) !== before) this.set(job, { got: job.got });
  }

  private async finish(job: Job): Promise<void> {
    this.dropLine(job);
    this.set(job, { phase: 'checking', got: job.got });
    try {
      const file = new Blob(job.parts, { type: 'application/pdf' });
      if ((await fingerprintOf(file)) !== job.fp) { if (this.live(job)) this.fail(job, 'damaged'); return; }
      if (!this.live(job)) return;
      await saveFile(this.owner, job.fp, file);
      await this.makeThumb(job.fp, file);
      if (!this.live(job)) return;
      job.parts = [];
      job.got = 0;
      this.rest(job);
      this.set(job, { phase: 'done', got: file.size });
    } catch (e) {
      if (this.live(job)) this.fail(job, e instanceof StorageFullError ? 'full' : 'error');
    }
  }

  /** Page 1 for the cover. The book opens without it. */
  private async makeThumb(fp: string, file: Blob): Promise<void> {
    try {
      const { openPdf, renderThumb } = await import('./pdf');
      const doc = await openPdf(await file.arrayBuffer());
      try {
        const thumb = await renderThumb(doc);
        if (thumb) await saveThumb(this.owner, fp, thumb);
      } finally {
        void doc.destroy();
      }
      forgetThumbUrl(this.owner, fp);
    } catch { /* the designed cover stands in */ }
  }

  /* ── Messages ── */

  private jobFor = (req: string): Job | undefined => [...this.jobs.values()].find(j => j.req === req);

  private async heard(raw: unknown): Promise<void> {
    const m = raw as Msg;
    if (this.closed || !m || typeof m !== 'object' || typeof m.req !== 'string' || typeof m.from !== 'string' || m.from === this.me) return;
    if (m.t !== 'want' && m.to !== this.me) return;

    if (m.t === 'want') {
      if (!HASH_RE.test(m.fp) || this.sends.size >= MAX_SENDS || typeof RTCPeerConnection === 'undefined') return;
      if (await hasFile(this.owner, m.fp)) this.signal.send({ t: 'have', req: m.req, from: this.me, to: m.from });
      return;
    }
    if (m.t === 'pick') { await this.send(m); return; }
    if (m.t === 'stop') { this.endSend(m.req); return; }
    if (m.t === 'answer') {
      const pc = this.sends.get(m.req);
      if (pc && pc.signalingState === 'have-local-offer') await pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
      return;
    }

    const job = this.jobFor(m.req);
    if (!job) return;
    if (m.t === 'have' && job.state.phase === 'looking' && !job.holder) {
      job.holder = m.from;
      if (job.ask) { clearInterval(job.ask); job.ask = null; }
      this.set(job, { phase: 'connecting' });
      this.watch(job, CONNECT_MS);
      this.signal.send({ t: 'pick', req: job.req, from: this.me, to: m.from, fp: job.fp, offset: job.got });
    } else if (m.t === 'offer' && job.holder === m.from && !job.pc) {
      await this.accept(job, m.sdp);
    }
  }

  /* ── Sending ── */

  private endSend(req: string): void {
    this.sends.get(req)?.close();
    this.sends.delete(req);
  }

  private async send(m: Extract<Msg, { t: 'pick' }>): Promise<void> {
    if (!HASH_RE.test(m.fp) || this.sends.has(m.req) || this.sends.size >= MAX_SENDS) return;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.sends.set(m.req, pc);
    const file = await getFile(this.owner, m.fp);
    if (!file || !Number.isInteger(m.offset) || m.offset < 0 || m.offset >= file.size) { this.endSend(m.req); return; }

    const giveUp = setTimeout(() => this.endSend(m.req), CONNECT_MS + GATHER_MS);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.endSend(m.req);
    };
    const channel = pc.createDataChannel('file');
    channel.bufferedAmountLowThreshold = BUFFER_LOW;
    // The receiver closes the line once it has everything, or changes its mind.
    channel.onclose = () => this.endSend(m.req);
    channel.onopen = () => {
      clearTimeout(giveUp);
      void this.pour(channel, file, m.offset).catch(() => this.endSend(m.req));
    };
    await pc.setLocalDescription(await pc.createOffer());
    const sdp = await gathered(pc);
    if (this.sends.get(m.req) === pc) this.signal.send({ t: 'offer', req: m.req, from: this.me, to: m.from, sdp });
  }

  private async pour(channel: RTCDataChannel, file: Blob, offset: number): Promise<void> {
    channel.send(JSON.stringify({ size: file.size }));
    for (let at = offset; at < file.size; at += READ) {
      const chunk = await file.slice(at, at + READ).arrayBuffer();
      for (let i = 0; i < chunk.byteLength; i += PIECE) {
        if (channel.readyState !== 'open') return;
        channel.send(chunk.slice(i, i + PIECE));
      }
      if (channel.bufferedAmount > BUFFER_HIGH) {
        await new Promise<void>(resolve => {
          const go = () => { channel.removeEventListener('bufferedamountlow', go); channel.removeEventListener('close', go); resolve(); };
          channel.addEventListener('bufferedamountlow', go);
          channel.addEventListener('close', go);
        });
      }
    }
  }
}

/* ── One per account in this tab ──
   Started by App while Learn is on, so a laptop sitting on Today still answers
   the phone. The Books shelf uses the same one. */

const hubs = new Map<string, FileHub>();
const hubListeners = new Set<() => void>();

export const startFileHub = (owner: string, signal: Signal = serverSignal(owner)): (() => void) => {
  hubs.get(owner)?.close();
  const hub = new FileHub(owner, signal);
  hubs.set(owner, hub);
  hubListeners.forEach(fn => fn());
  return () => {
    hub.close();
    if (hubs.get(owner) === hub) hubs.delete(owner);
    hubListeners.forEach(fn => fn());
  };
};

export const fileHub = (owner: string): FileHub | null => hubs.get(owner) ?? null;
export const onFileHub = (fn: () => void): (() => void) => { hubListeners.add(fn); return () => { hubListeners.delete(fn); }; };
