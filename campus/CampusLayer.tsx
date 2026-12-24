import React, { useEffect, useState } from 'react';
import { campusArt, type Campus } from './catalog';
import './campus.css';

/** A campus drawing behind the whole app. If it cannot load, nothing is drawn
 *  and the cards stay solid: the app simply looks as it always does. */
const CampusLayer = ({ campus, dark, onState }: { campus: Campus; dark: boolean; onState?: (s: 'loading' | 'ready' | 'failed') => void }) => {
  const src = campusArt(campus, dark);
  const [ready, setReady] = useState<string | null>(null);
  const on = ready === src;
  useEffect(() => { onState?.('loading'); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('campus-dark', on && dark);
    root.classList.toggle('campus-light', on && !dark);
    return () => root.classList.remove('campus-dark', 'campus-light');
  }, [on, dark]);
  return (
    <div aria-hidden className={`campus-layer ${dark ? 'is-dark' : 'is-light'}`} style={{ ['--fx' as string]: campus.focusX }}>
      <img key={src} src={src} alt="" draggable={false} onLoad={() => { setReady(src); onState?.('ready'); }} onError={() => onState?.('failed')} style={on ? undefined : { visibility: 'hidden' }} />
    </div>
  );
};

export default CampusLayer;
