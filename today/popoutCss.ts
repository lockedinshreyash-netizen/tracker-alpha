/* The pop-out window's stylesheet (`.po` the timer, `.pl-*` the task list), a string because it is written into another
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
.po-x{position:absolute;top:6px;right:6px;width:30px;height:30px;display:grid;place-items:center;border:0;border-radius:8px;background:none;color:var(--muted);cursor:pointer}
.po-x:hover{background:var(--hover);color:var(--ink)}
.po:not(.list) .po-k{padding:0 30px}
.po.list{justify-content:flex-start;align-items:stretch;gap:0;padding:0;text-align:left}
.pl-h{display:flex;justify-content:space-between;padding:12px 14px 6px;font-size:12px;font-weight:700;flex:none}
.pl-h span+span{color:var(--muted);font-weight:500;font-variant-numeric:tabular-nums}
.pl-l{flex:1;min-height:0;overflow-y:auto;padding:0 6px 6px;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
.pl-l .po-m{padding:8px}
.pl-l button{display:flex;align-items:flex-start;gap:10px;width:100%;padding:7px 8px;border:0;border-radius:8px;background:none;color:var(--ink);
  font:500 13px/18px 'Satoshi',system-ui,sans-serif;text-align:left;cursor:pointer}
.pl-l button:hover{background:var(--hover)}
.pl-l button:focus-visible{outline-offset:-2px}
.pl-l i{width:18px;height:18px;flex:none;border-radius:5px;border:2px solid var(--muted);display:grid;place-items:center}
.pl-l span{flex:1;min-width:0;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.pl-l em{flex:none;font-style:normal;font-size:11px;color:var(--muted)}
.pl-l em::first-letter{text-transform:uppercase}
.pl-l em.late{color:#E10600;font-weight:700}
.pl-l [aria-checked=true] i{background:#E10600;border-color:#E10600}
.pl-l [aria-checked=true] span{text-decoration:line-through;color:var(--muted)}
.pl-a{display:flex;gap:6px;padding:8px 10px;border-top:1px solid var(--line);flex:none}
.pl-a input{flex:1;min-width:0;height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--line);background:var(--hover);color:var(--ink);font:500 13px 'Satoshi',system-ui,sans-serif;outline:none;user-select:text}
.pl-a input:focus{border-color:var(--muted)}
.pl-a input::placeholder{color:var(--muted)}
.pl-a button{width:32px;height:32px;flex:none;border:0;border-radius:8px;background:#E10600;color:#fff;font:700 18px/1 'Satoshi',system-ui,sans-serif;cursor:pointer}
.pl-a button:disabled{background:var(--hover);color:var(--muted);cursor:default}
.pl-f{display:flex;align-items:center;gap:8px;flex:none;height:34px;padding:0 14px;border:0;border-top:1px solid var(--line);background:none;color:var(--muted);
  font:600 12px 'Satoshi',system-ui,sans-serif;text-align:left;cursor:pointer}
.pl-f:hover{background:var(--hover);color:var(--ink)}
.po .pl-f:focus-visible{outline-offset:-2px}
.pl-f span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pl-f b{color:var(--ink);font-variant-numeric:tabular-nums}
.pl-f b.red{color:#E10600}
@media (max-height:219px){.pl-h{display:none}.pl-l{padding-top:6px}}
@media (max-height:159px){.pl-a{display:none}}
@media (max-height:99px){.pl-f{display:none}}
@media (min-height:230px){.po-t{display:flex}.po.tasks .po-c{font-size:min(calc(150vw / var(--n)),26vh)}}
@media (max-height:119px){
  .po:not(.must) .po-b,.po-x{display:none}
  .po:not(.must) .po-c{font-size:min(calc(150vw / var(--n)),56vh)}
  .po.must{flex-direction:row;gap:10px;padding:6px 10px}.po.must .po-k{display:none}.po.must .po-c{flex:none;font-size:min(9vw,40vh)}.po.must .po-b{gap:6px}.po.must .po-b button{padding:0 6px;font-size:11px;height:32px}
  .po-m{display:none}
}
@media (max-height:69px){.po-k{display:none}.po:not(.must) .po-c{font-size:min(calc(150vw / var(--n)),72vh)}}
`;
