import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import db, { createSchema } from '../src/models/database.js';
import { sendEvents } from '../src/services/logtown/client.js';
import { markVolume, markVolumesBulk, unmarkVolume } from '../src/controllers/user.controller.js';
import { startFakeLogtown, waitFor } from './helpers/fakeLogtown.js';

createSchema(db);
const fake = await startFakeLogtown();
after(() => fake.close());

const ev = (i) => ({ type: 'x', title: String(i) });

test('sendEvents sin URL o sin token no hace peticiones y devuelve skipped', async () => {
  const n = fake.requests.length;
  assert.deepEqual(await sendEvents([ev(1)], { url: '', token: 't' }), { skipped: true });
  assert.deepEqual(await sendEvents([ev(1)], { url: fake.url, token: '' }), { skipped: true });
  assert.equal(fake.requests.length, n);
});

test('sendEvents manda Authorization Bearer y trocea 1.200 eventos en 3 peticiones', async () => {
  const n = fake.requests.length;
  const r = await sendEvents(Array.from({ length: 1200 }, (_, i) => ev(i)), { url: fake.url, token: 'lt_x' });
  assert.deepEqual(r, { sent: 1200 });
  const mine = fake.requests.slice(n);
  assert.equal(mine.length, 3);
  assert.equal(mine[0].headers.authorization, 'Bearer lt_x');
  assert.deepEqual(mine.map((m) => m.body.length), [500, 500, 200]);
});

test('sendEvents con respuesta 500 lanza un error que no contiene el token', async () => {
  fake.state.status = 500;
  try {
    await assert.rejects(sendEvents([ev(1)], { url: fake.url, token: 'lt_SECRETO' }), (err) => {
      assert.ok(!err.message.includes('lt_SECRETO'));
      assert.match(err.message, /500/);
      return true;
    });
  } finally {
    fake.state.status = 200;
  }
});

// --- Controladores, contra la BD en memoria y el LogTown falso ---

function reset() {
  for (const t of ['user_volumes', 'user_series', 'volumes', 'series']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT INTO series (id, name, url) VALUES (7, 'Frieren', 'https://www.listadomanga.es/coleccion.php?id=7')`).run();
  for (const n of [1, 2, 3]) {
    db.prepare(`INSERT INTO volumes (series_id, number, price, cover_url) VALUES (7, ?, 8.5, ?)`).run(n, `https://x/${n}.jpg`);
  }
}
function res() {
  const out = { status: 200, body: null };
  return { out, status(c) { out.status = c; return this; }, json(b) { out.body = b; return this; } };
}
function withLogtown(fn) {
  return async () => {
    process.env.LOGTOWN_URL = fake.url;
    process.env.LOGTOWN_TOKEN = 'lt_test';
    try { await fn(); } finally { delete process.env.LOGTOWN_URL; delete process.env.LOGTOWN_TOKEN; }
  };
}

test('markVolume envía un evento la primera vez y ninguno al repetir', withLogtown(async () => {
  reset();
  const n = fake.events().length;
  markVolume({ body: { seriesId: 7, volumeNumber: 2 } }, res());
  assert.ok(await waitFor(() => fake.events().length === n + 1));
  const e = fake.events().at(-1);
  assert.equal(e.type, 'compra.manga');
  assert.equal(e.title, 'Frieren nº 2');
  assert.equal(e.data.price, 8.5);
  assert.equal(e.image_url, 'https://x/2.jpg');
  markVolume({ body: { seriesId: 7, volumeNumber: 2 } }, res());
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fake.events().length, n + 1);
}));

test('markVolumesBulk con 3 tomos, 1 ya marcado → 2 eventos en una petición', withLogtown(async () => {
  reset();
  db.prepare('INSERT INTO user_volumes (series_id, volume_number) VALUES (7, 1)').run();
  const n = fake.requests.length;
  markVolumesBulk({ body: { seriesId: 7, volumeNumbers: [1, 2, 3] } }, res());
  assert.ok(await waitFor(() => fake.requests.length === n + 1));
  assert.deepEqual(fake.requests.at(-1).body.map((e) => e.data.volume), [2, 3]);
}));

test('unmarkVolume de un tomo marcado → 1 evento anulada; de uno no marcado → ninguno', withLogtown(async () => {
  reset();
  db.prepare('INSERT INTO user_volumes (series_id, volume_number) VALUES (7, 1)').run();
  const n = fake.events().length;
  unmarkVolume({ params: { seriesId: '7', volumeNumber: '1' } }, res());
  assert.ok(await waitFor(() => fake.events().length === n + 1));
  assert.equal(fake.events().at(-1).type, 'compra.manga.anulada');
  unmarkVolume({ params: { seriesId: '7', volumeNumber: '3' } }, res());
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fake.events().length, n + 1);
}));

test('si LogTown falla, markVolume sigue respondiendo con éxito', withLogtown(async () => {
  reset();
  fake.state.status = 500;
  const r = res();
  try {
    markVolume({ body: { seriesId: 7, volumeNumber: 3 } }, r);
    assert.equal(r.out.status, 200);
    assert.deepEqual(r.out.body, { message: 'Tomo marcado como comprado' });
    await new Promise((x) => setTimeout(x, 100));
  } finally {
    fake.state.status = 200;
  }
  assert.equal(db.prepare('SELECT count(*) c FROM user_volumes').get().c, 1);
}));

test('sin LOGTOWN_URL, marcar no hace peticiones', async () => {
  reset();
  const n = fake.requests.length;
  markVolume({ body: { seriesId: 7, volumeNumber: 1 } }, res());
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(fake.requests.length, n);
});
