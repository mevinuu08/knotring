// The "compare two versions" screen. Everything happens on this device.
import { h } from './dom.js';
import { slice } from './slice.js';
import { EXAMPLE } from './example.js';

let run;
if (globalThis.__WORKER__) {
  const policy = globalThis.trustedTypes?.createPolicy('worker', { createScriptURL: (u) => u });
  run = (inputs, tell) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([globalThis.__WORKER__], { type: 'text/javascript' }));
    const worker = new Worker(policy ? policy.createScriptURL(url) : url);
    const end = (fn, v) => { worker.terminate(); URL.revokeObjectURL(url); fn(v); };
    worker.onmessage = ({ data }) => { if (data.done) end(resolve, data.done); else if (data.error) end(reject, new Error(data.error)); else tell(data); };
    worker.onerror = (e) => end(reject, new Error(`The checker stopped unexpectedly${e.message ? ` (${e.message})` : ''}. The files may be too big for this device.`));
    // Safari cannot open a file inside a worker when the page itself was opened as a file.
    load(inputs).then((ready) => worker.postMessage(ready, ready.flatMap((i) => (i.files ?? [i]).filter((f) => f.bytes).map((f) => f.bytes.buffer))), () => end(reject, new Error('Your browser could not read the files. Please choose them again.')));
  });
}

const LARGEST = 80 * 1024 * 1024, ALL = 600 * 1024 * 1024;
async function load(inputs) {
  let room = ALL;
  const bytes = async (file, most) => { if (file.size > Math.min(most, room)) return null; room -= file.size; return new Uint8Array(await file.arrayBuffer()); };
  const out = [];
  for (const { name, file, files } of inputs) {
    if (!files) { out.push({ name, bytes: await bytes(file, ALL) }); continue; }
    const list = [];
    for (const f of files) list.push({ path: f.path, size: f.file.size, bytes: await bytes(f.file, LARGEST) });
    out.push({ name, files: list });
  }
  return out;
}

