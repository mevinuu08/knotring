// The list of installed extensions, shown by the desktop program.
import { h, when, day, many, size } from './dom.js';
import { slice } from './slice.js';
import { REACH } from '../engine/words.js';
import { NAME } from '../name.js';

export function homeView(state, { call, openReport, refresh, say }) {
  const list = Object.values(state.extensions).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  const waiting = list.flatMap((e) => e.reports.filter((r) => r.level === 3 && !r.reviewed).map((r) => ({ e, r })));
  const installed = list.filter((e) => !gone(e));
  const checkNow = h('button', { type: 'button', onclick: async () => { checkNow.disabled = true; checkNow.textContent = 'Checking'; say('Checking your extensions'); try { await call('check'); } finally { await refresh(); } }, text: 'Check now' });

  if (!list.length) return h('article', { class: 'home' }, h('div', { class: 'band hero' }, h('div', { class: 'heroin' }, h('div', { class: 'say' },
    h('h1', { id: 'title', tabindex: '-1', text: state.lastCheck ? 'No browser extensions found yet' : 'Looking for your extensions' }),
    h('p', { class: 'lead', text: state.places.length ? `We looked in ${state.places.map((p) => p.name).join(', ')}.` : 'We look in the usual places for Chrome, Edge, Brave, Firefox, Safari on a Mac, and others. If your browser keeps its data elsewhere, you can still compare two files yourself.' }), h('div', { class: 'buttons' }, checkNow)),
    h('figure', { class: 'pic' }, slice({ seed: 'empty', versions: 1, title: '' })))), h('div', { class: 'band' }, older(state)));

  const first = list.every((e) => e.versions.length === 1);
  const wide = installed.filter((e) => e.look?.reach.includes('every-site')).length;
  return h('article', { class: `home ${waiting.length ? 'look' : 'calm'}` },
    h('div', { class: 'band hero' }, h('div', { class: 'heroin' },
      h('div', { class: 'say' },
        h('h1', { id: 'title', tabindex: '-1', text: waiting.length ? `${many(waiting.length, 'update')} worth a look` : first && wide ? `${wide === installed.length ? (wide === 1 ? 'Your extension' : `All ${wide} of your extensions`) : `${wide} of your ${installed.length} extensions`} can see every website you visit` : first ? `Watching ${many(installed.length, 'extension')}` : 'Your extensions look settled' }),
        h('p', { class: 'lead', text: waiting.length ? 'These updates changed what an extension can do or where it connects.' : first ? `${wide ? 'That can be right: ad blockers and password managers need it. ' : ''}We saved a private copy of each one. From the next update on, you will also see what changed.` : `${many(installed.length, 'extension')} watched. Nothing is waiting for you.` }),
        waiting.length > 0 && h('ul', { class: 'waiting' }, waiting.map(({ e, r }) => h('li', {}, h('a', { href: `#report/${r.id}` }, h('strong', { text: e.name }), h('span', { text: r.main }), h('small', { text: `Version ${r.from} to ${r.to}, ${day(r.date)}` }))))),
        h('div', { class: 'buttons' }, checkNow, h('span', { class: 'small', text: `Last checked ${when(state.lastCheck)}` }))),
      h('figure', { class: 'pic' }, slice({ seed: 'forest', versions: Math.max(...list.map((e) => e.versions.length)) + 1, findings: waiting.slice(0, 6).map(({ r }, i) => ({ id: i, level: 3, area: ['data', 'network', 'access', 'code', 'settings', 'owner'][i], title: r.main })), title: '' })))),
    state.newer && h('p', { class: 'band news' }, h('span', {}, h('strong', { text: `${NAME} ${state.newer} is out.` }), ` You have ${state.version}. `, h('a', { href: state.newsPage, target: '_blank', rel: 'noopener noreferrer', text: 'See what is new' }))),
    overview(installed),
    h('div', { class: 'band' },
      h('h2', { text: 'All extensions' }),
      h('ul', { class: 'grove' }, list.map((e) => card(e))),
      state.problems?.length > 0 && h('details', { class: 'files' }, h('summary', {}, `${many(state.problems.length, 'extension')} could not be checked`), h('ul', { class: 'can' }, state.problems.map((p) => h('li', { text: `${p.name}: ${p.why}` })))),
      older(state)),
    settings(state, { call, refresh, say }));
}
/** Safari extensions that were seen but cannot be read. */
function older(state) {
  const names = state.places.flatMap((p) => p.closed ?? []);
  return names.length > 0 && h('details', { class: 'files' }, h('summary', {}, `${many(names.length, 'app')} with a Safari extension of the older kind`),
    h('p', { text: 'These are finished programs without readable files, so we cannot tell what they do. Ad blockers for Safari are often made this way.' }), h('ul', { class: 'can' }, names.map((name) => h('li', { text: name }))));
}
const gone = (e) => Object.values(e.places).every((p) => p.gone);

