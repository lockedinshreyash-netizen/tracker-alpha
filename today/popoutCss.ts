/* The pop-out timer's stylesheet, a string because it is written into another
   window's document, where neither index.css nor Tailwind exists. Everything
   follows the window's size: the clock alone when tiny, the buttons from 120px
   tall, a sprint's tasks from 230px. `--n` is the clock's character count. */
export const POPOUT_CSS = `
*{box-sizing:border-box;margin:0}
html,body{height:100%;overflow:hidden}
.po{--ink:#fff;--muted:#a1a1aa;--line:rgba(255,255,255,.12);--hover:rgba(255,255,255,.06);
  height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(4px,4vh,18px);
  padding:clamp(6px,5vh,20px) 14px;position:relative;text-align:center;color:var(--ink);
  background:radial-gradient(95% 80% at 50% 0%,var(--glow),transparent 72%),#0B0B0D;
  font-family:'Satoshi',system-ui,sans-serif;-webkit-font-smoothing:antialiased;user-select:none}
.po.light{--ink:#18181b;--muted:#71717a;--line:#d4d4d8;--hover:#f4f4f5;
  background:radial-gradient(95% 80% at 50% 0%,var(--glow),transparent 72%),#fff}
.po-k{display:flex;align-items:center;justify-content:center;gap:7px;max-width:100%;font-size:12px;font-weight:700;color:var(--muted)}
.po-k>span:nth-child(2){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.po-dot{width:7px;height:7px;border-radius:50%;flex:none}
.po-set{display:flex;gap:4px;flex:none}
.po-set i{width:5px;height:5px;border-radius:50%;background:var(--line)}
.po-set i.on{background:#E10600}
.po-c{font-weight:700;font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1;letter-spacing:-.02em;line-height:1;white-space:nowrap;
  font-size:min(calc(150vw / var(--n)),38vh)}
.po-c.dim{opacity:.45}
.po-c.red{color:#E10600}
.po-b{display:flex;gap:8px;width:100%;max-width:380px;justify-content:center}
.po-b button{flex:1;min-width:0;height:36px;padding:0 10px;border-radius:9px;border:1px solid var(--line);background:none;color:var(--ink);
  font:700 12px 'Satoshi',system-ui,sans-serif;cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.po-b button:hover{background:var(--hover)}
.po-b button.go{background:#E10600;border-color:#E10600;color:#fff}
.po-b button.go:hover{background:#c90500}
.po-b button.slim{flex:0 0 52px}
.po button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.po-t{display:none;width:100%;max-width:380px;flex-direction:column;gap:6px}
.po-t button{display:flex;align-items:center;gap:9px;width:100%;padding:4px 2px;border:0;background:none;color:var(--ink);
  font:600 13px 'Satoshi',system-ui,sans-serif;text-align:left;cursor:pointer}
.po-t span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.po-t i{width:18px;height:18px;flex:none;border-radius:50%;border:2px solid var(--muted);display:grid;place-items:center}
.po-t [aria-checked=true] i{background:#E10600;border-color:#E10600}
.po-t [aria-checked=true] span{text-decoration:line-through;color:var(--muted)}
.po-m{font-size:13px;line-height:1.4;font-weight:500;color:var(--muted)}
.po-p{position:absolute;left:0;right:0;bottom:0;height:3px;background:var(--line)}
.po-p i{display:block;height:100%;background:#E10600}
@media (min-height:230px){.po-t{display:flex}.po.tasks .po-c{font-size:min(calc(150vw / var(--n)),26vh)}}
@media (max-height:119px){
  .po:not(.must) .po-b{display:none}
  .po:not(.must) .po-c{font-size:min(calc(150vw / var(--n)),56vh)}
  .po.must{flex-direction:row;gap:10px;padding:6px 10px}.po.must .po-k{display:none}.po.must .po-c{flex:none;font-size:min(9vw,40vh)}.po.must .po-b{gap:6px}.po.must .po-b button{padding:0 6px;font-size:11px;height:32px}
  .po-m{display:none}
}
@media (max-height:69px){.po-k{display:none}.po:not(.must) .po-c{font-size:min(calc(150vw / var(--n)),72vh)}}
`;
