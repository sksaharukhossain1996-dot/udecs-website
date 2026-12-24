import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { auth, db } from '../../firebase/config';
import { collection, getDocsFromServer, limit, orderBy, query } from 'firebase/firestore';
import { ADMIN_EMAILS } from '../../firebase/firestoreService';
import { ORDER_SERVICE_ORIGIN } from '../../customer-stage/orderRuntime';
import { refreshStamp } from '../../lib/refreshStatus';

// Boss 6:09 PM Round 2: Expenses module - list + Add/Edit/Delete + monthly total + CSV.
// Reads Firestore se, writes sirf owner-only worker endpoints se.
const isOwner = () => {
  const u = auth.currentUser;
  return !!u?.emailVerified && ADMIN_EMAILS.includes((u.email || '').toLowerCase());
};
const money = (n: any) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const csvCell = (v: any) => '"' + String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';
const CATEGORIES = ['Purchase', 'Rent', 'Salary', 'Electricity', 'Transport', 'Packaging', 'Marketing', 'Repair', 'Bank charges', 'Other'];

type Row = {
  id: string;
  date: string;
  category: string;
  vendor?: string;
  amount: number;
  gstAmount?: number;
  paymentMode?: string;
  note?: string;
  receiptUrl?: string;
  deleted?: boolean;
};

const emptyForm = () => ({
  id: '',
  date: new Date().toISOString().slice(0, 10),
  category: 'Purchase',
  vendor: '',
  amount: '',
  gstAmount: '',
  paymentMode: 'cash',
  note: '',
  receiptUrl: '',
});

