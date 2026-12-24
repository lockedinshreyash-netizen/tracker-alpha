import React, { useState } from 'react';
import { CAMPUSES, campusArt } from './catalog';

/** DEV only (`?campus=debug`): every campus drawing as a plate, both themes,
 *  with a link that puts it behind the real app. */
const DebugCampus = () => {
  const [dark, setDark] = useState(new URLSearchParams(window.location.search).get('mode') !== 'light');
  return (
    <div className="min-h-screen font-ui px-5 md:px-10 py-8" style={{ background: dark ? '#0B0B0D' : '#F2F0EC', color: dark ? '#fff' : '#17150F' }}>
      <div className="flex items-center justify-between mb-8">
        <h1 className="font-display text-[30px] leading-none">Dream Campus Collection ’27</h1>
        <button onClick={() => setDark(d => !d)} className="h-9 px-4 rounded-full border border-zinc-500/40 text-[13px] font-bold">{dark ? 'Light' : 'Dark'}</button>
      </div>
      {CAMPUSES.map(c => (
        <figure key={c.id} className="mb-14 max-w-[1500px] mx-auto">
          <img src={campusArt(c, dark)} alt={`${c.name}, ${c.landmark}`} className="w-full h-auto" />
          <figcaption className="flex items-baseline justify-between gap-4 mt-3">
            <span>
              <b className="text-[18px]">{c.name}</b>
              <span className="text-[13px] text-zinc-500 ml-3">{c.landmark} · {c.city}, {c.state}</span>
            </span>
            <a href={`/?access=open&campus=${c.id}`} className="text-[13px] font-bold underline">Behind the app</a>
          </figcaption>
        </figure>
      ))}
    </div>
  );
};

export default DebugCampus;
