/* ── The conversation ──
   Pure, plus this device's copy of it. Chats are kept in localStorage, per
   account, and nowhere else; sign-out wipes them (forget.ts). */

import { HELP_MESSAGE } from './check';
import { CHAT_PREFIX } from './forget';

export interface Turn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: number;
  /** Numbers in the reply that are in neither the facts nor the chat (check.ts). */
  stray?: number[];
  /** The fixed help message. Never sent to the model, nor is what led to it. */
  help?: boolean;
}

export const MAX_KEPT = 60;
export const MAX_CHARS = 800;
/** What the model sees of the past. Short, because every message pays for it again. */
const SENT_TURNS = 8;
const SENT_CHARS = 600;

export interface Sent { role: 'user' | 'assistant'; content: string }

/** The recent turns to send: help exchanges left out, always starting from the student. */
export const toSend = (turns: Turn[]): Sent[] => {
  const clean = turns.filter((t, i) => !t.help && !(t.role === 'user' && turns[i + 1]?.help));
  const recent = clean.slice(-SENT_TURNS);
  while (recent.length && recent[0].role !== 'user') recent.shift();
  return recent.map(t => ({ role: t.role, content: t.text.slice(0, t.role === 'user' ? MAX_CHARS : SENT_CHARS) }));
};

/** The model may ask for the help message instead of answering. */
export const readReply = (raw: string): { text: string; help: boolean } =>
  raw.includes('[[HELP]]') ? { text: HELP_MESSAGE, help: true } : { text: raw.replace(/\*\*|^#+\s*/gm, '').trim(), help: false };

export const loadChat = (owner: string): Turn[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(CHAT_PREFIX + owner) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter(t => t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && typeof t.id === 'string').slice(-MAX_KEPT)
      : [];
  } catch { return []; }
};

export const saveChat = (owner: string, turns: Turn[]): void => {
  try {
    if (turns.length) localStorage.setItem(CHAT_PREFIX + owner, JSON.stringify(turns.slice(-MAX_KEPT)));
    else localStorage.removeItem(CHAT_PREFIX + owner);
  } catch { /* a full disk loses the history, not the chat */ }
};
