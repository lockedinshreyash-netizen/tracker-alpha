/* ── Is the collection open? ──
   An administrator's switch (Console → Theme), kept beside the festive theme
   in `app_settings` (supabase/campus.sql) and followed the same way
   (festive/useFestiveTheme.ts): Realtime while open, a re-read on return to
   the foreground, the last answer cached so nothing pops in on reload.

   Off means no new picks. A campus already chosen stays. Before campus.sql is
   run the read fails quietly and the collection is closed. */

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';
import { devSeason } from './catalog';

const CACHE_KEY = 'alpha_campus_open_v1';
const RECHECK_MS = 2 * 60 * 1000;
const EVENT = 'alpha:campus-season';

const readCache = (): boolean => {
  try { return localStorage.getItem(CACHE_KEY) === '1'; } catch { return false; }
};
const writeCache = (on: boolean) => {
  try { localStorage.setItem(CACHE_KEY, on ? '1' : '0'); } catch { /* private window */ }
};

/** null: couldn't be read (offline, or campus.sql has not been run). */
export const fetchCampusSeason = async (): Promise<boolean | null> => {
  const { data, error } = await supabase.from('app_settings').select('dream_campus').eq('id', 1).maybeSingle();
  return error || typeof data?.dream_campus !== 'boolean' ? null : data.dream_campus;
};

/** Admin only: the database refuses everyone else. Returns a message on failure. */
export const setCampusSeason = async (on: boolean): Promise<string | null> => {
  const { error } = await supabase.rpc('admin_set_dream_campus', { p_on: on });
  if (!error) {
    // This tab hears it at once, before Realtime echoes it.
    window.dispatchEvent(new CustomEvent(EVENT, { detail: on }));
    return null;
  }
  if (error.code === 'PGRST202') return 'The switch is not set up yet. Run supabase/campus.sql first.';
  if (error.code === '42501') return 'Only administrators can change this.';
  return 'Could not change it. Try again.';
};

export const useCampusSeason = (): boolean => {
  const forced = devSeason();
  const [open, setOpen] = useState(readCache);
  useEffect(() => {
    if (forced !== null) return;
    let live = true, last = 0;
    const apply = (on: boolean) => { if (live) { writeCache(on); setOpen(on); } };
    const check = () => {
      last = Date.now();
      void fetchCampusSeason().then(on => {
        if (on !== null) apply(on);
        // In development, before the SQL is run, the collection can be tried.
        else if (import.meta.env.DEV && live) setOpen(true);
      });
    };
    check();
    const channel = supabase
      .channel('app_settings_campus')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_settings' }, payload => {
        const on = (payload.new as { dream_campus?: unknown })?.dream_campus;
        if (typeof on === 'boolean') apply(on);
      })
      .subscribe();
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - last > RECHECK_MS) check(); };
    const onLocal = (e: Event) => apply(!!(e as CustomEvent).detail);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener(EVENT, onLocal);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener(EVENT, onLocal);
      void supabase.removeChannel(channel);
    };
  }, [forced]);
  return forced ?? open;
};

/* ── Greeting ──
   The founder's note belongs to opening the app, not to the middle of it. An
   answer that lands within a few seconds of arriving counts as opening; a
   switch flipped while someone is already working waits for their next visit
   (a load, or coming back to the tab). */
const ARRIVAL_MS = 15 * 1000;

export const useArrivedToOpen = (open: boolean): boolean => {
  const [greet, setGreet] = useState(false);
  const arrived = useRef(Date.now());
  useEffect(() => {
    if (!open) { setGreet(false); return; }
    if (Date.now() - arrived.current < ARRIVAL_MS) setGreet(true);
  }, [open]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      arrived.current = Date.now();
      if (open) setGreet(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [open]);
  return greet;
};
