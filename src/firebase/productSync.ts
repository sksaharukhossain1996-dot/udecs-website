// Read-saving product loader for the staff portal.
// A full product list is ~1,100 documents (~14 MB). Reading it on every portal open costs ~1,100 reads.
// This keeps a PRODUCTS-ONLY copy (the same public fields any visitor can read; no orders, customers or
// private costs) in this browser, then reads only products changed since the last sync.
// Safety nets: count check on open (about 2 reads) forces a full reload when documents were added or
// deleted; a full reload every 24 hours; any error falls back to the old full listener.
import { collection, getCountFromServer, getDocs, limit, onSnapshot, query, where, Timestamp, type DocumentData, type QuerySnapshot } from 'firebase/firestore';
import { auth, db } from './config';
import { ORDER_SERVICE_ORIGIN } from '../customer-stage/orderRuntime';
import { MONEY_API_ORIGIN } from '../lib/moneyRecords';
import type { Product } from '../types';

// Cold load comes from the staff-only snapshot on the order service (one request,
// no Firestore reads). It carries the same fields the dashboard lists and edits,
// minus private costs and inline photo data; a product opened for editing is read
// fresh from Firestore, and any failure falls back to reading the collection.
async function fetchStaffSnapshot(): Promise<{ products: Product[]; generatedAt: number } | null> {
  try {
    const user = auth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken();
    // The orders worker has no snapshot route; the read-only money worker serves this
    // from a KV cache, so a dashboard open costs no Firestore reads while it is warm.
    const res = await fetch(MONEY_API_ORIGIN + '/api/internal/products-snapshot', {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    const list = data?.products;
    if (!Array.isArray(list) || !list.length) return null;
    const gen = Date.parse(String(data?.generatedAt || ''));
    return { products: list as Product[], generatedAt: Number.isFinite(gen) ? gen : Date.now() };
  } catch {
    return null;
  }
}

const DB_NAME = 'udecs-products-copy', STORE = 'kv', KEY = 'products-v1';
const FULL_REFRESH_MS = 24 * 3600 * 1000;
const FULL_FALLBACK_LIMIT = 300; // worst case reads on the guard path
const OVERLAP_MS = 60 * 60 * 1000; // re-read the last hour of changes to absorb clock differences
const RESYNC_AFTER_HIDDEN_MS = 5 * 60 * 1000;

type Copy = { fullAt: number; syncedAt: number; items: Record<string, unknown> };

const enc = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => x instanceof Timestamp ? { __ts: [x.seconds, x.nanoseconds] } : x));
const dec = (v: any): any => {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === 'object') {
    if (Array.isArray(v.__ts) && v.__ts.length === 2) return new Timestamp(v.__ts[0], v.__ts[1]);
    const o: any = {}; for (const k of Object.keys(v)) o[k] = dec(v[k]); return o;
  }
  return v;
};

function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function loadCopy(): Promise<Copy | null> {
  try {
    const d = await idb();
    return await new Promise(res => { const g = d.transaction(STORE).objectStore(STORE).get(KEY); g.onsuccess = () => res(g.result ? { ...g.result, items: dec(g.result.items) } : null); g.onerror = () => res(null); });
  } catch { return null; }
}
async function saveCopy(c: Copy): Promise<void> {
  try {
    const d = await idb();
    await new Promise<void>(res => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put({ ...c, items: enc(c.items) }, KEY); t.oncomplete = () => res(); t.onerror = () => res(); });
  } catch { /* the copy is only a speed-up */ }
}

export function clearProductsCopy(): void { void idb().then(d => d.transaction(STORE, 'readwrite').objectStore(STORE).delete(KEY)).catch(() => {}); }

