// Draws a slice of a tree trunk. Each ring line is a version we have seen, the bright outer
// ring is the latest update, and each knot in it is a change, placed by what it affects.
import { s } from './dom.js';

export const AREAS = [
  { id: 'access', name: 'Access', angle: -90 }, { id: 'data', name: 'Your data', angle: -30 }, { id: 'network', name: 'Internet', angle: 30 },
  { id: 'code', name: 'Code', angle: 90 }, { id: 'settings', name: 'Settings', angle: 150 }, { id: 'owner', name: 'Owner', angle: 210 },
];
const TAU = Math.PI * 2;

function randomFrom(text) {
  let a = 0x811c9dc5;
  for (const c of String(text)) a = Math.imul(a ^ c.codePointAt(0), 0x01000193) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const round = (n) => Math.round(n * 10) / 10;

/** A smooth closed line through points, using curves that pass through each one. */
function closed(points) {
  const n = points.length, at = (i) => points[(i + n) % n];
  let d = `M${round(points[0][0])} ${round(points[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${round(b[0] + (c[0] - a[0]) / 6)} ${round(b[1] + (c[1] - a[1]) / 6)} ${round(c[0] - (e[0] - b[0]) / 6)} ${round(c[1] - (e[1] - b[1]) / 6)} ${round(c[0])} ${round(c[1])}`;
  }
  return d + 'Z';
}

export function slice({ seed, versions = 2, findings = [], labels = false, onPick, title, small = false }) {
  const random = randomFrom(seed);
  const waves = [2, 3, 5, 7].map((k) => ({ k, size: (0.05 + random() * 0.05) / k, turn: random() * TAU }));
  const heart = [(random() - 0.5) * 46, (random() - 0.5) * 46];
  const outer = 226, fresh = 40, inner = outer - fresh;

  // Spread the knots of one area side by side around its direction.
  const knots = [];
  for (const area of AREAS) {
    const mine = findings.filter((f) => f.area === area.id).sort((a, b) => b.level - a.level).slice(0, 5);
    mine.forEach((f, i) => { const side = i % 2 ? -1 : 1; knots.push({ f, angle: (area.angle + side * Math.ceil(i / 2) * 13) * Math.PI / 180, size: f.level === 3 ? 19 : f.level === 2 ? 13 : 7 }); });
  }

  const reach = (r, a) => waves.reduce((grow, w) => grow + w.size * (r / outer) * Math.sin(w.k * a + w.turn + (r / outer) * 0.7), 1) * r;
  const ring = (r, steps = 64) => {
    const points = [];
    const depth = r / outer;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * TAU;
      let radius = reach(r, a);
      // Wood grows around a knot, so the lines bulge there.
      if (r > inner - 60) for (const k of knots) { const d = Math.atan2(Math.sin(a - k.angle), Math.cos(a - k.angle)); radius += k.size * 0.55 * Math.max(0, (r - inner + 60) / 100) * Math.exp(-((d * 5.5) ** 2)); }
      points.push([300 + heart[0] * (1 - depth) + Math.cos(a) * radius, 300 + heart[1] * (1 - depth) + Math.sin(a) * radius]);
    }
    return closed(points);
  };
  const blob = (x, y, r, turn) => closed(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * TAU + turn; const w = r * (1 + 0.13 * Math.sin(3 * a + turn * 4)); return [x + Math.cos(a) * w * 1.18, y + Math.sin(a) * w * 0.92]; }));

  const lines = [];
  const grains = 17;
  for (let i = 1; i < grains; i++) { const r = inner * (i / grains) ** 0.86 + (random() - 0.5) * 5; lines.push(s('path', { d: ring(r, 40), class: i % 4 ? 'grain' : 'grain late' })); }
  const older = Math.min(9, Math.max(1, versions - 1));
  for (let i = 1; i < older; i++) lines.push(s('path', { d: ring(inner * (i / older) ** 0.8, 48), class: 'year' }));

  const wood = !small && globalThis.__WOOD__; // the painted picture; small ones are drawn as lines
  const crack = random() * TAU;
  const point = (a, r) => `${round(300 + heart[0] * (1 - r / outer) + Math.cos(a) * r)} ${round(300 + heart[1] * (1 - r / outer) + Math.sin(a) * r)}`;
  const picture = s('svg', { viewBox: labels ? '-30 0 660 600' : '44 44 512 512', class: 'slice', role: labels ? 'group' : 'img', 'aria-label': title ?? 'Tree slice' },
    wood ? s('image', { href: wood, x: 300 - outer * 1.18, y: 300 - outer * 1.18, width: outer * 2.36, height: outer * 2.36 }) : [
    s('path', { d: ring(outer + 13), class: 'bark' }),
    s('path', { d: ring(outer), class: 'fresh' }),
    s('path', { d: ring(outer - fresh * 0.45), class: 'freshline' }),
    s('path', { d: ring(inner), class: 'wood' }),
    s('path', { d: ring(inner * 0.52), class: 'heart' }),
    lines,
    s('path', { d: `M${point(crack, 12)}L${point(crack - 0.035, inner * 0.7)}L${point(crack + 0.02, inner * 0.93)}L${point(crack + 0.05, inner * 0.66)}Z`, class: 'crack' })]);

  for (const { f, angle, size } of knots) {
    const r = wood ? outer * 0.86 : reach(outer - fresh * 0.42, angle);
    const x = 300 + Math.cos(angle) * r, y = 300 + Math.sin(angle) * r, turn = random() * TAU;
    const shape = [s('path', { d: blob(x, y, size + 7, turn), class: 'knotring' }), s('path', { d: blob(x, y, size, turn), class: `knot l${f.level}` }), f.level > 1 && s('path', { d: blob(x - 2, y + 1, size * 0.42, turn + 1), class: 'knotheart' })];
    picture.append(onPick ? s('a', { href: `#change-${f.id}`, class: 'pick', 'aria-label': f.title, onclick: (e) => { e.preventDefault(); onPick(f); } }, s('title', { text: f.title }), s('circle', { cx: x, cy: y, r: 30, class: 'target' }), shape) : s('g', {}, shape));
  }
  if (labels) for (const area of AREAS) {
    const a = area.angle * Math.PI / 180, on = findings.some((f) => f.area === area.id && f.level > 1);
    const far = (wood ? outer * 1.07 : reach(outer + 13, a)) + (on ? 24 : 16);
    const x = 300 + Math.cos(a) * far, y = 300 + Math.sin(a) * far;
    picture.append(s('text', { x: round(x), y: round(y + 8), class: on ? 'area on' : 'area', 'text-anchor': Math.abs(Math.cos(a)) < 0.2 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end', text: area.name }));
  }
  return picture;
}
export const mark = () => slice({ seed: 'ring', versions: 3, findings: [{ area: 'data', level: 3, id: 0 }], title: '', small: true });
