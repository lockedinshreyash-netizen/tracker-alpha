/* node scripts/campus/build.mjs → public/campus/<id>-{dark,light}.svg */
import { mkdirSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { DRAWINGS } from './drawings.mjs';

const out = new URL('../../public/campus/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [id, draw] of Object.entries(DRAWINGS)) {
  const sheet = draw();
  for (const theme of ['dark', 'light']) {
    const svg = sheet.render(theme);
    writeFileSync(new URL(`${id}-${theme}.svg`, out), svg);
    console.log(`${id}-${theme}  ${(gzipSync(svg).length / 1024).toFixed(1)} kB gz`);
  }
}
