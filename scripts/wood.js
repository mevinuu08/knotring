// Paints the tree slice used on the website and the start page: growth rings, knots, cracks and bark,
// computed from scratch, so there is no photo and no licence to look after. Run it only to change the picture.
import { writeFileSync } from 'node:fs';
import { launch } from './browsers.js';

const N = 2000, TAU = Math.PI * 2;
let seed = 20261230;
const random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const table = Float32Array.from({ length: 65536 }, random);
const at = (x, y) => table[((x & 255) << 8) | (y & 255)];
const noise = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); let u = x - X, v = y - Y; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (at(X, Y) * (1 - u) + at(X + 1, Y) * u) * (1 - v) + (at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u) * v - 0.5; };
const rough = (x, y) => noise(x, y) + noise(x * 2.1 + 9, y * 2.1) * 0.5 + noise(x * 4.3, y * 4.3 + 5) * 0.25;
const mix = (a, b, t) => a + (b - a) * t, clamp = (t) => Math.min(1, Math.max(0, t)), step = (a, b, t) => { t = clamp((t - a) / (b - a)); return t * t * (3 - 2 * t); };
const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// Good years and dry years.
const years = [0]; while (years.at(-1) < 1) years.push(years.at(-1) + 0.0085 + random() ** 2 * 0.02 * (0.7 + 0.5 * Math.sin(years.length / 4)));
const strength = years.map(() => 0.45 + random() * 0.55);
// Where branches once grew: [direction, distance from the middle, size]
export const KNOTS = [[-2.18, 0.69, 0.082], [2.86, 0.74, 0.058], [1.02, 0.77, 0.05]];
function paint(withKnots) {
const pixels = Buffer.alloc(N * N * 4);
const knots = (withKnots ? KNOTS : []).map(([a, r, s]) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r, a, s }));
const cracks = [[0.42, 0.05, 0.95, 0.011], [-0.75, 0.42, 1, 0.006], [2.2, 0.02, 0.5, 0.006], [-2.75, 0.05, 0.42, 0.005], [1.55, 0.66, 1, 0.005]];

