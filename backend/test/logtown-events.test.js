import { test } from 'node:test';
import assert from 'node:assert/strict';
import { purchaseEvent, cancelEvent } from '../src/services/logtown/purchaseEvents.js';

test('purchaseEvent', () => {
  assert.deepEqual(purchaseEvent({ seriesId: 12, seriesName: 'One Piece', volumeNumber: 108, price: 8.5,
    coverUrl: 'https://static.listadomanga.com/x.jpg', seriesUrl: 'https://www.listadomanga.es/coleccion.php?id=12',
    purchasedAt: '2026-12-04 18:10:00' }),
  { type: 'compra.manga', title: 'One Piece nº 108', url: 'https://www.listadomanga.es/coleccion.php?id=12',
    image_url: 'https://static.listadomanga.com/x.jpg', occurred_at: '2026-12-04T18:10:00.000Z',
    dedup_key: '12:108:2026-12-04 18:10:00',
    data: { series: 'One Piece', series_id: 12, volume: 108, price: 8.5, currency: 'EUR' }, notify: false });
});

test('sin precio ni portada no aparecen price, currency ni image_url', () => {
  const e = purchaseEvent({ seriesId: 1, seriesName: 'S', volumeNumber: 2, price: null, coverUrl: null, seriesUrl: null,
    purchasedAt: '2026-12-04 18:10:00' });
  assert.equal('image_url' in e, false);
  assert.equal('url' in e, false);
  assert.deepEqual(e.data, { series: 'S', series_id: 1, volume: 2 });
  assert.equal(purchaseEvent({ seriesId: 1, seriesName: 'S', volumeNumber: 2, price: 0, purchasedAt: '2026-12-04 18:10:00' }).data.price, undefined);
});

test('cancelEvent', () => {
  assert.deepEqual(cancelEvent({ seriesId: 12, seriesName: 'One Piece', volumeNumber: 108 }),
    { type: 'compra.manga.anulada', title: 'Anulada: One Piece nº 108', data: { series: 'One Piece', series_id: 12, volume: 108 }, notify: false });
});
