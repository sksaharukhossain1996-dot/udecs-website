import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from '../firebase/config';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';

/*
 Export desk data layer.
 Boss wants the same data on laptop, phone and site. The module therefore keeps
 every list in the existing Firebase project (collection "exportDesk", one
 document per list) so a change on one device reaches the others in real time.
 When the collection rule is not deployed yet, or the device is offline, the
 list falls back to the device cache and says so honestly in the header chip.
*/

export type ExportListKey =
  | 'buyers'
  | 'productMaster'
  | 'proformas'
  | 'invoices'
  | 'packingLists'
  | 'shippingBills'
  | 'licences'
  | 'documents'
  | 'realisations';

export const EXPORT_LIST_KEYS: ExportListKey[] = [
  'buyers',
  'productMaster',
  'proformas',
  'invoices',
  'packingLists',
  'shippingBills',
  'licences',
  'documents',
  'realisations',
];

export type SyncState = 'connecting' | 'synced' | 'local';

const LOCAL_PREFIX = 'udecs-export-desk:';
const CHANNEL = 'udecs-export-desk';

const localGet = <T,>(key: ExportListKey, fallback: T): T => {
  try {
    const raw = localStorage.getItem(LOCAL_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

const localSet = (key: ExportListKey, rows: unknown) => {
  try {
    localStorage.setItem(LOCAL_PREFIX + key, JSON.stringify(rows));
  } catch {
    /* storage full or blocked - Firestore copy still holds the record */
  }
};

const channel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;

export const newId = (prefix: string) =>
  prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6).toUpperCase();

export function useExportList<T extends { id: string }>(key: ExportListKey) {
  const [rows, setRows] = useState<T[]>(() => localGet<T[]>(key, []));
  const [state, setState] = useState<SyncState>('connecting');
  const remote = useRef(false);
  const skipEcho = useRef(false);
  // Latest rows, always in sync with the render. The old code closed over the
  // `rows` of the render that created the callback, so a loop of saves (CSV
  // import) kept writing the same starting list and only the last row survived.
  const rowsRef = useRef<T[]>(rows);
  rowsRef.current = rows;
  // True when the last server write failed. While true, incoming snapshots must
  // not overwrite what this device already saved.
  const localOnly = useRef(false);

  useEffect(() => {
    let stop = () => {};
    try {
      stop = onSnapshot(
        doc(db, EXPORT_COLLECTION, EXPORT_PREFIX + key),
        (snap) => {
          const data = snap.data() as { rows?: T[] } | undefined;
          if (!snap.exists()) {
            setState('synced');
            return;
          }
          const serverRows = Array.isArray(data?.rows) ? (data!.rows as T[]) : [];
          remote.current = true;
          skipEcho.current = true;
          let next = serverRows;
          if (localOnly.current) {
            const seen = new Set(serverRows.map((r) => r.id));
            const unsaved = rowsRef.current.filter((r) => !seen.has(r.id));
            if (unsaved.length) next = [...unsaved, ...serverRows];
          }
          setRows(next);
          localSet(key, next);
          setState(localOnly.current ? 'local' : 'synced');
        },
        () => setState('local'),
      );
    } catch {
      setState('local');
    }
    const onLocal = (event: MessageEvent) => {
      const detail = event.data as { key?: string; rows?: T[] } | null;
      if (detail && detail.key === key && Array.isArray(detail.rows)) setRows(detail.rows);
    };
    if (channel) channel.addEventListener('message', onLocal);
    const timer = setTimeout(() => setState((s) => (s === 'connecting' ? 'local' : s)), 6000);
    return () => {
      stop();
      clearTimeout(timer);
      if (channel) channel.removeEventListener('message', onLocal);
    };
  }, [key]);

  const save = useCallback(
    async (next: T[]) => {
      rowsRef.current = next;
      setRows(next);
      localSet(key, next);
      channel?.postMessage({ key, rows: next });
      if (skipEcho.current) skipEcho.current = false;
      try {
        await setDoc(doc(db, EXPORT_COLLECTION, EXPORT_PREFIX + key), { rows: next, updatedAt: new Date().toISOString() });
        localOnly.current = false;
        setState('synced');
        return true;
      } catch {
        localOnly.current = true;
        setState('local');
        return false;
      }
    },
    [key],
  );

  const upsert = useCallback(
    async (row: T) => {
      const cur = rowsRef.current;
      const exists = cur.some((r) => r.id === row.id);
      return save(exists ? cur.map((r) => (r.id === row.id ? row : r)) : [row, ...cur]);
    },
    [save],
  );

  // One write for a whole import: new rows first, existing rows kept, no
  // duplicate ids. Returns true when the server accepted the write.
  const upsertMany = useCallback(
    async (list: T[]) => {
      const cur = rowsRef.current;
      const incoming = new Map(list.map((r) => [r.id, r]));
      const merged = [...list, ...cur.filter((r) => !incoming.has(r.id))];
      return save(merged);
    },
    [save],
  );

  const remove = useCallback(async (id: string) => {
    return save(rowsRef.current.filter((r) => r.id !== id));
  }, [save]);

  return { rows, save, upsert, upsertMany, remove, state };
}

export const syncLabel = (state: SyncState) =>
  state === 'synced'
    ? 'Synced - laptop, phone and site'
    : state === 'connecting'
      ? 'Connecting to Firebase...'
      : 'Saved on this device - cloud save unavailable right now';

export const money = (n: number, code = 'USD') => {
  const cur = code === 'INR' ? 'INR' : code;
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur, maximumFractionDigits: 2 }).format(Number(n || 0));
  } catch {
    return cur + ' ' + Number(n || 0).toFixed(2);
  }
};

export const inr = (n: number) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const today = () => {
  const d = new Date();
  const p = (v: number) => String(v).padStart(2, '0');
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
};

export const isoToday = () => new Date().toISOString().slice(0, 10);

export const ddmmyyyy = (iso: string) => {
  if (!iso) return '';
  const parts = String(iso).slice(0, 10).split('-');
  return parts.length === 3 ? parts[2] + '/' + parts[1] + '/' + parts[0] : iso;
};

export const daysBetween = (iso: string) => {
  if (!iso) return 0;
  const then = new Date(String(iso).slice(0, 10) + 'T00:00:00').getTime();
  if (Number.isNaN(then)) return 0;
  return Math.max(0, Math.round((Date.now() - then) / 86400000));
};

export const nextNumber = (prefix: string, existing: string[]) => {
  const year = new Date().getFullYear();
  const fy = new Date().getMonth() + 1 >= 4 ? year : year - 1;
  const label = String(fy).slice(2) + String(fy + 1).slice(2);
  let max = 0;
  existing.forEach((n) => {
    const m = String(n).match(/(\d+)\s*$/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return prefix + '/' + label + '/' + String(max + 1).padStart(3, '0');
};
