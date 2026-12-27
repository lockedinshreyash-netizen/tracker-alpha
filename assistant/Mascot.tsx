/* ── The slime on screen ──
   Plays slime.ts on a small canvas: sits, picks something at random, does it,
   sits again. One timeout at a time and a redraw only when the pose changes
   (a few a second at most), nothing at all while the tab is hidden, and a
   still picture under reduced motion.

   `MascotButton` is the one in the corner of every tab, and it is the way
   into the chat. The corner's geometry is mascot.css. */

import React, { useEffect, useRef } from 'react';
import { GRID_H, GRID_W, REST, cells, idle, pickAction, restMs, script, type Action, type Pose, type Step } from './slime';
import LiquidGlass from '../ui/LiquidGlass';
import './mascot.css';

const draw = (canvas: HTMLCanvasElement | null, pose: Pose) => {
  const ctx = canvas?.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, GRID_W, GRID_H);
  for (const { x, y, c } of cells(pose)) { ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1); }
};

interface Props {
  /** Keeps doing this one thing until it is taken away. */
  doing?: Action;
  /** A session is on the clock: only quiet things. */
  calm?: boolean;
  /** Change it to make the slime hop at once. */
  poke?: number;
  className?: string;
}

export function Mascot({ doing, calm = false, poke = 0, className = '' }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const calmRef = useRef(calm);
  calmRef.current = calm;
  const poked = useRef(poke);

  useEffect(() => {
    draw(ref.current, REST);
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer = 0;
    let last: Action | null = null;
    let queue: Step[] = [];
    if (poked.current !== poke) { poked.current = poke; queue = script('jump', () => 0); }

    const refill = (): Step[] => {
      if (doing) return script(doing);
      const next = pickAction(last, calmRef.current);
      last = next;
      return [...idle(restMs()), ...script(next)];
    };
    const tick = () => {
      if (!queue.length) queue = refill();
      const step = queue.shift()!;
      draw(ref.current, step.pose);
      timer = window.setTimeout(tick, step.ms);
    };
    const sync = () => {
      window.clearTimeout(timer);
      if (still.matches) draw(ref.current, REST);
      else if (!document.hidden) tick();
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    still.addEventListener?.('change', sync);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', sync);
      still.removeEventListener?.('change', sync);
    };
  }, [doing, poke]);

  return <canvas ref={ref} width={GRID_W} height={GRID_H} className={`mascot ${className}`} aria-hidden="true" />;
}

interface ButtonProps {
  dark: boolean;
  calm: boolean;
  /** Syllabus: on a phone the class switch has the capsule's end, so the slime hangs under it. */
  shifted: boolean;
  onOpen: () => void;
}

export default function MascotButton({ dark, calm, shifted, onOpen }: ButtonProps) {
  const [poke, setPoke] = React.useState(0);
  return (
    <div
      className="mascot-dock"
      data-shifted={shifted}
      onPointerEnter={e => { if (e.pointerType === 'mouse' && !calm) setPoke(n => n + 1); }}
    >
      <LiquidGlass
        as="button"
        dark={dark}
        radius={24}
        variant="bar"
        bezel={12}
        strength={12}
        className="mascot-button flex items-center justify-center active:scale-95 transition-transform"
        aria-label="Ask Alpha"
        title="Ask Alpha"
        onClick={onOpen}
      >
        <Mascot calm={calm} poke={poke} />
      </LiquidGlass>
    </div>
  );
}
