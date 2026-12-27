-- ═══════════════════════════════════════════════════════════════════════════
-- Alpha Learn — one shelf on all of a student's devices
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Two things, both between one student's own devices:
--
--   learn_rows   the shelf itself: lectures, collections, bookmarks, notes,
--                watch progress, and books' records, highlights and reading
--                positions. One small row per record. NEVER a PDF.
--   realtime     a private broadcast channel, `learn-files:<uid>`, on which
--                two devices introduce themselves so a PDF can go straight
--                from one to the other (books/transfer.ts, WebRTC). The file
--                does not pass through here and nothing about it is stored.
--
-- Every row's `data` is sealed on the device with the account's Learn key
-- (learn/crypto.ts), so the server cannot merge rows and does not try. The key
-- is in `learn_keys`, though, so this is NOT end-to-end encryption: whoever
-- can read both tables with database access could open a shelf. The privacy
-- policy says so. No function or policy here gives an administrator a way in.
--
-- How two devices agree: each row has a `rev`. A device sends a row with the
-- rev it last saw; if another device wrote in between, nothing is overwritten:
-- the newer row comes back, the device merges (learn/merge.ts) and sends again.
--
-- Run after learn.sql, any time; re-runnable. Then deploy. Until it is run the
-- Learn tab works as before, on one device.

create table if not exists public.learn_rows (
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind in ('lectures', 'collections', 'marks', 'progress', 'books', 'bookMarks', 'bookProgress')),
  id         text not null check (id ~ '^[A-Za-z0-9_-]{6,40}$'),
  -- base64 of a 12-byte IV followed by the AES-GCM ciphertext.
  data       text not null check (length(data) between 24 and 65536),
  rev        integer not null default 1,
  -- The writer, so a device's own change does not ring its own doorbell.
  origin     text not null check (origin ~ '^[a-z0-9]{8,32}$'),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, id)
);

create index if not exists learn_rows_pull on public.learn_rows (user_id, updated_at, kind, id);

alter table public.learn_rows enable row level security;

-- Reading your own rows is what lets Realtime ring for them. There is no write
-- policy and no write privilege: rows change only through learn_push.
drop policy if exists "learn rows: read own" on public.learn_rows;
create policy "learn rows: read own" on public.learn_rows
  for select to authenticated using (auth.uid() = user_id);

revoke all on public.learn_rows from public, anon, authenticated;
grant select on public.learn_rows to authenticated;

-- Signed in, and a member where access.sql is installed (nested, not `and`:
-- see learn_key in learn.sql).
create or replace function public.learn_sync_uid()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if to_regprocedure('public.has_access()') is not null then
    if not public.has_access() then raise exception 'not a member' using errcode = '42501'; end if;
  end if;
  return uid;
end;
$$;
revoke all on function public.learn_sync_uid() from public, anon, authenticated;

-- ── Sending ────────────────────────────────────────────────────────────────
-- p_rows: [{ kind, id, data, base }], at most 200. `base` is the rev the
-- device last saw, 0 for a row it believes is new. Returns one entry each:
--   ok        stored, with its new rev
--   conflict  another device wrote first: its rev and data, nothing changed
--   refused   malformed, too large, or the shelf is full. One bad row never
--             fails the others.

