import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeTestDb } from './helpers/db.js';
import { backfill } from '../src/scripts/logtown-backfill.js';
import { startFakeLogtown } from './helpers/fakeLogtown.js';

const fake = await startFakeLogtown();
after(() => fake.close());

function dbWithPurchases() {
  const db = makeTestDb();
  db.prepare(`INSERT INTO series (id, name, url) VALUES (7, 'Frieren', 'https://x/7')`).run();
  db.prepare(`INSERT INTO volumes (series_id, number, price, cover_url) VALUES (7, 1, 8.5, 'https://x/1.jpg')`).run();
  db.prepare(`INSERT INTO user_volumes (series_id, volume_number, purchased_at) VALUES (7, 1, '2025-03-01 10:00:00')`).run();
  db.prepare(`INSERT INTO user_volumes (series_id, volume_number, purchased_at) VALUES (7, 2, '2025-04-01 10:00:00')`).run();
  return db;
}

test('backfill envía todas las compras con notify:false y su fecha', async () => {
  const lines = [];
  const r = await backfill({ database: dbWithPurchases(), url: fake.url, token: 't', log: (l) => lines.push(l) });
  assert.deepEqual(r, { read: 2, created: 2, duplicate: 0 });
  const evs = fake.events();
  assert.equal(evs.length, 2);
  assert.ok(evs.every((e) => e.notify === false));
  assert.equal(evs[0].occurred_at, '2025-03-01T10:00:00.000Z');
  assert.equal(evs[1].data.price, undefined);
  assert.match(lines.at(-1), /leídos 2 · creados 2 · duplicados 0/);
});

test('backfill --dry-run no envía nada y enseña los primeros', async () => {
  const n = fake.requests.length;
  const lines = [];
  const r = await backfill({ database: dbWithPurchases(), url: fake.url, token: 't', dryRun: true, log: (l) => lines.push(l) });
  assert.deepEqual(r, { read: 2, dryRun: true });
  assert.equal(fake.requests.length, n);
  assert.ok(lines.join('\n').includes('Frieren nº 1'));
});

test('backfill sin configuración avisa y no envía', async () => {
  await assert.rejects(backfill({ database: dbWithPurchases(), url: '', token: '', log: () => {} }), /LOGTOWN_URL/);
});
