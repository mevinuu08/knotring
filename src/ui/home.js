// The list of installed extensions, shown by the desktop program.
import { h, when, day, many, size } from './dom.js';
import { slice } from './slice.js';

export function homeView(state, { call, openReport, refresh, say }) {
  const list = Object.values(state.extensions).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  const waiting = list.flatMap((e) => e.reports.filter((r) => r.level === 3 && !r.reviewed).map((r) => ({ e, r })));
  const installed = list.filter((e) => !gone(e));
  const checkNow = h('button', { type: 'button', onclick: async () => { checkNow.disabled = true; checkNow.textContent = 'Checking'; say('Checking your extensions'); try { await call('check'); } finally { await refresh(); } }, text: 'Check now' });

  if (!list.length) return h('article', { class: 'home' }, h('div', { class: 'band hero' }, h('div', { class: 'heroin' }, h('div', { class: 'say' },
    h('h1', { id: 'title', tabindex: '-1', text: state.lastCheck ? 'No browser extensions found yet' : 'Looking for your extensions' }),
    h('p', { class: 'lead', text: state.places.length ? `We looked in ${state.places.map((p) => p.name).join(', ')}.` : 'We look in the usual places for Chrome, Edge, Brave, Firefox and others. If your browser keeps its data elsewhere, you can still compare two files yourself.' }), h('div', { class: 'buttons' }, checkNow)),
    h('figure', { class: 'pic' }, slice({ seed: 'empty', versions: 1, title: '' })))));

  const first = list.every((e) => e.versions.length === 1);
  return h('article', { class: `home ${waiting.length ? 'look' : 'calm'}` },
    h('div', { class: 'band hero' }, h('div', { class: 'heroin' },
      h('div', { class: 'say' },
        h('h1', { id: 'title', tabindex: '-1', text: waiting.length ? `${many(waiting.length, 'update')} worth a look` : first ? `Watching ${many(installed.length, 'extension')}` : 'Your extensions look settled' }),
        h('p', { class: 'lead', text: waiting.length ? 'These updates changed what an extension can do or where it connects.' : first ? 'This is the starting point. We saved a private copy of each one. From the next update on, you will see what changed.' : `${many(installed.length, 'extension')} watched. Nothing is waiting for you.` }),
        waiting.length > 0 && h('ul', { class: 'waiting' }, waiting.map(({ e, r }) => h('li', {}, h('a', { href: `#report/${r.id}` }, h('strong', { text: e.name }), h('span', { text: r.main }), h('small', { text: `Version ${r.from} to ${r.to}, ${day(r.date)}` }))))),
        h('div', { class: 'buttons' }, checkNow, h('span', { class: 'small', text: `Last checked ${when(state.lastCheck)}` }))),
      h('figure', { class: 'pic' }, slice({ seed: 'forest', versions: Math.max(...list.map((e) => e.versions.length)) + 1, findings: waiting.slice(0, 6).map(({ r }, i) => ({ id: i, level: 3, area: ['data', 'network', 'access', 'code', 'settings', 'owner'][i], title: r.main })), title: '' })))),
    h('div', { class: 'band' },
      h('h2', { text: 'All extensions' }),
      h('ul', { class: 'grove' }, list.map((e) => card(e))),
      state.problems?.length > 0 && h('details', { class: 'files' }, h('summary', {}, `${many(state.problems.length, 'extension')} could not be checked`), h('ul', { class: 'can' }, state.problems.map((p) => h('li', { text: `${p.name}: ${p.why}` }))))),
    settings(state, { call, refresh, say }));
}
const gone = (e) => Object.values(e.places).every((p) => p.gone);
const score = (e) => (gone(e) ? -1 : 0) + e.reports.reduce((n, r) => Math.max(n, r.reviewed ? 0 : r.level * 2), e.reports.length ? 1 : 0);

function card(e) {
  const last = e.reports.at(-1), browsers = [...new Set(Object.values(e.places).filter((p) => !p.gone).map((p) => p.browserName))];
  const text = gone(e) ? 'No longer installed' : last ? (last.level === 3 && !last.reviewed ? last.main : last.level > 1 ? last.short : 'Last update: nothing notable') : 'No update seen yet';
  const picture = slice({ seed: e.name, versions: e.versions.length + 1, findings: last ? [{ id: 0, area: ['data', 'network', 'access', 'code'][e.name.length % 4], level: last.level, title: '' }].filter((f) => f.level) : [], title: '' });
  return h('li', { class: gone(e) ? 'gone' : last?.level === 3 && !last.reviewed ? 'hot' : '' }, picture,
    h('div', {}, h('h3', { text: e.name }), h('p', { class: 'small', text: `Version ${e.version}${browsers.length ? ` in ${browsers.join(', ')}` : ''}` }), h('p', { text }),
      e.can?.length > 0 && !gone(e) && h('details', {}, h('summary', { text: `It can do ${many(e.can.length, 'special thing')}` }), h('ul', { class: 'can' }, e.can.map((c) => h('li', { text: c.charAt(0).toUpperCase() + c.slice(1) })))),
      e.reports.length > 0 && h('ul', { class: 'past' }, e.reports.slice(-3).reverse().map((r) => h('li', {}, h('a', { href: `#report/${r.id}`, text: `${r.from} to ${r.to}` }), ` ${day(r.date)}`)))));
}

function settings(state, { call, refresh, say }) {
  const change = async (name, value) => { await call('settings', { [name]: value }); say('Saved'); await refresh(true); };
  const tick = (name, label, note, on = state.settings[name]) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', id: `set-${name}`, checked: on, onchange: (e) => change(name, e.currentTarget.checked) }), h('span', {}, label, h('small', { text: note }))));
  return h('section', { class: 'band lower', 'aria-labelledby': 'settings' }, h('h2', { id: 'settings', text: 'Settings' }),
    h('ul', { class: 'settings' },
      tick('notify', 'Tell me when an update is worth a look', 'Shows a notice on this computer.'),
      tick('startup', 'Start with this computer', 'Watches quietly in the background. You can turn it off here at any time.', state.startup),
      tick('owners', 'Ask Mozilla who publishes my Firefox add-ons', 'Off unless you want it. When a Firefox add-on updates, Mozilla’s site is asked for the developer’s name, so Mozilla learns that someone at your internet address asked about that add-on. This is the only thing that ever goes online.'),
      h('li', {}, h('label', { for: 'set-keep' }, h('span', {}, 'Versions to keep of each extension', h('small', { text: `Private copies use ${size(state.size)} on this computer.` }))), h('select', { id: 'set-keep', onchange: (e) => change('keep', Number(e.currentTarget.value)) }, [2, 4, 8, 16].map((n) => h('option', { value: n, selected: n === state.settings.keep, text: String(n) }))))),
    h('p', { class: 'small', text: `Everything is stored in ${state.folder}` }));
}
