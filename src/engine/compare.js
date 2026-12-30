// Compares two snapshots and explains the differences that change what an extension can do.
import { siteOf, isNumeric, isLocal, hostOf } from './address.js';
import { isEverySite, readPolicy } from './manifest.js';
import { PERMISSIONS, FEATURES, READS, LISTENS, RUNS, ROLE, trackerName } from './words.js';

export const LOOK = 3, KNOW = 2, ROUTINE = 1;
export const LEVELS = { 3: 'worth a look', 2: 'good to know', 1: 'routine' };
export const NEAR = 1500; // characters: "in the same piece of code"
export const MAX_PLACES = 5;

const minus = (a, b) => { const s = new Set(b); return a.filter((x) => !s.has(x)); };
export const count = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const andList = (items, max = 4) => {
  const shown = items.slice(0, max), rest = items.length - shown.length;
  if (rest) return `${shown.join(', ')} and ${rest} more`;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
};
const lower = (t) => t.charAt(0).toLowerCase() + t.slice(1);
export const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function compareVersions(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

/**
 * In the extension's own pages the browser refuses to turn text into code unless the safety
 * settings allow it. Libraries often carry such code without it ever working.
 */
export function refusedIn(m) {
  const mayEval = Object.values(m.csp).some((p) => p?.includes("'unsafe-eval'"));
  return (kind, item) => !mayEval && !m.csp.sandbox && /^(eval|new-function|timer-text)$/.test(kind) && item.roles.length > 0 && !item.roles.includes('site');
}
export const officialUpdates = (u) => /^https?:\/\/(clients2\.google\.com\/service\/update2|edge\.microsoft\.com\/extensionwebstorebase|extensionupdater\.operacdn|versioncheck(-bg)?\.addons\.mozilla\.org)/.test(u ?? '');

/** Ways to show where in a version something was seen. */
export function pointer(snap) {
  const text = snap.manifestText;
  const inManifest = (value) => {
    const at = text.indexOf(JSON.stringify(value));
    const line = at < 0 ? 1 : text.slice(0, at).split('\n').length;
    return { file: 'manifest.json', line, code: at < 0 ? String(value) : text.slice(Math.max(0, text.lastIndexOf('\n', at)), at + String(value).length + 3).replace(/\s+/g, ' ').trim().slice(-300) };
  };
  const place = ({ path, roles, f }) => ({ file: path, line: f.l, column: f.c, code: f.x, runs: roles.map((r) => ROLE[r])[0] ?? null, ...(f.u && { address: f.u }) });
  return { inManifest, place, places: (items) => rank(items).slice(0, MAX_PLACES).map(place) };
}

/** Everything a snapshot does, arranged for looking up. */
export function index(snap) {
  const behaviours = new Map(), hosts = new Map(), shapes = new Set();
  const put = (map, key, item) => { const l = map.get(key); if (l) l.push(item); else map.set(key, [item]); };
  const take = (path, facts) => {
    const roles = snap.roles[path] ?? [];
    for (const f of facts) {
      const item = { path, roles, f };
      if (f.k === 'host') put(hosts, f.d, item);
      else if (f.k === 'api') {
        const feature = FEATURES.find(([pattern, w]) => pattern.test(f.d) && !w.free?.test(f.d))?.[1];
        if (feature) put(behaviours, `api:${feature.id}`, item);
      } else put(behaviours, `${f.k}:${f.d}`, item);
    }
  };
  for (const path in snap.scripts) { take(path, snap.scripts[path].facts); for (const s of snap.scripts[path].shapes) shapes.add(s); }
  for (const path in snap.pages) take(path, snap.pages[path].facts);
  const m = snap.manifest;
  const named = new Set([...hosts.keys()].map(siteOf));
  for (const p of [...m.sites, ...m.optionalSites, m.homepage ?? '', ...m.connectable, ...Object.values(m.csp).join(' ').split(/\s+/)]) { const h = patternHost(p); if (h) named.add(siteOf(h)); }
  return { snap, m, behaviours, hosts, shapes, named };
}
export const patternHost = (p) => /^(?:\*|https?|wss?):\/\/(?:\*\.)?([a-z0-9.-]+\.[a-z]{2,})/i.exec(p ?? '')?.[1]?.toLowerCase() ?? null;

function covers(old, pattern) {
  if (old === pattern) return true;
  if (isEverySite(old)) return !/^file:/.test(pattern) || old === '<all_urls>' || /^file:/.test(old);
  const a = /^(\*|[a-z]+):\/\/([^/]*)(\/.*)?$/i.exec(old), b = /^(\*|[a-z]+):\/\/([^/]*)(\/.*)?$/i.exec(pattern);
  if (!a || !b) return false;
  const [hostA, hostB] = [a[2], b[2]];
  const hostOk = hostA === hostB || hostA.startsWith('*.') && (hostB === hostA.slice(2) || hostB.endsWith(hostA.slice(1)));
  return hostOk && ((a[3] ?? '/*') === '/*' || a[3] === b[3]);
}

export function compare(oldSnap, newSnap, { engine } = {}) {
  const A = index(oldSnap), B = index(newSnap);
  const from = A.m.version, to = B.m.version;
  const findings = [], lighter = [], notes = [];
  const missing = `Not in version ${from}.`;
  const add = (f) => { findings.push({ evidence: [], before: missing, ...f }); return findings.at(-1); };
  const { inManifest, place, places } = pointer(newSnap);

  // ---- who is behind it ----
  if (oldSnap.signer.id && newSnap.signer.id && oldSnap.signer.id !== newSnap.signer.id) {
    notes.push('These two files belong to different extensions (their store ids differ), so most differences below may only mean that.');
  } else if (A.m.key && B.m.key && A.m.key !== B.m.key) {
    add({ code: 'owner.key', area: 'owner', level: LOOK, title: 'Built with a different owner key', why: 'The key that identifies the owner of this extension is not the same as before. That normally never changes.', evidence: [inManifest('key')], before: 'A different key' });
  }
  if (A.m.geckoId && B.m.geckoId && A.m.geckoId !== B.m.geckoId) notes.push(`The two files have different Firefox ids (${A.m.geckoId} and ${B.m.geckoId}).`);
  if (compareVersions(from, to) > 0) notes.push(`Version ${from} is newer than ${to}. You may have put the files in the wrong order.`);
  for (const [field, label] of [['author', 'author'], ['developer', 'developer']]) {
    if (A.m[field] !== B.m[field] && B.m[field] && A.m[field]) add({ code: 'owner.' + field, area: 'owner', level: shareName(A.m[field], B.m[field]) ? KNOW : LOOK, title: `The named ${label} changed`, why: shareName(A.m[field], B.m[field]) ? 'The new text still includes a name from before, so this may just be an update of the credits.' : 'Extensions are sometimes sold. A new owner gets the same access to your browser as the old one had.', evidence: [inManifest(B.m[field])], before: A.m[field], after: B.m[field] });
  }
  if (A.m.name !== B.m.name) add({ code: 'owner.name', area: 'owner', level: similar(A.m.name, B.m.name) ? ROUTINE : KNOW, title: 'The extension has a new name', why: 'This can be a simple rebrand, or a sign that somebody else runs it now.', evidence: [inManifest(newSnap.manifestText.includes('__MSG_') ? 'name' : B.m.name)], before: A.m.name, after: B.m.name });
  const homes = [A.m.homepage, B.m.homepage].map((u) => hostOf(u ?? '')?.host ?? null);
  if (homes[0] && homes[1] && siteOf(homes[0]) !== siteOf(homes[1])) add({ code: 'owner.homepage', area: 'owner', level: KNOW, title: 'The home page moved to another site', why: 'A project can move house, but this also happens when an extension changes hands.', evidence: [inManifest(B.m.homepage)], before: A.m.homepage, after: B.m.homepage });
  if (A.m.updateUrl !== B.m.updateUrl && B.m.updateUrl && !officialUpdates(B.m.updateUrl)) add({ code: 'owner.update', area: 'owner', level: LOOK, title: 'Future updates come from a different place', why: 'Updates from this address do not go through a browser store’s checks.', evidence: [inManifest(B.m.updateUrl)], before: A.m.updateUrl ?? 'The browser store', after: B.m.updateUrl });

  // ---- permissions ----
  const usedBy = (permission) => FEATURES.filter(([, w]) => w.needs.includes(permission)).flatMap(([, w]) => B.behaviours.get('api:' + w.id) ?? []).concat(permission === 'clipboardRead' ? B.behaviours.get('reads:clipboard') ?? [] : []);
  const explained = new Set();
  const added = minus(B.m.permissions, A.m.permissions);
  for (const p of added) {
    const words = PERMISSIONS[p];
    const wasOptional = A.m.optionalPermissions.includes(p);
    const uses = usedBy(p);
    for (const [, w] of FEATURES) if (w.needs.includes(p)) explained.add(w.id);
    const chromium = !B.m.geckoId && engine !== 'safari';
    add({
      code: 'permission.' + p, area: 'access', level: wasOptional ? Math.min(KNOW, words?.level ?? KNOW) : words?.level ?? KNOW,
      title: words ? `It can now ${words.can}` : `It asks for a new permission: ${p}`,
      why: `${words?.quiet && chromium && words.level > 1 ? 'Chrome does not ask you about this permission when an update adds it. ' : ''}${uses.length ? `The code uses it in ${count(uses.length, 'place')}.` : /^declarativeNetRequest/.test(p) && B.m.rules.length ? 'It comes with a list of rules for this.' : words?.level > 1 ? 'We found no code that uses it directly yet.' : ''}`.trim() || 'A common permission.',
      evidence: [inManifest(p), ...places(uses).slice(0, 3)], before: wasOptional ? 'It could only ask you for this' : missing, technical: `permission "${p}"`,
    });
  }
  const optional = minus(B.m.optionalPermissions, [...A.m.optionalPermissions, ...A.m.permissions]).filter((p) => (PERMISSIONS[p]?.level ?? 2) > 1);
  if (optional.length) add({ code: 'permission.optional', area: 'access', level: ROUTINE, title: `It may later ask you for ${count(optional.length, 'more permission')}`, why: `Nothing changes unless you agree. It could ask to ${andList(optional.map((p) => PERMISSIONS[p]?.can ?? `use “${p}”`), 3)}.`, evidence: optional.map(inManifest) });
  for (const p of minus(A.m.permissions, B.m.permissions)) if (!B.m.optionalPermissions.includes(p) && (PERMISSIONS[p]?.level ?? 1) > 1) lighter.push(`It can no longer ${PERMISSIONS[p].can}.`);

  // ---- websites ----
  const allSites = (m) => [...m.sites, ...m.contentScripts.flatMap((c) => c.matches.filter((p) => p.includes('://') || p === '<all_urls>'))];
  const oldSites = allSites(A.m), hadAll = oldSites.some(isEverySite);
  const newSites = [...new Set(allSites(B.m))].filter((p) => !oldSites.some((o) => covers(o, p)));
  const everywhere = newSites.filter(isEverySite);
  if (everywhere.length && !hadAll) {
    add({ code: 'sites.all', area: 'access', level: LOOK, title: 'It can now see and change every website', why: 'Before this update it was limited to certain sites. Now that includes your email, bank and shops.', evidence: everywhere.slice(0, 3).map(inManifest), before: oldSites.length ? andList(oldSites, 6) : 'No websites' });
  } else if (newSites.length) {
    const names = [...new Set(newSites.map((p) => patternHost(p) ?? p))];
    add({ code: 'sites.more', area: 'access', level: KNOW, title: `It can now work on ${names.length === 1 ? names[0] : count(names.length, 'more site')}`, why: 'It can read and change what you see there.', evidence: newSites.slice(0, 8).map(inManifest), before: oldSites.length ? `${count(oldSites.length, 'site rule')} before` : 'No websites', items: names.slice(0, 200) });
  }
  if (hadAll && !allSites(B.m).some(isEverySite)) lighter.push('It no longer has access to every website.');
  const moreOptional = minus(B.m.optionalSites, [...A.m.optionalSites, ...A.m.sites]).filter((p) => ![...A.m.optionalSites, ...oldSites].some((o) => covers(o, p)));
  if (moreOptional.length) add({ code: 'sites.optional', area: 'access', level: ROUTINE, title: 'It may later ask you for access to more sites', why: 'Nothing changes unless you agree.', evidence: moreOptional.slice(0, 4).map(inManifest) });

  // ---- scripts placed in web pages ----
  const oldMatches = A.m.contentScripts.flatMap((c) => c.matches);
  const freshInPages = B.m.contentScripts.filter((c) => c.js.length && c.matches.some((p) => !oldMatches.some((o) => covers(o, p))));
  if (freshInPages.length && !(everywhere.length && !hadAll) && !newSites.some((p) => freshInPages.some((c) => c.matches.includes(p)))) {
    const wide = freshInPages.some((c) => c.matches.some(isEverySite));
    add({ code: 'inpage.new', area: 'access', level: wide ? LOOK : KNOW, title: wide ? 'It now runs inside every web page by itself' : 'It now runs inside more pages by itself', why: wide ? 'It already had access to all sites, but did not automatically run in each page before.' : 'It already had access to these sites. Now its code starts there on its own.', evidence: freshInPages.slice(0, 4).map((c) => ({ ...inManifest(c.matches.find((p) => !oldMatches.some((o) => covers(o, p)))), code: `${andList(c.matches, 3)} → ${andList(c.js, 3)}` })), before: oldMatches.length ? andList(oldMatches, 4) : 'It did not run in pages by itself' });
  }
  const inMain = (m) => m.contentScripts.some((c) => c.world === 'MAIN');
  if (inMain(B.m) && !inMain(A.m)) add({ code: 'inpage.main', area: 'access', level: KNOW, title: 'Part of it now runs as if it were the website', why: 'This lets it change how the page’s own code behaves, and pages can see it too.', evidence: [inManifest('MAIN')] });

  // ---- safety settings ----
  policyChanges(A.m.csp.pages, B.m.csp.pages, B.m, add, inManifest, lighter);
  const talk = B.m.connectable.filter((p) => !A.m.connectable.some((o) => covers(o, p)));
  if (talk.length) add({ code: 'settings.connect', area: 'settings', level: talk.some(isEverySite) ? LOOK : KNOW, title: 'More websites can send it messages', why: 'These sites can give the extension instructions or ask it for information.', evidence: talk.slice(0, 4).map(inManifest), before: A.m.connectable.length ? andList(A.m.connectable) : 'No websites could' });
  for (const [field, title] of [['searchProvider', 'It changes your search engine'], ['homepageOverride', 'It changes your home page'], ['newTab', 'It replaces your new tab page']]) {
    const [x, y] = [A.m[field], B.m[field]];
    if (y && !x || y && x && hostOf(x)?.host !== hostOf(y)?.host) add({ code: 'settings.' + field, area: 'settings', level: LOOK, title, why: 'What you type or see there will go through a page chosen by the extension.', evidence: [inManifest(y)], before: x ?? 'It left this alone' });
  }

  // ---- behaviour in code ----
  const newShape = (item) => !item.f.s || !A.shapes.has(item.f.s);
  const oldFiles = new Set(Object.values(oldSnap.files).map((f) => f.hash));
  const inChanged = (item) => !oldFiles.has(newSnap.files[item.path]?.hash);
  /** Items for a behaviour that are really new, with how new they are. */
  const fresh = (key) => {
    const now = B.behaviours.get(key), then = A.behaviours.get(key);
    if (!now) return null;
    const changed = now.filter((i) => inChanged(i) && newShape(i));
    if (!then) return { how: 'first', items: changed.length ? changed : now };
    const shapesThen = new Set(then.map((i) => i.f.s)), rolesThen = new Set(then.flatMap((i) => i.roles));
    const extra = changed.filter((i) => !shapesThen.has(i.f.s));
    const moved = extra.filter((i) => i.roles.length && !i.roles.some((r) => rolesThen.has(r)));
    if (moved.length) return { how: 'moved', items: moved };
    return extra.length && now.length > then.length ? { how: 'more', items: extra } : null;
  };
  const stands = (how, level) => (how === 'first' ? level : how === 'moved' ? Math.min(level, KNOW) : ROUTINE);
  const beforeText = (how) => (how === 'first' ? `Version ${from} did not do this.` : how === 'moved' ? 'It did this before, but in another part of the extension.' : 'It already did this elsewhere in its code.');
  const sensitive = []; // new or old, used below to judge new addresses standing next to them

  const refused = refusedIn(B.m);

  const running = new Map();
  for (const [kind, words] of Object.entries(RUNS)) {
    for (const item of B.behaviours.get('runs:' + kind) ?? []) if (words.level === LOOK && !refused(kind, item)) sensitive.push({ ...item, does: lower(words.title) });
    let f = fresh('runs:' + kind);
    if (!f) continue;
    if (kind === 'remote-script') {
      const known = new Set((A.behaviours.get('runs:remote-script') ?? []).map((i) => i.f.h));
      const items = f.items.filter((i) => !known.has(i.f.h));
      if (!items.length) continue;
      f = { how: 'first', items };
    }
    const working = f.items.filter((i) => !refused(kind, i));
    if (!working.length) {
      if (f.how === 'first') add({ code: 'runs.refused', area: 'code', level: ROUTINE, title: 'It contains code the browser will refuse to run', why: 'Some code would turn text into running code, but the extension’s safety settings block that here. This usually comes along with a library.', evidence: places(f.items), before: beforeText(f.how) });
      continue;
    }
    f.items = working;
    const level = stands(f.how, words.level);
    const group = running.get(words.title);
    if (group) { group.level = Math.max(group.level, level); group.items.push(...f.items); } else running.set(words.title, { words, level, how: f.how, kind, items: [...f.items] });
  }
  for (const [title, { words, level, how, kind, items }] of running) add({ code: 'runs.' + kind, area: 'code', level, title: level === ROUTINE ? `${title} in more places` : title, why: `It ${words.does}.`, evidence: places(items), before: beforeText(how) });

  for (const [, w] of FEATURES) {
    const key = 'api:' + w.id;
    if (w.level === LOOK) for (const item of B.behaviours.get(key) ?? []) if (!/^webRequest|^management/.test(item.f.d)) sensitive.push({ ...item, does: w.does });
    if (explained.has(w.id)) continue;
    const f = fresh(key);
    if (!f) continue;
    explained.add(w.id);
    const allowed = !w.needs.length || w.needs.some((p) => B.m.permissions.includes(p));
    if (!allowed && f.items.every((i) => i.f.maybe)) continue;
    const level = allowed ? stands(f.how, w.level) : ROUTINE;
    if (f.how === 'more') continue;
    add({ code: 'uses.' + w.id, area: 'data', level, title: `It now ${w.does}`, why: allowed ? 'It already had permission for this, so the browser did not ask you.' : 'The code is there, but the extension does not have permission to use it yet.', evidence: places(f.items), before: beforeText(f.how) });
  }
  for (const [table, k] of [[READS, 'reads'], [LISTENS, 'listens']]) for (const [d, w] of Object.entries(table)) {
    const key = `${k}:${d}`;
    if (k === 'reads') for (const item of B.behaviours.get(key) ?? []) sensitive.push({ ...item, does: w.does });
    const f = fresh(key);
    if (!f || f.how === 'more' || d === 'clipboard' && added.includes('clipboardRead')) continue;
    const inSite = f.items.some((i) => i.roles.includes('site'));
    add({ code: `${k}.${d}`, area: 'data', level: stands(f.how, inSite ? w.site : w.level), title: `It now ${w.does}`, why: inSite ? 'This happens inside the web pages you visit.' : 'This happens in the extension’s own part of the browser.', evidence: places(f.items), before: beforeText(f.how) });
  }
  const patched = fresh('patches:page-requests');
  if (patched && patched.how !== 'more') add({ code: 'patches.requests', area: 'data', level: stands(patched.how, patched.items.some((i) => i.roles.includes('site')) ? LOOK : KNOW), title: 'It now steps in between pages and the internet', why: 'It replaces the function pages use to send and receive data, so it can read or change that data.', evidence: places(patched.items), before: beforeText(patched.how) });
  const hiddenFrames = fresh('frames:invisible');
  for (const item of B.behaviours.get('frames:invisible') ?? []) sensitive.push({ ...item, does: 'opens an invisible frame' });
  if (hiddenFrames && hiddenFrames.how !== 'more') {
    const beside = (kind) => hiddenFrames.items.some((i) => (B.behaviours.get('frames:' + kind) ?? []).some((r) => r.path === i.path && Math.abs(r.f.p - i.f.p) < NEAR));
    // An address that is only decided while running matters most if the code runs on every site.
    const wide = B.m.contentScripts.some((c) => c.matches.some(isEverySite));
    const remote = beside('remote') || beside('from-variable') && wide, unsure = beside('from-variable');
    add({ code: 'frames.invisible', area: 'code', level: stands(hiddenFrames.how, remote ? LOOK : unsure ? KNOW : ROUTINE), title: 'It opens web pages you cannot see', why: remote || unsure ? 'It creates an invisible frame and loads an address in it. This has honest uses, but is also how fake clicks and shop-referral tricks work.' : 'It creates an invisible frame for its own use.', evidence: places(hiddenFrames.items), before: beforeText(hiddenFrames.how) });
  }

  // ---- request rules ----
  const ruleKey = (e) => `${e.k}:${e.d}`;
  const oldRules = new Set(oldSnap.extra.map(ruleKey));
  const rule = (e) => ({ file: e.path, line: null, code: e.text, runs: `rule ${e.rule}` });
  const strips = newSnap.extra.filter((e) => e.k === 'strips' && !oldRules.has(ruleKey(e)));
  if (strips.length) {
    const guards = strips.filter((e) => /content-security|x-frame/.test(e.d));
    add({ code: 'rules.strip', area: 'settings', level: guards.length && guards.some((e) => e.everywhere) ? LOOK : KNOW, title: 'It removes safety settings from websites', why: `Websites send ${andList([...new Set(strips.map((e) => e.d))])} to protect their visitors. A new rule takes that away${strips.some((e) => e.everywhere) ? ' on every site it can reach' : ''}.`, evidence: strips.filter((e, i) => strips.findIndex((o) => o.path === e.path && o.rule === e.rule) === i).slice(0, MAX_PLACES).map(rule) });
  }
  const headerCode = (X) => (X.behaviours.has('api:rules') || X.behaviours.has('api:webRequest')) ? ['content-security-policy', 'x-frame-options'].flatMap((h) => X.behaviours.get('header:' + h) ?? []) : [];
  const headersNow = headerCode(B);
  if (headersNow.length && !headerCode(A).length && !strips.length) add({ code: 'code.strip', area: 'settings', level: LOOK, title: 'It touches the safety settings of websites', why: 'New code names the settings that protect pages from injected code, next to tools that can change them.', evidence: places(headersNow) });
  const redirects = newSnap.extra.filter((e) => e.k === 'redirects' && !oldRules.has(ruleKey(e)));
  if (redirects.length) add({ code: 'rules.redirect', area: 'network', level: redirects.some((e) => e.everywhere && !A.named.has(siteOf(e.d))) ? LOOK : KNOW, title: `It sends some requests to ${andList([...new Set(redirects.map((e) => e.d))], 3)}`, why: 'A new rule swaps the address a page asked for with another one.', evidence: redirects.slice(0, MAX_PLACES).map(rule) });

  // ---- addresses ----
  addresses(A, B, { add, place, places, sensitive, inChanged, from });

  // ---- hidden or unreadable things ----
  const oldScrambled = Object.values(oldSnap.scripts).reduce((n, s) => n + (s.scrambled?.amount ?? 0), 0);
  const scrambled = Object.entries(newSnap.scripts).filter(([path, s]) => s.scrambled && inChanged({ path }));
  const scrambledNow = scrambled.reduce((n, [, s]) => n + s.scrambled.amount, 0);
  if (scrambled.length && (!oldScrambled || scrambledNow > oldScrambled * 3 + 200)) {
    add({ code: 'hidden.scrambled', area: 'code', level: LOOK, title: 'New code has been deliberately scrambled', why: `Shortened code is normal, but this goes further: ${andList([...new Set(scrambled.flatMap(([, s]) => s.scrambled.reasons))], 3)}. That makes it hard for anyone to see what it does.`, evidence: scrambled.slice(0, MAX_PLACES).map(([path, s]) => ({ file: path, line: s.scrambled.l, column: s.scrambled.c, code: s.scrambled.x, runs: ROLE[newSnap.roles[path]?.[0]] ?? null })), before: oldScrambled ? 'There was less of it' : `Version ${from} had no scrambled code.` });
  }
  const blobsThen = new Set(Object.values(oldSnap.scripts).flatMap((s) => s.blobs.map((b) => b.s)));
  const blobs = Object.entries(newSnap.scripts).flatMap(([path, s]) => s.blobs.filter((b) => !blobsThen.has(b.s)).map((b) => ({ path, b })));
  if (blobs.length) add({ code: 'hidden.blob', area: 'code', level: ROUTINE, title: 'It contains new packed data', why: 'Large blocks of encoded text. Often these are pictures, word lists or settings; we cannot tell what is inside.', evidence: blobs.slice(0, 3).map(({ path, b }) => ({ file: path, line: b.l, column: b.c, code: b.x.slice(0, 160) })) });
  const tails = newSnap.extra.filter((e) => e.k === 'hidden' && !oldSnap.extra.some((o) => o.k === 'hidden' && o.d === e.d && (o.path === e.path || o.size === e.size)));
  if (tails.length) add({ code: 'hidden.picture', area: 'code', level: tails.some((e) => e.readable || e.d === 'not-a-picture') ? LOOK : KNOW, title: 'Something is tucked inside a picture file', why: 'There is extra data after the picture ends, or the file is not a picture at all. Attackers have hidden code this way; some drawing programs also leave notes there.', evidence: tails.slice(0, MAX_PLACES).map((e) => ({ file: e.path, line: null, code: e.x ?? `${count(e.size, 'extra byte')} that are not readable text` })) });
  const programs = newSnap.extra.filter((e) => e.k === 'binary' && !oldSnap.extra.some((o) => o.k === 'binary' && o.d === e.d && (o.path === e.path || o.path.split('/').at(-1).split(/[.-]/)[0] === e.path.split('/').at(-1).split(/[.-]/)[0])));
  for (const type of ['program', 'wasm']) {
    const list = programs.filter((e) => e.d === type);
    if (list.length) add({ code: 'hidden.' + type, area: 'code', level: type === 'program' ? LOOK : KNOW, title: type === 'program' ? 'It now contains a computer program' : 'It now contains machine-style code (WebAssembly)', why: type === 'program' ? 'Browser extensions do not normally carry programs for your computer.' : 'This runs fast and is used for things like video or encryption. This tool cannot read inside it.', evidence: list.slice(0, MAX_PLACES).map((e) => ({ file: e.path, line: null, code: 'Not readable as text' })) });
  }
  const oldProblems = new Set(oldSnap.problems.map((p) => `${p.kind}${p.path}`));
  const tricks = newSnap.problems.filter((p) => !oldProblems.has(`${p.kind}${p.path}`));
  if (tricks.length) add({ code: 'hidden.package', area: 'code', level: tricks.some((p) => p.kind !== 'huge') ? LOOK : KNOW, title: `We could not properly check ${count(tricks.length, 'file')}`, why: 'Something about how these files are packed is unusual, so this report is incomplete.', evidence: tricks.slice(0, MAX_PLACES).map((p) => ({ file: p.path, line: null, code: `This file ${p.why}.` })), before: `Version ${from} did not have this problem.` });
  const unread = Object.entries(newSnap.scripts).filter(([path, s]) => s.read !== 'full' && inChanged({ path }) && (oldSnap.scripts[path]?.read ?? 'full') === 'full');
  if (unread.length) add({ code: 'hidden.unread', area: 'code', level: unread.some(([path]) => newSnap.roles[path]) ? KNOW : ROUTINE, title: `We could only skim ${count(unread.length, 'script')}`, why: `The full check did not work (${andList([...new Set(unread.map(([, s]) => s.why))], 2)}), so we only searched the text for the most important signs.`, evidence: unread.slice(0, MAX_PLACES).map(([path]) => ({ file: path, line: 1, code: '' })) });

  findings.sort((x, y) => y.level - x.level || AREAS.indexOf(x.area) - AREAS.indexOf(y.area));
  findings.forEach((f, i) => { f.id = i + 1; f.levelName = LEVELS[f.level]; });
  const level = findings[0]?.level ?? 0;
  return {
    schema: 'knotring/report@1',
    name: B.m.name, from, to, oldName: A.m.name, level, verdict: verdict(level, findings), findings, lighter, notes,
    same: unchanged(A, B, findings), stats: stats(A, B),
    can: abilities(B.m), format: { old: oldSnap.type, new: newSnap.type },
  };
}
// Within one level, the changes that can do most harm come first.
const AREAS = ['code', 'data', 'settings', 'access', 'network', 'owner'];

function verdict(level, findings) {
  const n = findings.filter((f) => f.level === level).length;
  if (level === LOOK) return { short: 'Worth a look', text: `${count(n, 'change')} in this update ${n === 1 ? 'is' : 'are'} worth a look before you carry on using it.` };
  if (level === KNOW) return { short: 'Good to know', text: `Nothing stands out. ${count(n, 'change')} ${n === 1 ? 'is' : 'are'} good to know about.` };
  return { short: 'Nothing notable', text: 'We found no change in what this extension can do, where it connects or how it runs code.' };
}

/** Prefer places that run on their own and are easy to reach. */
const rank = (items) => {
  const value = (i) => (i.roles.includes('background') ? 3 : i.roles.includes('site') ? 3 : i.roles.includes('page') ? 2 : 1);
  return [...items].sort((a, b) => value(b) - value(a));
};

/** "Ann Lee" and "Bo Ray, Ann Lee" share a name; so do two spellings of one name. */
function shareName(a, b) {
  const words = (t) => t.toLowerCase().normalize('NFKD').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !/^(the|and|inc|llc|ltd|gmbh|team|com|www|https?)$/.test(w));
  const y = new Set(words(b));
  return words(a).some((w) => y.has(w));
}

