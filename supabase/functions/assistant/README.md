# assistant: setup

The Alpha assistant's chat, on Groq's free tier. A private test: only accounts
you grant can see it. Until these steps are done, nothing changes for anyone.

1. **Get a free key.** Sign up at https://console.groq.com (no card), then
   API Keys → Create API Key. Never paste it into the app or a chat.
2. **Turn off storage.** https://console.groq.com/settings/data-controls →
   turn on Zero Data Retention.
3. **Run the SQL.** Supabase → SQL Editor: run `supabase/assistant.sql`, then
   the grant in its §3 with your own email.
4. **Give the function the key and deploy it**, from the repo's root:

   ```bash
   supabase secrets set ASSISTANT_API_KEY=your-key-here
   ```
   ```bash
   supabase functions deploy assistant
   ```
5. **Deploy the site.** The red slime appears top right on every tab, for your account only.

## Test the model without deploying

```bash
GROQ_API_KEY=your-key-here npm run assistant:try
```

Runs 6 chats with made-up students (about 1 minute) and writes
`assistant/tests/chats.md`. Add `TRY=all` for all 26 (about 5 minutes, a
quarter of the day's free requests).

## Limits

- Groq, free: 10 requests a minute, 100 a day, 8,000 tokens a minute, 200,000 a
  day, for the whole Groq account. A first message measured about
  1,200 tokens (26 Dec 2026), more as a chat grows, so requests run out first.
- Alpha: 60 messages a person a day, 95 for everyone, in `assistant_settings`.

## Moving to another host

Any host with OpenAI's chat format works. Set `ASSISTANT_API_KEY`,
`ASSISTANT_BASE_URL` and `ASSISTANT_MODEL`, raise `daily_ceiling`, and change
the word "Groq" in `assistant/ChatPanel.tsx`. Do not pay for this Qwen on Groq:
$0.80 in and $4.00 out per million tokens, many times what other hosts charge
for Qwen4-35B-A3B.

## Before any student gets it

Update `site/legal.tsx` (what is sent, and to whom), add an opt-in screen, and
settle the under-18 question in `assistant/PLAN.md`.
