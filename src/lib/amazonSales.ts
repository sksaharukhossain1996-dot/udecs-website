// Amazon sales records for the Management dashboard.
// Every number here comes from what Amazon actually sent (the "Sold, ship now"
// mail or the order report CSV). Nothing is estimated: when a field is missing
// in the source, it stays empty and the row is flagged instead of being filled.

export interface AmazonOrder {
  id?: string;
  orderId: string;
  purchaseDate: string;      // YYYY-MM-DD
  sku: string;
  productName: string;
  quantity: number;
  price: number;             // Amazon "Price: INR" (before tax)
  tax: number;               // Amazon "Tax: INR"
  fees: number;              // Amazon fees, positive number
  earning: number;           // Your earnings
  shipBy: string;            // YYYY-MM-DD or empty
  service: string;           // Expedited Shipping / Standard Shipping
  status: string;
  // Wukusy supplier order linked to this sale (cost, status and AWB come from Wukusy).
  wukusyOrderId?: string;
  wukusyCost?: number;
  wukusyStatus?: string;
  awb?: string;
  source: 'mail' | 'csv' | 'manual';
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const amazonGross = (o: Pick<AmazonOrder, 'price' | 'tax'>) =>
  Math.round(((Number(o.price) || 0) + (Number(o.tax) || 0)) * 100) / 100;

/** Profit on a sale: Amazon earning minus the Wukusy cost. Null when either side is unknown. */
export function amazonProfit(o: AmazonOrder): number | null {
  const earning = Number(o.earning);
  const cost = Number(o.wukusyCost);
  if (!Number.isFinite(earning) || !Number.isFinite(cost) || cost <= 0) return null;
  return Math.round((earning - cost) * 100) / 100;
}

const num = (v: string | undefined) => {
  const n = Number(String(v || '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};

/** dd/mm/yyyy or yyyy-mm-dd to yyyy-mm-dd, empty when unreadable. */
export function toIsoDate(v: string | undefined): string {
  const raw = String(v || '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(raw);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

export interface ParsedMail {
  order?: AmazonOrder;
  error?: string;
  subject?: string;
}

/**
 * Reads one Amazon "Sold, ship now" mail. Handles both the Expedited and the
 * Standard wording, because the only difference is the service name.
 */
export function parseAmazonMail(raw: string): ParsedMail {
  const text = String(raw || '').replace(/\r/g, '');
  const subjectLine = /^SUBJECT:\s*(.+)$/im.exec(text)?.[1]?.trim() || '';
  const body = text.replace(/^SUBJECT:.*$/im, '').replace(/^FROM:.*$/im, '').replace(/^DATE:.*$/im, '');

  const orderId = /Order ID:\s*([0-9]{3}-[0-9]{7}-[0-9]{7})/i.exec(body)?.[1] || '';
  if (!orderId) return { error: 'No Amazon order ID found in this text.', subject: subjectLine };

  const purchaseDate = toIsoDate(/Order date:\s*([0-9/\-]+)/i.exec(body)?.[1]);
  const shipBy = toIsoDate(/Ship by:\s*([0-9/\-]+)/i.exec(body)?.[1]);
  const service = (
    /Please ship this order using:\s*([^\n]+)/i.exec(body)?.[1]
    || /\[([^\]]+Shipping[^\]]*)\]/i.exec(subjectLine)?.[1]
    || (/Standard Shipping/i.test(body) ? 'Standard Shipping' : '')
  )?.trim() || '';
  const sku = /SKU:\s*([A-Za-z0-9_.\-]+)/i.exec(body)?.[1] || '';
  const quantity = Math.max(1, Math.trunc(num(/Quantity:\s*([0-9]+)/i.exec(body)?.[1])));
  const price = num(/Price:\s*INR\s*([0-9.,]+)/i.exec(body)?.[1]);
  const tax = num(/Tax:\s*INR\s*([0-9.,]+)/i.exec(body)?.[1]);
  const fees = num(/Amazon fees:\s*-?\s*INR\s*([0-9.,]+)/i.exec(body)?.[1]);
  const earning = num(/Your earnings:\s*INR\s*([0-9.,]+)/i.exec(body)?.[1]);
  const item = (/Item:\s*([^\n]+)/i.exec(body)?.[1] || '').replace(/\s+/g, ' ').trim();
  const fromSubject = subjectLine.replace(/^Sold, ship now:\s*/i, '').replace(/^\[[^\]]+\]\s*/, '').replace(/^[A-Za-z0-9_.\-]+\s+/, '').trim();

  if (!purchaseDate) return { error: `Order ${orderId}: order date missing.`, subject: subjectLine };
  if (!sku) return { error: `Order ${orderId}: SKU missing.`, subject: subjectLine };
  if (price <= 0) return { error: `Order ${orderId}: price missing.`, subject: subjectLine };

  return {
    subject: subjectLine,
    order: {
      orderId,
      purchaseDate,
      sku,
      productName: (item || fromSubject).slice(0, 240),
      quantity,
      price,
      tax,
      fees,
      earning,
      shipBy,
      service,
      status: 'pending',
      source: 'mail',
    },
  };
}

/** Splits a pasted mailbox dump into separate mails (by order ID). */
export function parseAmazonMailBatch(raw: string): ParsedMail[] {
  const text = String(raw || '');
  const chunks = text.split(/(?=SUBJECT:\s*Sold, ship now)/i).map((c) => c.trim()).filter(Boolean);
  const parts = chunks.length > 1 ? chunks : text.split(/(?=Order ID:)/i).map((c) => c.trim()).filter((c) => /Order ID:/i.test(c));
  const list = (parts.length ? parts : [text]).map((p) => parseAmazonMail(p));
  return list.filter((p) => p.order || p.error);
}

const CSV_ALIASES: Record<keyof AmazonOrder | 'gross', string[]> = {
  orderId: ['order id', 'order-id', 'amazon-order-id', 'amazon order id'],
  purchaseDate: ['order date', 'purchase-date', 'purchase date', 'order-date', 'date'],
  sku: ['sku', 'seller-sku', 'merchant-sku'],
  productName: ['product name', 'item name', 'title', 'product-name'],
  quantity: ['quantity', 'quantity-purchased', 'qty'],
  price: ['price', 'item-price', 'item price', 'price (inr)'],
  tax: ['tax', 'item-tax', 'tax (inr)'],
  fees: ['fees', 'amazon fees', 'amazon-fees', 'total fees'],
  earning: ['earning', 'earnings', 'your earnings', 'net'],
  shipBy: ['ship by', 'ship-by', 'ship-by-date', 'dispatch date'],
  service: ['service', 'shipping service', 'ship service level', 'fulfilment'],
  status: ['status', 'order status', 'order-status'],
  notes: ['notes', 'note', 'comment'],
  gross: ['gross', 'total', 'order total', 'item total'],
} as any;

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = !quoted;
    } else if (ch === ',' && !quoted) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

/** Tolerant Amazon order-report CSV reader: finds columns by name, not position. */
export function parseAmazonCsv(csv: string): { orders: AmazonOrder[]; skipped: { line: number; reason: string }[] } {
  const lines = String(csv || '').replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const orders: AmazonOrder[] = [];
  const skipped: { line: number; reason: string }[] = [];
  if (lines.length < 2) return { orders, skipped: [{ line: 1, reason: 'The file has no data rows.' }] };

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const col = (key: keyof typeof CSV_ALIASES) => {
    const names = CSV_ALIASES[key] as string[];
    const idx = header.findIndex((h) => names.includes(h));
    return idx;
  };
  const idx = {
    orderId: col('orderId'), purchaseDate: col('purchaseDate'), sku: col('sku'), productName: col('productName'),
    quantity: col('quantity'), price: col('price'), tax: col('tax'), fees: col('fees'), earning: col('earning'),
    shipBy: col('shipBy'), service: col('service'), status: col('status'), gross: col('gross'),
  };
  if (idx.orderId < 0) return { orders, skipped: [{ line: 1, reason: 'No order ID column found. Expected a header like "order-id" or "Order ID".' }] };

  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    const get = (k: number) => (k >= 0 ? cells[k] || '' : '');
    const orderId = get(idx.orderId);
    if (!/^[0-9]{3}-[0-9]{7}-[0-9]{7}$/.test(orderId)) { skipped.push({ line: i + 1, reason: 'Not an Amazon order ID' }); continue; }
    const purchaseDate = toIsoDate(get(idx.purchaseDate));
    const sku = get(idx.sku);
    let price = num(get(idx.price));
    let tax = num(get(idx.tax));
    if (!price && idx.gross >= 0) {
      const gross = num(get(idx.gross));
      if (gross > 0) price = gross; // gross with no split: kept as price, tax stays 0
    }
    if (!purchaseDate || !sku || price <= 0) { skipped.push({ line: i + 1, reason: `Order ${orderId}: missing date, SKU or price` }); continue; }
    orders.push({
      orderId,
      purchaseDate,
      sku,
      productName: get(idx.productName).slice(0, 240),
      quantity: Math.max(1, Math.trunc(num(get(idx.quantity)) || 1)),
      price,
      tax,
      fees: num(get(idx.fees)),
      earning: num(get(idx.earning)),
      shipBy: toIsoDate(get(idx.shipBy)),
      service: get(idx.service),
      status: get(idx.status) || 'pending',
      source: 'csv',
    });
  }
  return { orders, skipped };
}

export interface TurnoverMonth {
  month: string;
  store: number;
  amazon: number;
  amazonEarning: number;
  storeOrders: number;
  amazonOrders: number;
  total: number;
}

/** Month-by-month turnover from the two sources, newest first. */
export function turnoverFrom(storeOrders: { totalAmount?: number; createdAt?: string; paymentStatus?: string; orderStatus?: string; isTest?: boolean }[], amazon: AmazonOrder[]): { months: TurnoverMonth[]; total: Omit<TurnoverMonth, 'month' | 'total'> & { total: number } } {
  const map = new Map<string, TurnoverMonth>();
  const row = (month: string) => {
    if (!map.has(month)) map.set(month, { month, store: 0, amazon: 0, amazonEarning: 0, storeOrders: 0, amazonOrders: 0, total: 0 });
    return map.get(month)!;
  };
  for (const o of storeOrders) {
    if (String(o.paymentStatus || '').toLowerCase() !== 'paid') continue;
    if (String(o.orderStatus || '').toLowerCase() === 'cancelled' || o.isTest === true) continue;
    const month = String(o.createdAt || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const r = row(month);
    r.store = Math.round((r.store + (Number(o.totalAmount) || 0)) * 100) / 100;
    r.storeOrders += 1;
  }
  for (const a of amazon) {
    if (String(a.status || '').toLowerCase() === 'cancelled') continue;
    const month = String(a.purchaseDate || '').slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const r = row(month);
    r.amazon = Math.round((r.amazon + amazonGross(a)) * 100) / 100;
    r.amazonEarning = Math.round((r.amazonEarning + (Number(a.earning) || 0)) * 100) / 100;
    r.amazonOrders += 1;
  }
  const months = [...map.values()].map((m) => ({ ...m, total: Math.round((m.store + m.amazon) * 100) / 100 })).sort((a, b) => (a.month < b.month ? 1 : -1));
  const total = months.reduce((acc, m) => ({
    store: Math.round((acc.store + m.store) * 100) / 100,
    amazon: Math.round((acc.amazon + m.amazon) * 100) / 100,
    amazonEarning: Math.round((acc.amazonEarning + m.amazonEarning) * 100) / 100,
    storeOrders: acc.storeOrders + m.storeOrders,
    amazonOrders: acc.amazonOrders + m.amazonOrders,
    total: Math.round((acc.total + m.total) * 100) / 100,
  }), { store: 0, amazon: 0, amazonEarning: 0, storeOrders: 0, amazonOrders: 0, total: 0 });
  return { months, total };
}
