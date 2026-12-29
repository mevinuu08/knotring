// Turning text into web addresses, and judging what sort of address it is.
const HOST = /^(?=.{1,253}$)([a-z0-9_\u00a1-\uffff]([a-z0-9_\u00a1-\uffff-]{0,62})\.)+([a-z\u00a1-\uffff]{2,}|xn--[a-z0-9-]+)$/i;
const IP4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;

/** `{host, scheme, end}` for text that begins with a web address, else null. */
export function hostOf(value, complete = true) {
  const m = /^\s*(?:(https?|wss?|ftp):)?\/\/([^/?#\s"'<>\\`]{1,300})/i.exec(value);
  if (!m) return null;
  // "https://" + something: the name may continue in a part we cannot see.
  if (!complete && m[0].length === value.length) return null;
  let host = m[2].slice(m[2].lastIndexOf('@') + 1).toLowerCase();
  if (host.startsWith('[')) host = /^\[[0-9a-f:.]+\]/.exec(host)?.[0] ?? '';
  else host = host.replace(/:\d*$/, '').replace(/\.$/, '');
  if (!host.startsWith('[') && !IP4.test(host) && !HOST.test(host)) return null;
  return { host, scheme: (m[1] || 'https').toLowerCase(), end: m[0].length, start: m[0].length - m[2].length };
}

export const isNumeric = (host) => host.startsWith('[') || IP4.test(host);
export const isLocal = (host) => /^(127\.|10\.|192\.168\.|0\.0\.0\.0$|172\.(1[6-9]|2\d|3[01])\.)|^\[::1?\]$|(^|\.)(localhost|local|test|localdomain)$/.test(host);

// Addresses used as names, never visited: XML namespaces, schemas, documentation examples.
const NAMES_ONLY = /(^|\.)(w3\.org|schema\.org|json-schema\.org|xmlsoap\.org|openxmlformats\.org|purl\.org|ns\.adobe\.com|example\.(com|org|net)|whatwg\.org|tc39\.es|ecma-international\.org|ietf\.org|unicode\.org)$/;
// Made-up names that programs use to take a web address apart.
const STAND_IN = /^([a-z]|example|dummy|base|placeholder|internal|fake|test|foo)\.(invalid|test)$/;
export const isNameOnly = (host) => NAMES_ONLY.test(host) || STAND_IN.test(host);

// Places where every customer gets their own sub-name, so the owner is the whole name.
const SHARED = /(^|\.)(github\.io|gitlab\.io|githubusercontent\.com|pages\.dev|workers\.dev|vercel\.app|netlify\.app|herokuapp\.com|web\.app|firebaseapp\.com|firebaseio\.com|cloudfunctions\.net|run\.app|appspot\.com|amazonaws\.com|cloudfront\.net|azurewebsites\.net|azureedge\.net|blob\.core\.windows\.net|on\.aws|onrender\.com|fly\.dev|ngrok\.io|ngrok-free\.app|b-cdn\.net|r2\.dev|supabase\.co|blogspot\.com|wordpress\.com|surge\.sh|glitch\.me|repl\.co|deno\.dev|duckdns\.org|sentry\.io)$/;
const TWO_PART = /\.(co|com|net|org|gov|edu|ac|or|ne|go|gob|gen|ltd|plc|me|nom|web|in|firm|ind|res)\.[a-z]{2}$/;

/** The part of a host name that somebody registers, e.g. api.shop.co.uk -> shop.co.uk */
export function siteOf(host) {
  if (isNumeric(host) || SHARED.test(host)) return host;
  const parts = host.split('.');
  return parts.slice(TWO_PART.test('.' + host) ? -3 : -2).join('.');
}
export const isShared = (host) => SHARED.test(host);
