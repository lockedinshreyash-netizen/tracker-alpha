/* ── The page tools' bar ──
   Out while the student is drawing on the book (the top bar's pen, or A):
   pen · highlighter · text · eraser, then the colours and the three sizes of
   the tool in hand, undo and redo, the snap switch and Done. It sits under
   the top bar, and rises to the top edge when the bar hides on scroll. A
   phone scrolls it sideways rather than wrapping it. */

import React from 'react';
import { HL_COLORS, PEN_COLORS, type AnnotTool } from './annotate';
import type { AnnotPrefs } from './useAnnotations';

interface Props {
  prefs: AnnotPrefs;
  onPrefs: (p: AnnotPrefs) => void;
  /** The text box being written takes a colour or size picked meanwhile. */
  onTextStyle?: (patch: { color?: string; size?: 0 | 1 | 2 }) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDone: () => void;
  /** The page colour decides how the page's own ink swatch looks. */
  darkPage: boolean;
}

const TOOL_LABEL: Record<AnnotTool, string> = { pen: 'Pen (P)', highlighter: 'Highlighter (H)', text: 'Text box (T)', eraser: 'Eraser (E)' };

const ToolIcon = ({ tool }: { tool: AnnotTool }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    {tool === 'pen' && <><path d="M4 20l1.2-4.6L15.6 5a2.1 2.1 0 013 3L8.2 18.4z" /><path d="M13.8 6.8l3.4 3.4" /></>}
    {tool === 'highlighter' && <><path d="M9 15l-3 3h5l1.5-1.5" /><path d="M8.5 13.5l7-8.5 4 4-8.5 7z" /><path d="M4 21h16" /></>}
    {tool === 'text' && <><path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6" /></>}
    {tool === 'eraser' && <><path d="M8.5 19.5L4 15a1.8 1.8 0 010-2.5l8.5-8.5a1.8 1.8 0 012.5 0L20 9a1.8 1.8 0 010 2.5L12 19.5z" /><path d="M9.5 9l6 6M8.5 19.5H20" /></>}
  </svg>
);

export default function AnnotateBar({ prefs, onPrefs, onTextStyle, canUndo, canRedo, onUndo, onRedo, onDone, darkPage }: Props) {
  const tool = prefs.tool;
  const colorTool = tool === 'eraser' ? null : tool;
  const colors: readonly string[] = tool === 'highlighter' ? HL_COLORS : PEN_COLORS;
  const set = (patch: Partial<AnnotPrefs>) => onPrefs({ ...prefs, ...patch });

  const pickColor = (c: string) => {
    if (!colorTool) return;
    set({ color: { ...prefs.color, [colorTool]: c } });
    if (colorTool === 'text') onTextStyle?.({ color: c });
  };
  const pickSize = (i: 0 | 1 | 2) => {
    set({ size: { ...prefs.size, [tool]: i } });
    if (tool === 'text') onTextStyle?.({ size: i });
  };

  return (
    <div className="bk-annot" role="toolbar" aria-label="Draw on the page" onPointerDown={e => e.stopPropagation()}>
      <span className="bk-annot-group" role="radiogroup" aria-label="Tool">
        {(['pen', 'highlighter', 'text', 'eraser'] as AnnotTool[]).map(t => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={tool === t}
            className="bk-annot-tool"
            onClick={() => set({ tool: t })}
            aria-label={TOOL_LABEL[t]}
            title={TOOL_LABEL[t]}
            style={t === 'highlighter' ? { ['--hl' as string]: prefs.color.highlighter } : undefined}
          >
            <ToolIcon tool={t} />
          </button>
        ))}
      </span>

      {colorTool && (
        <span className="bk-annot-group" role="radiogroup" aria-label="Colour">
          {colors.map(c => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={prefs.color[colorTool] === c}
              className="bk-annot-sw"
              data-ink={c === 'ink' ? (darkPage ? 'light' : 'dark') : undefined}
              style={c === 'ink' ? undefined : { ['--sw' as string]: c }}
              onClick={() => pickColor(c)}
              aria-label={c === 'ink' ? 'Ink' : c}
              title={c === 'ink' ? 'Ink' : undefined}
            ><i /></button>
          ))}
        </span>
      )}

      <span className="bk-annot-group" role="radiogroup" aria-label="Size">
        {([0, 1, 2] as const).map(i => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={prefs.size[tool] === i}
            className="bk-annot-size"
            data-tool={tool}
            onClick={() => pickSize(i)}
            aria-label={['Small', 'Medium', 'Large'][i]}
            title={['Small', 'Medium', 'Large'][i]}
          >
            {tool === 'text' ? <span style={{ fontSize: [11, 14, 18][i] }}>A</span> : <i style={{ width: [5, 9, 14][i], height: [5, 9, 14][i] }} />}
          </button>
        ))}
      </span>

      <span className="bk-annot-group">
        <button type="button" className="bk-annot-tool" onClick={onUndo} disabled={!canUndo} aria-label="Undo (⌘Z)" title="Undo (⌘Z)">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 7L4.5 11.5 9 16" /><path d="M5 11.5h9.5a5 5 0 010 10H12" /></svg>
        </button>
        <button type="button" className="bk-annot-tool" onClick={onRedo} disabled={!canRedo} aria-label="Redo (⌘⇧Z)" title="Redo (⌘⇧Z)">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 7l4.5 4.5L15 16" /><path d="M19 11.5H9.5a5 5 0 000 10H12" /></svg>
        </button>
        {(tool === 'pen' || tool === 'highlighter') && (
          <button
            type="button"
            className="bk-annot-tool"
            aria-pressed={prefs.snap}
            onClick={() => set({ snap: !prefs.snap })}
            aria-label={prefs.snap ? 'Hold to snap is on' : 'Hold to snap is off'}
            title="Hold to snap: pause at the end of a stroke to straighten a line or make a circle, triangle or box"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="8" cy="9" r="4.5" /><path d="M13 19.5l3.5-7 3.5 7z" /></svg>
          </button>
        )}
      </span>

      <button type="button" className="bk-annot-done" onClick={onDone}>Done</button>
    </div>
  );
}
