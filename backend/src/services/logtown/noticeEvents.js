// Avisos de novedades que listadomanga manda a LogTown, que es quien los reenvía a Discord.

const TYPES = { announced: 'manga.anunciado', on_sale: 'manga.a_la_venta' };

function bodyLines(e) {
  const total = e.total_volumes || e.released_volumes;
  if (e.event_type === 'announced') {
    return [
      '📢 Nuevo tomo anunciado',
      [e.editorial_es, e.release_date && `Salida prevista: ${e.release_date}`].filter(Boolean).join(' · '),
      total && `Tienes ${e.owned_count} de ${total} tomos`,
      e.in_wishlist && '⭐ En tu wishlist',
    ];
  }
  const falta = e.missing_count === 1 ? 'Te falta 1 tomo de esta serie' : `Te faltan ${e.missing_count} tomos de esta serie`;
  return [
    '🛒 Ya a la venta',
    [e.editorial_es, e.pages && `${e.pages} páginas`].filter(Boolean).join(' · '),
    e.missing_count && falta,
    e.in_wishlist && '⭐ En tu wishlist',
  ];
}

// Recibe una fila de findPendingEvents.
export function releaseEvent(e) {
  const data = { series: e.series_name, series_id: e.series_id, volume: e.volume_number };
  if (e.editorial_es) data.editorial = e.editorial_es;
  if (e.release_date) data.release_date = e.release_date;
  if (e.event_type === 'announced' && (e.total_volumes || e.released_volumes)) {
    data.owned = e.owned_count;
    data.total = e.total_volumes || e.released_volumes;
  }
  if (e.event_type === 'on_sale' && e.missing_count) data.missing = e.missing_count;
  if (e.in_wishlist) data.wishlist = true;
  if (typeof e.price === 'number' && e.price > 0) {
    data.price = e.price;
    data.currency = 'EUR';
  }
  const event = {
    type: TYPES[e.event_type],
    title: `${e.series_name} #${e.volume_number}`,
    notify: true,
    body: bodyLines(e).filter(Boolean).join('\n'),
  };
  if (e.series_url) event.url = e.series_url;
  if (e.cover_url) event.image_url = e.cover_url;
  event.dedup_key = `${e.event_type}:${e.series_id}:${e.volume_number}`;
  event.data = data;
  return event;
}

// Recibe el embed de buildDigestEmbed: el mismo contenido, como un evento.
export function digestEvent(embed, window, count) {
  const event = {
    type: 'manga.resumen_semanal',
    title: embed.title,
    notify: true,
  };
  const body = (embed.fields ?? []).map((f) => `**${f.name}**\n${f.value}`).join('\n\n');
  if (body) event.body = body;
  if (embed.url) event.url = embed.url;
  if (embed.thumbnail?.url) event.image_url = embed.thumbnail.url;
  event.dedup_key = `resumen:${window.startIso}`;
  event.data = { start: window.startIso, end: window.endIso, count };
  return event;
}

export const logtownConfigured = () => Boolean(process.env.LOGTOWN_URL && process.env.LOGTOWN_TOKEN);
