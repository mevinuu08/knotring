// Compares consecutive real releases and counts how many ordinary updates get flagged.
// Usage: node scripts/false-alarms.js <folder>   with <folder>/<extension>/<date>__<version>.zip
// Results stay in local-notes/, which is never committed: they are about real products.
import { readdirSync, mkdirSync, existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fork } from 'node:child_process';
import { openPath } from '../src/desktop/open.js';
import { takeSnapshot, studyScript } from '../src/engine/snapshot.js';
import { compare } from '../src/engine/compare.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.argv[2], only = process.argv.slice(3).find((a) => !a.startsWith('--'));
if (!root) { console.error('Usage: node scripts/false-alarms.js <folder of real releases>'); process.exit(2); }
// Snapshots only depend on these files, so they are kept between runs until one changes.
const engine = createHash('sha256').update(['script', 'snapshot', 'markup', 'other', 'manifest', 'address', 'zip', 'package'].map((f) => readFileSync(path.join(here, `../src/engine/${f}.js`))).join('')).digest('hex').slice(0, 12);
const cache = path.join(root, '..', 'snapshots', engine);
mkdirSync(cache, { recursive: true });

async function snapshot(file) {
  const saved = path.join(cache, createHash('sha256').update(file).digest('hex').slice(0, 20) + '.gz');
  if (existsSync(saved)) return JSON.parse(gunzipSync(readFileSync(saved)));
  const snap = await takeSnapshot(await openPath(file), { study });
  writeFileSync(saved, gzipSync(JSON.stringify(snap), { level: 1 }));
  return snap;
}
const seen = new Map();
const study = async (source, hash) => { if (!seen.has(hash)) seen.set(hash, studyScript(source)); return structuredClone(seen.get(hash)); };

async function one(name) {
  const dir = path.join(root, name);
  const files = readdirSync(dir).filter((f) => /\.(zip|crx|xpi)$/.test(f)).sort();
  const rows = [];
  let previous = null;
  for (const f of files) {
    const snap = await snapshot(path.join(dir, f));
    if (previous && previous.manifest.version !== snap.manifest.version) rows.push({ name, ...compare(previous, snap) });
    previous = snap;
  }
  return rows;
}

if (process.send) {
  process.on('message', async (name) => { seen.clear(); let rows; try { rows = await one(name); } catch (error) { rows = [{ name, error: String(error.stack) }]; } process.send(rows); });
} else {
  const names = readdirSync(root).filter((n) => (!only || n.includes(only)) && statSync(path.join(root, n)).isDirectory());
  const weight = (n) => readdirSync(path.join(root, n)).reduce((s, f) => s + statSync(path.join(root, n, f)).size, 0);
  const queue = names.map((n) => [weight(n), n]).sort((a, b) => b[0] - a[0]).map(([, n]) => n);
  const rows = [];
  await Promise.all(Array.from({ length: 3 }, () => new Promise((resolve) => {
    const child = fork(fileURLToPath(import.meta.url), process.argv.slice(2), { execArgv: ['--max-old-space-size=3500'] });
    const next = () => { const n = queue.shift(); if (n) child.send(n); else { child.disconnect(); resolve(); } };
    child.on('message', (r) => { rows.push(...r); next(); });
    next();
  })));
  rows.sort((a, b) => (a.name + a.from < b.name + b.from ? -1 : 1));
  const notes = path.join(here, '../local-notes');
  mkdirSync(notes, { recursive: true });
  const label = path.basename(path.resolve(root));
  writeFileSync(path.join(notes, `real-${label}.json`), JSON.stringify(rows.map(({ stats, ...r }) => ({ ...r, newShare: stats && stats.newFunctions / Math.max(1, stats.functions) })), null, 1));
  const good = rows.filter((r) => !r.error);
  const at = (n) => good.filter((r) => r.level === n).length;
  const percent = (n) => `${(100 * n / good.length).toFixed(1)}%`;
  if (process.argv.includes('--list') || only) for (const r of good) if (r.level > 1) console.log(`${r.level} ${r.name} ${r.from} -> ${r.to}\n${r.findings.filter((f) => f.level > (process.argv.includes('--all') ? 0 : 2)).map((f) => `     [${f.level}] ${f.code}: ${f.title} | ${f.evidence[0]?.file}:${f.evidence[0]?.line} ${(f.evidence[0]?.code ?? '').slice(0, 130)}`).join('\n')}`);
  for (const r of rows.filter((r) => r.error)) console.log('ERROR', r.name, r.error);
  console.log(`${label}: ${good.length} real updates of ${new Set(good.map((r) => r.name)).size} extensions: worth a look ${at(3)} (${percent(at(3))}), good to know ${at(2)} (${percent(at(2))}), routine or nothing ${at(1) + at(0)}`);
}
