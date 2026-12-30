// Shows one comparison.
import { h, day, size, many } from './dom.js';
import { slice, AREAS } from './slice.js';

const GROUPS = [[3, 'Worth a look'], [2, 'Good to know'], [1, 'Routine']];

export function reportView(report, { versions = 2, actions = [], back = null, restore = null } = {}) {
  const wide = report.findings.filter((f) => f.level === 3).length;
  const mood = report.level === 3 ? 'look' : report.level === 2 ? 'know' : 'calm';
  const items = new Map();
  const open = (f) => {
    const item = items.get(f.id);
    if (!item) return;
    item.group.open = true;
    item.toggle(true);
    item.el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    item.button.focus({ preventScroll: true });
  };

  const headline = report.level === 3 ? `${many(wide, 'change')} worth a look` : report.level === 2 ? 'Nothing stands out' : 'Nothing notable changed';
  const view = h('article', { class: `report ${mood}` },
    h('header', { class: 'band hero' },
      h('div', { class: 'heroin' },
        h('div', { class: 'say' },
          back,
          h('p', { class: 'who' }, h('strong', { text: report.name }), ` went from version ${report.from} to ${report.to}`),
          h('h1', { id: 'title', tabindex: '-1', text: headline }),
          h('p', { class: 'lead', text: lead(report) }),
          report.notes.map((n) => h('p', { class: 'note', text: n })),
          h('div', { class: 'buttons' }, actions, h('button', { type: 'button', class: 'quiet', onclick: (e) => copy(e.currentTarget, asText(report)), text: 'Copy as text' }), h('button', { type: 'button', class: 'quiet', onclick: () => print(), text: 'Print' }))),
        h('figure', { class: 'pic' }, slice({ seed: report.name, versions, findings: report.findings, labels: true, onPick: open, title: `Picture of this update: ${many(report.findings.length, 'change')} marked by area` }),
          h('figcaption', { text: report.findings.length ? 'The outermost rings are this update. Each knot is a change: tap one to read about it.' : 'The outermost rings are this update. They grew without a knot.' })))),
    h('div', { class: 'band changes' },
      GROUPS.map(([level, name]) => {
        const list = report.findings.filter((f) => f.level === level);
        if (!list.length) return null;
        const body = h('ol', { class: 'list' }, list.map((f) => finding(f, level === 3 && list.length <= 4, items)));
        const group = level === 1
          ? h('details', { class: 'group l1' }, h('summary', {}, `${name}: ${many(list.length, 'small change')}`), body)
          : h('section', { class: `group l${level}`, 'aria-labelledby': `g${level}` }, h('h2', { id: `g${level}`, text: name }), body);
        for (const f of list) items.get(f.id).group = group;
        return group;
      }),
      !report.findings.length && h('p', { class: 'calmtext', text: 'The files may have changed, but not in a way that gives the extension new abilities, new connections or new ways to run code.' })),
    report.level === 3 && advice(report, restore),
    h('div', { class: 'band lower' },
      h('div', { class: 'cols' },
        h('section', {}, h('h2', { text: 'What we compared' }), h('ul', { class: 'checks' }, report.same.map((c) => h('li', { class: c.same ? 'same' : 'diff' }, h('span', { text: c.name }), h('b', { text: c.same ? 'Same as before' : 'Changed' }))))),
        h('section', {}, h('h2', { text: 'What it can do now' }), h('p', { class: 'small', text: 'In total, including what it could already do before.' }),
          report.can.length ? h('ul', { class: 'can' }, report.can.map((c) => h('li', { text: c.charAt(0).toUpperCase() + c.slice(1) }))) : h('p', { text: 'Nothing beyond the basics: no special permissions and no access to websites.' }),
          report.lighter.length > 0 && [h('h3', { text: 'It gave something up' }), h('ul', { class: 'can less' }, report.lighter.map((c) => h('li', { text: c })))])),
      files(report.stats)),
    h('p', { class: 'band foot', text: 'This report shows what changed. It does not say that an extension is safe or dangerous: an honest update can look unusual, and a clever trick can stay unseen.' }));
  view.openChange = open;
  return view;
}

function advice(report, restore) {
  return h('section', { class: 'band advice', 'aria-labelledby': 'next' }, h('div', { class: 'group' }, h('h2', { id: 'next', text: 'What you can do' }),
    h('ol', { class: 'steps' },
      h('li', {}, h('strong', { text: 'Ask whether it fits.' }), ' A new feature often needs new access. The extension’s store page or its “what’s new” notes may explain it.'),
      h('li', {}, h('strong', { text: 'Not sure? Turn it off for now.' }), ' Your browser’s extensions page has a switch for each one. Turning it off keeps its settings.'),
      h('li', {}, h('strong', { text: 'Worried about what it could read?' }), ' Remove it, sign out of important websites and sign in again. That ends sessions someone may have copied.'),
      restore && h('li', {}, h('strong', { text: `Version ${report.from} is still here.` }), ' You can save it as a folder, to compare it, show it to someone or load it by hand.', h('div', { class: 'buttons' }, restore)))));
}

