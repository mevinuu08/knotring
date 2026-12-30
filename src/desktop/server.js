// The desktop program's own page, reachable only from this computer.
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { setStartup, startsUp } from './system.js';
import { PackageError } from '../engine/limits.js';
import { describe, takeSnapshot } from '../engine/index.js';
import { newer, NEWS_PAGE } from './news.js';
import { VERSION } from '../name.js';

/** `actions.check()` runs a round now. Resolves to {address, close}. */
export async function serve({ library, page, actions, port = 0, startup = { get: startsUp, set: setStartup }, downloads = path.join(homedir(), 'Downloads') }) {
  await library.ready();
  const key = randomBytes(24).toString('base64url');
  let problems = [];
  const app = page.replace("connect-src 'none'", "connect-src 'self'").replace('{"mode":"page"}', '{"mode":"app"}');
  const same = (given) => { const a = Buffer.from(String(given ?? '')), b = Buffer.from(key); return a.length === b.length && timingSafeEqual(a, b); };

  const state = async () => {
    const data = await library.read();
    return { extensions: data.extensions, settings: data.settings, lastCheck: data.lastCheck, places: data.places, problems, folder: library.folder, size: await library.size(), startup: await startup.get(), version: VERSION, newer: newer(data), newsPage: NEWS_PAGE };
  };
  const oldCopy = (e, report) => e?.versions.findLast((v) => v.kept && v.version === report.from);
  const routes = {
    'GET state': state,
    'GET report': async (_, id) => {
      const report = await library.report(id);
      if (!report) return null;
      const e = (await library.read()).extensions[report.key];
      return { ...report, versions: e?.versions.length ?? 2, reviewed: !!e?.reports.find((r) => r.id === id)?.reviewed, keptOld: !!oldCopy(e, report) };
    },
    'GET look': async (_, id) => {
      const key = decodeURIComponent(id ?? ''), { extensions } = await library.read();
      const e = Object.hasOwn(extensions, key) ? extensions[key] : null, now = e?.versions.findLast((v) => v.kept && v.version === e.version);
      if (!now) return null;
      const look = describe(await library.summary(now.fingerprint, async () => takeSnapshot(await library.openKept(now.fingerprint))));
      return { ...look, version: e.version, safari: e.engine === 'safari', versions: e.versions.length + 1, seen: e.firstSeen };
    },
    'POST copy': async ({ id }) => {
      const report = await library.report(String(id));
      const old = report && oldCopy((await library.read()).extensions[report.key], report);
      if (!old) return null;
      const name = `${report.name} ${report.from}`.replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || 'extension';
      await mkdir(downloads, { recursive: true });
      let folder = path.join(downloads, name);
      for (let n = 2; existsSync(folder); n++) folder = path.join(downloads, `${name} (${n})`);
      await library.copyOut(old.fingerprint, folder);
      return { folder };
    },
    'POST check': async () => { const r = await actions.check(); if (r) problems = r.problems; return { ok: !!r }; },
    'POST reviewed': async ({ id }) => library.change((data) => { for (const e of Object.values(data.extensions)) for (const r of e.reports) if (r.id === id) r.reviewed = true; return { ok: true }; }),
    'POST settings': async (body) => {
      if (typeof body.startup === 'boolean') await startup.set(body.startup);
      await library.change((data) => {
        for (const name of ['notify', 'owners', 'news']) if (typeof body[name] === 'boolean') data.settings[name] = body[name];
        if ([2, 4, 8, 16].includes(body.keep)) data.settings.keep = body.keep;
      });
      if (body.news === true) await actions.news?.();
      return { ok: true };
    },
  };

  const server = createServer(async (request, response) => {
    const send = (status, body, type = 'application/json; charset=utf-8', more = {}) => { response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'cross-origin-resource-policy': 'same-origin', 'cross-origin-opener-policy': 'same-origin', ...more }); response.end(body); };
    try {
      // Other websites must not reach this page, even by pointing a name at this computer.
      const host = `127.0.0.1:${server.address().port}`;
      if (request.headers.host !== host) return send(421, '{"error":"Wrong address"}');
      if (request.headers.origin && request.headers.origin !== `http://${host}`) return send(403, '{"error":"Not allowed"}');
      if (request.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(request.headers['sec-fetch-site'])) return send(403, '{"error":"Not allowed"}');
      const { pathname } = new URL(request.url, `http://${host}`);
      const [, first, api, name, id, ...rest] = pathname.split('/');
      if (!same(first)) return send(404, 'This address is out of date. Open the program again to get a new one.', 'text/plain; charset=utf-8');
      if (api === '' && name === undefined && request.method === 'GET') return send(200, app, 'text/html; charset=utf-8');
      const run = api === 'api' && !rest.length && Object.hasOwn(routes, `${request.method} ${name}`) && routes[`${request.method} ${name}`];
      if (!run) return send(404, '{"error":"Not found"}');
      let body = {};
      if (request.method === 'POST') {
        if (!/^application\/json/.test(request.headers['content-type'] ?? '')) return send(415, '{"error":"Not allowed"}');
        let text = '';
        for await (const part of request) { text += part; if (text.length > 10_000) return send(413, '{"error":"Too long"}'); }
        body = JSON.parse(text || '{}') ?? {};
      }
      const result = await run(body, id);
      return result ? send(200, JSON.stringify(result)) : send(404, '{"error":"That is no longer there."}');
    } catch (error) {
      return send(error instanceof SyntaxError || error instanceof URIError ? 400 : 500, JSON.stringify({ error: error instanceof PackageError ? error.message : 'Something went wrong inside the program.' }));
    }
  });
  server.requestTimeout = 120_000;
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return { address: `http://127.0.0.1:${server.address().port}/${key}/`, close: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }) };
}
