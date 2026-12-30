import test from 'node:test';
import assert from 'node:assert/strict';
import { latestVersion, askNews, newer, NEWS_PAGE } from '../src/desktop/news.js';
import { pretendHome } from './profile.js';

const using = (fn) => async () => { const h = pretendHome(); try { await h.library.ready(); await fn(h.library); } finally { h.done(); } };
const answer = (body, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => body });

test('GitHub is only asked when the user turned it on, and at most once a day', using(async (library) => {
  let asked = 0;
  const ask = async () => { asked++; return '9.1.0'; }, own = '1.0.0', at = (h) => new Date(Date.UTC(2027, 0, 1, h));
  assert.equal(await askNews(library, { ask, own, now: at(0) }), null); assert.equal(asked, 0);
  await library.change((d) => { d.settings.news = true; });
  assert.equal(await askNews(library, { ask, own, now: at(1) }), '9.1.0');
  assert.equal(await askNews(library, { ask, own, now: at(5) }), null); assert.equal(asked, 1);
  assert.equal(await askNews(library, { ask, own, now: at(30) }), null, 'told only once'); assert.equal(asked, 2);
  const data = await library.read();
  assert.equal(newer(data, own), '9.1.0'); assert.equal(newer(data, '9.1.0'), null); assert.equal(newer(data, '10.0.0'), null);
  await library.change((d) => { d.settings.news = false; });
  assert.equal(newer(await library.read(), own), null);
}));

test('no connection is no trouble', using(async (library) => {
  await library.change((d) => { d.settings.news = true; });
  assert.equal(await askNews(library, { ask: async () => { throw new Error('offline'); } }), null);
  assert.equal((await library.read()).news.latest, null);
}));

test('the question names nobody, and only a plain version number is believed', async () => {
  let call;
  assert.equal(await latestVersion({ fetcher: async (...a) => { call = a; return { ok: true, json: async () => ({ tag_name: 'v1.2.3', html_url: 'https://evil.invalid' }) }; } }), '1.2.3');
  assert.equal(call[0], 'https://api.github.com/repos/mevinuu08/knotring/releases/latest');
  assert.deepEqual(Object.keys(call[1].headers), ['accept']); assert.equal(call[1].redirect, 'error'); assert.equal(call[1].body, undefined);
  for (const body of [null, {}, { tag_name: '<img>' }, { tag_name: 'v1.2.3-x' }, { tag_name: ['1'] }]) await assert.rejects(latestVersion({ fetcher: answer(body) }));
  await assert.rejects(latestVersion({ fetcher: answer({ tag_name: 'v1.2.3' }, false) }));
  assert.match(NEWS_PAGE, /^https:\/\/github\.com\/mevinuu08\/knotring\//);
});
