// The command line. Without any words it opens the page, which is what most people want.
import { parseArgs } from 'node:util';
import { writeFile, readFile, open as openFile } from 'node:fs/promises';
import path from 'node:path';
import { NAME, COMMAND, VERSION } from '../name.js';
import { takeSnapshot, compare, compareVersions, describe, LOOK } from '../engine/index.js';
import { openPath } from './open.js';
import { Pool } from './pool.js';
import { Library, dataFolder } from './library.js';
import { check, keepWatching } from './watch.js';
import { serve } from './server.js';
import { openInBrowser, notify, setStartup, startsUp } from './system.js';
import { loadPage } from './page.js';
import { askNews, NEWS_PAGE } from './news.js';

const HELP = `${NAME} ${VERSION}: see what a browser extension update really changed.

  ${COMMAND}                       Open your extensions in the browser and keep watching
  ${COMMAND} compare OLD NEW       Compare two versions (.crx, .xpi, .zip or a folder)
  ${COMMAND} look FILE             Show what one extension can do. Also works with
                                 the name of a watched extension
  ${COMMAND} check                 Look at installed extensions once
  ${COMMAND} watch                 Keep looking, without opening a page
  ${COMMAND} list                  Show watched extensions and their updates
  ${COMMAND} show NUMBER           Show one update report again (numbers come from "list")
  ${COMMAND} copy NAME VERSION FOLDER   Save a kept older version as a folder
  ${COMMAND} startup on|off        Start with this computer
  ${COMMAND} forget --yes          Delete every private copy and report

Options
  --json             Machine-readable output
  --html FILE        compare, show, look: also save the report as a page
  --all              compare, show, look: include the small things
  --fail-on LEVEL    compare: exit with code 3 if there is a change at this level
                     or higher (look, know or routine)
  --no-open          Do not open the browser
  --quiet            Say nothing unless something is wrong

This tool shows what changed. It never says an extension is safe or dangerous.
`;
const LEVEL = { look: 3, know: 2, routine: 1 };

// Names and code come from strangers: strip anything that could control the terminal.
const clean = (t) => String(t).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '\ufffd');

// Stop quietly when the reader goes away, as with "| head".
process.stdout.on('error', (error) => { if (error.code === 'EPIPE') process.exit(0); throw error; });

export async function main(argv, io = { out: (t) => process.stdout.write(t), err: (t) => process.stderr.write(t), colour: process.stdout.isTTY && !process.env.NO_COLOR, width: process.stdout.columns }) {
  let values, words;
  try {
    ({ values, positionals: words } = parseArgs({ args: argv, allowPositionals: true, options: { json: { type: 'boolean' }, html: { type: 'string' }, all: { type: 'boolean' }, 'fail-on': { type: 'string' }, 'no-open': { type: 'boolean' }, quiet: { type: 'boolean' }, yes: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } }));
    if (values['fail-on'] && !LEVEL[values['fail-on']]) throw new Error('--fail-on needs look, know or routine');
  } catch (error) { io.err(`${error.message}\nTry "${COMMAND} --help".\n`); return 2; }
  if (values.help || words[0] === 'help') { io.out(HELP); return 0; }
  if (values.version) { io.out(`${VERSION}\n`); return 0; }

  const [command = 'open', ...rest] = words;
  const library = new Library(dataFolder());
  const run = { open: () => openPage(library, values, io), compare: () => compareTwo(rest, values, io), look: () => lookAt(library, rest, values, io), check: () => checkOnce(library, values, io), watch: () => watch(library, values, io), list: () => list(library, values, io), show: () => show(library, rest, values, io), copy: () => copyOut(library, rest, io), startup: () => startup(rest, io), forget: () => forget(library, values, io) }[command];
  if (!run) { io.err(`"${clean(command)}" is not something ${NAME} can do.\nTry "${COMMAND} --help".\n`); return 2; }
  try { return await run(); } catch (error) {
    const expected = error.name === 'PackageError' || ['ENOENT', 'EACCES', 'EEXIST', 'ENOSPC', 'EPERM'].includes(error.code);
    const text = error.code === 'EEXIST' ? 'That folder already exists. Choose a new name so nothing is overwritten.' : expected ? error.message : error.stack;
    if (values.json) io.out(JSON.stringify({ error: error.message }) + '\n'); else io.err(`${clean(text)}\n`);
    return 1;
  }
}