export function subscribeToProductsDelta(onUpdate: (p: Product[]) => void, onError: (e: any) => void, fallback: () => () => void): () => void {
  let stopped = false, unsubs: Array<() => void> = [], fellBack = false, stopFallback: (() => void) | null = null;
  let items = new Map<string, any>(), fullAt = 0, syncedAt = 0, saveTimer: any = null, hiddenAt = 0;
  let emitted = false;
  const emit = () => { emitted = true; clearTimeout(watchdog); onUpdate(Array.from(items.values()) as Product[]); };
  const persist = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => void saveCopy({ fullAt, syncedAt, items: Object.fromEntries(items) }), 1500); };
  const stopListeners = () => { unsubs.forEach(u => u()); unsubs = []; };
  const toFallback = (e: unknown) => { if (stopped || fellBack) return; fellBack = true; console.warn('Product delta sync failed; using full listener.', e); stopListeners(); stopFallback = fallback(); };

  async function full() {
    const start = Date.now();
    const snapshot = await fetchStaffSnapshot();
    if (snapshot) {
      items = new Map(snapshot.products.map(p => [p.id, p as any]));
      fullAt = start;
      // The snapshot was built at generatedAt, so anything changed after it is
      // picked up by the delta listener instead of a second full read.
      syncedAt = snapshot.generatedAt;
      persist();
      return;
    }
    // Guard: this path costs one Firestore read per product. It must never read the whole
    // catalogue again - log it loudly and read only the first page, then let the delta
    // listener pick up the rest instead of burning the daily read quota.
    console.warn('UDECS product snapshot unavailable - reading a limited first page instead of the full catalogue.');
    const snap = await getDocs(query(collection(db, 'products'), limit(FULL_FALLBACK_LIMIT)));
    items = new Map(); snap.forEach(d => items.set(d.id, { id: d.id, ...(d.data() as DocumentData) }));
    fullAt = start; syncedAt = start; persist();
  }
  function applyDocs(s: QuerySnapshot<DocumentData>) { s.docChanges().forEach(ch => { if (ch.type === 'removed') return; items.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); }); }
  function listen(since: number): Promise<void> {
    stopListeners();
    const iso = new Date(since - OVERLAP_MS).toISOString(), ts = Timestamp.fromMillis(since - OVERLAP_MS);
    const qs = [query(collection(db, 'products'), where('updatedAt', '>', iso)), query(collection(db, 'products'), where('updatedAt', '>', ts))];
    let ready = 0;
    return new Promise<void>((resolve, reject) => {
      qs.forEach(q => unsubs.push(onSnapshot(q, s => {
        if (stopped || fellBack) return;
        applyDocs(s);
        if (ready < 2) { ready++; if (ready === 2) resolve(); } else { syncedAt = Date.now(); persist(); emit(); }
      }, reject)));
    });
  }
  async function countMatches(): Promise<boolean> {
    const n = (await getCountFromServer(collection(db, 'products'))).data().count;
    return n === items.size;
  }
  async function resync() {
    if (stopped || fellBack) return;
    try {
      if (!(await countMatches())) await full();
      await listen(syncedAt); // initial snapshots deliver anything changed since the last sync
      syncedAt = Date.now(); persist(); emit();
    } catch (e) { toFallback(e); }
  }
  const onVisibility = () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > RESYNC_AFTER_HIDDEN_MS) { hiddenAt = 0; void resync(); }
  };
  const onManual = () => { void resync(); };

  const watchdog = setTimeout(() => { if (!emitted) toFallback(new Error('Product sync took over 30 seconds')); }, 30000);
  (async () => {
    try {
      const copy = await loadCopy();
      if (copy && Date.now() - copy.fullAt < FULL_REFRESH_MS && copy.items && Object.keys(copy.items).length) {
        items = new Map(Object.entries(copy.items)); fullAt = copy.fullAt; syncedAt = copy.syncedAt;
        if (!(await countMatches())) await full();
      } else { await full(); }
      if (stopped) return;
      await listen(syncedAt);
      if (stopped) return;
      syncedAt = Date.now(); persist(); emit();
      document.addEventListener('visibilitychange', onVisibility);
      window.addEventListener('udecs-products-resync', onManual);
    } catch (e) { onError(e); toFallback(e); }
  })();

  return () => {
    stopped = true; clearTimeout(watchdog); stopListeners(); clearTimeout(saveTimer); stopFallback?.();
    document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('udecs-products-resync', onManual);
  };
}
