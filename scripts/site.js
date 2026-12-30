// Puts the website together in dist/site: the front page, the tool under /check, pictures and fonts.
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { buildPage } from './build.js';
const at = (p) => new URL('../' + p, import.meta.url);

let seed = 7;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const between = (a, b) => (a + random() * (b - a)).toFixed(1);
const LEAF = 'M20 58C4 44 2 22 20 2c18 20 16 42 0 56Zm0 0V16m0 16 8-8m-8 18 9-9M20 30l-8-8m8 20-9-9';
// Edges between sections: one filled shoreline, and ring lines that follow it.
const edge = (name, points) => {
  const n = points.length - 1, w = 1440 / n;
  const line = (up) => points.map((y, i) => (i ? `S${(i * w - w * 0.42).toFixed(0)} ${y - up} ${(i * w).toFixed(0)} ${y - up}` : `M0 ${y - up}C${(w * 0.3).toFixed(0)} ${y - up - 8}`)).join('').replace(/^(M0 [\d.-]+C\d+ [\d.-]+)S/, '$1 ');
  return `<svg class="edge ${name}" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true"><path class="shore" d="${line(0)}V121H0Z"/>${[13, 24, 33].map((up) => `<path class="ringline" d="${line(up)}"/>`).join('')}</svg>`;
};
const parts = {
  get: 'https://github.com/mevinuu08/knotring/releases/latest/download/',
  leaf: `<svg class="leaf" viewBox="0 0 40 60" aria-hidden="true"><path d="${LEAF}"/></svg>`,
  leaves: Array.from({ length: 9 }, (_, i) => `<svg viewBox="0 0 40 60" class="l${i + 1}"><path d="${LEAF}"/></svg>`).join(''),
  grove: Array.from({ length: 167 }, (_, i) => `<i${[19, 48, 77, 101, 128, 155].includes(i) ? ' class="hot"' : ''}></i>`).join(''),
  edge1: edge('e1', [62, 84, 58, 90, 66]), edge2: edge('e2', [80, 56, 88, 70, 92, 60]), edge3: edge('e3', [58, 86, 64, 78]), edge4: edge('e4', [88, 60, 74, 54, 82]),
  edge5: edge('e5', [64, 90, 60, 82, 56, 76]), edge6: edge('e6', [84, 58, 86, 62]), edge7: edge('e7', [60, 80, 54, 88, 70]),
};
export async function buildSite() {
  const out = at('dist/site/');
  rmSync(out, { recursive: true, force: true }); mkdirSync(new URL('check/', out), { recursive: true });
  writeFileSync(new URL('index.html', out), readFileSync(at('site/index.html'), 'utf8').replace(/\{\{(\w+)\}\}/g, (all, k) => { if (!(k in parts)) throw new Error(`Unknown part ${all}`); return parts[k]; }));
  const grove = Array.from({ length: 167 }, (_, i) => `.grove i:nth-child(${i + 1}){rotate:${between(-60, 60)}deg;scale:${between(0.8, 1.15)}}`).join('');
  writeFileSync(new URL('style.css', out), readFileSync(at('site/style.css'), 'utf8') + grove);
  for (const f of ['site.js', 'icon.svg', 'wood.webp', 'phone.webp', 'computer.webp', 'overview.webp', 'share.jpg']) cpSync(at(`site/${f}`), new URL(f, out));
  for (const f of ['text.woff2', 'title.woff2', 'OFL.txt']) cpSync(at(`src/ui/fonts/${f}`), new URL(f, out));
  writeFileSync(new URL('check/index.html', out), (await buildPage()).replace('<a class="brand" href="#">', '<a class="brand" href="../">'));
  console.log('dist/site');
}
if (process.argv[1]?.endsWith('site.js')) await buildSite();