async function compareTwo(files, values, io) {
  if (files.length !== 2) { io.err(`Give two versions to compare:\n  ${COMMAND} compare old.crx new.crx\n`); return 2; }
  const pool = new Pool();
  try {
    const packages = await Promise.all(files.map(openPath));
    const [a, b] = await Promise.all(packages.map((p) => takeSnapshot(p, { study: pool.study })));
    const report = compare(a, b);
    await output(report, values, io);
    return values['fail-on'] && report.level >= LEVEL[values['fail-on']] ? 3 : 0;
  } finally { await pool.close(); }
}

async function lookAt(library, [what], values, io) {
  if (!what) { io.err(`Example: ${COMMAND} look extension.crx\n`); return 2; }
  const e = Object.values((await library.read()).extensions).find((x) => x.id === what || x.name.toLowerCase() === what.toLowerCase());
  const kept = e?.versions.findLast((v) => v.kept && v.version === e.version);
  const pool = new Pool();
  try {
    const look = describe(await takeSnapshot(kept ? await library.openKept(kept.fingerprint) : await openPath(what), { study: pool.study }));
    if (kept) { look.version = e.version; look.safari = e.engine === 'safari'; }
    await output(look, values, io, lookText);
    return 0;
  } finally { await pool.close(); }
}

async function output(report, values, io, words = asText) {
  if (values.html) {
    const page = (await loadPage()).replace('{"mode":"page"}', () => JSON.stringify({ mode: 'report', report }).replace(/</g, '\\u003c'));
    await writeFile(values.html, page);
  }
  if (values.json) io.out(JSON.stringify(report, null, 2) + '\n'); else if (!values.quiet) io.out(words(report, values.all, io));
  if (values.html && !values.json && !values.quiet) io.out(`Saved ${clean(path.resolve(values.html))}\n`);
}

function painter(io) {
  const paint = (code, t) => (io.colour ? `\u001b[${code}m${t}\u001b[0m` : t);
  const width = Math.min(96, io.width || 88);
  const wrap = (t, pad) => { const out = []; let line = pad; for (const w of clean(t).split(/\s+/)) { if (line.length + w.length > width && line.trim()) { out.push(line.trimEnd()); line = pad; } line += w + ' '; } return [...out, line.trimEnd()].join('\n'); };
  const where = (e) => [paint(2, `    ${clean(e.file)}${e.line ? `:${e.line}${e.column ? `:${e.column}` : ''}` : ''}${e.runs ? ` (${clean(e.runs)})` : ''}`), ...(e.code ? [paint(2, `      ${clean(e.code).slice(0, width - 8)}`)] : [])];
  return { paint, wrap, where };
}

function lookText(look, all, io) {
  const { paint, wrap, where } = painter(io);
  const lines = [paint(1, `${clean(look.name)}  ${clean(look.version)}`), look.level > 1 ? 'What it can do. A wide reach is normal for many useful extensions.' : 'It has no special abilities.'];
  for (const [level, name] of [[3, 'WHAT STANDS OUT'], [2, 'WHAT ELSE IT DOES'], [1, 'SMALL THINGS']]) {
    const list = look.findings.filter((f) => f.level === level);
    if (!list.length) continue;
    if (level === 1 && !all) { lines.push('', paint(2, `${list.length} small ${list.length === 1 ? 'thing' : 'things'} not shown (add --all).`)); continue; }
    lines.push('', paint(1, name));
    for (const f of list) lines.push('', `  ${paint(1, clean(f.title))}`, wrap(f.why, '  '), ...f.evidence.slice(0, 2).flatMap(where));
  }
  return lines.join('\n') + '\n\n';
}

function asText(r, all, io) {
  const { paint, wrap, where } = painter(io);
  const tint = { 3: '1;31', 2: '1;33', 1: '2' }, names = { 3: 'WORTH A LOOK', 2: 'GOOD TO KNOW', 1: 'ROUTINE' };
  const lines = [paint(1, `${clean(r.name)}  ${clean(r.from)} -> ${clean(r.to)}`), wrap(r.verdict.text, ''), ...r.notes.map((n) => wrap(`Note: ${n}`, ''))];
  for (const level of [3, 2, 1]) {
    const list = r.findings.filter((f) => f.level === level);
    if (!list.length) continue;
    if (level === 1 && !all) { lines.push('', paint(2, `${list.length} routine ${list.length === 1 ? 'change' : 'changes'} not shown (add --all).`)); continue; }
    lines.push('', paint(tint[level], names[level]));
    for (const f of list) {
      lines.push('', `  ${paint(1, clean(f.title))}`, wrap(f.why, '  '));
      if (f.before) lines.push(wrap(f.after ? `Before: ${f.before}  Now: ${f.after}` : f.before.endsWith('.') ? f.before : `Before: ${f.before}`, '    '));
      lines.push(...f.evidence.slice(0, 3).flatMap(where));
    }
  }
  if (r.lighter.length) lines.push('', 'It gave something up', ...r.lighter.map((t) => wrap(t, '  ')));
  return lines.join('\n') + '\n\n';
}