export function AdminExpenses() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [category, setCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<any | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  const load = useCallback(async (announce = false) => {
    setError('');
    if (!isOwner()) {
      setError('An authorized admin account is required.');
      setRows([]);
      return;
    }
    setBusy(true);
    try {
      const snap = await getDocsFromServer(query(collection(db, 'expenses'), orderBy('date', 'desc'), limit(500)));
      const loadedRows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((r: Row) => !r.deleted);
      setRows(loadedRows);
      if (announce) setMsg(refreshStamp('Expenses refreshed', loadedRows.length));
    } catch {
      setError('Expenses could not be loaded. No expense records are shown.');
      setRows([]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const view = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (month && !String(r.date || '').startsWith(month)) return false;
      if (category !== 'all' && r.category !== category) return false;
      if (q && ![r.category, r.vendor, r.note, r.paymentMode].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
  }, [rows, month, category, search]);

  const totals = useMemo(() => {
    let amount = 0, gst = 0;
    for (const r of view) { amount += Number(r.amount || 0); gst += Number(r.gstAmount || 0); }
    return { amount, gst, count: view.length };
  }, [view]);

  async function ownerPost(path: string, body: any) {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('Could not save - your session may have expired. Reload and sign in again.');
    const r = await fetch(ORDER_SERVICE_ORIGIN + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((d && d.error) || ('Save failed (' + r.status + ')'));
    return d as any;
  }

  async function save() {
    if (!form) return;
    setMsg('');
    setSaveBusy(true);
    try {
      const id = form.id || ('EXP-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6));
      await ownerPost('/api/owner/expense-save', {
        id,
        date: form.date,
        category: form.category,
        vendor: form.vendor,
        amount: Number(form.amount || 0),
        gstAmount: Number(form.gstAmount || 0),
        paymentMode: form.paymentMode,
        note: form.note,
        receiptUrl: form.receiptUrl,
      });
      setMsg('Expense saved and confirmed on the server.');
      setForm(null);
      await load();
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      setSaveBusy(false);
    }
  }

  async function remove() {
    if (!del) return;
    setMsg('');
    setSaveBusy(true);
    try {
      await ownerPost('/api/owner/expense-delete', { id: del.id });
      setMsg('Expense deleted from the list (record kept for audit).');
      setDel(null);
      await load();
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      setSaveBusy(false);
    }
  }

  const exportCsv = () => {
    const head = ['Date', 'Category', 'Vendor', 'Amount', 'GST', 'Payment mode', 'Note', 'Receipt link'];
    const lines = [head.map(csvCell).join(',')];
    for (const r of view) {
      lines.push([r.date, r.category, r.vendor || '', r.amount, r.gstAmount || 0, r.paymentMode || '', r.note || '', r.receiptUrl || ''].map(csvCell).join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'udecs-expenses-' + (month || 'all') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const th: React.CSSProperties = { textAlign: 'left', padding: '10px 12px', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#33413a', background: '#EEF0E7', borderBottom: '1px solid #CBCFB9' };
  const td: React.CSSProperties = { padding: '10px 12px', fontSize: '13px', color: '#0F1913', borderBottom: '1px solid #E5E7EB' };
  const btn: React.CSSProperties = { border: '1px solid #CBCFB9', background: '#fff', borderRadius: '6px', padding: '6px 10px', fontSize: '12px', fontWeight: 600, minHeight: '32px', cursor: 'pointer' };
  const field = (label: string, node: React.ReactNode) => (
    <label style={{ display: 'block', fontSize: '13px', marginBottom: '8px' }}>
      {label}
      <div style={{ marginTop: '4px' }}>{node}</div>
    </label>
  );
  const inputStyle: React.CSSProperties = { width: '100%', padding: '8px', border: '1px solid #CBCFB9', borderRadius: '6px' };

  return <section style={{ padding: '8px 0' }}>
    <h2 style={{ margin: '0 0 4px', fontSize: '22px', fontWeight: 800, color: '#0F1913' }}>Expenses</h2>
    <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#475569' }}>Every business expense with date, category, vendor, GST and payment mode. Add, edit or delete from the row.</p>

    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '10px' }}>
      <input aria-label="Search expenses" placeholder="Search vendor, category or note" value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: '15rem', width: 'auto' }} />
      <input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ ...inputStyle, width: 'auto' }} />
      <select aria-label="Category filter" value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...inputStyle, width: 'auto' }}>
        <option value="all">All categories</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
      <button style={btn} onClick={() => void load(true)} disabled={busy}>{busy ? 'Loading...' : 'Refresh'}</button>
      <button style={btn} onClick={exportCsv} disabled={!view.length}>Export CSV ({view.length})</button>
      <button style={{ ...btn, background: '#0F1913', color: '#fff', borderColor: '#0F1913' }} onClick={() => { setMsg(''); setForm(emptyForm()); }}>Add Expense</button>
    </div>

    <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', marginBottom: '10px', fontSize: '13px' }}>
      <span><strong>{totals.count}</strong> expense(s)</span>
      <span>Total: <strong>{money(totals.amount)}</strong></span>
      <span>GST included: <strong>{money(totals.gst)}</strong></span>
    </div>

    {msg && <p role="status" style={{ padding: '8px 12px', borderRadius: '6px', background: '#F1F5F9', fontSize: '13px', margin: '0 0 10px' }}>{msg}</p>}
    {error && <p role="alert" style={{ padding: '8px 12px', borderRadius: '6px', background: '#FEF2F2', color: '#991B1B', fontSize: '13px' }}>{error}</p>}

    <div style={{ overflowX: 'auto', background: '#fff', border: '1px solid #CBCFB9', borderRadius: '8px' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
        <thead>
          <tr>
            <th style={th}>Date</th>
            <th style={th}>Category</th>
            <th style={th}>Vendor</th>
            <th style={th}>Amount</th>
            <th style={th}>GST</th>
            <th style={th}>Payment</th>
            <th style={th}>Note</th>
            <th style={{ ...th, textAlign: 'right' }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {view.length === 0 && <tr><td style={td} colSpan={8}>{busy ? 'Loading expenses...' : 'No expense in this month yet. Use "Add Expense" to record the first one.'}</td></tr>}
          {view.map((r) => (
            <tr key={r.id}>
              <td style={td}>{r.date}</td>
              <td style={td}>{r.category}</td>
              <td style={td}>{r.vendor || '-'}</td>
              <td style={td}>{money(r.amount)}</td>
              <td style={td}>{money(r.gstAmount || 0)}</td>
              <td style={td}>{(r.paymentMode || '').toUpperCase()}</td>
              <td style={{ ...td, maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.receiptUrl ? <a href={r.receiptUrl} target="_blank" rel="noopener noreferrer">{r.note || 'Receipt'}</a> : (r.note || '-')}
              </td>
              <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                <div style={{ display: 'inline-flex', gap: '6px' }}>
                  <button style={btn} onClick={() => { setMsg(''); setForm({ id: r.id, date: r.date, category: r.category, vendor: r.vendor || '', amount: String(r.amount), gstAmount: String(r.gstAmount || ''), paymentMode: r.paymentMode || 'cash', note: r.note || '', receiptUrl: r.receiptUrl || '' }); }}>Edit</button>
                  <button style={{ ...btn, borderColor: '#FCA5A5', color: '#B91C1C' }} onClick={() => setDel(r)}>Delete</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    {form && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div role="dialog" aria-modal="true" aria-label="Expense form" style={{ background: '#fff', borderRadius: '12px', padding: '20px', maxWidth: '480px', width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '18px' }}>{form.id ? 'Edit expense' : 'Add expense'}</h3>
        {field('Date', <input type="date" style={inputStyle} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />)}
        {field('Category', <select style={inputStyle} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select>)}
        {field('Vendor / paid to', <input style={inputStyle} value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="e.g. Rajkot supplier" />)}
        {field('Amount (Rs)', <input style={inputStyle} inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^0-9]/g, '') })} />)}
        {field('GST amount (Rs, optional)', <input style={inputStyle} inputMode="numeric" value={form.gstAmount} onChange={(e) => setForm({ ...form, gstAmount: e.target.value.replace(/[^0-9]/g, '') })} />)}
        {field('Payment mode', <select style={inputStyle} value={form.paymentMode} onChange={(e) => setForm({ ...form, paymentMode: e.target.value })}>{['cash', 'upi', 'bank', 'card', 'other'].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</select>)}
        {field('Note', <input style={inputStyle} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />)}
        {field('Receipt photo / bill link (optional)', <input style={inputStyle} value={form.receiptUrl} onChange={(e) => setForm({ ...form, receiptUrl: e.target.value })} placeholder="https://..." />)}
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button style={btn} onClick={() => setForm(null)} disabled={saveBusy}>Cancel</button>
          <button style={{ ...btn, background: '#0F1913', color: '#fff', borderColor: '#0F1913' }} onClick={() => void save()} disabled={saveBusy}>{saveBusy ? 'Saving...' : 'Save'}</button>
        </div>
      </div>
    </div>}

    {del && <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}>
      <div role="dialog" aria-modal="true" aria-label="Confirm delete" style={{ background: '#fff', borderRadius: '12px', padding: '20px', maxWidth: '420px', width: '100%' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '18px' }}>Delete this expense?</h3>
        <p style={{ fontSize: '13px', margin: '0 0 14px' }}>{del.category} · {money(del.amount)} · {del.date}. It is removed from the list; the audit record stays.</p>
        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
          <button style={btn} onClick={() => setDel(null)} disabled={saveBusy}>Cancel</button>
          <button style={{ ...btn, background: '#B91C1C', color: '#fff', borderColor: '#B91C1C' }} onClick={() => void remove()} disabled={saveBusy}>{saveBusy ? 'Deleting...' : 'Delete'}</button>
        </div>
      </div>
    </div>}
  </section>;
}
