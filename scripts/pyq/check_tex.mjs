/* Renders every formula in rows.json with the app's KaTeX and prints the rows
   that fail, as JSON. Splits text the way cbt/Tex.tsx does. */
import fs from 'node:fs';
import katex from 'katex';

const rows = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const MATH = /\\\$|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$([^$]+)\$/g;
const bad = [];
for (const r of rows) {
  let why = null;
  for (const text of [r.body, ...(r.options ?? [])]) {
    const rest = text.replace(MATH, (all, a, b, c, d) => {
      const tex = a ?? b ?? c ?? d;
      if (tex !== undefined && !why) {
        try { katex.renderToString(tex, { throwOnError: true, displayMode: a !== undefined || b !== undefined, strict: 'ignore' }); }
        catch (e) { why = e.message; }
      }
      return ' ';
    });
    // Markup left outside the maths would be read as raw code.
    if (!why && /\\[a-zA-Z(\[]|\$/.test(rest)) why = `stray markup: ${rest.match(/.{0,20}(\\[a-zA-Z(\[]|\$).{0,20}/)?.[0]}`;
  }
  if (why) bad.push({ ref: r.source_ref, why });
}
console.log(JSON.stringify(bad));
