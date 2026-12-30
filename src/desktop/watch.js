// Looks at the installed extensions, keeps copies, and compares when something changed.
import { createHash } from 'node:crypto';
import { findExtensions, deepStamp, browserFolders } from './browsers.js';
import { openPath } from './open.js';
import { takeSnapshot, compare, abilities, describe, digest as shorten, DIGEST } from '../engine/index.js';
import { LOOK } from '../engine/compare.js';
import { ownersOf } from './owners.js';
import { NAME } from '../name.js';

/** People know a Safari extension by the version of its app; the one in its own files is often left as it was. */
const named = (snap, version) => (version ? { ...snap, manifest: { ...snap.manifest, version } } : snap);
const APP_NOTE = `This Safari extension comes inside a Mac app. ${NAME} reads the part that runs in Safari, not the app around it.`;

/**
 * One round. The first time an extension is seen there is nothing to compare it with, so
 * that version only becomes the starting point.
 */
export async function check(library, { folders = browserFolders(), pool, deep = true, now = new Date(), onStep = () => {}, askOwners = ownersOf } = {}) {
  await library.ready();
  const { found, places } = await findExtensions(folders);
  const known = await library.read();
  const result = { looked: found.length, places, first: [], updates: [], problems: [], removed: [], recovered: !!known.recovered };
  const time = now.toISOString();
  const seen = new Set();
  const changes = []; // applied to the library in one go at the end

  let done = 0;
  for (const ext of found) {
    const key = `${ext.engine}:${ext.id}`, place = `${ext.browser}|${ext.profile}`;
    seen.add(`${key}|${place}`);
    const before = known.extensions[key]?.places[place];
    onStep(done++ / found.length, known.extensions[key]?.name ?? ext.id);
    if (before && before.stamp === ext.stamp && !before.gone && !deep) continue;
    try {
      const stamp = await deepStamp(ext.path);
      const digest = createHash('sha256').update(ext.version ? `${ext.version}|${ext.build}\n${stamp}` : stamp).digest('hex').slice(0, 24);
      if (before && before.deep === digest && !before.gone) continue;
      const pkg = await openPath(ext.path);
      const raw = JSON.parse(await textOf(pkg, 'manifest.json'));
      if (raw?.theme) continue;
      const fingerprint = await library.keep(pkg);
      // If the browser was still writing the files, leave it for the next round.
      if (await deepStamp(ext.path) !== stamp) { result.problems.push({ name: ext.id, why: 'was being updated just now; it will be checked next time' }); continue; }
      const snap = named(await library.summary(fingerprint, async () => takeSnapshot(await library.openKept(fingerprint), { study: pool?.study })), ext.version);
      pool?.forget();
      let report = null, id = null;
      if (before?.fingerprint && before.fingerprint !== fingerprint) {
        id = createHash('sha256').update(`${before.fingerprint}>${fingerprint}`).digest('hex').slice(0, 16);
        const old = await library.summary(before.fingerprint, async () => takeSnapshot(await library.openKept(before.fingerprint), { study: pool?.study })).catch(() => null);
        if (old) {
          report = compare(named(old, ext.version && before.version), snap, { engine: ext.engine });
          if (report.from === report.to && (before.build ?? null) === (ext.build ?? null)) silentEdit(report);
          if (ext.engine === 'safari') report.notes.push(APP_NOTE);
        } else result.problems.push({ name: snap.manifest.name, why: 'was updated, but the earlier copy could not be read' });
      }
      changes.push({ key, place, ext, digest, fingerprint, snap, report, id, look: shorten(describe(snap)) });
    } catch (error) {
      result.problems.push({ name: known.extensions[key]?.name ?? ext.id, why: error.name === 'PackageError' ? error.message : `could not be read (${error.code ?? error.message})` });
    }
  }

  // Extensions first seen by an older version of this program have no overview entry yet.
  const looks = new Map();
  for (const e of Object.values(known.extensions)) {
    if (e.look?.v === DIGEST || changes.some((c) => c.key === e.key)) continue;
    const current = e.versions.findLast((v) => v.kept && v.version === e.version);
    if (!current) continue;
    try { looks.set(e.key, shorten(describe(await library.summary(current.fingerprint, async () => takeSnapshot(await library.openKept(current.fingerprint), { study: pool?.study }))))); } catch { /* it stays without one */ }
  }

  const askNow = known.settings.owners ? await owners(changes, known, askOwners, result) : new Map();

  await library.change(async (data) => {
    for (const [key, look] of looks) if (data.extensions[key]) data.extensions[key].look = look;
    for (const { key, place, ext, digest, fingerprint, snap, report, id, look } of changes) {
      const m = snap.manifest;
      const e = data.extensions[key] ??= { key, id: ext.id, engine: ext.engine, name: m.name, firstSeen: time, versions: [], reports: [], places: {} };
      const isNew = !e.places[place];
      e.name = m.name; e.version = m.version; e.can = abilities(m); e.look = look;
      e.places[place] = { browser: ext.browser, browserName: ext.browserName, profile: ext.profileName, version: m.version, stamp: ext.stamp, deep: digest, fingerprint, ...(ext.build !== undefined && { build: ext.build }) };
      const same = e.versions.find((v) => v.fingerprint === fingerprint);
      if (!same) e.versions.push({ version: m.version, fingerprint, seen: time, kept: true });
      else if (ext.engine === 'safari') same.version = m.version; // a new app around the same extension
      const owner = askNow.get(key);
      if (owner) {
        if (report && e.owner && owner !== e.owner) ownerChanged(report, e.owner, owner);
        e.owner = owner;
      }
      if (report) {
        const already = e.reports.some((r) => r.id === id);
        if (!already) {
          e.reports.push({ id, from: report.from, to: report.to, level: report.level, short: report.verdict.short, main: report.findings[0]?.title ?? null, area: report.findings[0]?.area ?? null, date: time, reviewed: report.level < LOOK });
          await library.saveReport(id, { ...report, key, date: time, browser: ext.browserName });
          result.updates.push({ key, name: m.name, id, from: report.from, to: report.to, level: report.level, short: report.verdict.short, main: report.findings[0]?.title ?? null, browser: ext.browserName });
        }
      } else if (isNew) result.first.push({ key, name: m.name, version: m.version, browser: ext.browserName });
    }
    // Only believe an extension is gone if its browser folder is still there.
    const present = new Set(places.map((p) => p.browser));
    for (const e of Object.values(data.extensions)) for (const [place, p] of Object.entries(e.places)) {
      if (seen.has(`${e.key}|${place}`) || p.gone || !present.has(p.browser)) continue;
      p.gone = time;
      result.removed.push({ name: e.name, browser: p.browserName });
    }
    for (const e of Object.values(data.extensions)) {
      const inUse = new Set(Object.values(e.places).map((p) => p.fingerprint));
      const old = e.versions.filter((v) => v.kept && !inUse.has(v.fingerprint)).sort((a, b) => (a.seen < b.seen ? 1 : -1));
      for (const v of old.slice(Math.max(1, data.settings.keep - inUse.size))) v.kept = false;
    }
    data.lastCheck = time;
    data.places = places.map(({ browser, name, profiles, extensions, closed }) => ({ browser, name, profiles, extensions, closed }));
    if (changes.length) await library.tidy(data);
  });
  onStep(1, '');
  return result;
}