const pageAnswer = (r) => ({ looked: r.looked, first: r.first, updates: r.updates, removed: r.removed, problems: r.problems });
function tell(r, io) {
  if (r.recovered) io.out('The list of extensions was damaged. It was set aside and a new one was started.\n');
  if (!r.looked && !r.places.length) io.out('No browser with extensions was found in the usual places.\n');
  if (r.first.length) io.out(`${r.first.length} seen for the first time. Saved as the starting point; the next update will be compared with it:\n${r.first.map((e) => `  ${clean(e.name)} ${clean(e.version)} (${e.browser})\n`).join('')}`);
  for (const u of r.updates) io.out(`${u.level === LOOK ? '!' : '-'} ${clean(u.name)} ${clean(u.from)} -> ${clean(u.to)}: ${u.short}${u.main && u.level > 1 ? `. ${clean(u.main)}` : ''}\n`);
  for (const x of r.removed) io.out(`- ${clean(x.name)} was removed from ${x.browser}\n`);
  const closed = r.places.flatMap((p) => p.closed ?? []);
  if (closed.length && (r.first.length || !r.looked)) io.out(`Safari extensions of the older kind, which cannot be read: ${clean(closed.join(', '))}\n`);
  for (const p of r.problems) io.err(`  ${clean(p.name)} ${clean(p.why)}\n`);
}

async function checkOnce(library, values, io) {
  const pool = new Pool();
  try {
    const r = await check(library, { pool });
    if (values.json) io.out(JSON.stringify(pageAnswer(r), null, 2) + '\n');
    else if (!values.quiet || r.updates.some((u) => u.level === LOOK)) { tell(r, io); if (!values.quiet) io.out(`Looked at ${r.looked} installed ${r.looked === 1 ? 'extension' : 'extensions'}.\n`); }
    return 0;
  } finally { await pool.close(); }
}

function watcher(library, pool, values, io) {
  return keepWatching(library, { pool, onError: (e) => io.err(`${clean(e.message)}\n`), onResult: async (r) => {
    if (r.updates.length || r.first.length || r.removed.length) { if (values.json) io.out(JSON.stringify(pageAnswer(r)) + '\n'); else if (!values.quiet) tell(r, io); }
    const look = r.updates.filter((u) => u.level === LOOK);
    if (look.length && (await library.read()).settings.notify) notify(look.length === 1 ? `${look[0].name} was updated` : `${look.length} extension updates are worth a look`, look.length === 1 ? look[0].main : look.map((u) => u.name).join(', '));
    const fresh = await askNews(library).catch(() => null);
    if (fresh) { if (!values.json && !values.quiet) io.out(`${NAME} ${fresh} is out: ${NEWS_PAGE}\n`); if ((await library.read()).settings.notify) notify(`${NAME} ${fresh} is out`, 'You can get it on the download page.'); }
  } });
}
const untilStopped = () => new Promise((resolve) => { for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, resolve); });

/** Only one program should watch at a time; a second one just opens the page of the first. */
async function claim(library) {
  await library.ready();
  const file = library.at('running.json');
  for (let i = 0; i < 2; i++) {
    try { const h = await openFile(file, 'wx', 0o600); await h.writeFile(JSON.stringify({ pid: process.pid })); await h.close(); return { file }; } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let other = null;
      try { other = JSON.parse(await readFile(file, 'utf8')); process.kill(other.pid, 0); return { other }; } catch (e) { if (e.code === 'EPERM') return { other }; const { rm } = await import('node:fs/promises'); await rm(file, { force: true }); }
    }
  }
  return {};
}

async function openPage(library, values, io) {
  const page = await loadPage();
  const mine = await claim(library);
  const other = mine.other?.address;
  if (other && await fetch(other, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false)) {
    if (!values['no-open']) await openInBrowser(other);
    io.out(`${NAME} is already running. Its page is at\n${other}\n`);
    return 0;
  }
  const pool = new Pool();
  let watching = null;
  const server = await serve({ library, page, actions: { check: () => watching?.now(), news: () => askNews(library).catch(() => null) } });
  if (mine.file) await library.write('running.json', JSON.stringify({ pid: process.pid, address: server.address }));
  if (!mine.other) watching = watcher(library, pool, { ...values, quiet: true }, io);
  else watching = { now: () => check(library, { pool }), stop: async () => {} }; // a quiet watcher is already on duty
  io.out(`${NAME} is open in your browser. If not, go to\n${server.address}\nKeep this window open while you use the page. Press Ctrl+C to stop.\n`);
  if (!values['no-open']) await openInBrowser(server.address);
  await untilStopped();
  await server.close(); await watching.stop(); await pool.close();
  if (mine.file) { const { rm } = await import('node:fs/promises'); await rm(mine.file, { force: true }); }
  return 0;
}

