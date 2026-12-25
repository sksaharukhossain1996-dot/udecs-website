import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '../../firebase/config';
import { useStore } from '../../context/StoreContext';
import { ORDER_SERVICE_ORIGIN } from '../../customer-stage/orderRuntime';
import { csvText } from '../../lib/csvExport';
import {
  amazonGross, amazonProfit, parseAmazonCsv, parseAmazonMailBatch, toIsoDate, turnoverFrom,
  type AmazonOrder,
} from '../../lib/amazonSales';

// Amazon sales for the owner: every row is what Amazon actually reported.
// Nothing is estimated; a missing field stays empty and the row says so.
const MONEY_API = 'https://udecs-money-api.sksaharukhossain1996.workers.dev';
const OWNERS = ['sksaharukhossain1996@gmail.com', 'ecommerceunickdigital@gmail.com'];
const inr = (n: number) => '₹' + (Number.isFinite(n) ? n : 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const emptyDraft = (): AmazonOrder => ({
  orderId: '', purchaseDate: new Date().toISOString().slice(0, 10), sku: '', productName: '',
  quantity: 1, price: 0, tax: 0, fees: 0, earning: 0, shipBy: '', service: '', status: 'pending', source: 'manual',
  wukusyOrderId: '', wukusyCost: 0, wukusyStatus: '', awb: '',
});

export const AdminAmazonSales: React.FC = () => {
  const { orders, company } = useStore();
  const [rows, setRows] = useState<AmazonOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadedAt, setLoadedAt] = useState('');
  const [month, setMonth] = useState('all');
  const [draft, setDraft] = useState<AmazonOrder | null>(null);
  const [mailText, setMailText] = useState('');
  const [preview, setPreview] = useState<{ orders: AmazonOrder[]; problems: string[] } | null>(null);
  const [csvProblems, setCsvProblems] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const token = async () => {
    const user = auth.currentUser;
    const email = String(user?.email || '').toLowerCase();
    if (!user || !OWNERS.includes(email)) throw new Error('An authorized owner account is required.');
    return user.getIdToken();
  };

  const load = useCallback(async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const idToken = await token();
      const res = await fetch(`${MONEY_API}/api/owner/amazon-orders-list`, { headers: { Authorization: `Bearer ${idToken}` }, cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Amazon sales could not be loaded.');
      setRows(Array.isArray(data.orders) ? data.orders : []);
      setLoadedAt(new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Amazon sales could not be loaded.');
      setRows([]);
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const save = async (order: AmazonOrder) => {
    const idToken = await token();
    const res = await fetch(`${MONEY_API}/api/owner/amazon-order-save`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...order, docId: order.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'This order could not be saved.');
    return data.order as AmazonOrder;
  };

  const saveMany = async (list: AmazonOrder[]) => {
    let saved = 0; const failed: string[] = [];
    for (const order of list) {
      try { await save(order); saved += 1; } catch (e) { failed.push(`${order.orderId}: ${e instanceof Error ? e.message : 'failed'}`); }
    }
    await load();
    setNotice(`${saved} order${saved === 1 ? '' : 's'} saved.${failed.length ? ` ${failed.length} failed: ${failed.slice(0, 3).join('; ')}` : ''}`);
    return { saved, failed };
  };

  const remove = async (order: AmazonOrder) => {
    if (!order.id) return;
    if (!window.confirm(`Delete Amazon order ${order.orderId} (${order.sku})? This only removes it from this dashboard.`)) return;
    const idToken = await token();
    const res = await fetch(`${MONEY_API}/api/owner/amazon-order-delete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ docId: order.id }),
    });
    if (!res.ok) { setError('This order could not be deleted.'); return; }
    await load();
    setNotice(`Order ${order.orderId} removed.`);
  };

  const months = useMemo(() => [...new Set(rows.map((r) => String(r.purchaseDate || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))].sort().reverse(), [rows]);
  const view = useMemo(() => (month === 'all' ? rows : rows.filter((r) => String(r.purchaseDate || '').startsWith(month))), [rows, month]);
  const summary = useMemo(() => view.reduce((acc, r) => ({
    gross: acc.gross + amazonGross(r), earning: acc.earning + (Number(r.earning) || 0), fees: acc.fees + (Number(r.fees) || 0), units: acc.units + (Number(r.quantity) || 0),
    // Profit is only counted where both sides are known: an Amazon earning and a Wukusy
    // cost. A row with one side missing would otherwise add a fake gain or a fake loss.
    profit: acc.profit + (Number(r.earning) > 0 && amazonProfit(r) !== null ? amazonProfit(r)! : 0),
    linked: acc.linked + (Number(r.earning) > 0 && amazonProfit(r) !== null ? 1 : 0),
  }), { gross: 0, earning: 0, fees: 0, units: 0, profit: 0, linked: 0 }), [view]);
  const turnover = useMemo(() => turnoverFrom(orders as any[], rows), [orders, rows]);

  const download = (name: string, mime: string, body: BlobPart) => {
    const url = URL.createObjectURL(new Blob([body], { type: mime }));
    const a = document.createElement('a'); a.href = url; a.download = name; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Statements go to a bank or a lender, so they carry Amazon sales only: a Wukusy
  // supplier order with no Amazon order would print an empty order ID.
  const statementRows = view.filter((r) => !!r.orderId);

  const exportCsv = () => {
    const head = ['Amazon order ID', 'Order date', 'Product', 'SKU', 'Qty', 'Price', 'Tax', 'Gross', 'Amazon fees', 'Earning', 'Wukusy order', 'Wukusy cost', 'Profit', 'AWB', 'Ship by', 'Service', 'Status', 'Source'];
    const body = statementRows.map((r) => [r.orderId, r.purchaseDate, r.productName, r.sku, r.quantity, r.price, r.tax, amazonGross(r), r.fees, r.earning, r.wukusyOrderId || 'no Wukusy order', r.wukusyCost || '', amazonProfit(r) ?? '', r.awb || '', r.shipBy, r.service, r.status, r.source]);
    download(`UDECS-amazon-sales-${month === 'all' ? 'all' : month}.csv`, 'text/csv;charset=utf-8', csvText([head, ...body]));
  };

  const exportXlsx = async () => {
    const XLSX = await import('exceljs');
    const wb = new XLSX.Workbook();
    const ws = wb.addWorksheet('Amazon sales');
    ws.addRow([`${company.legalName} · GSTIN ${company.gstin}`]);
    ws.addRow([`Amazon sales ${month === 'all' ? '(all months)' : month} · exported ${new Date().toLocaleString('en-IN')}`]);
    ws.addRow([]);
    ws.addRow(['Amazon order ID', 'Order date', 'Product', 'SKU', 'Qty', 'Price', 'Tax', 'Gross', 'Amazon fees', 'Earning', 'Wukusy order', 'Wukusy cost', 'Profit', 'AWB', 'Ship by', 'Service', 'Status']);
    for (const r of statementRows) ws.addRow([r.orderId, r.purchaseDate, r.productName, r.sku, r.quantity, r.price, r.tax, amazonGross(r), r.fees, r.earning, r.wukusyOrderId || 'no Wukusy order', r.wukusyCost || '', amazonProfit(r) ?? '', r.awb || '', r.shipBy, r.service, r.status]);
    ws.addRow([]);
    ws.addRow(['Turnover', 'udecs.store', 'Amazon', 'Total']);
    for (const m of turnover.months) ws.addRow([m.month, m.store, m.amazon, m.total]);
    ws.addRow(['Total', turnover.total.store, turnover.total.amazon, turnover.total.total]);
    const buf = await wb.xlsx.writeBuffer();
    download(`UDECS-amazon-sales-${month === 'all' ? 'all' : month}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buf);
  };

  const exportPdf = async () => {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
    const left = 14;
    let y = 16;
    // Company logo on the letterhead, like the other UDECS documents. A missing file
    // only costs the logo, never the statement.
    try {
      const res = await fetch('/UDECS_Logo_Export.png');
      if (res.ok) {
        const buf = await res.arrayBuffer();
        let bin = '';
        const bytes = new Uint8Array(buf);
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        pdf.addImage(`data:image/png;base64,${btoa(bin)}`, 'PNG', left, y - 4, 16, 16);
      }
    } catch { /* text letterhead still prints */ }
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(13);
    pdf.text(company.legalName || 'UDECS', left + 19, y); y += 5;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8);
    pdf.text(`${company.address || ''}`, left + 19, y); y += 4;
    pdf.text(`GSTIN: ${company.gstin || ''}  ·  ${company.emailGmail || ''}  ·  ${company.whatsapp || ''}`, left + 19, y); y += 7;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11);
    pdf.text(`Amazon sales statement - ${month === 'all' ? 'all months' : month}`, left, y); y += 4;
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5);
    pdf.text(`Source: Amazon "Sold, ship now" notifications. Price + tax = gross; Amazon fees and earnings as reported.`, left, y); y += 6;
    pdf.setFont('helvetica', 'bold');
    pdf.text('Order ID', left, y); pdf.text('Date', left + 42, y); pdf.text('SKU', left + 62, y); pdf.text('Qty', left + 110, y);
    pdf.text('Gross', left + 122, y); pdf.text('Fees', left + 145, y); pdf.text('Earning', left + 165, y);
    y += 4; pdf.setFont('helvetica', 'normal');
    for (const r of statementRows) {
      if (y > 262) { pdf.addPage(); y = 18; }
      pdf.text(String(r.orderId), left, y);
      pdf.text(String(r.purchaseDate || ''), left + 42, y);
      pdf.text(String(r.sku).slice(0, 24), left + 62, y);
      pdf.text(String(r.quantity), left + 110, y);
      pdf.text(amazonGross(r).toFixed(2), left + 122, y);
      pdf.text((Number(r.fees) || 0).toFixed(2), left + 145, y);
      pdf.text((Number(r.earning) || 0).toFixed(2), left + 165, y);
      y += 4;
    }
    y += 3; pdf.setFont('helvetica', 'bold');
    const stmt = statementRows.reduce((acc, r) => ({ gross: acc.gross + amazonGross(r), fees: acc.fees + (Number(r.fees) || 0), earning: acc.earning + (Number(r.earning) || 0) }), { gross: 0, fees: 0, earning: 0 });
    pdf.text(`Selected period: gross INR ${stmt.gross.toFixed(2)} · fees INR ${stmt.fees.toFixed(2)} · earning INR ${stmt.earning.toFixed(2)} · profit INR ${summary.profit.toFixed(2)} on ${summary.linked} linked orders`, left, y); y += 5;
    pdf.text(`Turnover (paid store orders + Amazon gross): INR ${turnover.total.total.toFixed(2)}  ·  Amazon orders in this statement: ${statementRows.length}`, left, y);
    download(`UDECS-amazon-sales-${month === 'all' ? 'all' : month}.pdf`, 'application/pdf', pdf.output('blob'));
  };

  const runMailParse = () => {
    const parsed = parseAmazonMailBatch(mailText);
    const problems = parsed.filter((p) => p.error).map((p) => p.error!);
    const found = parsed.map((p) => p.order).filter(Boolean) as AmazonOrder[];
    if (!found.length && !problems.length) { setError('Paste the Amazon mail text first.'); return; }
    setError('');
    setPreview({ orders: found, problems });
  };

  const onCsv = async (file: File) => {
    const text = await file.text();
    const { orders: parsed, skipped } = parseAmazonCsv(text);
    setCsvProblems(skipped.map((s) => `Line ${s.line}: ${s.reason}`));
    if (!parsed.length) { setError('No usable rows found in this CSV.'); return; }
    setError('');
    setPreview({ orders: parsed, problems: [] });
  };

  return (
    <div className="p-6 sm:p-8 space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#CBCFB9]">
        <div>
          <h2 className="text-2xl font-black font-heading text-[#0F1913]">Amazon Sales</h2>
          <p className="text-xs text-[#565F52]">Every row is what Amazon reported in its "Sold, ship now" mail or order report. Nothing is estimated.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={month} onChange={(e) => setMonth(e.target.value)} className="text-xs border border-[#CBCFB9] rounded px-2 py-2 bg-white">
            <option value="all">All months</option>
            {months.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button onClick={() => void load()} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2 bg-white">{busy ? 'Loading...' : 'Reload'}</button>
          <button onClick={exportCsv} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2 bg-white">Export CSV</button>
          <button onClick={() => void exportXlsx()} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2 bg-white">Export Excel</button>
          <button onClick={() => void exportPdf()} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2 bg-white">Export PDF</button>
        </div>
      </div>

      {error && <p role="alert" className="text-xs rounded border border-[#B3261E] bg-[#FDECEA] p-3">{error}</p>}
      {notice && <p role="status" className="text-xs rounded border border-[#3C6656] bg-[#E4E8D9] p-3">{notice}</p>}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          { label: 'Amazon gross (price + tax)', value: inr(summary.gross) },
          { label: 'Amazon fees', value: inr(summary.fees) },
          { label: 'Your earnings', value: inr(summary.earning) },
          { label: `Profit (${summary.linked} orders)`, value: inr(summary.profit) },
          { label: 'Units sold', value: String(summary.units) },
        ].map((c) => (
          <div key={c.label} className="bg-white p-3 rounded-lg border border-[#CBCFB9]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#565F52]">{c.label}</div>
            <div className="text-xl font-black text-[#0F1913] mt-1">{c.value}</div>
          </div>
        ))}
      </div>

      <section className="bg-white rounded-lg border border-[#CBCFB9] p-4">
        <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F1913]">Turnover - store + Amazon</h3>
        <p className="text-[11px] text-[#565F52] mt-1">udecs.store = paid orders only (test and cancelled orders excluded, total amount incl. GST). Amazon = price + tax. Earnings shown separately because fees are already deducted.</p>
        <div className="overflow-x-auto mt-3">
          <table className="w-full text-[11px]">
            <thead><tr className="text-left text-[#565F52] border-b border-[#CBCFB9]">
              <th className="py-1.5">Month</th><th className="py-1.5 text-right">udecs.store</th><th className="py-1.5 text-right">Amazon</th>
              <th className="py-1.5 text-right">Total turnover</th><th className="py-1.5 text-right">Amazon earning</th><th className="py-1.5 text-right">Orders (store / Amazon)</th>
            </tr></thead>
            <tbody>
              {turnover.months.length === 0 && <tr><td colSpan={6} className="py-3 text-[#565F52]">No paid store orders or Amazon rows yet.</td></tr>}
              {turnover.months.map((m) => (
                <tr key={m.month} className="border-b border-[#CBCFB9]/50">
                  <td className="py-1.5 font-semibold">{m.month}</td>
                  <td className="py-1.5 text-right">{inr(m.store)}</td>
                  <td className="py-1.5 text-right">{inr(m.amazon)}</td>
                  <td className="py-1.5 text-right font-bold">{inr(m.total)}</td>
                  <td className="py-1.5 text-right">{inr(m.amazonEarning)}</td>
                  <td className="py-1.5 text-right">{m.storeOrders} / {m.amazonOrders}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-black">
              <td className="py-2">All time</td><td className="py-2 text-right">{inr(turnover.total.store)}</td><td className="py-2 text-right">{inr(turnover.total.amazon)}</td>
              <td className="py-2 text-right">{inr(turnover.total.total)}</td><td className="py-2 text-right">{inr(turnover.total.amazonEarning)}</td>
              <td className="py-2 text-right">{turnover.total.storeOrders} / {turnover.total.amazonOrders}</td>
            </tr></tfoot>
          </table>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-[#CBCFB9] p-4 space-y-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F1913]">Import from Amazon mail</h3>
          <p className="text-[11px] text-[#565F52]">Paste one or more "Sold, ship now" mails (subject + body). The parser reads order ID, date, SKU, quantity, price, tax, fees, earning and ship-by.</p>
          <textarea value={mailText} onChange={(e) => setMailText(e.target.value)} rows={6} placeholder="SUBJECT: Sold, ship now: [Expedited Shipping] 0145_n_menduwada ...&#10;Order ID: 405-6548319-6099555&#10;..." className="w-full text-[11px] font-mono border border-[#CBCFB9] rounded p-2" />
          <div className="flex gap-2">
            <button onClick={runMailParse} className="text-xs font-semibold bg-[#0F1913] text-white rounded px-3 py-2">Read mails</button>
            <button onClick={() => { setMailText(''); setPreview(null); setCsvProblems([]); }} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2">Clear</button>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-[#CBCFB9] p-4 space-y-2">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F1913]">Import Amazon order report (CSV)</h3>
          <p className="text-[11px] text-[#565F52]">Seller Central → Orders → Order reports. Columns are matched by name, so the Amazon export works as it is.</p>
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onCsv(f); }} className="text-xs" />
          {csvProblems.length > 0 && <ul className="text-[11px] text-[#8A6A1E] list-disc pl-4">{csvProblems.slice(0, 6).map((p) => <li key={p}>{p}</li>)}</ul>}
          <div className="pt-1">
            <button onClick={() => setDraft(emptyDraft())} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2">Add an order by hand</button>
          </div>
        </div>
      </section>

      {preview && (
        <section className="bg-[#FBFAF5] rounded-lg border border-[#CBCFB9] p-4 space-y-2">
          <h3 className="text-sm font-bold text-[#0F1913]">Check before saving ({preview.orders.length} read)</h3>
          {preview.problems.length > 0 && <ul className="text-[11px] text-[#B3261E] list-disc pl-4">{preview.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead><tr className="text-left text-[#565F52] border-b border-[#CBCFB9]">
                <th className="py-1">Order</th><th className="py-1">Date</th><th className="py-1">SKU</th><th className="py-1 text-right">Qty</th>
                <th className="py-1 text-right">Price</th><th className="py-1 text-right">Tax</th><th className="py-1 text-right">Fees</th><th className="py-1 text-right">Earning</th><th className="py-1">Ship by</th>
              </tr></thead>
              <tbody>{preview.orders.map((o) => (
                <tr key={o.orderId + o.sku} className="border-b border-[#CBCFB9]/40">
                  <td className="py-1 font-mono">{o.orderId}</td><td className="py-1">{o.purchaseDate}</td><td className="py-1">{o.sku}</td>
                  <td className="py-1 text-right">{o.quantity}</td><td className="py-1 text-right">{o.price}</td><td className="py-1 text-right">{o.tax}</td>
                  <td className="py-1 text-right">{o.fees}</td><td className="py-1 text-right">{o.earning}</td><td className="py-1">{o.shipBy}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <button onClick={() => void saveMany(preview.orders).then(() => { setPreview(null); setMailText(''); })} className="text-xs font-semibold bg-[#0F1913] text-white rounded px-3 py-2">Save {preview.orders.length} order(s)</button>
            <button onClick={() => setPreview(null)} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2">Cancel</button>
          </div>
        </section>
      )}

      {draft && (
        <section className="bg-white rounded-lg border border-[#CBCFB9] p-4 space-y-2">
          <h3 className="text-sm font-bold text-[#0F1913]">{draft.id ? 'Edit order' : 'New Amazon order'}</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[11px]">
            {([
              ['orderId', 'Order ID (405-1234567-1234567)'], ['purchaseDate', 'Order date (YYYY-MM-DD)'], ['sku', 'SKU'], ['productName', 'Product name'],
              ['quantity', 'Quantity'], ['price', 'Price (INR, before tax)'], ['tax', 'Tax (INR)'], ['fees', 'Amazon fees (INR)'],
              ['earning', 'Your earnings (INR)'], ['wukusyOrderId', 'Wukusy order ID'], ['wukusyCost', 'Wukusy cost (INR)'], ['wukusyStatus', 'Wukusy status'], ['awb', 'AWB'],
              ['shipBy', 'Ship by (YYYY-MM-DD)'], ['service', 'Service'], ['status', 'Status'],
            ] as [keyof AmazonOrder, string][]).map(([key, label]) => (
              <label key={String(key)} className="flex flex-col gap-1">
                <span className="text-[#565F52]">{label}</span>
                <input
                  value={String((draft as any)[key] ?? '')}
                  onChange={(e) => setDraft({ ...draft, [key]: key === 'quantity' ? Number(e.target.value) || 1 : (key === 'wukusyCost' || key === 'price' || key === 'tax' || key === 'fees' || key === 'earning') ? Number(e.target.value) || 0 : e.target.value } as AmazonOrder)}
                  onBlur={(e) => { if (key === 'purchaseDate' || key === 'shipBy') setDraft({ ...draft, [key]: toIsoDate(e.target.value) } as AmazonOrder); }}
                  className="border border-[#CBCFB9] rounded px-2 py-1.5"
                />
              </label>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={() => void saveMany([draft]).then((r) => { if (r.saved) setDraft(null); })} className="text-xs font-semibold bg-[#0F1913] text-white rounded px-3 py-2">Save order</button>
            <button onClick={() => setDraft(null)} className="text-xs font-semibold border border-[#CBCFB9] rounded px-3 py-2">Cancel</button>
          </div>
        </section>
      )}

      <section className="bg-white rounded-lg border border-[#CBCFB9] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#CBCFB9] flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F1913]">Amazon orders</h3>
          <span className="text-[11px] text-[#565F52]">{view.length} shown{loadedAt ? ` · loaded ${loadedAt}` : ''}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead><tr className="text-left text-[#565F52] border-b border-[#CBCFB9]">
              <th className="py-1.5 px-2">Order ID</th><th className="py-1.5 px-2">Date</th><th className="py-1.5 px-2">Product</th><th className="py-1.5 px-2">SKU</th>
              <th className="py-1.5 px-2 text-right">Qty</th><th className="py-1.5 px-2 text-right">Price</th><th className="py-1.5 px-2 text-right">Tax</th>
              <th className="py-1.5 px-2 text-right">Fees</th><th className="py-1.5 px-2 text-right">Earning</th><th className="py-1.5 px-2">Wukusy order</th><th className="py-1.5 px-2 text-right">Wukusy cost</th><th className="py-1.5 px-2 text-right">Profit</th><th className="py-1.5 px-2">AWB</th><th className="py-1.5 px-2">Ship by</th><th className="py-1.5 px-2">Status</th><th className="py-1.5 px-2" />
            </tr></thead>
            <tbody>
              {view.length === 0 && <tr><td colSpan={16} className="py-4 px-2 text-[#565F52]">{busy ? 'Loading Amazon orders...' : 'No Amazon orders yet. Paste a mail or import the order report above.'}</td></tr>}
              {view.map((r) => (
                <tr key={r.id || r.orderId + r.sku} className="border-b border-[#CBCFB9]/40">
                  <td className="py-1.5 px-2 font-mono">{r.orderId}</td>
                  <td className="py-1.5 px-2">{r.purchaseDate}</td>
                  <td className="py-1.5 px-2 max-w-[220px] truncate" title={r.productName}>{r.productName || '-'}</td>
                  <td className="py-1.5 px-2">{r.sku}</td>
                  <td className="py-1.5 px-2 text-right">{r.quantity}</td>
                  <td className="py-1.5 px-2 text-right">{Number(r.price || 0).toFixed(2)}</td>
                  <td className="py-1.5 px-2 text-right">{Number(r.tax || 0).toFixed(2)}</td>
                  <td className="py-1.5 px-2 text-right">{Number(r.fees || 0).toFixed(2)}</td>
                  <td className="py-1.5 px-2 text-right font-semibold">{Number(r.earning || 0).toFixed(2)}</td>
                  <td className="py-1.5 px-2">{r.wukusyOrderId ? r.wukusyOrderId : <span className="text-[#8A6A1E]">no Wukusy order</span>}</td>
                  <td className="py-1.5 px-2 text-right">{Number(r.wukusyCost || 0) > 0 ? Number(r.wukusyCost).toFixed(2) : '-'}</td>
                  <td className="py-1.5 px-2 text-right font-semibold">{amazonProfit(r) === null ? <span className="text-[#565F52]">-</span> : amazonProfit(r)!.toFixed(2)}</td>
                  <td className="py-1.5 px-2">{r.awb || '-'}</td>
                  <td className="py-1.5 px-2">{r.shipBy || '-'}</td>
                  <td className="py-1.5 px-2">{r.status || '-'}</td>
                  <td className="py-1.5 px-2 whitespace-nowrap">
                    <button onClick={() => setDraft({ ...r })} className="underline mr-2">Edit</button>
                    <button onClick={() => void remove(r)} className="underline text-[#B3261E]">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
