// Cliente mínimo de LogTown. Sin LOGTOWN_URL o LOGTOWN_TOKEN no hace nada.
const BATCH = 500;

// Envía en lotes de 500 y devuelve los resultados por evento ({ id, status }).
async function post(events, { url, token, fetch, timeoutMs }) {
  const results = [];
  for (let i = 0; i < events.length; i += BATCH) {
    const res = await fetch(`${url.replace(/\/$/, '')}/api/events`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(events.slice(i, i + BATCH)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`LogTown respondió ${res.status}`);
    results.push(...((await res.json().catch(() => null))?.results ?? []));
  }
  return results;
}

function options({ url = process.env.LOGTOWN_URL, token = process.env.LOGTOWN_TOKEN, fetch = globalThis.fetch, timeoutMs = 5000 } = {}) {
  return { url, token, fetch, timeoutMs };
}

export async function sendEvents(events, opts) {
  const o = options(opts);
  if (!o.url || !o.token) return { skipped: true };
  await post(events, o);
  return { sent: events.length };
}

// Para cargas grandes: cuenta cuántos se crearon y cuántos ya existían.
export async function sendEventsCounted(events, opts) {
  const o = options({ timeoutMs: 30_000, ...opts });
  if (!o.url || !o.token) return { skipped: true };
  const counts = { created: 0, duplicate: 0 };
  for (const r of await post(events, o)) counts[r.status] = (counts[r.status] ?? 0) + 1;
  return counts;
}
