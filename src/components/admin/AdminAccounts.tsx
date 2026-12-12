import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { auth, db } from '../../firebase/config';
import { collection, getDocsFromServer, limit, orderBy, query } from 'firebase/firestore';
import { ADMIN_EMAILS } from '../../firebase/firestoreService';
import { ORDER_SERVICE_ORIGIN } from '../../customer-stage/orderRuntime';

// Boss 6:09 PM Round 4: Bank/Accounts module - manual entry only, koi bank API nahi.
// Accounts + transactions list, balance = opening + credits - debits. Writes sirf worker se.
const isOwner = () => {
  const u = auth.currentUser;
  return !!u?.emailVerified && ADMIN_EMAILS.includes((u.email || '').toLowerCase());
};
const money = (n: any) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const csvCell = (v: any) => '"' + String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';
const ACCOUNT_TYPES = ['Current', 'Savings', 'Cash', 'UPI', 'Wallet', 'Loan'];
const MODES = ['cash', 'upi', 'neft', 'imps', 'cheque', 'card', 'other'];
const last4 = (v: any) => {
  const s = String(v || '').replace(/\s+/g, '');
  return s.length > 4 ? '\u2022\u2022\u2022\u2022' + s.slice(-4) : s;
};

type Account = { id: string; name: string; holder?: string; accountNumber?: string; type?: string; ifsc?: string; branch?: string; openingBalance?: number; note?: string; active?: boolean; deleted?: boolean };
type Txn = { id: string; date: string; accountId: string; type: 'credit' | 'debit'; party?: string; mode?: string; amount: number; ref?: string; note?: string; deleted?: boolean };

const emptyAccount = () => ({ id: '', name: '', holder: '', accountNumber: '', type: 'Current', ifsc: '', branch: '', openingBalance: '', note: '', active: true });
const emptyTxn = () => ({ id: '', date: new Date().toISOString().slice(0, 10), accountId: '', type: 'credit', party: '', mode: 'upi', amount: '', ref: '', note: '' });