export function finding(f, startOpen, items) {
  const id = `change-${f.id}`;
  const panel = h('div', { id: `${id}-more`, class: 'more' },
    f.after ? h('dl', { class: 'versus' }, h('div', {}, h('dt', { text: 'Before' }), h('dd', { text: f.before })), h('div', {}, h('dt', { text: 'Now' }), h('dd', { text: f.after }))) : f.before && h('p', { class: 'small', text: /[.!]$/.test(f.before) ? f.before : `Before: ${f.before}` }),
    f.items?.length > 1 && h('ul', { class: 'names' }, f.items.slice(0, 60).map((t) => h('li', { text: t })), f.items.length > 60 && h('li', { text: `and ${f.items.length - 60} more` })),
    f.evidence.length > 0 && h('div', { class: 'proof' }, h('h4', { text: f.evidence.length === 1 ? 'Where we saw it' : `Where we saw it (${f.evidence.length} places)` }),
      f.evidence.map((e) => h('figure', {}, h('figcaption', {}, h('span', { class: 'file', text: e.file }), e.line ? ` line ${e.line.toLocaleString()}${e.column > 200 ? `, character ${e.column.toLocaleString()}` : ''}` : '', e.runs ? h('em', { text: e.runs.startsWith('rule') ? `, ${e.runs}` : `, runs ${e.runs}` }) : ''), e.code && h('pre', { tabindex: '0', role: 'region', 'aria-label': `Code from ${e.file}` }, h('code', { text: e.code }))))));
  const button = h('button', { type: 'button', 'aria-expanded': String(startOpen), 'aria-controls': panel.id, onclick: () => toggle(button.getAttribute('aria-expanded') !== 'true') }, h('span', { text: f.title }), h('i', { 'aria-hidden': 'true', text: 'Show where' }));
  const toggle = (on) => { button.setAttribute('aria-expanded', String(on)); button.lastChild.textContent = on ? 'Hide' : 'Show where'; if (on) panel.removeAttribute('hidden'); else panel.setAttribute('hidden', 'until-found'); };
  panel.addEventListener('beforematch', () => toggle(true));
  toggle(startOpen);
  const el = h('li', { id, class: 'change' }, h('h3', {}, button), h('p', { class: 'why', text: f.why }), panel);
  items.set(f.id, { el, button, toggle });
  return el;
}
function lead(report) {
  if (report.level < 2) return report.verdict.text;
  const top = report.findings.filter((f) => f.level === report.level).slice(0, 2).map((f) => f.title);
  return `${report.level === 3 ? 'Above all' : 'You may still want to know'}: ${top.map((t) => t.charAt(0).toLowerCase() + t.slice(1)).join(', and ')}.`;
}

function files(st) {
  const share = st.functions ? Math.round((100 * st.newFunctions) / st.functions) : 0;
  const names = { added: 'New', changed: 'Changed', removed: 'Removed' };
  return h('details', { class: 'files' }, h('summary', {}, 'All files, for the curious'),
    h('p', { text: `${many(st.files, 'file')} in total. ${st.added} new, ${st.changed} changed, ${st.removed} removed. ${st.renamedOnly ? `${many(st.renamedOnly, 'file')} only looked different: the code inside was the same with other names or spacing. ` : ''}About ${share < 1 && st.newFunctions ? 'less than 1' : share}% of the code is new.` }),
    st.list.length > 0 && h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['File', 'What happened', 'Size'].map((t) => h('th', { scope: 'col', text: t })))),
      h('tbody', {}, st.list.map((f) => h('tr', {}, h('td', { class: 'file', text: f.path }), h('td', { text: f.sameCode ? 'Same code, tidied' : names[f.change] }), h('td', { text: f.change === 'removed' ? size(f.before) : size(f.size) })))))));
}

export function asText(r) {
  const lines = [`${r.name}: version ${r.from} to ${r.to}`, r.verdict.text, ''];
  for (const [level, name] of GROUPS) { const list = r.findings.filter((f) => f.level === level); if (list.length) lines.push(`${name}:`, ...list.map((f) => `- ${f.title}. ${f.why}${f.evidence[0] ? ` (${f.evidence[0].file}${f.evidence[0].line ? `, line ${f.evidence[0].line}` : ''})` : ''}`), ''); }
  lines.push('This shows what changed. It does not say whether the extension is safe.');
  return lines.join('\n');
}
export async function copy(button, text) {
  const old = button.textContent;
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch {
    const box = h('textarea', { class: 'away', 'aria-hidden': 'true' }); box.value = text; document.body.append(box); box.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    box.remove(); button.focus();
  }
  button.textContent = ok ? 'Copied' : 'Could not copy';
  setTimeout(() => { button.textContent = old; }, 1800);
}
export { AREAS, day };
