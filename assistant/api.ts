/* ── The one call ──
   Through the `assistant` Edge Function, which holds the key. Every failure
   has a name, because each needs different words. */

import { supabase } from '../supabaseClient';
import type { Sent } from './chat';

export type Failure = 'limit' | 'full' | 'busy' | 'offline' | 'unreachable' | 'not-set-up' | 'not-allowed' | 'signed-out' | 'error';

/* Every field named on both sides: no strictNullChecks here, so TypeScript
   cannot narrow on `ok` (learn/discover/api.ts says the same). */
export type Answer =
  | { ok: true; reply: string; remaining: number | null; reason?: undefined }
  | { ok: false; reason: Failure; reply?: undefined; remaining?: undefined };

export type Ask = (facts: string, messages: Sent[]) => Promise<Answer>;

export const FAILURE_COPY: Record<Failure, { text: string; retry: boolean }> = {
  limit: { text: 'That was your last message today. More after 4 AM.', retry: false },
  full: { text: "Today's free messages are used up. Try again tomorrow.", retry: false },
  busy: { text: 'Too many messages at once. Wait a minute, then try again.', retry: true },
  offline: { text: "You're offline. Your message is saved here.", retry: true },
  unreachable: { text: "Couldn't reach Alpha's server. Try again.", retry: true },
  'not-set-up': { text: "The chat isn't set up yet. The steps are in supabase/functions/assistant/README.md.", retry: true },
  'not-allowed': { text: "This account can't use the chat yet.", retry: false },
  'signed-out': { text: 'Sign in again to use the chat.', retry: false },
  error: { text: "That didn't work. Try again.", retry: true },
};

const failureFor = async (error: unknown): Promise<Failure> => {
  const res = (error as { context?: Response })?.context;
  if (res && typeof res.status === 'number') {
    let code = '';
    try { code = (await res.clone().json())?.error ?? ''; } catch { /* not JSON */ }
    if (code === 'limit' || code === 'full' || code === 'busy') return code;
    if (res.status === 401) return 'signed-out';
    if (res.status === 403) return 'not-allowed';
    if (res.status === 404 || code === 'not_configured') return 'not-set-up';
    return 'error';
  }
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'unreachable';
};

export const askAlpha: Ask = async (facts, messages) => {
  const { data, error } = await supabase.functions.invoke('assistant', { body: { facts, messages } });
  if (error) return { ok: false, reason: await failureFor(error) };
  if (typeof data?.reply !== 'string' || !data.reply) return { ok: false, reason: 'error' };
  return { ok: true, reply: data.reply, remaining: typeof data.remaining === 'number' ? data.remaining : null };
};
