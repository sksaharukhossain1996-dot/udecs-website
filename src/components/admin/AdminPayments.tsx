import React, { useCallback, useEffect, useState } from 'react';
import { auth } from '../../firebase/config';
import { ORDER_SERVICE_ORIGIN } from '../../customer-stage/orderRuntime';

/*
Read-only view of UDECS Pay transactions.
The browser never holds the pay API key: this tab calls the order service, which
reads from pay.udecs.store server-side and returns a trimmed list. Nothing here
creates a link, captures a payment or issues a refund.
*/

type PayRow = {
  id: string;
  amount: number;
  currency: string;
  status: string | null;
  method: string | null;
  reference: string | null;
  description: string | null;
  customerName: string | null;
  utr: string | null;
  createdAt: string | null;
};

const money = (n: number) => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const AdminPayments: React.FC = () => {
  const [rows, setRows] = useState<PayRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const user = auth.currentUser;
      if (!user) throw Error('Sign in with the owner account first.');
      const token = await user.getIdToken();
      const res = await fetch(ORDER_SERVICE_ORIGIN + '/api/internal/payments?limit=50', {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      const data: any = await res.json().catch(() => null);
      if (!res.ok) throw Error(data?.error === 'sign_in_required' ? 'Owner sign-in required.' : (data?.error || 'Payments could not be loaded.'));
      setRows(Array.isArray(data?.items) ? data.items : []);
      setTotal(Number.isFinite(data?.total) ? Number(data.total) : null);
      setGeneratedAt(String(data?.generatedAt || ''));
    } catch (e) {
      setRows([]);
      setTotal(null);
      setError(e instanceof Error ? e.message : 'Payments could not be loaded.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0F1913]">Payments</h1>
          <p className="text-xs text-[#565F52]">
            UDECS Pay (pay.udecs.store) transactions — read only. Amount, order reference, status and date. Nothing here creates, captures or refunds a payment.
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={busy} className="rounded border border-[#CBCFB9] bg-white px-3 py-2 text-xs font-bold text-[#0F1913] disabled:opacity-50">
          {busy ? 'Loading…' : 'Refresh'}
        </button>
      </header>

      {error && <p role="alert" className="rounded border border-[#D9C48A] bg-[#FBF3DC] px-3 py-2 text-xs text-[#6A5117]">{error}</p>}

      <div className="rounded-lg border border-[#CBCFB9] bg-[#FBFAF5] p-3 text-xs text-[#565F52]">
        Showing {rows.length} of {total === null ? '—' : total} transactions
        {generatedAt ? ' · read at ' + new Date(generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : ''}
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#CBCFB9]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#E4E8D9] font-bold text-[#182620]">
            <tr>
              <th className="p-2">Date</th>
              <th className="p-2">Payment</th>
              <th className="p-2 text-right">Amount</th>
              <th className="p-2">Status</th>
              <th className="p-2">Method</th>
              <th className="p-2">Order ref</th>
              <th className="p-2">Customer</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#CBCFB9]/60">
            {rows.map((r) => (
              <tr key={r.id} className="bg-white/60">
                <td className="p-2 whitespace-nowrap">{r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}</td>
                <td className="p-2 font-mono">{r.id}</td>
                <td className="p-2 text-right font-bold">{money(r.amount)}</td>
                <td className="p-2">{r.status || '—'}</td>
                <td className="p-2">{r.method || '—'}</td>
                <td className="p-2 font-mono">{r.reference || r.description || '—'}</td>
                <td className="p-2">{r.customerName || '—'}</td>
              </tr>
            ))}
            {!rows.length && !busy && !error && (
              <tr><td colSpan={7} className="p-4 text-center text-[#565F52]">No transactions returned.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};

export default AdminPayments;
