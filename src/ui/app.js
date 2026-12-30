import { h } from './dom.js';
import { reportView } from './report.js';
import { lookView } from './look.js';
import { compareView } from './compare.js';
import { homeView } from './home.js';
import { mark } from './slice.js';
import { NAME } from '../name.js';

const start = JSON.parse(document.getElementById('start').textContent || '{}'); // {mode, report?}
const main = document.getElementById('main'), live = document.getElementById('live');
const say = (t) => { live.textContent = t; };
let state = null, shown = false, lastReport = start.report ?? null, lastLook = null;

const call = async (what, body) => {
  const answer = await fetch(`api/${what}`, body === undefined && what !== 'check' ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  if (!answer.ok) throw new Error((await answer.json().catch(() => ({}))).error ?? 'The program did not answer. Is it still running?');
  return answer.json();
};

function put(view, { focus = true, title } = {}) {
  document.title = title ? `${title} · ${NAME}` : NAME;
  // The new screen fades in by CSS. A view transition would swallow clicks until it ends.
  if (focus && shown) view.classList.add('fresh');
  shown = true;
  main.replaceChildren(view);
  for (const a of document.querySelectorAll('nav a')) if (a.hash === (location.hash || a.closest('nav').dataset.home)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  if (focus) { scrollTo(0, 0); document.getElementById('title')?.focus({ preventScroll: true }); }
}

const saveButton = (report) => start.mode !== 'report' && h('button', { type: 'button', onclick: () => save(report), text: 'Save report' });
function save(report) {
  // The saved page is this very page with the report inside, so it opens anywhere, offline.
  const copy = document.documentElement.cloneNode(true);
  copy.querySelector('#main').replaceChildren(); copy.querySelector('#live').textContent = ''; copy.querySelector('header.top a')?.setAttribute('href', '#');
  copy.querySelector('header.top nav')?.replaceChildren(); copy.querySelector('header.top a svg')?.remove();
  const text = copy.outerHTML, tag = 'id="start">', at = text.indexOf(tag) + tag.length;
  const parts = ['<!doctype html>\n', text.slice(0, at).replace("connect-src 'self'", "connect-src 'none'"), JSON.stringify({ mode: 'report', report }).replace(/</g, '\\u003c'), text.slice(text.indexOf('</script>', at))];
  const url = URL.createObjectURL(new Blob(parts, { type: 'text/html' }));
  const link = h('a', { href: url, download: `${report.name} ${report.version ?? `${report.from} to ${report.to}`}.html`.replace(/[^\p{L}\p{N} ._-]/gu, '') });
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function route() {
  const hash = decodeURIComponent(location.hash.slice(1));
  if (/^change-\d+$/.test(hash)) return;
  if (start.mode === 'report') { put(start.report.schema.startsWith('knotring/look') ? lookView(start.report) : reportView(start.report), { title: start.report.name, focus: false }); return; }
  try {
    if (hash.startsWith('report/')) {
      const id = hash.slice(7);
      const report = id === 'latest' ? lastReport : await call(`report/${encodeURIComponent(id)}`);
      if (report) {
        const back = h('a', { class: 'back', href: id === 'latest' ? '#compare' : '#home', text: id === 'latest' ? 'Compare two others' : 'All extensions' });
        const reviewed = id !== 'latest' && report.level === 3 && !report.reviewed && h('button', { type: 'button', onclick: async () => { await call('reviewed', { id }); location.hash = '#home'; }, text: 'I have looked at this' });
        const restore = id !== 'latest' && report.keptOld && h('button', { type: 'button', class: 'quiet', text: `Save version ${report.from}`, onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { const { folder } = await call('copy', { id }); b.replaceWith(h('p', { role: 'status', text: `Saved in ${folder}` })); } catch (error) { b.disabled = false; b.after(h('p', { class: 'error', role: 'alert', text: error.message })); } } });
        put(reportView(report, { restore, versions: report.versions ?? 2, back, actions: [reviewed, saveButton(report)] }), { title: report.name });
        return;
      }
    }
    if (hash.startsWith('look/')) {
      const id = hash.slice(5), own = id === 'latest';
      const look = own ? lastLook : await call(`look/${encodeURIComponent(id)}`);
      if (look) { put(lookView(look, { versions: look.versions, seen: look.seen, back: h('a', { class: 'back', href: own ? '#compare' : '#home', text: own ? 'Choose other files' : 'All extensions' }), actions: [saveButton(look)] }), { title: look.name }); return; }
    }
    if (start.mode === 'app' && hash !== 'compare') { state = await call('state'); put(home(), { title: null }); return; }
  } catch (error) { put(h('article', { class: 'band hero' }, h('h1', { id: 'title', tabindex: '-1', text: 'That did not work' }), h('p', { class: 'lead', role: 'alert', text: error.message }), h('p', {}, h('a', { href: '#home', text: 'Back to the start' })))); return; }
  if (hash === 'example') history.replaceState(null, '', '#compare'); // so that Back does not run it again
  put(compareView({ say, example: hash === 'example', showLook: (look) => { lastLook = look; if (location.hash === '#look/latest') route(); else location.hash = '#look/latest'; }, show: (report) => { lastReport = report; if (location.hash === '#report/latest') route(); else location.hash = '#report/latest'; } }), { title: null });
}
const home = () => homeView(state, { call, say, refresh: async (quiet) => { state = await call('state'); if (!quiet) { put(home(), { focus: false }); say('Finished checking'); } } });

document.querySelector('header.top a').prepend(mark());
const nav = document.querySelector('nav');
nav.dataset.home = start.mode === 'app' ? '#home' : '#compare';
if (start.mode === 'app') nav.append(h('a', { href: '#home', text: 'My extensions' }), h('a', { href: '#compare', text: 'Check files' }));
addEventListener('hashchange', route);
addEventListener('beforeprint', () => { for (const b of document.querySelectorAll('.change h3 button[aria-expanded=false]')) b.click(); });
route();
if (start.mode === 'app') setInterval(async () => { if (document.hidden || (location.hash && location.hash !== '#home')) return; const next = await call('state').catch(() => null); if (next && next.lastCheck !== state?.lastCheck && !main.contains(document.activeElement)) { state = next; put(home(), { focus: false }); } }, 20_000);
