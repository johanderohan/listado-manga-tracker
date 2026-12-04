// Carga en LogTown, una sola vez, las compras que ya había en listadomanga.
// Se puede repetir: LogTown descarta las que ya tiene (misma dedup_key).
//   npm run logtown:backfill -- --dry-run   → solo cuenta y enseña las tres primeras
//   npm run logtown:backfill                → envía (sin avisos a Discord: notify:false)
import { pathToFileURL } from 'url';
import { allPurchaseRows, rowToPurchase } from '../services/logtown/index.js';
import { sendEventsCounted } from '../services/logtown/client.js';

export async function backfill({ database, url, token, dryRun = false, log = console.log }) {
  const events = allPurchaseRows(database).map((r) => ({ ...rowToPurchase(r), notify: false }));
  if (dryRun) {
    log(`leídos ${events.length} (simulación: no se envía nada)`);
    for (const e of events.slice(0, 3)) log(JSON.stringify(e));
    return { read: events.length, dryRun: true };
  }
  if (!url || !token) throw new Error('Faltan LOGTOWN_URL o LOGTOWN_TOKEN');
  const counts = await sendEventsCounted(events, { url, token });
  log(`leídos ${events.length} · creados ${counts.created} · duplicados ${counts.duplicate}`);
  return { read: events.length, created: counts.created, duplicate: counts.duplicate };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { default: db } = await import('../models/database.js');
  backfill({
    database: db,
    url: process.env.LOGTOWN_URL,
    token: process.env.LOGTOWN_TOKEN,
    dryRun: process.argv.includes('--dry-run'),
  }).catch((err) => {
    console.error('[logtown]', err.message);
    process.exit(1);
  });
}
