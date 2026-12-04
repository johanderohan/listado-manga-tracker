import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeTestDb, addSeries, addVolume, follow, buy, addWishlist } from './helpers/db.js';
import { findPendingEvents } from '../src/services/notifications/detector.js';
import { notifyNewReleases } from '../src/services/notifications/index.js';
import { sendWeeklyDigest } from '../src/services/calendar/index.js';
import { releaseEvent, digestEvent } from '../src/services/logtown/noticeEvents.js';
import { purchaseEvent, cancelEvent } from '../src/services/logtown/purchaseEvents.js';

const here = dirname(fileURLToPath(import.meta.url));
const agosto = readFileSync(join(here, 'fixtures/calendario-agosto.html'), 'utf-8');
const DOMINGO = new Date(2026, 7, 9, 19, 0, 0);

const fakeFetch = (porMes) => async (url) => {
  const mes = Number(new URL(url).searchParams.get('mes'));
  return { ok: true, status: 200, text: async () => porMes[mes] ?? '<html></html>' };
};

test('releaseEvent: tomo anunciado con colección y wishlist', () => {
  const e = releaseEvent({ event_type: 'announced', series_id: 7, volume_number: 3, series_name: 'Dandadan',
    series_url: 'https://www.listadomanga.es/coleccion.php?id=7', cover_url: 'https://static.listadomanga.com/c.jpg',
    editorial_es: 'Norma Editorial', price: 9.5, release_date: 'Enero 2027', pages: 0,
    total_volumes: 10, released_volumes: 2, owned_count: 2, missing_count: 0, in_wishlist: 1, author: 'Tatsu' });
  assert.deepEqual(e, {
    type: 'manga.anunciado', title: 'Dandadan #3', notify: true,
    body: '📢 Nuevo tomo anunciado\nNorma Editorial · Salida prevista: Enero 2027\nTienes 2 de 10 tomos\n⭐ En tu wishlist',
    url: 'https://www.listadomanga.es/coleccion.php?id=7', image_url: 'https://static.listadomanga.com/c.jpg',
    dedup_key: 'announced:7:3',
    data: { series: 'Dandadan', series_id: 7, volume: 3, editorial: 'Norma Editorial', release_date: 'Enero 2027',
      owned: 2, total: 10, wishlist: true, price: 9.5, currency: 'EUR' },
  });
});

test('releaseEvent: tomo a la venta con lo que falta y sin precio', () => {
  const e = releaseEvent({ event_type: 'on_sale', series_id: 7, volume_number: 4, series_name: 'Dandadan',
    series_url: null, cover_url: null, editorial_es: null, price: 0, release_date: null, pages: 192,
    total_volumes: 10, released_volumes: 4, owned_count: 2, missing_count: 1, in_wishlist: 0 });
  assert.equal(e.type, 'manga.a_la_venta');
  assert.equal(e.body, '🛒 Ya a la venta\n192 páginas\nTe falta 1 tomo de esta serie');
  assert.equal(e.dedup_key, 'on_sale:7:4');
  assert.equal('url' in e || 'image_url' in e || 'price' in e.data, false);
});

test('digestEvent convierte el embed semanal en un evento con los bloques en el cuerpo', () => {
  const embed = { title: '🗓️ Salidas del 10 al 16 de agosto', url: 'https://www.listadomanga.es/calendario.php',
    fields: [{ name: '📘 Empiezan serie (1)', value: '• [Dai Dark](https://x/1) · Norma · jue 14' }],
    thumbnail: { url: 'https://static.listadomanga.com/p.jpg' }, footer: { text: '1 novedades · listadomanga.es' } };
  const e = digestEvent(embed, { startIso: '2026-08-10', endIso: '2026-08-16' }, 1);
  assert.deepEqual(e, { type: 'manga.resumen_semanal', title: '🗓️ Salidas del 10 al 16 de agosto', notify: true,
    body: '**📘 Empiezan serie (1)**\n• [Dai Dark](https://x/1) · Norma · jue 14',
    url: 'https://www.listadomanga.es/calendario.php', image_url: 'https://static.listadomanga.com/p.jpg',
    dedup_key: 'resumen:2026-08-10', data: { start: '2026-08-10', end: '2026-08-16', count: 1 } });
});

test('las compras y anulaciones no avisan: notify false', () => {
  assert.equal(purchaseEvent({ seriesId: 1, seriesName: 'S', volumeNumber: 2, purchasedAt: '2026-12-04 18:10:00' }).notify, false);
  assert.equal(cancelEvent({ seriesId: 1, seriesName: 'S', volumeNumber: 2 }).notify, false);
});

function dbWith(n) {
  const db = makeTestDb();
  addSeries(db, 1); follow(db, 1);
  for (let i = 1; i <= n; i++) addVolume(db, 1, i, { is_released: 1 });
  return db;
}

test('con LogTown las novedades van allí, no a Discord, y se marcan', async () => {
  const db = dbWith(2);
  const lotes = [];
  let discord = false;
  const r = await notifyNewReleases({ database: db, webhookUrl: undefined,
    logtown: async (events) => { lotes.push(events); return { sent: events.length }; },
    sendImpl: async () => { discord = true; } });
  assert.equal(r.sent, 2);
  assert.equal(discord, false);
  assert.equal(lotes.length, 1);
  assert.deepEqual(lotes[0].map((e) => e.dedup_key), ['on_sale:1:1', 'on_sale:1:2']);
  assert.deepEqual(findPendingEvents(db), []);
});

test('con LogTown respeta el tope por ejecución y deja el resto para la siguiente', async () => {
  const db = dbWith(5);
  const r = await notifyNewReleases({ database: db, maxPerRun: 3, logtown: async (ev) => ({ sent: ev.length }) });
  assert.deepEqual([r.sent, r.pending], [3, 2]);
  assert.equal(findPendingEvents(db).length, 2);
});

test('si LogTown falla no se marca nada', async () => {
  const db = dbWith(2);
  const r = await notifyNewReleases({ database: db, logtown: async () => { throw new Error('LogTown respondió 503'); } });
  assert.equal(r.sent, 0);
  assert.equal(findPendingEvents(db).length, 2);
});

test('el resumen semanal va a LogTown y guarda la marca', async () => {
  const db = makeTestDb();
  const lotes = [];
  const r = await sendWeeklyDigest({ database: db, now: DOMINGO, webhookUrl: '', fetchImpl: fakeFetch({ 8: agosto }),
    logtown: async (ev) => { lotes.push(ev); return { sent: ev.length }; } });
  assert.equal(r.sent, true);
  assert.equal(lotes[0].length, 1);
  assert.equal(lotes[0][0].type, 'manga.resumen_semanal');
  assert.equal(lotes[0][0].dedup_key, 'resumen:2026-08-10');
  assert.match(lotes[0][0].body, /Dai Dark/);
  assert.equal(db.prepare("SELECT value FROM app_config WHERE key = 'last_weekly_digest'").get()?.value, '2026-08-10');
});

test('si LogTown falla con el resumen, no marca', async () => {
  const db = makeTestDb();
  const r = await sendWeeklyDigest({ database: db, now: DOMINGO, fetchImpl: fakeFetch({ 8: agosto }),
    logtown: async () => { throw new Error('caído'); } });
  assert.equal(r.skipped, 'error-envio');
  assert.equal(db.prepare("SELECT value FROM app_config WHERE key = 'last_weekly_digest'").get(), undefined);
});
