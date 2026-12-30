// Describes a single version: what it can do, where it connects and how it runs code.
// This is a list of facts. A wide reach is normal for many useful extensions.
import { index, pointer, refusedIn, officialUpdates, patternHost, count, andList, MAX_PLACES, NEAR } from './compare.js';
import { isEverySite, readPolicy } from './manifest.js';
import { isLocal, isNumeric } from './address.js';
import { PERMISSIONS, FEATURES, READS, LISTENS, RUNS, ROLE, REACH, trackerName } from './words.js';

export const DIGEST = 1; // raise when digest() changes shape, so stored ones are redone
const WIDE = 3, SOME = 2, SMALL = 1;
const AREAS = ['access', 'data', 'code', 'settings', 'network', 'owner'];
// Often harmless in one version, though worth knowing when an update brings it.
const QUIETER = new Set(['password-fields']);
const COMMON = new Set(['eval', 'new-function', 'timer-text', 'inline-script', 'inject-text']);
const every = (p) => isEverySite(p) && !p.startsWith('file:');

export function describe(snap) {
  const X = index(snap), { m, behaviours, hosts } = X;
  const { inManifest, place, places } = pointer(snap);
  const findings = [], reach = new Set();
  const add = (f) => findings.push({ evidence: [], ...f });
  const inSite = (items) => items.some((i) => i.roles.includes('site'));
  const has = (p) => m.permissions.includes(p);

  // ---- websites ----
  const inPages = m.contentScripts.filter((c) => c.js.length);
  const sites = [...new Set([...m.sites, ...inPages.flatMap((c) => c.matches.filter((p) => p.includes('://') || p === '<all_urls>'))])].filter((p) => !p.startsWith('file:'));
  const all = sites.filter(every), alone = inPages.some((c) => c.matches.some(every));
  if (all.length) {
    reach.add('every-site');
    add({ code: 'sites.all', area: 'access', level: WIDE, title: 'It can see and change every website', why: `${alone ? 'Its code starts by itself in the pages you open' : 'It may do this in any page you open'}, including your email, bank and shops. Ad blockers, password managers and translators need this too.`, evidence: all.slice(0, 3).map(inManifest) });
  } else if (sites.length) {
    const names = [...new Set(sites.map((p) => patternHost(p) ?? p))];
    add({ code: 'sites.some', area: 'access', level: SOME, title: `It can see and change ${names.length <= 2 ? andList(names) : count(names.length, 'website')}`, why: 'It has no access to your other websites.', evidence: sites.slice(0, MAX_PLACES).map(inManifest), items: names.slice(0, 200) });
  }
  if (m.optionalSites.some((p) => !sites.includes(p)) && !all.length) add({ code: 'sites.optional', area: 'access', level: SMALL, title: m.optionalSites.some(every) ? 'It may later ask you for access to every website' : 'It may later ask you for access to more sites', why: 'It gets this only if you agree.', evidence: m.optionalSites.slice(0, 4).map(inManifest) });
  if (inPages.some((c) => c.world === 'MAIN')) add({ code: 'inpage.main', area: 'access', level: SMALL, title: 'Part of it runs as if it were the website', why: 'This lets it change how the page’s own code behaves, and pages can see it too.', evidence: [inManifest('MAIN')] });

  // ---- permissions ----
  for (const p of m.permissions) {
    const words = PERMISSIONS[p];
    const uses = FEATURES.filter(([, w]) => w.needs.includes(p)).flatMap(([, w]) => behaviours.get('api:' + w.id) ?? []).concat(p === 'clipboardRead' ? behaviours.get('reads:clipboard') ?? [] : []);
    const known = FEATURES.some(([, w]) => w.needs.includes(p));
    for (const g of REACH) if (g.needs.includes(p)) reach.add(g.id);
    add({ code: 'permission.' + p, area: 'access', level: words?.level ?? SOME, title: words ? `It can ${words.can}` : `It has a permission we have no words for: ${p}`, why: uses.length ? `The code uses it in ${count(uses.length, 'place')}.` : known ? 'We found no code that uses it directly.' : words ? 'It was given permission for this.' : 'The browser’s documentation explains it.', evidence: [inManifest(p), ...places(uses).slice(0, 3)] });
  }
  const optional = m.optionalPermissions.filter((p) => !has(p) && (PERMISSIONS[p]?.level ?? SOME) > SMALL);
  if (optional.length) add({ code: 'permission.optional', area: 'access', level: SMALL, title: `It may later ask you for ${count(optional.length, 'more permission')}`, why: `It gets this only if you agree. It could ask to ${andList(optional.map((p) => PERMISSIONS[p]?.can ?? `use “${p}”`), 3)}.`, evidence: optional.slice(0, MAX_PLACES).map(inManifest) });

  // ---- what the code does ----
  const refused = refusedIn(m), running = new Map();
  for (const [kind, words] of Object.entries(RUNS)) {
    const items = (behaviours.get('runs:' + kind) ?? []).filter((i) => !refused(kind, i));
    if (!items.length) continue;
    if (kind === 'remote-script') reach.add('code');
    // Ready-made libraries often turn text into code, so by itself that does not stand out.
    const common = COMMON.has(kind), level = common ? SOME : words.level;
    const why = `It ${words.does.replace(', so the update alone does not show what will run', '')}.${common ? ' Many ready-made libraries do this too.' : ''}`;
    const same = running.get(words.title);
    if (!same) running.set(words.title, { kind, level, why, items }); else { same.items.push(...items); if (level > same.level) Object.assign(same, { kind, level, why }); }
  }
  for (const [title, { kind, level, why, items }] of running) add({ code: 'runs.' + kind, area: 'code', level, title, why, evidence: places(items) });
  for (const [, w] of FEATURES) {
    // With a permission of its own it was already named above; without one it cannot work.
    const items = w.needs.length || w.id === 'inject' && has('scripting') ? [] : behaviours.get('api:' + w.id) ?? [];
    if (!items.length || items.every((i) => i.f.maybe)) continue;
    if (w.id === 'capture') reach.add('screen');
    add({ code: 'uses.' + w.id, area: 'data', level: w.level, title: `It ${w.does}`, why: 'We found this in its code.', evidence: places(items) });
  }
  for (const [table, k] of [[READS, 'reads'], [LISTENS, 'listens']]) for (const [d, w] of Object.entries(table)) {
    const items = behaviours.get(`${k}:${d}`);
    if (!items || d === 'clipboard' && has('clipboardRead')) continue;
    if (d === 'clipboard') reach.add('clipboard');
    add({ code: `${k}.${d}`, area: 'data', level: !inSite(items) ? (d === 'clipboard' ? SOME : w.level) : QUIETER.has(d) ? SOME : w.site, title: `It ${w.does}`, why: inSite(items) ? 'This happens inside the web pages you visit.' : 'This happens in the extension’s own part of the browser.', evidence: places(items) });
  }
  const patched = behaviours.get('patches:page-requests');
  if (patched) add({ code: 'patches.requests', area: 'data', level: inSite(patched) ? WIDE : SOME, title: 'It steps in between pages and the internet', why: 'It replaces the function pages use to send and receive data, so it can read or change that data.', evidence: places(patched) });
  const frames = behaviours.get('frames:invisible');
  if (frames) {
    const beside = (kind) => frames.some((i) => (behaviours.get('frames:' + kind) ?? []).some((r) => r.path === i.path && Math.abs(r.f.p - i.f.p) < NEAR));
    const remote = beside('remote') || beside('from-variable') && alone, unsure = beside('from-variable');
    add({ code: 'frames.invisible', area: 'code', level: remote ? WIDE : unsure ? SOME : SMALL, title: remote || unsure ? 'It opens web pages you cannot see' : 'It uses an invisible frame', why: remote || unsure ? 'It creates an invisible frame and loads an address in it. This has honest uses, but is also how fake clicks and shop-referral tricks work.' : 'It creates one for its own use.', evidence: places(frames) });
  }

  // ---- settings ----
  const policy = readPolicy(m.csp.pages), scripts = policy['script-src-elem'] ?? policy['script-src'] ?? policy['default-src'] ?? [];
  const outside = scripts.filter((s) => (/^(https?:|wss?:|\*|data:|blob:)/.test(s) || /^[a-z0-9*.-]+\.[a-z]{2,}/i.test(s)) && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(s));
  const settings = () => [{ ...inManifest('content_security_policy'), code: m.csp.pages.slice(0, 400) }];
  if (outside.length) { reach.add('code'); add({ code: 'settings.policy-remote', area: 'settings', level: WIDE, title: 'It may load code from outside', why: `Its safety settings allow scripts from ${andList(outside, 3)}.`, evidence: settings() }); }
  if (scripts.includes("'unsafe-eval'")) add({ code: 'settings.policy-eval', area: 'settings', level: SOME, title: 'It may turn text into running code', why: 'Its safety settings allow this. Browsers forbid it unless an extension asks.', evidence: settings() });
  if (m.connectable.length) add({ code: 'settings.connect', area: 'settings', level: m.connectable.some(every) ? WIDE : SMALL, title: m.connectable.some(every) ? 'Every website can send it messages' : 'Some websites can send it messages', why: `${m.connectable.some(every) ? 'Any site' : andList(m.connectable.map((p) => patternHost(p) ?? p), 3)} can give the extension instructions or ask it for information.`, evidence: m.connectable.slice(0, 4).map(inManifest) });
  for (const [field, title] of [['searchProvider', 'It changes your search engine'], ['homepageOverride', 'It changes your home page'], ['newTab', 'It replaces your new tab page']]) if (m[field]) add({ code: 'settings.' + field, area: 'settings', level: field === 'newTab' ? SOME : WIDE, title, why: 'What you type or see there goes through a page chosen by the extension.', evidence: [inManifest(m[field])] });
  const rule = (e) => ({ file: e.path, line: null, code: e.text, runs: `rule ${e.rule}` });
  const strips = snap.extra.filter((e) => e.k === 'strips');
  if (strips.length) add({ code: 'rules.strip', area: 'settings', level: strips.some((e) => e.everywhere && /content-security|x-frame/.test(e.d)) ? WIDE : SOME, title: 'It removes safety settings from websites', why: `Websites send ${andList([...new Set(strips.map((e) => e.d))])} to protect their visitors. A rule takes that away${strips.some((e) => e.everywhere) ? ' on every site it can reach' : ''}.`, evidence: strips.filter((e, i) => strips.findIndex((o) => o.path === e.path && o.rule === e.rule) === i).slice(0, MAX_PLACES).map(rule) });
  const headers = ['content-security-policy', 'x-frame-options'].flatMap((h) => behaviours.get('header:' + h) ?? []);
  if (headers.length && !strips.length && (behaviours.has('api:rules') || behaviours.has('api:webRequest'))) add({ code: 'code.strip', area: 'settings', level: SOME, title: 'It touches the safety settings of websites', why: 'Its code names the settings that protect pages from injected code, next to tools that can change them.', evidence: places(headers) });
  const redirects = snap.extra.filter((e) => e.k === 'redirects');
  if (redirects.length) add({ code: 'rules.redirect', area: 'network', level: SOME, title: `It sends some requests to ${andList([...new Set(redirects.map((e) => e.d))], 3)}`, why: 'A rule swaps the address a page asked for with another one.', evidence: redirects.slice(0, MAX_PLACES).map(rule) });

  // ---- addresses ----
  const best = (items) => items.find((i) => i.f.how === 'contact') ?? items.find((i) => i.f.how === 'address');
  const used = [...hosts].filter(([h]) => !isLocal(h)).map(([host, items]) => ({ host, item: best(items), trick: items.find((i) => i.f.trick && /contact|address/.test(i.f.how)) }));
  const odd = used.filter((e) => e.item && (e.trick || isNumeric(e.host)));
  const rest = used.filter((e) => e.item && !odd.includes(e));
  const trackers = rest.filter((e) => trackerName(e.host)), contact = rest.filter((e) => e.item.f.how === 'contact' && !trackers.includes(e));
  const others = [...rest.filter((e) => !trackers.includes(e) && !contact.includes(e)), ...used.filter((e) => !e.item)];
  const shown = (list) => list.slice(0, 8).map((e) => ({ ...place(e.trick ?? e.item ?? hosts.get(e.host)[0]), label: e.host }));
  const names = (list) => list.map((e) => e.host).slice(0, 300);
  if (odd.length) add({ code: 'network.odd', area: 'network', level: WIDE, title: `It contains ${odd.length === 1 ? 'an unusual address' : count(odd.length, 'unusual address', 'unusual addresses')}: ${andList(names(odd), 3)}`, why: odd.some((e) => e.trick) ? 'The address was hidden in the code, so that a simple search would not find it.' : 'It is a bare number instead of a named website.', evidence: shown(odd), items: names(odd) });
  if (contact.length) add({ code: 'network.contact', area: 'network', level: SOME, title: `It connects to ${contact.length > 3 ? count(contact.length, 'address', 'addresses') : andList(names(contact))}`, why: 'Ask yourself whether that fits what the extension is for.', evidence: shown(contact), items: names(contact) });
  if (trackers.length) add({ code: 'network.tracker', area: 'network', level: SOME, title: `It includes ${andList([...new Set(trackers.map((e) => trackerName(e.host)))])}`, why: 'This is a service that measures how people use a product or reports crashes. It may send details about your use to that company.', evidence: shown(trackers), items: names(trackers) });
  if (others.length) add({ code: 'network.mention', area: 'network', level: SMALL, title: `${count(others.length, contact.length + trackers.length + odd.length ? 'other web address' : 'web address', contact.length + trackers.length + odd.length ? 'other web addresses' : 'web addresses')} in the code`, why: 'As links you could click, in messages, or as a list of supported sites. We saw no sign that it connects to them by itself.', evidence: shown(others), items: names(others) });
  if (m.updateUrl && !officialUpdates(m.updateUrl)) add({ code: 'owner.update', area: 'owner', level: SOME, title: 'Its updates do not come from a browser store', why: 'Updates from this address do not go through a store’s checks.', evidence: [inManifest(m.updateUrl)] });

  // ---- hidden or unreadable things ----
  const scrambled = Object.entries(snap.scripts).filter(([, s]) => s.scrambled);
  if (scrambled.length) add({ code: 'hidden.scrambled', area: 'code', level: WIDE, title: 'Some code has been deliberately scrambled', why: `Shortened code is normal, but this goes further: ${andList([...new Set(scrambled.flatMap(([, s]) => s.scrambled.reasons))], 3)}. That makes it hard for anyone to see what it does.`, evidence: scrambled.slice(0, MAX_PLACES).map(([path, s]) => ({ file: path, line: s.scrambled.l, column: s.scrambled.c, code: s.scrambled.x, runs: ROLE[snap.roles[path]?.[0]] ?? null })) });
  const tails = snap.extra.filter((e) => e.k === 'hidden');
  if (tails.length) add({ code: 'hidden.picture', area: 'code', level: tails.some((e) => e.readable || e.d === 'not-a-picture') ? WIDE : SMALL, title: 'Something is tucked inside a picture file', why: 'There is extra data after the picture ends, or the file is not a picture at all. Attackers have hidden code this way; some drawing programs also leave notes there.', evidence: tails.slice(0, MAX_PLACES).map((e) => ({ file: e.path, line: null, code: e.x ?? `${count(e.size, 'extra byte')} that are not readable text` })) });
  for (const type of ['program', 'wasm']) {
    const list = snap.extra.filter((e) => e.k === 'binary' && e.d === type);
    if (list.length) add({ code: 'hidden.' + type, area: 'code', level: type === 'program' ? WIDE : SOME, title: type === 'program' ? 'It contains a computer program' : 'It contains machine-style code (WebAssembly)', why: type === 'program' ? 'Browser extensions do not normally carry programs for your computer.' : 'This runs fast and is used for things like video or encryption. This tool cannot read inside it.', evidence: list.slice(0, MAX_PLACES).map((e) => ({ file: e.path, line: null, code: 'Not readable as text' })) });
  }
  if (snap.problems.length) add({ code: 'hidden.package', area: 'code', level: snap.problems.some((p) => p.kind !== 'huge') ? WIDE : SOME, title: `We could not properly check ${count(snap.problems.length, 'file')}`, why: 'Something about how these files are packed is unusual, so this list is incomplete.', evidence: snap.problems.slice(0, MAX_PLACES).map((p) => ({ file: p.path, line: null, code: `This file ${p.why}.` })) });
  const unread = Object.entries(snap.scripts).filter(([, s]) => s.read !== 'full');
  if (unread.length) add({ code: 'hidden.unread', area: 'code', level: SMALL, title: `We could only skim ${count(unread.length, 'script')}`, why: `The full check did not work (${andList([...new Set(unread.map(([, s]) => s.why))], 2)}), so we only searched the text for the most important signs.`, evidence: unread.slice(0, MAX_PLACES).map(([path]) => ({ file: path, line: 1, code: '' })) });

  findings.sort((x, y) => y.level - x.level || AREAS.indexOf(x.area) - AREAS.indexOf(y.area));
  findings.forEach((f, i) => { f.id = i + 1; });
  return {
    schema: 'knotring/look@1', name: m.name, version: m.version, by: m.developer ?? m.author ?? null, firefox: !!m.geckoId,
    level: findings[0]?.level ?? 0, findings, reach: REACH.filter((g) => reach.has(g.id)).map((g) => g.id), files: Object.keys(snap.files).length,
  };
}

/** The little that the overview of all extensions needs. */
export const digest = (look) => ({ v: DIGEST, reach: look.reach, level: look.level, titles: look.findings.filter((f) => f.level === WIDE).map((f) => f.title).slice(0, 30), some: look.findings.filter((f) => f.level === SOME).length });