function similar(a, b) {
  const words = (t) => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const x = words(a), y = words(b);
  return [...x].filter((w) => y.has(w)).length * 2 >= Math.min(x.size, y.size);
}

function policyChanges(before, after, m, add, inManifest, lighter) {
  const x = readPolicy(before), y = readPolicy(after);
  const scripts = (p) => p['script-src-elem'] ?? p['script-src'] ?? p['default-src'] ?? ["'self'"];
  const fresh = minus(scripts(y), scripts(x));
  const outside = fresh.filter((s) => /^(https?:|wss?:|\*|data:|blob:)/.test(s) || /^[a-z0-9*.-]+\.[a-z]{2,}/i.test(s)).filter((s) => !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(s));
  if (outside.length) add({ code: 'settings.policy-remote', area: 'settings', level: LOOK, title: 'It may now load code from outside', why: `Its safety settings were loosened so that scripts from ${andList(outside, 3)} are allowed.`, evidence: [{ ...inManifest('content_security_policy'), code: after.slice(0, 400) }], before: before ?? 'The browser’s strict default' });
  if (fresh.includes("'unsafe-eval'")) add({ code: 'settings.policy-eval', area: 'settings', level: LOOK, title: 'It may now turn text into running code', why: 'Its safety settings used to forbid this and no longer do.', evidence: [{ ...inManifest('content_security_policy'), code: after.slice(0, 400) }], before: before ?? 'The browser’s strict default' });
  if (scripts(x).includes("'unsafe-eval'") && !scripts(y).includes("'unsafe-eval'")) lighter.push('Its safety settings no longer allow turning text into code.');
}