const textOf = async (pkg, name) => { const f = pkg.files.get(name); return f ? new TextDecoder().decode(await f.read()).replace(/^\ufeff/, '').replace(/^\s*\/\/.*$/gm, '') : '{}'; };

function insert(report, finding) {
  report.findings.unshift({ evidence: [], level: LOOK, levelName: 'worth a look', area: 'owner', ...finding });
  report.findings.forEach((f, i) => { f.id = i + 1; });
  const n = report.findings.filter((f) => f.level === LOOK).length;
  report.level = LOOK;
  report.verdict = { short: 'Worth a look', text: `${n} ${n === 1 ? 'change' : 'changes'} in this update ${n === 1 ? 'is' : 'are'} worth a look before you carry on using it.` };
}
const silentEdit = (report) => insert(report, { code: 'owner.silent', title: 'Its files changed, but its version number did not', why: 'A normal update always has a new number. Another program on your computer may have edited the files, or you did so yourself.', before: `Version ${report.from}`, after: `Still says version ${report.to}` });
const ownerChanged = (report, from, to) => insert(report, { code: 'owner.store', title: 'The store lists a different developer', why: 'Extensions are sometimes sold. A new owner gets the same access to your browser as the old one had.', before: from, after: to });

async function owners(changes, known, ask, result) {
  const out = new Map();
  for (const c of changes) {
    if (c.ext.engine !== 'firefox' || out.has(c.key)) continue;
    try { const owner = await ask(c.ext.id); if (owner) out.set(c.key, owner); } catch { result.problems.push({ name: c.snap.manifest.name, why: 'its developer could not be looked up at Mozilla just now' }); }
  }
  return out;
}

/** Keep checking. A light look every minute, a thorough one every half hour. */
export function keepWatching(library, { every = 60_000, thorough = 30, onResult = () => {}, onError = () => {}, ...options } = {}) {
  let round = 0, stopped = false, timer = null, running = null;
  const go = async (deep) => {
    if (running) return running;
    // Let go of the reading threads after each round: they hold a lot of memory.
    running = check(library, { ...options, deep }).finally(() => options.pool?.close()).then((r) => { onResult(r); return r; }, (error) => { onError(error); return null; }).finally(() => { running = null; });
    return running;
  };
  const loop = async () => {
    await go(round++ % thorough === 0);
    if (!stopped) timer = setTimeout(loop, every);
  };
  const first = loop();
  return { first, now: () => go(true), stop: () => { stopped = true; clearTimeout(timer); return running; } };
}
