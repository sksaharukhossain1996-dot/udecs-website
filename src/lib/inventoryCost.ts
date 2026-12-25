// Inventory cost summary: the money-api worker reads every product and its
// private supplier source rate, then returns the totals. Cost prices come from
// the Wukusy sync; a product with no recorded cost price is counted separately
// and never treated as zero, so the totals stay honest.
import { auth } from '../firebase/config';
import { MONEY_API_ORIGIN } from './moneyRecords';

export interface InventoryCostSummary {
  ok: boolean;
  generatedAt: string;
  totals: {
    inventoryCost: number;
    sellingValueCostKnown: number;
    sellingValueAll: number;
    potentialProfit: number;
  };
  counts: {
    products: number;
    inStock: number;
    zeroStock: number;
    notStockManaged: number;
    costKnown: number;
    costUnknown: number;
    unitsInStock: number;
    unitsCostUnknown: number;
    costRateRecords: number;
  };
  basis: { cost: string; selling: string };
}

export async function fetchInventoryCost(refresh = false): Promise<InventoryCostSummary> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in again to read inventory cost.');
  const r = await fetch(
    MONEY_API_ORIGIN + '/api/owner/inventory-cost-summary' + (refresh ? '?refresh=1' : ''),
    { headers: { Authorization: 'Bearer ' + token } }
  );
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d || d.ok !== true) throw new Error((d && d.error) || 'Inventory cost could not be read.');
  return d as InventoryCostSummary;
}

export function inr(n: number): string {
  const v = Number(n) || 0;
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
