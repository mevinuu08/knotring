// Turns one version of an extension into a plain-data summary ("snapshot") that can be
// stored, sent between threads, and compared with another version.
import { LIMITS } from './limits.js';
import { readManifest, parseLoose } from './manifest.js';
import { analyseScript, analyseAsText } from './script.js';
import { readMarkup } from './markup.js';
import { realType, pictureTail, readRules } from './other.js';

export const FORMAT = 1; // raise when snapshots change shape, so stored ones are redone
const decoder = new TextDecoder();
const SCRIPT = /\.(js|mjs|cjs|jsx)$/i, PAGE = /\.(html?|xhtml)$/i, PICTURE = /\.(png|jpe?g|gif|webp|ico|bmp)$/i;
const IGNORE = /^(_metadata\/|META-INF\/)/;

/** The heavy part for one script: runs in a worker when there is one. */
export function studyScript(source, isPart = false) {
  const lines = lineFinder(source);
  let out;
  try { out = analyseScript(source); } catch (error) { out = analyseAsText(source, `could not be read (${error.name})`); }
  for (const f of out.facts) place(f, source, lines);
  for (const b of out.blobs) place(b, source, lines);
  if (out.scrambled) place(out.scrambled, source, lines);
  if (!isPart) out.shapes = [...new Set(out.shapes)];
  return out;
}