const height = (a, t) => rough(Math.cos(a) * 17 + 40, Math.sin(a) * 17 + t * 24) + 0.6 * noise(Math.cos(a) * 60 + 90, Math.sin(a) * 60 + t * 16);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = (i / N - 0.5) * 2.36, y = (j / N - 0.5) * 2.36, a = Math.atan2(y, x), r = Math.hypot(x, y);
  const cx = Math.cos(a), sy = Math.sin(a);
  const edge = 0.97 + 0.03 * Math.sin(2 * a + 0.7) + 0.022 * Math.sin(3 * a + 2.2) + 0.012 * Math.sin(5 * a + 1) + 0.05 * noise(cx * 2.2 + 7, sy * 2.2 + 3);
  const t = r / edge;
  const barkEdge = 1.085 + 0.03 * rough(cx * 13 + 20, sy * 13) + 0.012 * noise(cx * 50, sy * 50);
  if (t > barkEdge + 0.01) continue;
  let c, alpha = 1 - step(barkEdge - 0.002, barkEdge + 0.004, t);
  if (t > 1) { // bark, lit from the top left
    const k = (t - 1) / (barkEdge - 1), h = height(a, t), lit = (height(a - 0.006, t) - h) * (sy < 0 ? 1 : -1) + (h - height(a, t + 0.004)) * (-(cx + sy) * 0.7);
    c = blend([92, 66, 46], [44, 31, 24], clamp(0.35 + h * 0.9 + k * 0.35)); const l = 1 + clamp(lit * 1.7 + 0.5) - 0.5 + (-(cx + sy)) * 0.14 * k; c = c.map((v) => v * l);
    c = blend([150, 104, 62], c, step(0, 0.2, k + h * 0.12)); // inner bark
  } else {
    // The middle is off-centre, and rings wander.
    const m = (1 - t) ** 1.2, px = x + 0.1 * m, py = y - 0.07 * m;
    let u = Math.hypot(px, py) / mix(1, edge, step(0, 0.6, t));
    const b = Math.atan2(py, px), bx = Math.cos(b), by = Math.sin(b);
    u += 0.03 * noise(bx * 1.7 + 3, by * 1.7 + u * 2.4) * step(0, 0.3, u) + 0.008 * noise(bx * 7 + u * 5, by * 7) + 0.0022 * noise(bx * 34 + u * 12, by * 34);
    let knot = 0, k0 = null, kd = 9;
    for (const k of knots) { // rings part and flow around a knot
      const dx = x - k.x, dy = y - k.y, along = dx * Math.cos(k.a) + dy * Math.sin(k.a), across = -dx * Math.sin(k.a) + dy * Math.cos(k.a);
      const d = Math.hypot(along * 0.86, across * 1.1) / k.s * (1 + 0.16 * noise(dx * 22 + 5, dy * 22));
u -= k.s * 1.15 * Math.exp(-((across / k.s / 1.75) ** 2)) * Math.exp(-((along / k.s / (along > 0 ? 2.6 : 1.5)) ** 2));
      if (d < kd) { kd = d; k0 = k; }
    }
    knot = 1 - step(0.86, 1.04, kd);
    u = clamp(u);
    let lo = 0, hi = years.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (years[mid] <= u) lo = mid; else hi = mid; }
    const f = clamp((u - years[lo]) / (years[lo + 1] - years[lo]));
    const heart = 1 - step(0.5, 0.585, u + 0.045 * rough(bx * 2.4 + 11, by * 2.4));
    const pale = blend([233, 200, 148], [205, 146, 92], heart), dark = blend([184, 128, 76], [131, 76, 44], heart);
    const late = (f ** 3.4) * (1 - step(0.95, 1, f)) * strength[lo] * (0.82 + 0.5 * noise(bx * 9, by * 9 + lo));
    c = blend(pale, dark, clamp(late * 1.3));
    const ray = noise(b * 150, u * 7) * 0.075 + noise(b * 420, u * 16) * 0.05; // rays from the middle
    const pore = noise(x * 330, y * 330) * 0.085 + noise(x * 120, y * 120) * 0.05, stain = rough(x * 2.1 + 30, y * 2.1) * 0.13;
    const saw = Math.sin((x * 0.93 + y * 0.36 + 0.012 * noise(x * 3, y * 3)) * 210) * 0.013 * (0.6 + noise(x * 4, y * 4)); // marks the saw left
    c = c.map((v) => v * (1 + ray + pore + stain + saw));
    c = blend(c, [98, 55, 31], (1 - step(0, 0.018, u)) * 0.8);
    if (knot > 0) { const ringy = 0.5 + 0.5 * Math.sin(kd * 21 + 2 * noise((x - k0.x) * 40, (y - k0.y) * 40)), red = blend([156, 92, 52], [82, 42, 25], clamp(ringy * 0.6 + step(0.45, 0, kd) * 0.5 + rough(x * 26, y * 26) * 0.6)); c = blend(c, red, knot); }
    c = c.map((v) => v * (1 - 0.4 * Math.exp(-(((kd - 1) / 0.055) ** 2)) - 0.2 * Math.exp(-(((kd - 1.15) / 0.4) ** 2)))); // the dark seam and stain around it
    for (const [dir, from, to, w] of cracks) {
      const wander = dir + 0.05 * noise(u * 6 + dir * 9, 3) + 0.018 * noise(u * 30, dir * 7), d = Math.abs(Math.atan2(Math.sin(b - wander), Math.cos(b - wander))) * u, wide = w * Math.sin(Math.PI * clamp((u - from) / (to - from)) ** (to === 1 ? 0.5 : 0.8)) * (1 + noise(u * 50, dir));
      if (u > from && u < to && wide > 0) { const dark2 = 1 - step(wide * 0.45, wide + 0.0015, d); c = blend(c, [38, 20, 13], dark2 * 0.93); }
    }
    c = c.map((v) => v * (1 - 0.25 * step(0.965, 1, t)));
  }
  const light = 1.07 - 0.17 * clamp((x * 0.62 + y * 0.78 + 1) / 2) + 0.07 * Math.exp(-(((x + 0.42) ** 2 + (y + 0.5) ** 2) / 0.3));
  const o = (j * N + i) * 4; for (let k = 0; k < 3; k++) pixels[o + k] = Math.max(0, Math.min(255, c[k] * light)); pixels[o + 3] = alpha * 255;
}

return pixels;
}

const browser = await launch('chromium'), tab = await browser.newPage();
let pixels;
await tab.route('http://paint.local/**', (r) => r.fulfill(r.request().url().includes('raw') ? { body: pixels, contentType: 'application/octet-stream' } : { body: '<!doctype html>', contentType: 'text/html' }));
await tab.goto('http://paint.local/');
const save = async (file, size, quality) => {
  const url = await tab.evaluate(async ([N, size, quality, file]) => {
    const raw = new Uint8ClampedArray(await (await fetch(`raw?${file}`)).arrayBuffer()), full = new OffscreenCanvas(N, N); full.getContext('2d').putImageData(new ImageData(raw, N, N), 0, 0);
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, size, size); return c.toDataURL('image/webp', quality);
  }, [N, size, quality, file]);
  const bytes = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(new URL(`../${file}`, import.meta.url), bytes); console.log(file, `${(bytes.length / 1024).toFixed(0)} KB`);
};
pixels = paint(true); await save('site/wood.webp', 1500, 0.8);
pixels = paint(false); await save('src/ui/wood.webp', 640, 0.6); // the program puts its own knots on this one
await browser.close();