export function AdminAccounts() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [txns, setTxns] = useState<Txn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [view, setView] = useState<'accounts' | 'transactions'>('accounts');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [accountId, setAccountId] = useState('all');
  const [search, setSearch] = useState('');
  const [accountForm, setAccountForm] = useState<any | null>(null);
  const [txnForm, setTxnForm] = useState<any | null>(null);
  const [delAccount, setDelAccount] = useState<Account | null>(null);
  const [delTxn, setDelTxn] = useState<Txn | null>(null);
  const [saveBusy, setSaveBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    if (!isOwner()) {
      setError('An authorized admin account is required.');
      setAccounts([]);
      setTxns([]);
      return;
    }
    setBusy(true);
    try {
      const [aSnap, tSnap] = await Promise.all([
        getDocsFromServer(query(collection(db, 'accounts'), orderBy('name'), limit(200))),
        getDocsFromServer(query(collection(db, 'accountTxns'), orderBy('date', 'desc'), limit(1000))),
      ]);
      setAccounts(aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((r: Account) => !r.deleted));
      setTxns(tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((r: Txn) => !r.deleted));
    } catch {
      setError('Bank accounts could not be loaded. No account records are shown.');
      setAccounts([]);
      setTxns([]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const balances = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of accounts) map[a.id] = Number(a.openingBalance || 0);
    for (const t of txns) {
      if (!(t.accountId in map)) map[t.accountId] = 0;
      map[t.accountId] += t.type === 'debit' ? -Number(t.amount || 0) : Number(t.amount || 0);
    }
    return map;
  }, [accounts, txns]);

  const totalBalance = useMemo(() => accounts.reduce((s, a) => s + Number(balances[a.id] || 0), 0), [accounts, balances]);
  const accountName = useCallback((id: string) => accounts.find((a) => a.id === id)?.name || id, [accounts]);

  const viewTxns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return txns.filter((t) => {
      if (month && !String(t.date || '').startsWith(month)) return false;
      if (accountId !== 'all' && t.accountId !== accountId) return false;
      if (q && ![t.party, t.note, t.ref, t.mode].some((v) => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
  }, [txns, month, accountId, search]);

  const monthTotals = useMemo(() => {
    let credit = 0, debit = 0;
    for (const t of viewTxns) { if (t.type === 'debit') debit += Number(t.amount || 0); else credit += Number(t.amount || 0); }
    return { credit, debit, net: credit - debit, count: viewTxns.length };
  }, [viewTxns]);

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

  async function saveAccount() {
    if (!accountForm) return;
    setMsg(''); setSaveBusy(true);
    try {
      const id = accountForm.id || ('ACC-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6));
      await ownerPost('/api/owner/account-save', { ...accountForm, id, openingBalance: Number(accountForm.openingBalance || 0) });
      setMsg('Account saved and confirmed on the server.');
      setAccountForm(null);
      await load();
    } catch (e: any) { setMsg(String(e?.message || e)); } finally { setSaveBusy(false); }
  }

  async function removeAccount() {
    if (!delAccount) return;
    setMsg(''); setSaveBusy(true);
    try {
      await ownerPost('/api/owner/account-delete', { id: delAccount.id });
      setMsg('Account deleted from the list (record kept for audit).');
      setDelAccount(null);
      await load();
    } catch (e: any) { setMsg(String(e?.message || e)); } finally { setSaveBusy(false); }
  }

  async function saveTxn() {
    if (!txnForm) return;
    setMsg(''); setSaveBusy(true);
    try {
      const id = txnForm.id || ('TXN-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6));
      await ownerPost('/api/owner/account-txn-save', { ...txnForm, id, amount: Number(txnForm.amount || 0) });
      setMsg('Transaction saved and confirmed on the server.');
      setTxnForm(null);
      await load();
    } catch (e: any) { setMsg(String(e?.message || e)); } finally { setSaveBusy(false); }
  }

  async function removeTxn() {
    if (!delTxn) return;
    setMsg(''); setSaveBusy(true);
    try {
      await ownerPost('/api/owner/account-txn-delete', { id: delTxn.id });
      setMsg('Transaction deleted from the list (record kept for audit).');
      setDelTxn(null);
      await load();
    } catch (e: any) { setMsg(String(e?.message || e)); } finally { setSaveBusy(false); }
  }

  function exportCsv() {
    const head = ['Date', 'Account', 'Type', 'Party', 'Mode', 'Amount', 'Reference', 'Note'];
    const lines = [head.map(csvCell).join(',')];
    for (const t of viewTxns) lines.push([t.date, accountName(t.accountId), t.type, t.party, t.mode, Number(t.amount || 0), t.ref, t.note].map(csvCell).join(','));
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'udecs-account-transactions-' + (month || 'all') + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const th: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' };
  const td: React.CSSProperties = { padding: '9px 10px', fontSize: 13, color: '#0f172a', borderTop: '1px solid #e2e8f0', verticalAlign: 'top' };
  const input: React.CSSProperties = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 };
  const label: React.CSSProperties = { display: 'block', fontSize: 12, color: '#475569', marginBottom: 4 };
  const btn: React.CSSProperties = { padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' };
  const btnPri: React.CSSProperties = { ...btn, border: '1px solid #1d4ed8', background: '#1d4ed8', color: '#fff' };

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>Bank &amp; Accounts</h2>
        <span style={{ fontSize: 12, color: '#64748b' }}>{accounts.length} account(s) | Total balance {money(totalBalance)}</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => { setMsg(''); setAccountForm(emptyAccount()); }} style={btnPri}>Add account</button>
          <button type="button" onClick={() => { setMsg(''); setTxnForm({ ...emptyTxn(), accountId: accountId !== 'all' ? accountId : (accounts[0]?.id || '') }); }} style={btn}>Add transaction</button>
          <button type="button" onClick={exportCsv} style={btn}>Export CSV</button>
          <button type="button" onClick={() => void load()} style={btn}>Reload</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <button type="button" onClick={() => setView('accounts')} style={view === 'accounts' ? btnPri : btn}>Accounts</button>
        <button type="button" onClick={() => setView('transactions')} style={view === 'transactions' ? btnPri : btn}>Transactions</button>
      </div>

      {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {msg && <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{msg}</div>}

      {view === 'accounts' && (
        <div style={{ overflowX: 'auto', background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
            <thead><tr><th style={th}>Account</th><th style={th}>Number</th><th style={th}>Type</th><th style={th}>IFSC / Branch</th><th style={th}>Opening</th><th style={th}>Balance</th><th style={th}>Actions</th></tr></thead>
            <tbody>
              {busy && <tr><td style={td} colSpan={7}>Loading accounts...</td></tr>}
              {!busy && accounts.length === 0 && <tr><td style={td} colSpan={7}>No accounts yet. Use "Add account" to add the first one.</td></tr>}
              {!busy && accounts.map((a) => (
                <tr key={a.id}>
                  <td style={td}><strong>{a.name}</strong>{a.holder ? <div style={{ fontSize: 12, color: '#64748b' }}>{a.holder}</div> : null}</td>
                  <td style={td}>{last4(a.accountNumber) || '-'}</td>
                  <td style={td}>{a.type || '-'}</td>
                  <td style={td}>{a.ifsc || '-'}{a.branch ? <div style={{ fontSize: 12, color: '#64748b' }}>{a.branch}</div> : null}</td>
                  <td style={td}>{money(a.openingBalance)}</td>
                  <td style={{ ...td, fontWeight: 600 }}>{money(balances[a.id])}</td>
                  <td style={td}>
                    <button type="button" onClick={() => { setMsg(''); setAccountForm({ ...emptyAccount(), ...a, openingBalance: a.openingBalance == null ? '' : String(a.openingBalance), active: a.active !== false }); }} style={{ ...btn, padding: '5px 9px', fontSize: 12, marginRight: 6 }}>Edit</button>
                    <button type="button" onClick={() => { setMsg(''); setDelAccount(a); }} style={{ ...btn, padding: '5px 9px', fontSize: 12, color: '#b91c1c', border: '1px solid #fecaca' }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view === 'transactions' && (
        <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} style={{ ...input, maxWidth: 170 }} />
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} style={{ ...input, maxWidth: 220 }}>
              <option value="all">All accounts</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <input placeholder="Search party, note, ref, mode..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...input, maxWidth: 300 }} />
            <span style={{ fontSize: 12, color: '#475569', alignSelf: 'center' }}>{monthTotals.count} txn | Credit {money(monthTotals.credit)} | Debit {money(monthTotals.debit)} | Net {money(monthTotals.net)}</span>
          </div>
          <div style={{ overflowX: 'auto', background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
              <thead><tr><th style={th}>Date</th><th style={th}>Account</th><th style={th}>Type</th><th style={th}>Party</th><th style={th}>Mode</th><th style={th}>Amount</th><th style={th}>Ref / Note</th><th style={th}>Actions</th></tr></thead>
              <tbody>
                {busy && <tr><td style={td} colSpan={8}>Loading transactions...</td></tr>}
                {!busy && viewTxns.length === 0 && <tr><td style={td} colSpan={8}>No transactions in this view. Use "Add transaction" to add one.</td></tr>}
                {!busy && viewTxns.map((t) => (
                  <tr key={t.id}>
                    <td style={td}>{t.date}</td>
                    <td style={td}>{accountName(t.accountId)}</td>
                    <td style={{ ...td, color: t.type === 'debit' ? '#b91c1c' : '#047857', fontWeight: 600 }}>{t.type === 'debit' ? 'Debit' : 'Credit'}</td>
                    <td style={td}>{t.party || '-'}</td>
                    <td style={td}>{t.mode || '-'}</td>
                    <td style={td}>{money(t.amount)}</td>
                    <td style={td}>{t.ref || '-'}{t.note ? <div style={{ fontSize: 12, color: '#64748b' }}>{t.note}</div> : null}</td>
                    <td style={td}>
                      <button type="button" onClick={() => { setMsg(''); setTxnForm({ ...emptyTxn(), ...t, amount: t.amount == null ? '' : String(t.amount) }); }} style={{ ...btn, padding: '5px 9px', fontSize: 12, marginRight: 6 }}>Edit</button>
                      <button type="button" onClick={() => { setMsg(''); setDelTxn(t); }} style={{ ...btn, padding: '5px 9px', fontSize: 12, color: '#b91c1c', border: '1px solid #fecaca' }}>Delete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {accountForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto', zIndex: 60 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 18, width: '100%', maxWidth: 620 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>{accountForm.id ? 'Edit account' : 'Add account'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: '1 / -1' }}><label style={label}>Bank / account name *</label><input style={input} value={accountForm.name} onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })} placeholder="e.g. HDFC Current" /></div>
              <div><label style={label}>Account holder</label><input style={input} value={accountForm.holder} onChange={(e) => setAccountForm({ ...accountForm, holder: e.target.value })} /></div>
              <div><label style={label}>Account number</label><input style={input} value={accountForm.accountNumber} onChange={(e) => setAccountForm({ ...accountForm, accountNumber: e.target.value })} /></div>
              <div><label style={label}>Type</label><select style={input} value={accountForm.type} onChange={(e) => setAccountForm({ ...accountForm, type: e.target.value })}>{ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
              <div><label style={label}>Opening balance (Rs)</label><input style={input} value={accountForm.openingBalance} onChange={(e) => setAccountForm({ ...accountForm, openingBalance: e.target.value })} /></div>
              <div><label style={label}>IFSC</label><input style={input} value={accountForm.ifsc} onChange={(e) => setAccountForm({ ...accountForm, ifsc: e.target.value })} /></div>
              <div><label style={label}>Branch</label><input style={input} value={accountForm.branch} onChange={(e) => setAccountForm({ ...accountForm, branch: e.target.value })} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label style={label}>Note</label><input style={input} value={accountForm.note} onChange={(e) => setAccountForm({ ...accountForm, note: e.target.value })} /></div>
              <div style={{ gridColumn: '1 / -1' }}><label style={{ ...label, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={accountForm.active !== false} onChange={(e) => setAccountForm({ ...accountForm, active: e.target.checked })} /> Active account</label></div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" onClick={() => setAccountForm(null)} style={btn}>Cancel</button>
              <button type="button" disabled={saveBusy} onClick={() => void saveAccount()} style={btnPri}>{saveBusy ? 'Saving...' : 'Save account'}</button>
            </div>
          </div>
        </div>
      )}

      {txnForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 20, overflowY: 'auto', zIndex: 60 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 18, width: '100%', maxWidth: 620 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>{txnForm.id ? 'Edit transaction' : 'Add transaction'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={label}>Date *</label><input type="date" style={input} value={txnForm.date} onChange={(e) => setTxnForm({ ...txnForm, date: e.target.value })} /></div>
              <div><label style={label}>Account *</label><select style={input} value={txnForm.accountId} onChange={(e) => setTxnForm({ ...txnForm, accountId: e.target.value })}><option value="">Select account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
              <div><label style={label}>Type</label><select style={input} value={txnForm.type} onChange={(e) => setTxnForm({ ...txnForm, type: e.target.value })}><option value="credit">Credit (money in)</option><option value="debit">Debit (money out)</option></select></div>
              <div><label style={label}>Amount (Rs) *</label><input style={input} value={txnForm.amount} onChange={(e) => setTxnForm({ ...txnForm, amount: e.target.value })} /></div>
              <div><label style={label}>Party</label><input style={input} value={txnForm.party} onChange={(e) => setTxnForm({ ...txnForm, party: e.target.value })} /></div>
              <div><label style={label}>Mode</label><select style={input} value={txnForm.mode} onChange={(e) => setTxnForm({ ...txnForm, mode: e.target.value })}>{MODES.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
              <div><label style={label}>Reference (UTR / cheque no.)</label><input style={input} value={txnForm.ref} onChange={(e) => setTxnForm({ ...txnForm, ref: e.target.value })} /></div>
              <div><label style={label}>Note</label><input style={input} value={txnForm.note} onChange={(e) => setTxnForm({ ...txnForm, note: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" onClick={() => setTxnForm(null)} style={btn}>Cancel</button>
              <button type="button" disabled={saveBusy} onClick={() => void saveTxn()} style={btnPri}>{saveBusy ? 'Saving...' : 'Save transaction'}</button>
            </div>
          </div>
        </div>
      )}

      {delAccount && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 60 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 18, maxWidth: 420, width: '100%' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Delete {delAccount.name}?</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#475569' }}>The account list se hat jayega. Uske transactions records me rahenge, aur record audit history me rehta hai.</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setDelAccount(null)} style={btn}>Keep it</button>
              <button type="button" disabled={saveBusy} onClick={() => void removeAccount()} style={{ ...btn, border: '1px solid #b91c1c', background: '#b91c1c', color: '#fff' }}>{saveBusy ? 'Deleting...' : 'Delete account'}</button>
            </div>
          </div>
        </div>
      )}

      {delTxn && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, zIndex: 60 }}>
          <div style={{ background: '#fff', borderRadius: 12, padding: 18, maxWidth: 420, width: '100%' }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Delete this transaction?</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: '#475569' }}>{delTxn.date} | {accountName(delTxn.accountId)} | {delTxn.type === 'debit' ? 'Debit' : 'Credit'} {money(delTxn.amount)}. Balance dobara calculate ho jayega.</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setDelTxn(null)} style={btn}>Keep it</button>
              <button type="button" disabled={saveBusy} onClick={() => void removeTxn()} style={{ ...btn, border: '1px solid #b91c1c', background: '#b91c1c', color: '#fff' }}>{saveBusy ? 'Deleting...' : 'Delete transaction'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminAccounts;
