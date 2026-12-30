// Shows what one version of one extension can do.
import { h, many, day } from './dom.js';
import { slice } from './slice.js';
import { finding, copy } from './report.js';
import { NAME } from '../name.js';

const GROUPS = [[3, 'What stands out'], [2, 'What else it does'], [1, 'Small things']];

export function lookView(look, { actions = [], back = null, versions = 2, seen = null } = {}) {
  const items = new Map();
  const open = (f) => {
    const item = items.get(f.id);
    item.group.open = true; item.toggle(true);
    item.el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    item.button.focus({ preventScroll: true });
  };
  const [first, ...more] = look.findings.filter((f) => f.level === 3);
  const every = look.reach.includes('every-site');
  return h('article', { class: 'report ability' },
    h('header', { class: 'band hero' }, h('div', { class: 'heroin' },
      h('div', { class: 'say' }, back,
        h('p', { class: 'who' }, h('strong', { text: look.name }), ` version ${look.version}${look.by ? `, by ${look.by}` : ''}${seen ? `. Watched since ${day(seen)}` : ''}`),
        h('h1', { id: 'title', tabindex: '-1', text: first ? first.title : look.level === 2 ? 'Nothing stands out' : 'It keeps to itself' }),
        h('p', { class: 'lead', text: more.length ? `${many(more.length, 'more thing')} ${more.length === 1 ? 'stands' : 'stand'} out. That can be right for what it does.` : first ? 'That can be right for what it does.' : look.level === 2 ? 'It has some abilities of its own, but none of the wide ones.' : 'We found no special permissions and no access to your websites.' }),
        h('div', { class: 'buttons' }, actions, h('button', { type: 'button', class: 'quiet', onclick: (e) => copy(e.currentTarget, lookText(look)), text: 'Copy as text' }), h('button', { type: 'button', class: 'quiet', onclick: () => print(), text: 'Print' }))),
      h('figure', { class: 'pic' }, slice({ seed: look.name, versions, findings: look.findings.filter((f) => f.level > 1), labels: true, onPick: open, title: `Picture of ${look.name}: ${many(look.findings.filter((f) => f.level > 1).length, 'ability', 'abilities')} marked by area` }),
        h('figcaption', { text: look.level > 1 ? 'Each knot is something it can do: tap one to read about it.' : 'A slice without knots: it has no special abilities.' })))),
    h('div', { class: 'band changes' }, GROUPS.map(([level, name]) => {
      const list = look.findings.filter((f) => f.level === level);
      if (!list.length) return null;
      const body = h('ol', { class: 'list' }, list.map((f) => finding(f, false, items)));
      const group = level === 1 ? h('details', { class: 'group l1' }, h('summary', { text: `${name}: ${list.length}` }), body) : h('section', { class: `group l${level}`, 'aria-labelledby': `g${level}` }, h('h2', { id: `g${level}`, text: name }), body);
      for (const f of list) items.get(f.id).group = group;
      return group;
    })),
    look.level > 1 && h('section', { class: 'band advice', 'aria-labelledby': 'next' }, h('div', { class: 'group' }, h('h2', { id: 'next', text: 'What you can do' }), h('ol', { class: 'steps' },
      h('li', {}, h('strong', { text: 'Ask whether it fits.' }), ' A password manager needs every website. A calculator does not.'),
      every && look.safari && h('li', {}, h('strong', { text: 'You can narrow it down.' }), ' Safari only lets it into websites you allowed. To change that, open Safari’s settings, choose Extensions, pick this one and edit its websites.'),
      every && !look.firefox && !look.safari && h('li', {}, h('strong', { text: 'You can narrow it down.' }), ' In Chrome, Edge and Brave, open the details of the extension and look for “Site access”. “On click” lets it work only when you ask.'),
      h('li', {}, h('strong', { text: 'Not using it any more? Remove it.' }), ` An extension you do not need can still be sold or changed later.${look.safari ? ' In Safari, that means deleting the app it came with.' : ''}`)))),
    h('p', { class: 'band foot', text: 'This is what the files show. It does not say that an extension is safe or dangerous: many useful ones need a wide reach, and a clever trick can stay unseen.' }),
    look.safari && h('p', { class: 'band foot', text: `It comes inside a Mac app. ${NAME} reads the part that runs in Safari, not the app around it.` }));
}

export function lookText(look) {
  const lines = [`${look.name} ${look.version}: what it can do`, ''];
  for (const [level, name] of GROUPS) { const list = look.findings.filter((f) => f.level === level); if (list.length) lines.push(`${name}:`, ...list.map((f) => `- ${f.title}. ${f.why}`), ''); }
  return [...lines, 'This does not say whether the extension is safe.'].join('\n');
}