async function watch(library, values, io) {
  const mine = await claim(library);
  if (mine.other) { if (!values.quiet) io.out(`${NAME} is already watching.\n`); return 0; }
  const pool = new Pool(1), watching = watcher(library, pool, values, io);
  if (!values.quiet && !values.json) io.out('Watching. Press Ctrl+C to stop.\n');
  await untilStopped();
  await watching.stop(); await pool.close();
  if (mine.file) { const { rm } = await import('node:fs/promises'); await rm(mine.file, { force: true }); }
  return 0;
}

const reportsOf = (data) => Object.values(data.extensions).flatMap((e) => e.reports.map((r) => ({ name: e.name, ...r }))).sort((a, b) => (a.date < b.date ? 1 : -1));
async function list(library, values, io) {
  const data = await library.read();
  if (values.json) { io.out(JSON.stringify({ lastCheck: data.lastCheck, extensions: Object.values(data.extensions) }, null, 2) + '\n'); return 0; }
  const all = Object.values(data.extensions).sort((a, b) => a.name.localeCompare(b.name));
  if (!all.length) { io.out(`Nothing is being watched yet. Run "${COMMAND} check" first.\n`); return 0; }
  io.out('Extensions\n');
  for (const e of all) io.out(`  ${clean(e.name)} ${clean(e.version)} (${[...new Set(Object.values(e.places).map((p) => p.browserName + (p.gone ? ', removed' : '')))].join('; ')}), ${e.versions.length} ${e.versions.length === 1 ? 'version' : 'versions'} seen\n`);
  const reports = reportsOf(data);
  io.out(reports.length ? '\nUpdates, newest first\n' : '\nNo updates yet.\n');
  reports.forEach((r, i) => io.out(`  ${String(i + 1).padStart(3)}  ${r.date.slice(0, 10)}  ${clean(r.name)} ${clean(r.from)} -> ${clean(r.to)}: ${r.short}\n`));
  return 0;
}

async function show(library, [number], values, io) {
  const r = reportsOf(await library.read())[Number(number) - 1];
  const report = r && await library.report(r.id);
  if (!report) { io.err(`There is no update with that number. Run "${COMMAND} list" to see them.\n`); return 2; }
  await output(report, values, io);
  return 0;
}

async function copyOut(library, [name, version, folder], io) {
  if (!folder) { io.err(`Example: ${COMMAND} copy "Dark Reader" 4.9.1 dark-reader-old\n`); return 2; }
  const e = Object.values((await library.read()).extensions).filter((x) => x.id === name || x.name.toLowerCase() === name.toLowerCase());
  const v = e.flatMap((x) => x.versions).filter((x) => x.kept && x.version === version).at(-1);
  if (!v) { const kept = e.flatMap((x) => x.versions).filter((x) => x.kept).map((x) => x.version).sort(compareVersions); io.err(e.length ? `That version is not kept. Kept versions: ${clean(kept.join(', '))}\n` : 'No watched extension has that name.\n'); return 2; }
  const n = await library.copyOut(v.fingerprint, folder);
  io.out(`Saved ${n} files in ${clean(path.resolve(folder))}\nChrome, Edge and Brave can load it from their extensions page with "Developer mode" and "Load unpacked". It will no longer update itself.\n`);
  return 0;
}

async function startup([word], io) {
  if (word !== 'on' && word !== 'off') { io.out(`Starting with this computer is ${await startsUp() ? 'on' : 'off'}. Use "${COMMAND} startup on" or "off".\n`); return word ? 2 : 0; }
  const file = await setStartup(word === 'on');
  io.out(word === 'on' ? `${NAME} will start when you sign in. This is done by the file\n${file}\n` : `${NAME} will no longer start by itself.\n`);
  return 0;
}

async function forget(library, values, io) {
  if (!values.yes) { io.out(`This deletes every private copy and report in\n${library.folder}\nYour browsers and extensions are not touched. To go ahead: ${COMMAND} forget --yes\n`); return 2; }
  await library.forgetAll();
  io.out('Everything was deleted. The next check starts from the beginning.\n');
  return 0;
}
