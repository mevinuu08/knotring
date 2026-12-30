// Optional and off by default: asks GitHub whether a newer version of this program is out.
// It sends nothing about the user or their extensions, and never downloads or installs anything.
import { VERSION, REPO } from '../name.js';
import { compareVersions } from '../engine/index.js';

const DAY = 24 * 3600_000;
export const NEWS_PAGE = `https://github.com/${REPO}/releases/latest`;

export async function latestVersion({ fetcher = fetch } = {}) {
  const answer = await fetcher(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const tag = /^v?(\d{1,4}\.\d{1,4}\.\d{1,4})$/.exec(String((await answer.json())?.tag_name ?? ''))?.[1];
  if (!tag) throw new Error('GitHub’s answer made no sense');
  return tag;
}

/** The newer version, if one is known. */
export const newer = (data, own = VERSION) => (data.settings.news && data.news?.latest && compareVersions(data.news.latest, own) > 0 ? data.news.latest : null);

/** Asks at most once a day. Resolves to a version only the first time it is seen. */
export async function askNews(library, { now = new Date(), ask = latestVersion, own = VERSION } = {}) {
  const data = await library.read();
  if (!data.settings.news || data.news && Math.abs(now - new Date(data.news.asked)) < DAY) return null;
  const latest = await ask().catch(() => null); // no connection is no reason to complain
  return library.change((d) => {
    const told = d.news?.told ?? null;
    d.news = { asked: now.toISOString(), latest: latest ?? d.news?.latest ?? null, told };
    const found = newer(d, own);
    if (!found || found === told) return null;
    d.news.told = found;
    return found;
  });
}