create or replace function public.learn_push(p_rows jsonb, p_origin text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.learn_sync_uid();
  max_rows constant integer := 60000;
  have integer;
  r record;
  cur public.learn_rows;
  new_rev integer;
  results jsonb := '[]'::jsonb;
begin
  if p_origin is null or p_origin !~ '^[a-z0-9]{8,32}$' then
    raise exception 'malformed origin' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'malformed rows' using errcode = '22023';
  end if;
  select count(*) into have from public.learn_rows l where l.user_id = uid;

  -- A fixed order, so two devices sending the same rows cannot deadlock.
  for r in
    select x ->> 'kind' as kind, x ->> 'id' as id, x ->> 'data' as data, x ->> 'base' as base
      from jsonb_array_elements(p_rows) x
     order by 1, 2
  loop
    if r.kind is null or r.id is null or r.data is null
       or r.kind not in ('lectures', 'collections', 'marks', 'progress', 'books', 'bookMarks', 'bookProgress')
       or r.id !~ '^[A-Za-z0-9_-]{6,40}$'
       or length(r.data) not between 24 and 65536
       or r.data !~ '^[A-Za-z0-9+/]+={0,2}$'
       or coalesce(r.base, '0') !~ '^[0-9]{1,9}$'
    then
      results := results || jsonb_build_object('kind', r.kind, 'id', r.id, 'status', 'refused');
      continue;
    end if;

    select * into cur from public.learn_rows l
     where l.user_id = uid and l.kind = r.kind and l.id = r.id for update;

    if not found then
      if have >= max_rows then
        results := results || jsonb_build_object('kind', r.kind, 'id', r.id, 'status', 'refused');
        continue;
      end if;
      insert into public.learn_rows (user_id, kind, id, data, origin)
        values (uid, r.kind, r.id, r.data, p_origin)
        on conflict (user_id, kind, id) do nothing;
      if found then
        have := have + 1;
        results := results || jsonb_build_object('kind', r.kind, 'id', r.id, 'status', 'ok', 'rev', 1);
        continue;
      end if;
      -- Another device inserted it a moment ago.
      select * into cur from public.learn_rows l
       where l.user_id = uid and l.kind = r.kind and l.id = r.id for update;
    end if;

    if cur.rev = coalesce(r.base, '0')::integer then
      update public.learn_rows l
         set data = r.data, rev = l.rev + 1, origin = p_origin, updated_at = clock_timestamp()
       where l.user_id = uid and l.kind = r.kind and l.id = r.id
       returning l.rev into new_rev;
      results := results || jsonb_build_object('kind', r.kind, 'id', r.id, 'status', 'ok', 'rev', new_rev);
    else
      results := results || jsonb_build_object('kind', r.kind, 'id', r.id, 'status', 'conflict', 'rev', cur.rev, 'data', cur.data);
    end if;
  end loop;
  return results;
end;
$$;
revoke all on function public.learn_push(jsonb, text) from public, anon;
grant execute on function public.learn_push(jsonb, text) to authenticated;

-- ── Fetching ───────────────────────────────────────────────────────────────
-- Everything changed since `p_since`, oldest first, 500 at a time. The first
-- page starts 60 seconds early: a clock_timestamp() is not a commit order, and
-- reading a row twice changes nothing. Later pages continue after the last row
-- of the one before (at, kind, id). Never by offset: a row changed mid-way
-- moves to the end, and an offset would then skip its neighbour.

create or replace function public.learn_pull(
  p_since timestamptz default null, p_after_kind text default null, p_after_id text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid := public.learn_sync_uid();
  page jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('kind', q.kind, 'id', q.id, 'data', q.data, 'rev', q.rev, 'at', q.updated_at)
                            order by q.updated_at, q.kind, q.id), '[]'::jsonb)
    into page
    from (
      select l.kind, l.id, l.data, l.rev, l.updated_at
        from public.learn_rows l
       where l.user_id = uid
         and case
               when p_since is null then true
               when p_after_kind is null or p_after_id is null then l.updated_at > p_since - interval '60 seconds'
               else (l.updated_at, l.kind, l.id) > (p_since, p_after_kind, p_after_id)
             end
       order by l.updated_at, l.kind, l.id
       limit 500
    ) q;
  return page;
end;
$$;
revoke all on function public.learn_pull(timestamptz, text, text) from public, anon;
grant execute on function public.learn_pull(timestamptz, text, text) to authenticated;

-- ── The doorbell ───────────────────────────────────────────────────────────
-- Postgres Changes applies the SELECT policy per subscriber.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') and not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'learn_rows'
  ) then
    alter publication supabase_realtime add table public.learn_rows;
  end if;
end;
$$;

-- ── Introducing two devices ────────────────────────────────────────────────
-- A PRIVATE broadcast channel: Realtime checks these policies when a client
-- joins, so only the account in the topic's name can hear or speak on it.
-- A public channel would let anyone who guessed the name ask for files.

do $$
begin
  if to_regclass('realtime.messages') is null then return; end if;
  execute 'drop policy if exists "learn files: hear own" on realtime.messages';
  execute $p$create policy "learn files: hear own" on realtime.messages
    for select to authenticated
    using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'learn-files:' || (select auth.uid())::text)$p$;
  execute 'drop policy if exists "learn files: speak own" on realtime.messages';
  execute $p$create policy "learn files: speak own" on realtime.messages
    for insert to authenticated
    with check (realtime.messages.extension = 'broadcast' and (select realtime.topic()) = 'learn-files:' || (select auth.uid())::text)$p$;
end;
$$;
