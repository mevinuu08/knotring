// Pulls scripts, frames and addresses out of an HTML page without building the page.
import { hostOf, isNameOnly } from './address.js';

const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', sol: '/' };
const plain = (v) => v.replace(/&(#x?[0-9a-f]{1,6}|[a-z]{2,6});?/gi, (all, e) => {
  if (e[0] !== '#') return ENTITY[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
});

export function readMarkup(source) {
  const facts = [], scripts = [], local = [];
  const add = (k, d, p, extra) => { if (facts.length < 2000) facts.push({ k, d, p, s: 0, ...extra }); };
  const closing = /<\/script/gi;
  let i = 0, closes = true; // once no closing tag is left, do not search the rest again for every opening one
  while ((i = source.indexOf('<', i)) >= 0) {
    if (source.startsWith('<!--', i)) { const e = source.indexOf('-->', i + 4); if (e < 0) break; i = e + 3; continue; }
    const at = i++;
    let j = i;
    while (j < source.length && j - i < 30 && /[a-z0-9-]/i.test(source[j])) j++;
    const tag = source.slice(i, j).toLowerCase();
    if (!tag) continue;
    const attrs = {};
    // attributes
    while (j < source.length && source[j] !== '>') {
      while (j < source.length && /[\s/]/.test(source[j])) j++;
      let k = j;
      while (k < source.length && !/[\s=>/]/.test(source[k])) k++;
      if (k === j) { if (source[j] === '>') break; j++; continue; }
      const name = source.slice(j, Math.min(k, j + 60)).toLowerCase();
      while (k < source.length && /\s/.test(source[k])) k++;
      let value = '';
      if (source[k] === '=') {
        k++;
        while (k < source.length && /\s/.test(source[k])) k++;
        const q = source[k];
        if (q === '"' || q === "'") { const e = source.indexOf(q, k + 1); value = source.slice(k + 1, e < 0 ? source.length : e); k = e < 0 ? source.length : e + 1; } else { const s = k; while (k < source.length && !/[\s>]/.test(source[k])) k++; value = source.slice(s, k); }
      }
      if (!(name in attrs)) attrs[name] = plain(value.slice(0, 4000));
      j = k;
    }
    i = Math.min(source.length, j + 1);
    const url = attrs.src ?? attrs.href ?? attrs.action ?? attrs.data ?? '';
    const remote = hostOf(url);
    if (tag === 'script') {
      closing.lastIndex = i;
      const close = closes ? closing.exec(source) : null, end = close ? close.index - i : -1;
      closes = !!close;
      const body = end < 0 ? '' : source.slice(i, i + end);
      if (remote) { add('runs', 'remote-script', at, { h: remote.host }); add('host', remote.host, at, { how: 'contact', u: url.slice(0, 300) }); } else if (attrs.src) local.push(attrs.src);
      else if (body.trim() && !/json|template|text\/(?!javascript|ecmascript)/i.test(attrs.type ?? '')) scripts.push({ at: i, text: body });
      if (end >= 0) i += end;
      continue;
    }
    for (const name in attrs) if (/^on[a-z]{3,}$/.test(name) && attrs[name]) add('runs', 'handler-fixed', at);
    if (remote && !isNameOnly(remote.host)) {
      const loads = /^(iframe|frame|embed|object|img|video|audio|source|form|base)$/.test(tag) || tag === 'link' && !/canonical|alternate|author|license/i.test(attrs.rel ?? '');
      add('host', remote.host, at, { how: loads ? 'contact' : 'link', u: url.slice(0, 300) });
      if (tag === 'iframe' || tag === 'frame' || tag === 'object' || tag === 'embed') {
        add('frames', 'remote', at, { h: remote.host });
        if (/display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style ?? '') || 'hidden' in attrs || /^[01](px)?$/.test(attrs.width ?? '') || /^[01](px)?$/.test(attrs.height ?? '')) add('frames', 'invisible', at);
      }
    }
    if (tag === 'meta' && /refresh/i.test(attrs['http-equiv'] ?? '')) {
      const to = hostOf(/url\s*=\s*['"]?(.*)/i.exec(attrs.content ?? '')?.[1] ?? '');
      if (to) add('host', to.host, at, { how: 'contact', u: attrs.content.slice(0, 300) });
    }
  }
  return { facts, scripts, local };
}
