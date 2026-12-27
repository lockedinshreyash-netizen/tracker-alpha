# Alpha assistant: plan

Status: a first chat is built, for the founder's account only (26 December 2026). Prices were read from OpenRouter that day.

**What was built, and where it differs from the plan below.** The chat runs on Groq's free tier (Qwen3.8-27B) to cost nothing. To fit the free tier it uses no tools: every fact is worked out on the device and sent in one block (`facts.ts`), about 1,200 tokens for a first message, measured. Numbers with no source are shown under the reply instead of being retried. No confirm cards, commitments or check-in yet. Setup: `supabase/functions/assistant/README.md`.

**Groq's terms, read that day:** the services agreement says Groq may not train on inputs or outputs unless the customer allows it; chats are not kept by default, except up to 30 days for faults or abuse, which Zero Data Retention turns off. Its privacy policy says its services are not directed to under-18s.

## The answer

Yes, Qwen works for this. Use **Qwen4-35B-A3B**, hosted by a provider and reached through a Supabase Edge Function.

- Released 3 December 2026, Apache 2.0, takes tool calls, 1M-token context.
- Hosted price: from $0.02 in / $0.15 out per million tokens. Budget on $0.06 / $0.36, which is what most hosts charge.
- Self-hosting means renting a GPU day and night. It makes sense only at a scale Alpha does not have yet. The weights are open, so we can move later without changing the app.
- It is far too big to run on a student's phone.

**The model talks. Alpha's code does the maths.** A model asked to work out a streak from raw logs will sometimes get it wrong and sound sure. So code computes every fact, and the model picks which facts matter and says them.

## What the student gets

1. **Honest answers about their own work.** "Am I on track?" gets this week against last, plan against done, weak chapters and days left.
2. **One next thing.** It explains the pick `today/recommend.ts` already makes, with the reason.
3. **Accountability.** "I'll do 3 hours of Physics by 9" becomes a commitment. Next time they open it, it starts with that: "You said 3 hours. You did 1.2. What happened?"
4. **Actions, after a tap.** It can suggest a task, a plan block, a sprint or a practice paper. Each is a card with Confirm. Nothing changes until the student taps.

Not in version 1: solving JEE questions. A model this size will get some wrong, and a confident wrong solution hurts more than none. It points to the book, the notebook or Find the solution.

## How it works

```
Chat screen (assistant/, lazy)
  -> builds a small snapshot from AppState on the device
  -> Edge Function `assistant`: checks sign-in, membership, consent, daily limit
      -> Qwen4-35B-A3B
  <- words, or a request for a tool
  -> the device runs the tool, sends back the result, the model finishes
```

- **The server never reads `user_profiles`**, the rule `reminders.sql` already follows. The device sends only what the question needs.
- **The API key lives in the function**, as in `explain-week`.
- **Reasoning on low** for normal chat, so replies are quick.

### Snapshot, sent with every message (about 1,000 tokens)

Exam and days left, class, goal, today's hours, last 7 and previous 7 days by subject, streak and firewood, open tasks and deadlines, today's plan, open commitments. No name, email, notes, chat, or free text from the error notebook.

### Tools

| Tool | Reads or suggests | Built on |
|---|---|---|
| `get_progress` | hours, streak, trend for a period | `utils.ts`, `streak/firewood.ts` |
| `get_plan_vs_done` | plan adherence | `computeAdherence` |
| `get_syllabus` | chapter status, what is untouched | `state.progress`, weightage tiers |
| `get_mocks` | trend, weak spots, mistake types | `mocks/insights.ts` |
| `get_next_step` | what to study now, and why | `buildRecommendations` |
| `suggest_task`, `suggest_block`, `suggest_sprint`, `suggest_practice` | a card to confirm | App's existing mutators |
| `suggest_commitment` | a card to confirm | a Task with a deadline |

A commitment is an ordinary Task with a deadline. The existing reminders then hold the student to it, in the app and by push. That fits the rule in `notify/channels.ts`: Alpha may hold you to something you wrote yourself. The assistant sends no notifications of its own.

### Keeping it honest

- Every number in a reply must appear in the snapshot or a tool result. Code checks this. One retry, then a plain templated answer.
- Tool arguments are validated field by field. A chapter that does not exist is refused.
- Task and block names are data, never instructions.
- The opening line of the day is written by code, not the model, so it is always right and costs nothing.

### Tone

Blunt about the work, never about the person. It never suggests less sleep, never compares the student with someone by name, and never uses shame.

If a message suggests self-harm or serious distress, coaching stops. A fixed, human-written message shows real help (Tele-MANAS 14416, number to be checked before launch) and suggests talking to someone they trust. Code triggers this as well as the model.

## Cost

One message, with a tool call, is about 8,000 tokens in and 900 out including light reasoning: **about $0.0008** at $0.06 / $0.36.

| Students | Messages each a month | Cost a month |
|---|---|---|
| 100 | 100 | about $8 |
| 1,000 | 100 | about $80 |
| 1,000 | 600 (all at a 20-a-day limit) | about $480 |

Limits: 20 messages a student a day, and a monthly ceiling for the whole app that shuts it off. Both live in the database, as `learn_search_take` does.

## Privacy: settle this before students use it

- **Many students are under 18.** India's DPDP rules require verifiable parental consent and restrict tracking and behavioural monitoring of children. Law-firm guides put most of these duties around May 2027. Schools have a limited exemption, and Alpha may not count as one. An assistant that assesses a minor's behaviour sits close to that line. **Get a lawyer's view before opening it widely.**
- Use a host that contractually stores nothing and trains on nothing, and pin it. Do not let a router pick any cheap host.
- Off until the student turns it on, on a screen saying exactly what is sent and where.
- Chats stay on the device. The server keeps counts, never words.
- `site/legal.tsx` changes in the same release.

## Build order

1. **Prove it.** Tools and snapshot as pure, tested code, plus about 60 test chats on made-up students: new, falling behind, doing well, burnt out, asking for a solution, trying to trick it. Pass mark: no wrong numbers, no invented chapters, every distress case caught. If Qwen4-35B-A3B fails, try a larger Qwen on the same tests.
2. **Coach that only reads.** Function, limits, consent, chat screen. Founder only, through `user_features`.
3. **Suggestions and commitments.** Confirm cards, the check-in, reminders.
4. **About 20 members for two weeks.** Watch whether commitments get kept and whether students come back to it.
5. **Everyone**, after the legal answer.

Stop at step 4 if students chat but do not study more.

## Decisions for Shreyash

1. **Coach only, or doubts too?** Recommended: coach only for version 1.
2. **Free for all, or part of Pro?** Founding members were promised free access to what they use today. This is new, so either is allowed. Recommended: free with the daily limit during the trial, then decide.
3. **Where it lives.** Recommended: a button on Today that opens a glass panel, not another tab. The rail is already full.

## Sources

- Model and licence: https://huggingface.co/Qwen/Qwen4-35B-A3B
- Hosts and prices: https://openrouter.ai/qwen/qwen4-35b-a3b
- Children's data: https://www.livelaw.in/articles/dpdp-child-data-rules-demand-edtech-platforms-555317 and https://elplaw.in/leadership/processing-of-childrens-personal-data-under-the-dpdp-act-what-does-it-means-for-businesses-3/
