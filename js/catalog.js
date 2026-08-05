/* ============================================================
   MOONSHOT — Catalog store (work types + suppliers)
   A single shared subscription to settings/catalog. Every page/module
   imports `getLive()` for the current catalog and `onCatalog(cb)` to
   re-render when it changes. Seeds Firestore with the defaults the very
   first time (when the document doesn't exist yet).
   ============================================================ */
import { DEFAULT_CATALOG, normalizeCatalog } from './constants.js';
import { listenCatalog, saveCatalog } from './db.js';

let live = normalizeCatalog(DEFAULT_CATALOG);
let seeded = false;
const subs = new Set();

function normalize(c) {
  if (!c || !Array.isArray(c.workTypes) || !c.workTypes.length) return normalizeCatalog(DEFAULT_CATALOG);
  return normalizeCatalog(c);
}

listenCatalog(c => {
  if (c) { live = normalize(c); }
  else {
    // first run — seed defaults once
    live = normalizeCatalog(DEFAULT_CATALOG);
    if (!seeded) { seeded = true; saveCatalog(normalizeCatalog(DEFAULT_CATALOG)).catch(e => console.error('seed catalog', e)); }
  }
  subs.forEach(fn => { try { fn(live); } catch (e) { console.error(e); } });
});

export function getLive() { return live; }
export function onCatalog(fn) { subs.add(fn); fn(live); return () => subs.delete(fn); }
export { saveCatalog };
