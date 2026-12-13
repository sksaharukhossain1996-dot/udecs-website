import { useCallback, useEffect, useRef, useState } from 'react';
import { readProductsByIds, type SearchEntry } from '../../firebase/catalogIndex';
import type { Product } from '../../types';

const BATCH = 24;

/**
 * Loads catalog entries page by page so a long grid never asks Firestore for
 * every product at once. The search index already carries the id, name, sku and
 * category; the product document adds photo, price and stock when it is needed.
 */
export function usePagedCatalog(entries: SearchEntry[], pageSize = BATCH) {
  const [count, setCount] = useState(pageSize);
  const [loaded, setLoaded] = useState<Record<string, Product>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const key = entries.map((e) => e.id).join('|');
  const loadedRef = useRef(loaded);
  loadedRef.current = loaded;

  useEffect(() => {
    setCount(pageSize);
  }, [key, pageSize]);

  useEffect(() => {
    const ids = entries.slice(0, count).map((e) => e.id);
    const missing = ids.filter((id) => !loadedRef.current[id]);
    if (!missing.length) return;
    let active = true;
    setBusy(true);
    setError('');
    (async () => {
      const got: Product[] = [];
      for (let i = 0; i < missing.length; i += BATCH) {
        got.push(...(await readProductsByIds(missing.slice(i, i + BATCH))));
      }
      if (!active) return;
      setLoaded((prev) => {
        const next = { ...prev };
        got.forEach((p) => {
          next[p.id] = p;
        });
        return next;
      });
    })()
      .catch(() => {
        if (active) setError('Products could not be loaded. Please check your connection and try again.');
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [key, count]);

  const total = entries.length;
  const items = entries
    .slice(0, count)
    .map((e) => loaded[e.id])
    .filter(Boolean) as Product[];
  const hasMore = count < total;
  const loadMore = useCallback(() => setCount((c) => Math.min(c + pageSize, total)), [pageSize, total]);

  return { items, total, hasMore, busy, error, loadMore };
}
