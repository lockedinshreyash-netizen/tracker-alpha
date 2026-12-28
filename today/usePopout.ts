import { useCallback, useRef, useState } from 'react';
import { POPOUT_CSS } from './popoutCss';

/* The pop-out window, showing the timer or the task list: Document Picture-in-Picture, a small real window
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

export type PopoutView = 'timer' | 'tasks';

const SIZE: Record<PopoutView, { width: number; height: number }> = {
  timer: { width: 320, height: 200 },
  tasks: { width: 320, height: 400 },
};

export interface Popout {
  supported: boolean;
  /** The open window, or null. */
  win: Window | null;
  /** What it is showing. One window for both, because the browser allows one. */
  view: PopoutView;
  /** Open on this view, switch to it if the other is up, close if it is up. */
  toggle: (view: PopoutView) => void;
}

export const usePopout = (): Popout => {
  const [win, setWin] = useState<Window | null>(null);
  const [view, setView] = useState<PopoutView>('timer');
  const viewRef = useRef<PopoutView>(view);
  const winRef = useRef<Window | null>(null);
  const opening = useRef(false);

  const toggle = useCallback((next: PopoutView) => {
    const api = pip();
    if (!api || opening.current) return;
    const w = winRef.current;
    if (w && !w.closed) {
      if (viewRef.current === next) { w.close(); return; }
      viewRef.current = next;
      setView(next);
      /* A list needs more room than a clock. Allowed only when the click was
         inside the window itself; otherwise the list scrolls. */
      if (next === 'tasks' && w.innerHeight < 300) {
        try { w.resizeBy(0, SIZE.tasks.height - w.innerHeight); } catch { /* it scrolls */ }
      }
      return;
    }
    opening.current = true;
    viewRef.current = next;
    setView(next);
    /* A first size: the browser may bring back the student's own instead. */
    api.requestWindow(SIZE[next]).then(w => {
      const doc = w.document;
      doc.title = 'Alpha';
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

  return { supported: !!pip(), win, view, toggle };
};
