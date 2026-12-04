import http from 'node:http';

// Servidor LogTown falso: guarda cada petición y responde con lo que diga `status`.
export async function startFakeLogtown() {
  const requests = [];
  const state = { status: 200 };
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : null;
      requests.push({ headers: req.headers, body });
      res.writeHead(state.status, { 'content-type': 'application/json' });
      const list = Array.isArray(body) ? body : [body];
      res.end(JSON.stringify({ results: list.map((_, i) => ({ id: String(i), status: 'created' })) }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    state,
    events: () => requests.flatMap((r) => (Array.isArray(r.body) ? r.body : [r.body])),
    close: () => new Promise((r) => server.close(r)),
  };
}

export async function waitFor(fn, ms = 1000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return fn();
}
