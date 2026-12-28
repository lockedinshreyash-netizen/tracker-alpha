import { useCallback, useRef, useState } from 'react';
import { POPOUT_CSS } from './popoutCss';

/* The pop-out timer's window: Document Picture-in-Picture, a small real window
   that stays above every other app, dragged and resized by the student.
   Desktop Chrome, Edge and Firefox 151+; Safari and phones have no such thing,
   so `supported` is false there and the button is never drawn.

   The browser's rules: it opens only on a click, one at a time, it cannot be
   placed by us, and it goes when this tab goes. */

interface DocumentPip {
  requestWindow: (o?: { width?: number; height?: number }) => Promise<Window>;
}
const pip = (): DocumentPip | undefined =>
  typeof window === 'undefined' ? undefined
    : (window as unknown as { documentPictureInPicture?: DocumentPip }).documentPictureInPicture;

export interface Popout {
  supported: boolean;
  /** The open window, or null. */
  win: Window | null;
  toggle: () => void;
}

export const usePopout = (): Popout => {
  const [win, setWin] = useState<Window | null>(null);
  const winRef = useRef<Window | null>(null);
  const opening = useRef(false);

  const toggle = useCallback(() => {
    const api = pip();
    if (!api || opening.current) return;
    if (winRef.current && !winRef.current.closed) { winRef.current.close(); return; }
    opening.current = true;
    /* First size only: after that the browser remembers the student's own. */
    api.requestWindow({ width: 320, height: 200 }).then(w => {
      const doc = w.document;
      doc.title = 'Alpha timer';
      doc.documentElement.lang = 'en-IN';
      const style = doc.createElement('style');
      style.textContent = POPOUT_CSS;
      doc.head.append(style);
      /* The app's own font sheets, already in this browser's cache. */
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts."]').forEach(l => {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = l.href;
        doc.head.append(link);
      });
      w.addEventListener('pagehide', () => {
        if (winRef.current !== w) return;
        winRef.current = null;
        setWin(null);
      }, { once: true });
      winRef.current = w;
      setWin(w);
    }).catch(() => { /* refused by the browser: the card is still there */ })
      .finally(() => { opening.current = false; });
  }, []);

  return { supported: !!pip(), win, toggle };
};
