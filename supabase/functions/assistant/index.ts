/* ── assistant: the Alpha assistant's door to the model ──
   Holds the key, checks who is asking, counts the message, passes it on and
   returns the reply. It reads no student data: the facts are worked out on
   the student's device (assistant/facts.ts) and arrive with the message.
   Nothing said is stored or logged here.

   Request   { facts: string, messages: [{ role, content }, ...] }  last one is the student's
   Reply     { reply: string, remaining: number }
   Refusals  { error: limit | full | busy | not_allowed | not_configured | ... }

   Any host that speaks OpenAI's chat format works. Groq's free tier is the
   default; to move, set the three secrets and nothing else:
     ASSISTANT_API_KEY   required
     ASSISTANT_BASE_URL  default https://api.groq.com/openai/v1
     ASSISTANT_MODEL     default qwen/qwen3.8-27b

   Limits live in supabase/assistant.sql. Setup: README.md beside this file. */

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { withFacts } from './prompt.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const send = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const MAX_FACTS = 7000;
const MAX_MESSAGES = 8;
const MAX_CHARS = 800;

interface Message { role: 'user' | 'assistant'; content: string }

const readMessages = (raw: unknown): Message[] | null => {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_MESSAGES) return null;
  const out: Message[] = [];
  for (const m of raw) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string' || !m.content.trim()) return null;
    out.push({ role: m.role, content: m.content.slice(0, MAX_CHARS) });
  }
  return out[out.length - 1].role === 'user' ? out : null;
};

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return send({ error: 'method_not_allowed' }, 405);

  const key = Deno.env.get('ASSISTANT_API_KEY');
  if (!key) return send({ error: 'not_configured' }, 503);
  const base = (Deno.env.get('ASSISTANT_BASE_URL') ?? 'https://api.groq.com/openai/v1').replace(/\/+$/, '');
  const model = Deno.env.get('ASSISTANT_MODEL') ?? 'qwen/qwen3.8-27b';

  // ── Who is asking: the caller's own token, verified ──
  const user = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: auth, error: authError } = await user.auth.getUser();
  if (authError || !auth?.user) return send({ error: 'unauthorized' }, 401);

  // Read before a message is taken, so a bad request costs nothing.
  let body: { facts?: unknown; messages?: unknown };
  try { body = await req.json(); } catch { return send({ error: 'bad_request' }, 400); }
  const messages = readMessages(body?.messages);
  if (!messages || typeof body.facts !== 'string') return send({ error: 'bad_request' }, 400);

  const { data: took, error: takeError } = await user.rpc('assistant_take');
  if (takeError) {
    if (takeError.code === '42501') return send({ error: 'not_allowed' }, 403);
    if (takeError.code === 'PGRST202' || takeError.code === '42883') return send({ error: 'not_configured' }, 503);
    return send({ error: 'server' }, 500);
  }
  if (!took?.ok) return send({ error: took?.reason === 'full' ? 'full' : 'limit', remaining: 0 }, 429);

  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [{ role: 'system', content: withFacts(body.facts.slice(0, MAX_FACTS)) }, ...messages],
        max_tokens: 400,
        // Low: this is reading facts back, not inventing.
        temperature: 0.4,
        // Groq's switch for answering without thinking first, which would spend the free tokens.
        ...(base.includes('groq.com') ? { reasoning_effort: 'none' } : {}),
      }),
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return send({ error: 'model' }, 502);
  }

  if (!res.ok) {
    await res.body?.cancel();
    // The status only: a host's error text can quote the message back.
    console.error('assistant: model host answered', res.status);
    if (res.status === 429) {
      // A short wait is the per-minute limit; a long one means today's free tokens are gone.
      const wait = Number(res.headers.get('retry-after') ?? 0);
      return send({ error: wait > 300 ? 'full' : 'busy' }, 429);
    }
    return send({ error: res.status === 401 || res.status === 403 || res.status === 404 ? 'not_configured' : 'model' }, 502);
  }

  const data = await res.json().catch(() => null);
  const raw = data?.choices?.[0]?.message?.content;
  const reply = typeof raw === 'string' ? raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim() : '';

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  await admin.rpc('assistant_spent', {
    p_user: auth.user.id, p_in: data?.usage?.prompt_tokens ?? 0, p_out: data?.usage?.completion_tokens ?? 0,
  });

  return reply ? send({ reply, remaining: took.remaining }) : send({ error: 'model' }, 502);
});
