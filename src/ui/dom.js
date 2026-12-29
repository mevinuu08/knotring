// Builds page elements from plain values. Text always goes in as text, so nothing taken
// from an extension can turn into page markup.
const SVG = 'http://www.w3.org/2000/svg';
const make = (el, props, kids) => {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c != null && c !== false));
  return el;
};
export const h = (tag, props, ...kids) => make(document.createElement(tag), props, kids);
export const s = (tag, props, ...kids) => make(document.createElementNS(SVG, tag), props, kids);
export const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const when = (iso) => {
  if (!iso) return 'never';
  const minutes = Math.round((Date.now() - new Date(iso)) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`;
  if (minutes < 60 * 24) { const n = Math.round(minutes / 60); return `${n} ${n === 1 ? 'hour' : 'hours'} ago`; }
  return day(iso);
};
export const size = (n) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : `${(n / 1e6).toFixed(1)} MB`);
export const many = (n, one, more = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : more}`;
