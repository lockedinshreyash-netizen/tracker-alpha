import React, { useEffect, useState } from 'react';
import { Card, Eyebrow, Switch, tokens } from '../ui/kit';
import { CAMPUSES, campusArt, campusById } from '../campus/catalog';
import { fetchCampusSeason, setCampusSeason } from '../campus/season';

/** Console → Theme: whether students can pick a dream campus. The database
 *  re-checks who is asking; this only draws the switch. */
const CampusSwitch = ({ dark }: { dark: boolean }) => {
  const t = tokens(dark);
  /* undefined: loading. null: campus.sql has not been run, or no answer. */
  const [on, setOn] = useState<boolean | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void fetchCampusSeason().then(v => { if (live) setOn(v); });
    return () => { live = false; };
  }, []);

  const flip = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const err = await setCampusSeason(next);
    setBusy(false);
    if (err) setError(err); else setOn(next);
  };

  return (
    <Card dark={dark} className="overflow-hidden">
      <div className="p-6 md:p-8 flex items-start justify-between gap-6">
        <div className="min-w-0">
          <Eyebrow dark={dark}>Dream Campus Collection ’27</Eyebrow>
          <p className={`mt-2 text-sm font-ui ${t.body}`} role="status">
            {on === undefined && 'Checking…'}
            {on === null && 'Couldn’t read the switch. If this is a first run, run supabase/campus.sql, then come back.'}
            {on === true && <><span className={`font-bold ${t.heading}`}>On.</span> Engineering students can pick from {CAMPUSES.length} campuses in Settings.</>}
            {on === false && <><span className={`font-bold ${t.heading}`}>Off.</span> Nobody can pick a campus.</>}
          </p>
          <p className={`mt-1 text-xs font-ui ${t.muted}`}>Turning it on greets each of them once, with your note, the next time they open Alpha. Turning it off keeps every campus already chosen.</p>
          {error && <p className="mt-2 text-xs font-ui text-[#E10600]" role="alert">{error}</p>}
        </div>
        <Switch dark={dark} label="Dream Campus Collection" on={on === true} disabled={busy || typeof on !== 'boolean'} onToggle={v => { void flip(v); }} />
      </div>
      <div className={`grid grid-cols-3 border-t ${dark ? 'border-white/[0.06] bg-[#0B0B0D]' : 'border-zinc-100 bg-[#F2F0EC]'} ${on === true ? '' : 'opacity-50'}`} aria-hidden="true">
        {['iit-bombay', 'iit-bhu', 'bits-goa'].map(id => campusById(id)).map(c => c && (
          <img key={c.id} src={campusArt(c, dark)} alt="" loading="lazy" className="w-full h-auto block" />
        ))}
      </div>
    </Card>
  );
};

export default CampusSwitch;
