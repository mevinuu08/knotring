// Files that are neither scripts nor pages: pictures, programs, request rules.
import { hostOf } from './address.js';

const starts = (b, ...sig) => sig.every((v, i) => b[i] === v);
export function realType(b) {
  if (starts(b, 0x89, 0x50, 0x4e, 0x47)) return 'png';
  if (starts(b, 0xff, 0xd8, 0xff)) return 'jpg';
  if (starts(b, 0x47, 0x49, 0x46, 0x38)) return 'gif';
  if (starts(b, 0x52, 0x49, 0x46, 0x46) && b[8] === 0x57) return 'webp';
  if (starts(b, 0, 0x61, 0x73, 0x6d)) return 'wasm';
  if (starts(b, 0x7f, 0x45, 0x4c, 0x46) || starts(b, 0x4d, 0x5a) && b.length > 1000 || starts(b, 0xcf, 0xfa, 0xed, 0xfe) || starts(b, 0xca, 0xfe, 0xba, 0xbe)) return 'program';
  if (starts(b, 0x50, 0x4b, 3, 4)) return 'zip';
  return null;
}

/** Bytes left over after a picture has properly ended, a known hiding place for code. */
export function pictureTail(bytes, type) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  if (type === 'png') {
    let p = 8;
    while (p + 12 <= bytes.length) {
      const size = view.getUint32(p);
      const name = view.getUint32(p + 4);
      p += 12 + size;
      if (name === 0x49454e44) { end = p; break; }
    }
  } else if (type === 'jpg') {
    let p = 2;
    while (p + 4 <= bytes.length && bytes[p] === 0xff) {
      const marker = bytes[p + 1];
      if (marker === 0xd9) { end = p + 2; break; }
      if (marker === 0xff) { p++; continue; }
      p += 2 + view.getUint16(p + 2);
      if (marker === 0xda) { // picture data runs until the next real marker
        while (p + 1 < bytes.length && !(bytes[p] === 0xff && bytes[p + 1] !== 0 && !(bytes[p + 1] >= 0xd0 && bytes[p + 1] <= 0xd7))) p++;
      }
    }
  }
  if (end < 0 || end >= bytes.length) return null;
  const tail = bytes.subarray(end);
  if (tail.length < 24 || tail.every((b) => b === tail[0])) return null;
  let readable = 0;
  const n = Math.min(tail.length, 4000);
  for (let i = 0; i < n; i++) if (tail[i] >= 32 && tail[i] < 127 || tail[i] === 10) readable++;
  return { at: end, size: tail.length, readable: readable / n > 0.9 };
}

const GUARDS = /^(content-security-policy(-report-only)?|x-frame-options|cross-origin-(opener|embedder|resource)-policy|x-content-type-options|strict-transport-security)$/i;

/** Chrome's request rules: only the ones that weaken pages or send requests elsewhere. */
export function readRules(rules) {
  const facts = [];
  let blocking = 0;
  if (!Array.isArray(rules)) return { facts, count: 0, blocking };
  rules.forEach((rule, index) => {
    const action = rule?.action;
    if (!action || typeof action !== 'object') return;
    if (action.type === 'block' || action.type === 'allow' || action.type === 'allowAllRequests' || action.type === 'upgradeScheme') { blocking++; return; }
    const where = Array.isArray(rule.condition?.initiatorDomains ?? rule.condition?.requestDomains ?? rule.condition?.domains);
    const extra = { rule: Number(rule.id) || index, everywhere: !where && !narrow(rule.condition?.urlFilter ?? rule.condition?.regexFilter) };
    if (facts.length > 5000) return;
    if (action.type === 'modifyHeaders') {
      for (const h of Array.isArray(action.responseHeaders) ? action.responseHeaders : []) {
        const name = String(h?.header ?? '').toLowerCase();
        if (GUARDS.test(name) && (h.operation === 'remove' || h.operation === 'set')) facts.push({ k: 'strips', d: name, p: 0, s: 0, ...extra, text: clip(rule) });
      }
    } else if (action.type === 'redirect') {
      const to = action.redirect?.url ?? action.redirect?.regexSubstitution ?? (action.redirect?.transform?.host ? 'https://' + action.redirect.transform.host + '/' : '');
      const at = hostOf(String(to));
      if (at) facts.push({ k: 'redirects', d: at.host, p: 0, s: 0, ...extra, text: clip(rule) });
    }
  });
  return { facts, count: rules.length, blocking };
}
const narrow = (filter) => typeof filter === 'string' && /[a-z0-9-]+\.[a-z]{2,}/i.test(filter);
const clip = (rule) => JSON.stringify(rule).slice(0, 400);