function addresses(A, B, { add, place, sensitive, inChanged, from }) {
  const RANK = { contact: 3, address: 2, link: 1, text: 0 };
  const strongest = (items) => items.reduce((best, i) => (RANK[i.f.how] > RANK[best.f.how] ? i : best));
  const near = new Map();
  for (const s of sensitive) { const l = near.get(s.path); if (l) l.push(s); else near.set(s.path, [s]); }
  const groups = { look: [], contact: [], address: [], link: [], sub: [] };
  for (const [host, all] of B.hosts) {
    const items = all.filter(inChanged);
    if (!items.length || isLocal(host)) continue;
    const before = A.hosts.get(host);
    const best = strongest(items);
    const wasUsed = before && before.some((i) => RANK[i.f.how] >= RANK.address);
    if (before && (wasUsed || RANK[best.f.how] < RANK.contact)) continue;
    const known = A.named.has(siteOf(host));
    const trick = items.find((i) => i.f.trick && RANK[i.f.how] >= RANK.address);
    const reasons = [];
    if (trick) reasons.push(`the address was hidden in the code (${trick.f.trick})`);
    if (isNumeric(host) && RANK[best.f.how] >= RANK.address) reasons.push('it is a bare number instead of a named website');
    let beside = null;
    if (!known && best.f.how !== 'link' && best.f.how !== 'text') for (const i of items) {
      if (RANK[i.f.how] < RANK.address) continue;
      beside = (near.get(i.path) ?? []).find((s) => Math.abs(s.f.p - i.f.p) < NEAR);
      if (beside) { reasons.push(`the same piece of code ${beside.does}`); break; }
    }
    const entry = { host, best: trick ?? best, reasons, beside, mentioned: !!before };
    if (reasons.length) groups.look.push(entry);
    else if (known) groups.sub.push(entry);
    else groups[best.f.how]?.push(entry);
  }
  const evidence = (list, max = 8) => list.slice(0, max).map((e) => ({ ...place(e.best), label: e.host }));
  for (const e of groups.look.slice(0, 12)) add({ code: 'network.look', area: 'network', level: LOOK, title: `New address to check: ${e.host}`, why: `It ${e.best.f.how === 'contact' ? 'connects to' : 'contains'} an address that version ${from} ${e.mentioned ? 'only mentioned' : 'did not have'}, and ${andList(e.reasons)}.`, evidence: [place(e.best), ...(e.beside ? [place(e.beside)] : [])], items: [e.host] });
  if (groups.look.length > 12) add({ code: 'network.look', area: 'network', level: LOOK, title: `${groups.look.length - 12} more new addresses to check`, why: 'They have the same signs as the ones above.', evidence: evidence(groups.look.slice(12)), items: groups.look.slice(12).map((e) => e.host) });
  const names = (list) => andList(list.map((e) => e.host), 3);
  const trackers = [...groups.contact, ...groups.address].filter((e) => trackerName(e.host));
  if (trackers.length) {
    groups.contact = groups.contact.filter((e) => !trackers.includes(e));
    groups.address = groups.address.filter((e) => !trackers.includes(e));
    const brands = [...new Set(trackers.map((e) => trackerName(e.host)))];
    add({ code: 'network.tracker', area: 'network', level: KNOW, title: `It now includes ${andList(brands)}`, why: 'This is a service that measures how people use a product or reports crashes. It may send details about your use to that company.', evidence: evidence(trackers), items: trackers.map((e) => e.host) });
  }
  if (groups.contact.length) add({ code: 'network.contact', area: 'network', level: KNOW, title: `It connects to ${groups.contact.length > 3 ? count(groups.contact.length, 'new address', 'new addresses') : names(groups.contact)}`, why: 'New features often need a new address. Ask yourself whether it fits what the extension is for.', evidence: evidence(groups.contact), items: groups.contact.map((e) => e.host) });
  // A handful of new addresses can be a new server; a long list is a list of supported sites.
  if (groups.address.length) add({ code: 'network.mention', area: 'network', level: groups.address.length <= 3 ? KNOW : ROUTINE, title: `${count(groups.address.length, 'new web address', 'new web addresses')} in the code`, why: 'We could not see whether it connects to them. Often these are lists of supported sites.', evidence: evidence(groups.address), items: groups.address.map((e) => e.host).slice(0, 300) });
  if (groups.sub.length) add({ code: 'network.known', area: 'network', level: ROUTINE, title: `${count(groups.sub.length, 'new address', 'new addresses')} at sites it already used`, why: 'Same owner as an address that was already there.', evidence: evidence(groups.sub), items: groups.sub.map((e) => e.host).slice(0, 300) });
  const mentions = [...groups.link, ...(groups.text ?? [])];
  if (mentions.length) add({ code: 'network.link', area: 'network', level: ROUTINE, title: `${count(mentions.length, 'other new site')} ${mentions.length === 1 ? 'is' : 'are'} named`, why: 'As links you could click, in messages, or to recognise a page you are on. We saw no sign that it connects to them by itself.', evidence: evidence(mentions), items: mentions.map((e) => e.host).slice(0, 300) });
}

