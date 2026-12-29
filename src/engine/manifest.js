// Reads manifest.json into one shape, whichever browser or manifest version it is for.
const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 5000) : []);
const text = (v, max = 500) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' ? String(v) : null);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

const isSite = (p) => p === '<all_urls>' || /^(\*|https?|wss?|ftp|file|chrome|chrome-extension|moz-extension):\/\//.test(p);
export const isEverySite = (p) => p === '<all_urls>' || /^(\*|https?):\/\/(\*|\*\.\*|\*\.(com|net|org))\/(\*)?/.test(p) || p === '*://*/*' || p === 'file:///*';

/** Manifest files may contain // comments, which JSON.parse refuses. */
export function parseLoose(source) {
  const clean = source.replace(/^\ufeff/, '');
  try { return JSON.parse(clean); } catch { /* try again without comments */ }
  let out = '', i = 0;
  while (i < clean.length) {
    const c = clean[i];
    if (c === '"') {
      let j = i + 1;
      while (j < clean.length && clean[j] !== '"') j += clean[j] === '\\' ? 2 : 1;
      out += clean.slice(i, j + 1); i = j + 1;
    } else if (c === '/' && clean[i + 1] === '/') { while (i < clean.length && clean[i] !== '\n') i++; } else if (c === '/' && clean[i + 1] === '*') { const end = clean.indexOf('*/', i + 2); i = end < 0 ? clean.length : end + 2; } else { out += c; i++; }
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

export function readManifest(raw, messages = {}) {
  const m = obj(raw);
  const say = (v) => { const t = text(v); const key = /^__MSG_(\w+)__$/.exec(t ?? '')?.[1]?.toLowerCase(); return key ? text(messages[key]) ?? t : t; };
  const gecko = obj(obj(m.browser_specific_settings).gecko ?? obj(m.applications).gecko);
  const declared = [...list(m.permissions), ...(Array.isArray(m.permissions) ? m.permissions.filter((p) => p && typeof p === 'object').flatMap((p) => Object.keys(p)) : [])];
  const optional = list(m.optional_permissions);
  const background = obj(m.background);
  const csp = m.content_security_policy;
  const overrides = obj(m.chrome_settings_overrides);
  const pages = [
    obj(m.action).default_popup, obj(m.browser_action).default_popup, obj(m.page_action).default_popup, m.options_page, obj(m.options_ui).page,
    m.devtools_page, obj(m.side_panel).default_path, obj(m.sidebar_action).default_panel, ...Object.values(obj(m.chrome_url_overrides)), ...list(obj(m.sandbox).pages),
  ].map((p) => text(p)).filter(Boolean);
  const provider = obj(overrides.search_provider);
  return {
    name: say(m.name) ?? '(no name)',
    version: text(m.version) ?? '?',
    shownVersion: text(m.version_name),
    manifestVersion: Number(m.manifest_version) || 0,
    geckoId: text(gecko.id),
    author: say(typeof m.author === 'object' ? obj(m.author).email : m.author),
    developer: say(obj(m.developer).name),
    homepage: say(m.homepage_url) ?? say(obj(m.developer).url),
    updateUrl: text(m.update_url) ?? text(gecko.update_url),
    key: text(m.key, 4000),
    permissions: unique(declared.filter((p) => !isSite(p))),
    optionalPermissions: unique(optional.filter((p) => !isSite(p))),
    sites: unique([...declared.filter(isSite), ...list(m.host_permissions)]),
    optionalSites: unique([...optional.filter(isSite), ...list(m.optional_host_permissions)]),
    contentScripts: (Array.isArray(m.content_scripts) ? m.content_scripts : []).slice(0, 2000).map(obj).map((c) => ({
      matches: unique([...list(c.matches), ...list(c.include_globs)]), js: list(c.js).map(clean), css: list(c.css).map(clean),
      runAt: text(c.run_at) ?? 'document_idle', allFrames: c.all_frames === true, world: text(c.world) ?? 'ISOLATED',
    })),
    background: unique([...list(background.scripts), text(background.service_worker)].filter(Boolean).map(clean)),
    backgroundPage: background.page ? clean(text(background.page)) : null,
    pages: unique(pages.map(clean)),
    csp: typeof csp === 'string' ? { pages: csp } : { pages: text(obj(csp).extension_pages, 4000), sandbox: text(obj(csp).sandbox, 4000), worlds: text(obj(csp).isolated_world, 4000) },
    connectable: list(obj(m.externally_connectable).matches),
    connectableIds: list(obj(m.externally_connectable).ids),
    rules: (Array.isArray(obj(m.declarative_net_request).rule_resources) ? m.declarative_net_request.rule_resources : []).slice(0, 500).map(obj).map((r) => ({ path: clean(text(r.path) ?? ''), enabled: r.enabled !== false })),
    searchProvider: text(provider.search_url), homepageOverride: text(overrides.homepage), startupPages: list(overrides.startup_pages),
    newTab: text(obj(m.chrome_url_overrides).newtab),
    isTheme: !!m.theme,
  };
}
const clean = (p) => p.replace(/^\.?\/+/, '').replace(/[?#].*$/, '');
const unique = (a) => [...new Set(a)];

/** script-src 'self' https://x  ->  { 'script-src': ["'self'", 'https://x'] } */
export function readPolicy(policy) {
  const out = {};
  for (const part of String(policy ?? '').slice(0, 20000).split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name.toLowerCase()] ??= sources;
  }
  return out;
}
