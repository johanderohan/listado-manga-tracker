// Eventos de compra que listadomanga envía a LogTown (registro de lo que pasa).

// purchased_at llega de SQLite como 'YYYY-MM-DD HH:MM:SS' en UTC.
const toIso = (sqlite) => `${sqlite.replace(' ', 'T')}.000Z`;

export function purchaseEvent({ seriesId, seriesName, volumeNumber, price, coverUrl, seriesUrl, purchasedAt }) {
  const data = { series: seriesName, series_id: seriesId, volume: volumeNumber };
  if (typeof price === 'number' && price > 0) {
    data.price = price;
    data.currency = 'EUR';
  }
  const event = { type: 'compra.manga', title: `${seriesName} nº ${volumeNumber}` };
  if (seriesUrl) event.url = seriesUrl;
  if (coverUrl) event.image_url = coverUrl;
  event.occurred_at = toIso(purchasedAt);
  event.dedup_key = `${seriesId}:${volumeNumber}:${purchasedAt}`;
  event.data = data;
  // El registro de compras no avisa: solo las novedades llegan a Discord.
  event.notify = false;
  return event;
}

export function cancelEvent({ seriesId, seriesName, volumeNumber }) {
  return {
    type: 'compra.manga.anulada',
    title: `Anulada: ${seriesName} nº ${volumeNumber}`,
    data: { series: seriesName, series_id: seriesId, volume: volumeNumber },
    notify: false,
  };
}