/** What did not change, because that is reassuring and useful to know. */
function unchanged(A, B, findings) {
  const has = (...codes) => findings.some((f) => codes.some((c) => f.code.startsWith(c)));
  const checks = [
    ['Permissions', !has('permission.')], ['Websites it can reach', !has('sites.', 'inpage.')], ['Internet addresses it connects to', !has('network.look', 'network.contact', 'network.tracker', 'network.mention', 'rules.redirect')],
    ['How it runs code', !has('runs.', 'settings.policy')], ['Personal data it reads', !has('uses.', 'reads.', 'patches.')], ['Hidden or scrambled code', !has('hidden.', 'frames.')],
    ['Safety settings', !has('settings.', 'rules.strip', 'code.strip')], ['Who is behind it', !has('owner.')],
  ];
  return checks.map(([name, same]) => ({ name, same }));
}

export function abilities(m) {
  const out = [];
  const sites = [...m.sites, ...m.contentScripts.flatMap((c) => c.matches)];
  if (sites.some(isEverySite)) out.push('see and change every website'); else if (sites.length) out.push(`see and change ${count(new Set(sites.map((s) => patternHost(s) ?? s)).size, 'website')}`);
  for (const p of m.permissions) if ((PERMISSIONS[p]?.level ?? 0) > 1) out.push(PERMISSIONS[p].can);
  return out;
}

function stats(A, B) {
  const x = A.snap.files, y = B.snap.files;
  const hashes = new Set(Object.values(x).map((f) => f.hash));
  let added = 0, changed = 0, renamedOnly = 0;
  const list = [];
  for (const path in y) {
    if (hashes.has(y[path].hash)) continue;
    const was = x[path];
    if (was) changed++; else added++;
    const s = B.snap.scripts[path]?.shapes;
    const same = !!s?.length && s.every((v) => A.shapes.has(v));
    if (same) renamedOnly++;
    list.push({ path, change: was ? 'changed' : 'added', size: y[path].size, before: was?.size ?? null, sameCode: same });
  }
  const now = new Set(Object.values(y).map((f) => f.hash));
  const removed = Object.keys(x).filter((p) => !(p in y) && !now.has(x[p].hash));
  for (const path of removed) list.push({ path, change: 'removed', size: 0, before: x[path].size, sameCode: false });
  let newFunctions = 0;
  for (const s of B.shapes) if (!A.shapes.has(s)) newFunctions++;
  return { files: Object.keys(y).length, added, changed, removed: removed.length, renamedOnly, functions: B.shapes.size, newFunctions, list: list.sort((a, b) => b.size - a.size).slice(0, 400) };
}