/** What the installed extensions can do, taken together. */
function overview(installed) {
  const known = installed.filter((e) => e.look);
  if (!known.length) return null;
  const rows = REACH.map((g) => ({ g, who: known.filter((e) => e.look.reach.includes(g.id)) })).filter((r) => r.who.length);
  const none = known.filter((e) => !e.look.reach.length);
  const names = (who) => h('ul', { class: 'whos' }, who.map((e) => h('li', {}, h('a', { href: lookAt(e), text: e.name }))));
  const row = (who, text, calm) => h('li', { class: calm ? 'calm' : '' }, h('details', {}, h('summary', {}, h('b', { text: String(who.length) }), h('span', { text }), leaves(who.length, known.length)), names(who)));
  return h('section', { class: 'band reach', 'aria-labelledby': 'reach' }, h('h2', { id: 'reach', text: 'What they can do' }),
    h('p', { class: 'lead', text: 'A wide reach is normal for many useful extensions. Ask yourself whether it fits what each one is for.' }),
    h('ul', { class: 'rows' }, rows.map(({ g, who }) => row(who, `can ${g.can}`)), none.length > 0 && row(none, `${none.length === 1 ? 'needs' : 'need'} none of this`, true)));
}
/** One leaf per extension; the coloured ones are meant. */
const leaves = (n, all) => h('i', { class: 'leaves', 'aria-hidden': 'true' }, Array.from({ length: Math.min(all, 40) }, (_, i) => h('i', { class: i < Math.round(n * Math.min(1, 40 / all)) || i === 0 ? 'on' : '' })));
const lookAt = (e) => `#look/${encodeURIComponent(e.key)}`;
const score = (e) => (gone(e) ? -1 : 0) + e.reports.reduce((n, r) => Math.max(n, r.reviewed ? 0 : r.level * 2), e.reports.length ? 1 : 0);

function card(e) {
  const last = e.reports.at(-1), browsers = [...new Set(Object.values(e.places).filter((p) => !p.gone).map((p) => p.browserName))];
  const text = gone(e) ? 'No longer installed' : last ? (last.level === 3 && !last.reviewed ? last.main : last.level > 1 ? last.short : 'Last update: nothing notable') : !e.look ? 'No update seen yet' : e.look.titles.length ? `${many(e.look.titles.length, 'thing')} ${e.look.titles.length === 1 ? 'stands' : 'stand'} out` : 'Nothing stands out';
  const picture = slice({ small: true, seed: e.name, versions: e.versions.length + 1, findings: last ? [{ id: 0, area: last.area ?? 'code', level: last.level, title: '' }].filter((f) => f.level) : [], title: '' });
  return h('li', { class: gone(e) ? 'gone' : last?.level === 3 && !last.reviewed ? 'hot' : '' }, picture,
    h('div', {}, h('h3', { text: e.name }), h('p', { class: 'small', text: `Version ${e.version}${browsers.length ? ` in ${browsers.join(', ')}` : ''}` }), h('p', { text }),
      !gone(e) && h('p', {}, h('a', { href: lookAt(e), 'aria-label': `See what ${e.name} can do`, text: 'See what it can do' })),
      e.reports.length > 0 && h('ul', { class: 'past' }, e.reports.slice(-3).reverse().map((r) => h('li', {}, h('a', { href: `#report/${r.id}`, text: `${r.from} to ${r.to}` }), ` ${day(r.date)}`)))));
}

function settings(state, { call, refresh, say }) {
  const change = async (name, value) => { await call('settings', { [name]: value }); say('Saved'); await refresh(true); };
  const tick = (name, label, note, on = state.settings[name]) => h('li', {}, h('label', {}, h('input', { type: 'checkbox', id: `set-${name}`, checked: on, onchange: (e) => change(name, e.currentTarget.checked) }), h('span', {}, label, h('small', { text: note }))));
  return h('section', { class: 'band lower', 'aria-labelledby': 'settings' }, h('h2', { id: 'settings', text: 'Settings' }),
    h('ul', { class: 'settings' },
      tick('notify', 'Tell me when an update is worth a look', 'Shows a notice on this computer.'),
      tick('startup', 'Start with this computer', 'Watches quietly in the background. You can turn it off here at any time.', state.startup),
      tick('owners', 'Ask Mozilla who publishes my Firefox add-ons', 'Off unless you want it. When a Firefox add-on updates, Mozilla’s site is asked for the developer’s name, so Mozilla learns that someone at your internet address asked about that add-on.'),
      tick('news', `Tell me when a new ${NAME} is out`, 'Off unless you want it. Once a day, GitHub is asked for the newest version number. It learns that someone at your internet address asked, and nothing about your extensions. Nothing is downloaded by itself.'),
      h('li', { class: 'small', text: 'These last two are the only things that ever go online.' }),
      h('li', {}, h('label', { for: 'set-keep' }, h('span', {}, 'Versions to keep of each extension', h('small', { text: `Private copies use ${size(state.size)} on this computer.` }))), h('select', { id: 'set-keep', onchange: (e) => change('keep', Number(e.currentTarget.value)) }, [2, 4, 8, 16].map((n) => h('option', { value: n, selected: n === state.settings.keep, text: String(n) }))))),
    h('p', { class: 'small', text: `Everything is stored in ${state.folder}` }));
}
