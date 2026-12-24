-- ── Dream Campus Collection: the switch ─────────────────────────────────────
--
-- Whether students can pick a dream campus right now. An administrator flips
-- it in Console → Theme. It is one more column on `app_settings`, the single
-- row the festive theme lives in, and keeps that table's rules:
--   * read  — everybody (festive.sql's SELECT policy covers every column).
--   * write — nobody directly; only `admin_set_dream_campus`, which checks
--             `is_admin()` first.
-- Off stops new picks. It never touches a campus a student already chose:
-- that lives in their own `user_profiles` row.
--
-- Run after festive.sql. Re-runs cleanly and never moves the switch.

alter table public.app_settings
  add column if not exists dream_campus boolean not null default false;

create or replace function public.admin_set_dream_campus(p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'on or off' using errcode = '22023';
  end if;

  insert into public.app_settings (id, dream_campus, updated_at)
  values (1, p_on, now())
  on conflict (id) do update
    set dream_campus = excluded.dream_campus,
        updated_at   = excluded.updated_at;

  return p_on;
end;
$$;

revoke all on function public.admin_set_dream_campus(boolean) from public, anon;
grant execute on function public.admin_set_dream_campus(boolean) to authenticated;