export function compareView({ show, showLook, say, example: open = false }) {
  const chosen = [];
  const error = h('p', { class: 'error', role: 'alert' });
  const slots = h('ol', { class: 'slots' });
  const pick = h('input', { type: 'file', id: 'files', multiple: true, class: 'away' });
  const folder = h('input', { type: 'file', id: 'folder', webkitdirectory: true, class: 'away', tabindex: '-1' });
  const bar = h('progress', { max: '1', value: '0', 'aria-label': 'Reading the files' });
  const single = h('div', { class: 'single buttons', hidden: true }, h('button', { type: 'button', class: 'quiet', onclick: () => start([...chosen]), text: 'See what this one can do' }), h('span', { class: 'small', text: 'or add the other version to compare them.' }));
  const working = h('div', { class: 'working', hidden: true }, bar, h('p', { text: 'Reading every script. Big extensions can take a minute on a phone.' }));

  const draw = () => {
    slots.replaceChildren(...['First version', 'Second version'].map((name, i) => h('li', { class: chosen[i] ? 'full' : '' }, h('span', { text: chosen[i]?.name ?? name }), chosen[i] ? h('button', { type: 'button', class: 'plain', 'aria-label': `Remove ${chosen[i].name}`, onclick: () => { chosen.splice(i, 1); draw(); }, text: 'Remove' }) : h('small', { text: 'not chosen yet' }))));
    single.hidden = chosen.length !== 1;
  };
  const add = async (inputs) => {
    error.textContent = '';
    if (!inputs.length) return;
    if (chosen.length + inputs.length > 2) { if (inputs.length > 2) { error.textContent = 'Please choose two versions, not more.'; return; } chosen.length = 0; }
    chosen.push(...inputs); draw();
    if (chosen.length === 2) await start([...chosen]); else say(`${chosen[0].name} added. See what it can do, or add the other version.`);
  };
  const start = async (inputs) => {
    working.hidden = false; view.classList.add('busy'); error.textContent = ''; say(inputs.length === 1 ? 'Reading the files' : 'Comparing');
    try { const { report, look } = await run(inputs, ({ progress }) => { bar.value = progress; }); if (look) showLook(look); else show(report); } catch (problem) {
      error.textContent = problem.message; chosen.length = 0; draw();
    } finally { working.hidden = true; view.classList.remove('busy'); bar.value = 0; }
  };

  pick.addEventListener('change', () => { add([...pick.files].map((file) => ({ name: file.name, file }))); pick.value = ''; });
  folder.addEventListener('change', () => { const list = [...folder.files]; if (list.length) add([{ name: list[0].webkitRelativePath.split('/')[0] || 'Folder', files: list.map((file) => ({ path: file.webkitRelativePath.split('/').slice(1).join('/'), file })) }]); folder.value = ''; });
  const example = async () => {
    const list = (files) => Object.entries(files).map(([path, v]) => ({ path, file: new Blob([typeof v === 'string' ? v : JSON.stringify(v, null, 2)]) }));
    await start([{ name: 'Lens Tool 5.7', files: list(EXAMPLE.old) }, { name: 'Lens Tool 5.8', files: list(EXAMPLE.new) }]);
  };

  const drop = h('div', { class: 'drop' },
    h('div', { class: 'ground' }, slice({ seed: 'compare two', versions: 5, title: '' })),
    h('div', { class: 'dropin' },
      h('h1', { id: 'title', tabindex: '-1', text: 'What did that update really change?' }),
      h('p', { class: 'lead', text: 'Choose two versions of a browser extension to see the differences that matter. Or choose just one to see what it can do. Nothing leaves this device.' }),
      slots, single,
      h('div', { class: 'buttons' }, h('label', { for: 'files', class: 'button' }, 'Choose files'), pick, 'webkitdirectory' in folder && matchMedia('(hover: hover)').matches && [h('label', { for: 'folder', class: 'button quiet' }, 'Choose a folder'), folder], h('button', { type: 'button', class: 'quiet', onclick: example, text: 'See an example' })),
      h('p', { class: 'small', text: '.crx, .xpi, .zip or an unpacked folder, in any order. On a computer you can also drop them here.' }),
      error, working));
  const view = h('article', { class: 'compare' }, h('div', { class: 'band hero' }, drop), how());

  view.addEventListener('dragover', (e) => { e.preventDefault(); view.classList.add('over'); });
  view.addEventListener('dragleave', (e) => { if (!view.contains(e.relatedTarget)) view.classList.remove('over'); });
  view.addEventListener('drop', async (e) => {
    e.preventDefault(); view.classList.remove('over');
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    if (entries.some((x) => x.isDirectory)) add(await Promise.all(entries.map(fromEntry)));
    else add([...e.dataTransfer.files].map((file) => ({ name: file.name, file })));
  });
  draw();
  if (open) example();
  return view;
}

async function fromEntry(entry) {
  const file = (e) => new Promise((ok, no) => e.file(ok, no));
  if (!entry.isDirectory) return { name: entry.name, file: await file(entry) };
  const files = [];
  const walk = async (dir, prefix) => {
    const reader = dir.createReader();
    for (;;) {
      const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (!batch.length) return;
      for (const e of batch) { if (files.length > 40000) return; if (e.isDirectory) await walk(e, `${prefix}${e.name}/`); else files.push({ path: prefix + e.name, file: await file(e) }); }
    }
  };
  await walk(entry, '');
  return { name: entry.name, files };
}

function how() {
  return h('div', { class: 'band lower' }, h('div', { class: 'cols three' },
    h('section', {}, h('h2', { text: 'Why look?' }), h('p', { text: 'Browser extensions update themselves silently. Some have been sold or stolen, and the next update quietly turned them against the people using them.' })),
    h('section', {}, h('h2', { text: 'What is compared' }), h('p', { text: 'Not the text of the files, which changes all the time, but what the code does: what it may access, where it connects, which data it reads and how it runs code.' })),
    h('section', {}, h('h2', { text: 'Where to get old versions' }), h('p', { text: 'Mozilla keeps every version of Firefox add-ons on each add-on’s page, under “See all versions”. The Chrome store only offers the newest one. The desktop program solves that by keeping its own private copies from now on.' }))));
}
export { run };
