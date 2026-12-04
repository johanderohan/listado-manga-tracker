import { sendEvents } from './client.js';
import { purchaseEvent, cancelEvent } from './purchaseEvents.js';

const ROWS_SQL = `
  SELECT uv.series_id, uv.volume_number, uv.purchased_at, s.name AS series_name, s.url AS series_url,
         v.price, v.cover_url
  FROM user_volumes uv
  JOIN series s ON s.id = uv.series_id
  LEFT JOIN volumes v ON v.series_id = uv.series_id AND v.number = uv.volume_number
`;

export const rowToPurchase = (r) => purchaseEvent({
  seriesId: r.series_id, seriesName: r.series_name, volumeNumber: r.volume_number,
  price: r.price, coverUrl: r.cover_url, seriesUrl: r.series_url, purchasedAt: r.purchased_at,
});

export function allPurchaseRows(database) {
  return database.prepare(`${ROWS_SQL} ORDER BY uv.purchased_at, uv.id`).all();
}

// Sin bloquear ni hacer fallar la petición del usuario: si LogTown no responde, se registra y se sigue.
function fireAndForget(events) {
  if (!events.length) return Promise.resolve();
  return sendEvents(events).catch((err) => console.error('[logtown]', err.message));
}

export function reportPurchases(database, seriesId, volumeNumbers) {
  const get = database.prepare(`${ROWS_SQL} WHERE uv.series_id = ? AND uv.volume_number = ?`);
  const events = volumeNumbers.map((n) => get.get(seriesId, n)).filter(Boolean).map(rowToPurchase);
  return fireAndForget(events);
}

export function reportCancellation(database, seriesId, volumeNumber) {
  const s = database.prepare('SELECT name FROM series WHERE id = ?').get(seriesId);
  return fireAndForget([cancelEvent({ seriesId, seriesName: s?.name ?? `Serie ${seriesId}`, volumeNumber })]);
}