export async function takeSnapshot(pkg, { study = async (source) => studyScript(source), onProgress = () => {} } = {}) {
  const problems = pkg.oddities.map((o) => ({ path: o.path, why: o.why, kind: o.kind }));
  const files = {}, scripts = {}, pages = {}, extra = [];
  const get = async (path) => { const f = pkg.files.get(path); if (!f) return null; try { return await f.read(); } catch (error) { problems.push({ path, why: error.message, kind: 'unreadable' }); return null; } };

  const rawManifest = await get('manifest.json');
  if (!rawManifest) throw Object.assign(new Error('There is no readable manifest.json, so this is not a browser extension.'), { name: 'PackageError' });
  let json;
  try { json = parseLoose(decoder.decode(rawManifest)); } catch { throw Object.assign(new Error('The manifest.json is damaged, so this extension cannot be read.'), { name: 'PackageError' }); }
  const manifest = readManifest(json, await messagesFor(json, get, pkg));
  const manifestText = decoder.decode(rawManifest).slice(0, 200_000);

  const asScript = new Set([...manifest.background, ...manifest.contentScripts.flatMap((c) => c.js)]);
  const rulePaths = new Set(manifest.rules.map((r) => r.path));
  const jobs = [];
  let done = 0;
  const total = pkg.files.size;
  let queued = 0;
  for (const [path] of pkg.files) {
    if (IGNORE.test(path)) continue;
    if (++done % 50 === 0) onProgress(done / total * 0.4);
    const bytes = await get(path);
    if (!bytes) continue;
    files[path] = { size: bytes.length, hash: await digest(bytes) };
    const type = realType(bytes);
    if (type === 'program') extra.push({ k: 'binary', d: 'program', path });
    else if (type === 'wasm') extra.push({ k: 'binary', d: 'wasm', path });
    if (PICTURE.test(path)) {
      const tail = type && pictureTail(bytes, type);
      if (tail) extra.push({ k: 'hidden', d: 'picture-tail', path, size: tail.size, readable: tail.readable, x: tail.readable ? tidy(decoder.decode(bytes.subarray(tail.at, tail.at + 160))) : null });
      else if (!type && bytes.length > 200 && !/\.(ico|bmp)$/i.test(path) && /^\s*[(!/;a-z'"]/i.test(decoder.decode(bytes.subarray(0, 40))) && !/^\s*</.test(decoder.decode(bytes.subarray(0, 40)))) extra.push({ k: 'hidden', d: 'not-a-picture', path, size: bytes.length, x: tidy(decoder.decode(bytes.subarray(0, 160))) });
    }
    if (SCRIPT.test(path) || asScript.has(path)) {
      const source = decoder.decode(bytes);
      queued++;
      jobs.push(study(source, files[path].hash).then((r) => { scripts[path] = r; onProgress(0.4 + 0.6 * (Object.keys(scripts).length / queued)); }));
    } else if (PAGE.test(path)) {
      const source = decoder.decode(bytes.subarray(0, LIMITS.scriptBytes));
      const page = readMarkup(source);
      const lines = lineFinder(source);
      for (const f of page.facts) place(f, source, lines);
      const parts = page.scripts.slice(0, 200).map((s) => { const r = studyScript(s.text, true); for (const f of [...r.facts, ...r.blobs, ...(r.scrambled ? [r.scrambled] : [])]) { f.p += s.at; place(f, source, lines); } return r; });
      pages[path] = { facts: [...page.facts, ...parts.flatMap((r) => r.facts)], local: page.local };
      if (parts.length) scripts[path] = { read: 'full', facts: [], shapes: parts.flatMap((r) => r.shapes), scrambled: parts.find((r) => r.scrambled)?.scrambled ?? null, blobs: parts.flatMap((r) => r.blobs), imports: parts.flatMap((r) => r.imports) };
    } else if (rulePaths.has(path)) {
      try {
        const rules = readRules(JSON.parse(decoder.decode(bytes)));
        for (const f of rules.facts) extra.push({ ...f, path, x: f.text, enabled: manifest.rules.find((r) => r.path === path).enabled });
      } catch { problems.push({ path, why: 'is not a readable rule list', kind: 'unreadable' }); }
    }
  }
  await Promise.all(jobs);
  onProgress(1);
  return {
    format: FORMAT, manifest, manifestText, signer: pkg.signer ?? {}, label: pkg.label, type: pkg.format,
    files, scripts, pages, extra, problems, roles: rolesOf(manifest, scripts, pages, pkg.files),
  };
}

/** Which part of the browser each script runs in: 'background', 'site' (inside web pages) or 'page' (its own windows). */
function rolesOf(manifest, scripts, pages, all) {
  const roles = {};
  const visit = (path, role, from = '') => {
    const target = resolve(path, from, all);
    if (!target) return;
    const known = roles[target] ??= [];
    if (known.includes(role)) return;
    known.push(role);
    for (const next of scripts[target]?.imports ?? []) visit(next, next.startsWith('/') && role === 'background' && !next.startsWith('/_') ? injectedRole(next, scripts[target]) : role, target);
    for (const next of pages[target]?.local ?? []) visit(next, role, target);
  };
  for (const c of manifest.contentScripts) for (const js of c.js) visit('/' + js, 'site');
  for (const js of manifest.background) visit('/' + js, 'background');
  if (manifest.backgroundPage) visit('/' + manifest.backgroundPage, 'background');
  for (const page of manifest.pages) visit('/' + page, 'page');
  for (const page of Object.keys(pages)) if (!roles[page]) visit('/' + page, 'page');
  return roles;
}
const injectedRole = (path, script) => (script.facts.some((f) => f.k === 'api' && /executeScript|registerContentScripts/.test(f.d)) ? 'site' : 'background');

function resolve(path, from, all) {
  const bare = path.replace(/[?#].*$/, '');
  if (bare.startsWith('/')) return all.has(bare.slice(1)) ? bare.slice(1) : null;
  const parts = from.split('/').slice(0, -1);
  for (const p of bare.split('/')) if (p === '..') parts.pop(); else if (p !== '.' && p) parts.push(p);
  const joined = parts.join('/');
  return all.has(joined) ? joined : all.has(joined + '.js') ? joined + '.js' : all.has(bare) ? bare : null;
}

async function messagesFor(json, get, pkg) {
  const locale = typeof json?.default_locale === 'string' && /^[\w-]{2,20}$/.test(json.default_locale) ? json.default_locale : null;
  const path = ['en', 'en_US', locale].filter(Boolean).map((l) => `_locales/${l}/messages.json`).find((p) => pkg.files.has(p));
  if (!path) return {};
  try {
    const raw = parseLoose(decoder.decode(await get(path)));
    return Object.fromEntries(Object.entries(raw).slice(0, 20000).map(([k, v]) => [k.toLowerCase(), v?.message]));
  } catch { return {}; }
}

function lineFinder(source) {
  let starts = null;
  return (p) => {
    if (!starts) { starts = [0]; for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1); }
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= p) lo = mid; else hi = mid - 1; }
    return [lo + 1, p - starts[lo] + 1];
  };
}
function place(fact, source, lines) {
  [fact.l, fact.c] = lines(fact.p);
  fact.x = tidy(source.slice(Math.max(0, fact.p - 50), fact.p + 170));
}
// Hidden characters are shown as marks, so code cannot disguise itself in a report.
export const tidy = (t) => t.replace(/\s+/g, ' ').trim().replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufe00-\ufe0f\u{e0000}-\u{e01ef}]/gu, '\ufffd');

let digest = async (bytes) => {
  if (globalThis.crypto?.subtle) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)); return [...h.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
  let a = 0x811c9dc5, b = 0x1b873593;
  for (let i = 0; i < bytes.length; i++) { a = Math.imul(a ^ bytes[i], 0x01000193); b = Math.imul(b + bytes[i], 0x5bd1e995) ^ (b >>> 15); }
  return (a >>> 0).toString(16) + (b >>> 0).toString(16) + bytes.length.toString(16);
};
export const useDigest = (fn) => { digest = fn; };
