import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { auth, db } from '../../firebase/config';
import { collection, getDocsFromServer, limit, orderBy, query } from 'firebase/firestore';
import { ADMIN_EMAILS } from '../../firebase/firestoreService';
import { ORDER_SERVICE_ORIGIN } from '../../customer-stage/orderRuntime';
import { refreshStamp } from '../../lib/refreshStatus';

// Boss 6:09 PM Round 3: Suppliers module - list + Add/Edit/Delete + outstanding total + CSV.
// Reads Firestore se, writes sirf owner-only worker endpoints se (/api/owner/supplier-save / -delete).
const isOwner = () => {
  const u = auth.currentUser;
  return !!u?.emailVerified && ADMIN_EMAILS.includes((u.email || '').toLowerCase());
};
const money = (n: any) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const csvCell = (v: any) => '"' + String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';

type Row = {
  id: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  supplies?: string;
  paymentTerms?: string;
  outstanding?: number;
  note?: string;
  active?: boolean;
  deleted?: boolean;
};

const emptyForm = () => ({
  id: '',
  name: '',
  contactPerson: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  city: '',
  state: '',
  pincode: '',
  supplies: '',
  paymentTerms: '',
  outstanding: '',
  note: '',
  active: true,
});

export function AdminSuppliers() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('active');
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
      const snap = await getDocsFromServer(query(collection(db, 'suppliers'), orderBy('name'), limit(500)));
      const loadedRows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((r: Row) => !r.deleted);
      setRows(loadedRows);
      if (announce) setMsg(refreshStamp('Suppliers reloaded', loadedRows.length));
    } catch {
      setError('Suppliers could not be loaded. No supplier records are shown.');
      setRows([]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const view = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (status === 'active' && r.active === false) return false;
      if (status === 'inactive' && r.active !== false) return false;
      if (q && ![r.name, r.contactPerson, r.phone, r.email, r.gstin, r.city, r.supplies].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
  }, [rows, status, search]);

  const totals = useMemo(() => {
    let outstanding = 0;
    for (const r of view) outstanding += Number(r.outstanding || 0);
    return { outstanding, count: view.length };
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
      const id = form.id || ('SUP-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6));
      await ownerPost('/api/owner/supplier-save', {
        id,
        name: form.name,
        contactPerson: form.contactPerson,
        phone: form.phone,
        email: form.email,
        gstin: form.gstin,
        address: form.address,
        city: form.city,
        state: form.state,
        pincode: form.pincode,
        supplies: form.supplies,
        paymentTerms: form.paymentTerms,
        outstanding: Number(form.outstanding || 0),
        note: form.note,
        active: form.active !== false,
      });
      setMsg('Supplier saved and confirmed on the server.');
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
      await ownerPost('/api/owner/supplier-delete', { id: del.id });
      setMsg('Supplier deleted from the list (record kept for audit).');
      setDel(null);
      await load();
    } catch (e: any) {
      setMsg(String(e?.message || e));
    } finally {
      setSaveBusy(false);
    }
  }

  function exportCsv() {
    const head = ['Name', 'Contact person', 'Phone', 'Email', 'GSTIN', 'Address', 'City', 'State', 'PIN', 'Supplies', 'Payment terms', 'Outstanding', 'Note', 'Status'];
    const lines = [head.map(csvCell).join(',')];
    for (const r of view) {
      lines.push([r.name, r.contactPerson, r.phone, r.email, r.gstin, r.address, r.city, r.state, r.pincode, r.supplies, r.paymentTerms, Number(r.outstanding || 0), r.note, r.active === false ? 'Inactive' : 'Active'].map(csvCell).join(','));
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'udecs-suppliers-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const th: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' };
  const td: React.CSSProperties = { padding: '9px 10px', fontSize: 13, color: '#0f172a', borderTop: '1px solid #e2e8f0', verticalAlign: 'top' };
  const input: React.CSSProperties = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 };
  const label: React.CSSProperties = { display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 };

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>Suppliers</h2>
        <span style={{ fontSize: 12, color: '#64748b' }}>{totals.count} supplier(s) | Outstanding {money(totals.outstanding)}</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => { setMsg(''); setForm(emptyForm()); }} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #1d4ed8', background: '#1d4ed8', color: '#fff', fontSize: 13, cursor: 'pointer' }}>Add supplier</button>
          <button type="button" onClick={exportCsv} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Export CSV</button>
          <button type="button" onClick={() => void load(true)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Reload</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <input placeholder="Search name, phone, GSTIN, city..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...input, maxWidth: 320 }} />
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ ...input, maxWidth: 160 }}>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
          <option value="all">All suppliers</option>
        </select>
      </div>

      {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {msg && <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{msg}</div>}

      <div style={{ overflowX: 'auto', background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
          <thead>
            <tr>
              <th style={th}>Supplier</th>
              <th style={th}>Contact</th>
              <th style={th}>GSTIN</th>
              <th style={th}>Supplies</th>
              <th style={th}>Terms</th>
              <th style={th}>Outstanding</th>
              <th style={th}>Status</th>
              <th style={th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {busy && <tr><td style={td} colSpan={8}>Loading suppliers...</td></tr>}
            {!busy && view.length === 0 && <tr><td style={td} colSpan={8}>No suppliers yet. Use "Add supplier" to add the first one.</td></tr>}
            {!busy && view.map((r) => (
              <tr key={r.id}>
                <td style={td}><strong>{r.name}</strong>{r.city ? <div style={{ fontSize: 12, color: '#64748b' }}>{r.city}{r.state ? ', ' + r.state : ''}</div> : null}</td>
                <td style={td}>{r.contactPerson || '-'}{r.phone ? <div style={{ fontSize: 12, color: '#64748b' }}>{r.phone}</div> : null}</td>
                <td style={td}>{r.gstin || '-'}</td>
                <td style={td}>{r.supplies || '-'}</td>
                <td style={td}>{r.paymentTerms || '-'}</td>
                <td style={td}>{money(r.outstanding)}</td>
                <td style={td}>{r.active === false ? 'Inactive' : 'Active'}</td>
                <td style={td}>
                  <button type="button" onClick={() => { setMsg(''); setForm({ ...emptyForm(), ...r, outstanding: r.outstanding == null ? '' : String(r.outstanding), active: r.active !== false }); }} style={{ padding: '5px 9px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#fff', fontSize: 12, cursor: 'pointer', marginRight: 6 }}>Edit</button>
                  <button type="button" onClick={() => { setMsg(''); setDel(r); }} style={{ padding: '5px 9px', borderRadius: 6, border: '1px solid #fecaca', background: '#fff', color: '#b91c1c', fontSize: 12, cursor: 'pointer' }}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto', zIndex: 60 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 18, width: '100%', maxWidth: 640 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>{form.id ? 'Edit supplier' : 'Add supplier'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1' }}><label style={label}>Supplier name *</label><input style={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label style={label}>Contact person</label><input style={input} value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} /></div>
              <div><label style={label}>Phone</label><input style={input} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><label style={label}>Email</label><input style={input} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><label style={label}>GSTIN</label><input style={input} value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label style={label}>Address</label><input style={input} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
              <div><label style={label}>City</label><input style={input} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
              <div><label style={label}>State</label><input style={input} value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></div>
              <div><label style={label}>PIN code</label><input style={input} value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} /></div>
              <div><label style={label}>Supplies (what they supply)</label><input style={input} value={form.supplies} onChange={(e) => setForm({ ...form, supplies: e.target.value })} /></div>
              <div><label style={label}>Payment terms</label><input style={input} value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} placeholder="e.g. 30 days" /></div>
              <div><label style={label}>Outstanding payable (Rs)</label><input style={input} value={form.outstanding} onChange={(e) => setForm({ ...form, outstanding: e.target.value })} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label style={label}>Note</label><input style={input} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label style={{ ...label, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={form.active !== false} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Active supplier</label></div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" onClick={() => setForm(null)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button type="button" disabled={saveBusy} onClick={() => void save()} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #1d4ed8', background: '#1d4ed8', color: '#fff', fontSize: 13, cursor: 'pointer' }}>{saveBusy ? 'Saving...' : 'Save supplier'}</button>
            </div>
          </div>
        </div>
      )}

      {del && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 60 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 18, maxWidth: 420, width: '100%' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Delete {del.name}?</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#475569' }}>This removes the supplier from the list. The record stays in the audit history.</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setDel(null)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Keep it</button>
              <button type="button" disabled={saveBusy} onClick={() => void remove()} style={{ padding: '8px 14px', borderRadius: 8, border: '1px solid #b91c1c', background: '#b91c1c', color: '#fff', fontSize: 13, cursor: 'pointer' }}>{saveBusy ? 'Deleting...' : 'Delete supplier'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminSuppliers;
