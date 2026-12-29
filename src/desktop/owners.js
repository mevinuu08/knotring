// Optional and off by default: asks Mozilla who publishes a Firefox add-on.
// This tells Mozilla which add-on you asked about, so the user has to turn it on.
export async function ownersOf(id, { fetcher = fetch } = {}) {
  const answer = await fetcher(`https://addons.mozilla.org/api/v5/addons/addon/${encodeURIComponent(id)}/?app=firefox&lang=en-US`, { headers: { accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
  if (answer.status === 404 || answer.status === 401) return null; // not listed there
  if (!answer.ok) throw new Error(`Mozilla answered ${answer.status}`);
  const data = await answer.json();
  const names = (Array.isArray(data.authors) ? data.authors : []).map((a) => String(a?.name ?? '').slice(0, 100)).filter(Boolean);
  return names.length ? names.sort().join(', ') : null;
}
