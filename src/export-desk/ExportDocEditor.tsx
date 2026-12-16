import React, { useMemo, useState } from 'react';
import { docTotals, emptyItem, type Buyer, type ExportDoc, type ProductMaster } from './types';
import { CURRENCIES, HS_UNITS, INCOTERMS, INDIAN_PORTS, suggestHs } from './hsCodes';
import { buildExportPdf, docSizeNote, esanchitName, savePdfFile, type Letterhead } from './pdfDocs';
import { ddmmyyyy, money, today } from './exportStore';

/*
 Proforma and commercial invoice editor. Line items come from the product master
 (HS code, unit, weights, FOB price), can be added by hand, and the PDF is drawn
 on the UDECS letterhead. The e-Sanchit button saves the same invoice with a
 space-free file name and reports the size against the 1 MB limit.
*/

export function ExportDocEditor(props: {
  kind: 'PROFORMA INVOICE' | 'COMMERCIAL INVOICE';
  letterhead: Letterhead;
  doc: ExportDoc;
  buyers: Buyer[];
  master: ProductMaster[];
  onSave: (doc: ExportDoc) => Promise<void>;
  onClose: () => void;
}) {
  const { kind, letterhead, buyers, master } = props;
  const [doc, setDoc] = useState<ExportDoc>(props.doc);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const buyer = buyers.find((b) => b.id === doc.buyerId);
  const totals = useMemo(() => docTotals(doc), [doc]);

  const setItem = (id: string, patch: Record<string, any>) =>
    setDoc({ ...doc, items: doc.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

  const addFromMaster = (productId: string) => {
    const m = master.find((x) => x.productId === productId || x.id === productId);
    if (!m) return;
    const item = { ...emptyItem('it-' + Date.now().toString(36)), description: m.description || m.name, hsCode: m.hsCode, unit: m.unit || 'PCS', unitPrice: Number(m.fobUSD || 0), netKg: Number(m.netKg || 0), grossKg: Number(m.grossKg || 0) };
    setDoc({ ...doc, items: [...doc.items.filter((i) => i.description), item] });
  };

  const makePdf = async (target: 'doc' | 'esanchit') => {
    setBusy(target);
    setMsg('');
    try {
      const pdf = await buildExportPdf({ kind, letterhead, doc, buyer });
      const name = target === 'esanchit' ? esanchitName(doc.number) : 'UDECS-' + (kind === 'PROFORMA INVOICE' ? 'Proforma' : 'Commercial-Invoice') + '-' + doc.number.replace(/[^A-Za-z0-9]/g, '-') + '.pdf';
      const size = await savePdfFile(pdf, name);
      setMsg((target === 'esanchit' ? 'e-Sanchit copy saved as ' + name + ' - ' : 'PDF saved - ') + docSizeNote(size));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const input = (label: string, value: any, onChange: (v: any) => void, type = 'text', options?: string[]) => (
    <label className="ed-field">
      <span>{label}</span>
      {options ? (
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">Select</option>
          {options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      ) : (
        <input type={type} value={value ?? ''} onChange={(e) => onChange(type === 'number' ? Number(e.target.value) : e.target.value)} />
      )}
    </label>
  );

  return (
    <div className="ed-doc">
      <div className="ed-toolbar">
        <button className="ed-btn" onClick={props.onClose}>Back to list</button>
        <strong>{kind} {doc.number}</strong>
        <button className="ed-btn ed-primary" disabled={busy === 'save'} onClick={async () => { setBusy('save'); await props.onSave(doc); setBusy(''); setMsg('Saved to every device'); }}>{busy === 'save' ? 'Saving...' : 'Save'}</button>
        <button className="ed-btn" disabled={!!busy} onClick={() => void makePdf('doc')}>{busy === 'doc' ? 'Building...' : 'Print / Save PDF'}</button>
        <button className="ed-btn" disabled={!!busy} onClick={() => void makePdf('esanchit')}>{busy === 'esanchit' ? 'Building...' : 'e-Sanchit PDF'}</button>
      </div>
      {msg && <p className="ed-msg">{msg}</p>}

      <div className="ed-form">
        {input('Document no.', doc.number, (v) => setDoc({ ...doc, number: v }))}
        <label className="ed-field"><span>Date</span><input type="date" value={doc.date} onChange={(e) => setDoc({ ...doc, date: e.target.value })} /><small>{ddmmyyyy(doc.date)}</small></label>
        <label className="ed-field">
          <span>Buyer</span>
          <select value={doc.buyerId} onChange={(e) => { const b = buyers.find((x) => x.id === e.target.value); setDoc({ ...doc, buyerId: e.target.value, currency: b?.currency || doc.currency, incoterm: b?.incoterm || doc.incoterm, paymentTerms: b?.paymentTerms || doc.paymentTerms }); }}>
            <option value="">Select buyer</option>
            {buyers.map((b) => <option key={b.id} value={b.id}>{b.name} - {b.country}</option>)}
          </select>
        </label>
        {input('Currency', doc.currency, (v) => setDoc({ ...doc, currency: v }), 'text', CURRENCIES)}
        {input('Incoterm', doc.incoterm, (v) => setDoc({ ...doc, incoterm: v }), 'text', INCOTERMS)}
        {input('Port of loading', doc.portOfLoading, (v) => setDoc({ ...doc, portOfLoading: v }), 'text', INDIAN_PORTS)}
        {input('Port of discharge', doc.portOfDischarge, (v) => setDoc({ ...doc, portOfDischarge: v }))}
        {input('Payment terms', doc.paymentTerms, (v) => setDoc({ ...doc, paymentTerms: v }))}
        {input('Freight', doc.freight, (v) => setDoc({ ...doc, freight: v }), 'number')}
        {input('Insurance', doc.insurance, (v) => setDoc({ ...doc, insurance: v }), 'number')}
        {input('Status', doc.status, (v) => setDoc({ ...doc, status: v }), 'text', ['Draft', 'Sent to buyer', 'Accepted', 'Shipped', 'Realised'])}
        <label className="ed-field ed-wide"><span>Note on the document</span><textarea rows={2} value={doc.notes} onChange={(e) => setDoc({ ...doc, notes: e.target.value })} /></label>
      </div>

      <div className="ed-toolbar">
        <select defaultValue="" onChange={(e) => { addFromMaster(e.target.value); e.currentTarget.value = ''; }}>
          <option value="">+ Add line from product master</option>
          {master.map((m) => <option key={m.id} value={m.productId || m.id}>{m.name} - HS {m.hsCode}</option>)}
        </select>
        <button className="ed-btn" onClick={() => setDoc({ ...doc, items: [...doc.items, emptyItem('it-' + Date.now().toString(36))] })}>+ Blank line</button>
        <span className="ed-count">Goods {money(totals.goods, doc.currency)} | Total {money(totals.total, doc.currency)} | Net {totals.netKg.toFixed(2)} kg</span>
      </div>

      <div className="ed-table-wrap">
        <table className="ed-table">
          <thead>
            <tr><th style={{ width: 36 }}>#</th><th>Description</th><th style={{ width: 110 }}>HS code</th><th style={{ width: 70 }}>Qty</th><th style={{ width: 84 }}>Unit</th><th style={{ width: 90 }}>Rate</th><th style={{ width: 90 }}>Net kg</th><th style={{ width: 90 }}>Gross kg</th><th style={{ width: 100 }}>Amount</th><th style={{ width: 60 }} /></tr>
            </thead>
            <tbody>
              {doc.items.map((item, index) => (
                <tr key={item.id}>
                  <td>{index + 1}</td>
                  <td><input className="ed-cell" value={item.description} onChange={(e) => setItem(item.id, { description: e.target.value })} /></td>
                  <td>
                    <input className="ed-cell" value={item.hsCode} onChange={(e) => setItem(item.id, { hsCode: e.target.value })} />
                    <button className="ed-mini" title="Suggest HS from the description" onClick={() => { const s = suggestHs(item.description); setItem(item.id, { hsCode: s.hs, unit: s.unit }); }}>suggest</button>
                  </td>
                  <td><input className="ed-cell" type="number" value={item.qty} onChange={(e) => setItem(item.id, { qty: Number(e.target.value) })} /></td>
                  <td>
                    <select className="ed-cell" value={item.unit} onChange={(e) => setItem(item.id, { unit: e.target.value })}>{HS_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select>
                  </td>
                  <td><input className="ed-cell" type="number" step="0.01" value={item.unitPrice} onChange={(e) => setItem(item.id, { unitPrice: Number(e.target.value) })} /></td>
                  <td><input className="ed-cell" type="number" step="0.01" value={item.netKg} onChange={(e) => setItem(item.id, { netKg: Number(e.target.value) })} /></td>
                  <td><input className="ed-cell" type="number" step="0.01" value={item.grossKg} onChange={(e) => setItem(item.id, { grossKg: Number(e.target.value) })} /></td>
                  <td className="ed-num">{money(Number(item.qty) * Number(item.unitPrice), doc.currency)}</td>
                  <td><button className="ed-mini ed-danger" onClick={() => setDoc({ ...doc, items: doc.items.filter((i) => i.id !== item.id) })}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      <p className="ed-hint">HS code is the exporter's own declaration. The suggest button only proposes a chapter from the product name; confirm it with your CHA before filing.</p>
      <p className="ed-hint">Created {today()}</p>
    </div>
  );
}
