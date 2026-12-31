/* ── The glass Notes lies on ──
   The glass is a SIBLING behind the words, never their parent: a parent with
   a backdrop filter would trap the page's fixed menus and leave the toolbar's
   own blur nothing to see.

   A tablet is a fixed slab and the page scrolls inside it, so its rim map is
   drawn once per window size however long the page is. A phone is all glass
   whatever the look (glass.css): the window keeps scrolling, so the keyboard
   and the browser's bars behave, and the campus drawing itself is blurred
   once instead of re-blurring under every scrolled frame. */

import React, { useEffect, useRef, useState } from 'react';
import LiquidGlass from '../../ui/LiquidGlass';
import type { GlassLook } from './looks';
import './glass.css';

/** `look` null: nothing is behind Notes, so no glass. The words keep their place
 *  in the tree either way, so a wallpaper picked mid-page never remounts them. */
interface Props { look: GlassLook | null; dark: boolean; railPx: number; children: React.ReactNode }

export default function GlassRoom({ look, dark, railPx, children }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  // The toolbar frosts only once words pass under it.
  const on = look !== null;
  useEffect(() => {
    if (!on) return;
    const el = scroller.current;
    const read = () => setScrolled((el?.scrollTop ?? 0) > 8 || window.scrollY > 72);
    el?.addEventListener('scroll', read, { passive: true });
    window.addEventListener('scroll', read, { passive: true });
    read();
    return () => { el?.removeEventListener('scroll', read); window.removeEventListener('scroll', read); };
  }, [on]);

  // The phone's blur sits on the campus layer, outside this tree.
  const blur = look?.blur;
  useEffect(() => {
    if (blur === undefined) return;
    const root = document.documentElement;
    root.classList.add('ng-on');
    root.style.setProperty('--ng-blur', `${blur}px`);
    return () => { root.classList.remove('ng-on'); root.style.removeProperty('--ng-blur'); };
  }, [blur]);

  if (!look) return <div><div key="words" ref={scroller}>{children}</div></div>;

  const rgb = dark ? '15, 15, 19' : '255, 254, 251';
  const fill = `rgba(${rgb}, ${look.tint})`;
  const vars = {
    '--ng-left': `${railPx + (railPx ? Math.max(0, look.gap - 8) : look.gap)}px`,
    '--ng-gap': `${look.gap}px`,
    '--ng-width': look.width ? `${look.width}px` : 'none',
    '--ng-radius': `${look.radius}px`,
    '--ng-inner': `${Math.max(0, look.radius - look.frame)}px`,
    '--ng-frame': `${look.frame}px`,
    '--ng-rgb': rgb,
    '--ng-fill': fill,
  } as React.CSSProperties;

  return (
    <div className="ng" data-shape={look.shape} data-dark={dark} data-halo={look.halo} data-scrolled={scrolled} style={vars}>
      {look.dim > 0 && <div className="ng-dim" aria-hidden="true" style={{ opacity: look.dim }} />}
      {look.shape === 'tablet' ? (
        <>
          <LiquidGlass
            dark={dark}
            radius={look.radius}
            bezel={look.rim}
            strength={look.bend}
            chroma={look.chroma}
            tint={look.frame ? `rgba(${rgb}, ${dark ? 0.16 : 0.22})` : fill}
            frost={look.frame ? 1.5 : look.blur}
            className="ng-slab"
            aria-hidden="true"
          />
          {look.frame > 0 && <div className="ng-pane ng-screen" aria-hidden="true" />}
        </>
      ) : (
        <div className="ng-pane" aria-hidden="true" />
      )}
      <div className="ng-wash" aria-hidden="true" />
      <div key="words" className="ng-scroll" ref={scroller}>{children}</div>
    </div>
  );
}
