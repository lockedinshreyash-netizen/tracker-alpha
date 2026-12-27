-- ── The Alpha assistant: who may use it, and how much ──
-- Run once in the Supabase dashboard: SQL Editor → New query → Run.
-- Re-runnable. Run after access.sql, cbt.sql and pyq.sql.
--
-- The chat itself is an Edge Function (supabase/functions/assistant), which
-- holds the model's key. This file decides who may call it and counts the
-- calls. NO MESSAGE IS EVER STORED HERE: only a count per person per day.
--
-- It is a private test. Only accounts holding the `assistant` feature get in,
-- and the grant is made by hand (§3), as for `cbt`. Deleting the grant shuts
-- it at once.


-- ═══════════════════════════════════════════════════════════════════════════
-- 1. The feature name, the limits, the counts
-- ═══════════════════════════════════════════════════════════════════════════

-- The same list as pyq.sql. Keep the two the same, or re-running one refuses the other's grants.
alter table public.user_features drop constraint if exists user_features_known;
alter table public.user_features add constraint user_features_known check (feature in ('cbt', 'pyq', 'assistant'));

create table if not exists public.assistant_settings (
  id            boolean primary key default true check (id),
  per_user      integer not null default 60 check (per_user between 0 and 10000),
  -- Groq's free tier allows 100 requests a day for the whole app.
  daily_ceiling integer not null default 95 check (daily_ceiling between 0 and 10000000)
);
insert into public.assistant_settings (id) values (true) on conflict (id) do nothing;
alter table public.assistant_settings enable row level security;
revoke all on public.assistant_settings from public, anon, authenticated;

create table if not exists public.assistant_usage (
  user_id    uuid    not null references auth.users (id) on delete cascade,
  day        date    not null,
  messages   integer not null default 0 check (messages >= 0),
  tokens_in  bigint  not null default 0 check (tokens_in >= 0),
  tokens_out bigint  not null default 0 check (tokens_out >= 0),
  primary key (user_id, day)
);
create index if not exists assistant_usage_day on public.assistant_usage (day);
alter table public.assistant_usage enable row level security;
revoke all on public.assistant_usage from public, anon, authenticated;


-- ═══════════════════════════════════════════════════════════════════════════
-- 2. Taking a message, and recording what it cost
-- ═══════════════════════════════════════════════════════════════════════════

/* Takes one message from today's allowance (04:00 IST to 04:00 IST), or says
   why not:
     {"ok": true,  "remaining": 59}
     {"ok": false, "reason": "limit" | "full", "remaining": 0}
   "full" is the whole app's ceiling. One lock for everybody, so two people
   cannot both take the last one; it is held for a few milliseconds. */
create or replace function public.assistant_take()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
  d date := ((now() at time zone 'Asia/Kolkata') - interval '4 hours')::date;
  s public.assistant_settings;
  mine integer;
  everyone integer;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if not public.has_access() or not public.has_feature('assistant') then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('assistant_take'));
  select * into s from public.assistant_settings where id;
  select coalesce(sum(messages), 0), coalesce(sum(messages) filter (where user_id = uid), 0)
    into everyone, mine from public.assistant_usage where day = d;

  if mine >= s.per_user then
    return jsonb_build_object('ok', false, 'reason', 'limit', 'remaining', 0);
  end if;
  if everyone >= s.daily_ceiling then
    return jsonb_build_object('ok', false, 'reason', 'full', 'remaining', 0);
  end if;

  insert into public.assistant_usage (user_id, day, messages) values (uid, d, 1)
    on conflict (user_id, day) do update set messages = assistant_usage.messages + 1;
  return jsonb_build_object('ok', true, 'remaining', least(s.per_user - mine, s.daily_ceiling - everyone) - 1);
end;
$$;

revoke all on function public.assistant_take() from public, anon;
grant execute on function public.assistant_take() to authenticated;

/* What a message cost, written by the Edge Function only. */
create or replace function public.assistant_spent(p_user uuid, p_in integer, p_out integer)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  update public.assistant_usage
     set tokens_in = tokens_in + greatest(0, coalesce(p_in, 0)),
         tokens_out = tokens_out + greatest(0, coalesce(p_out, 0))
   where user_id = p_user
     and day = ((now() at time zone 'Asia/Kolkata') - interval '4 hours')::date;
$$;

revoke all on function public.assistant_spent(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.assistant_spent(uuid, integer, integer) to service_role;


-- ═══════════════════════════════════════════════════════════════════════════
-- 3. Turning it on, for one account
--
--   insert into public.user_features (user_id, feature)
--   select id, 'assistant' from auth.users where lower(email) = lower('you@example.com')
--   on conflict do nothing;
--
-- And off again:
--
--   delete from public.user_features where feature = 'assistant';
--
-- What it has cost so far:
--
--   select day, sum(messages) messages, sum(tokens_in) t_in, sum(tokens_out) t_out
--   from public.assistant_usage group by day order by day desc;
-- ═══════════════════════════════════════════════════════════════════════════
