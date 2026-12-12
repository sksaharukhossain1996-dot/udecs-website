import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadInvoicePdf } from './download';
import type { CompanyInfo, Order } from '../types';

interface Props {
  order: Order;
  company: CompanyInfo;
  language?: string;
  variant?: 'a4' | 'a5';
  className?: string;
}

/** Downloads the two-page GST invoice PDF (welcome card + tax invoice). */
export const InvoiceDownloadButton: React.FC<Props> = ({ order, company, language, variant = 'a4', className }) => {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const bn = language === 'bn';
  return (
    <div className={className ?? 'flex-1'}>
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true); setErr(''); setMsg('');
          try {
            setMsg(await downloadInvoicePdf(order, company, variant));
          } catch (e) {
            setErr((e as Error).message || 'Invoice PDF could not be prepared.');
          } finally {
            setBusy(false);
          }
        }}
        className="w-full bg-[#A87C1F] hover:bg-[#8F6919] disabled:opacity-60 text-white py-3 px-4 rounded text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-xs"
      >
        <Download className="w-4 h-4" />
        <span>{busy ? (bn ? 'PDF তৈরি হচ্ছে...' : 'Preparing PDF...') : (bn ? 'GST ইনভয়েস ডাউনলোড (PDF)' : 'Download GST invoice (PDF)')}</span>
      </button>
      {err && <p role="alert" className="text-[10px] text-red-700 mt-1">{err}</p>}
      {msg && <p role="status" className="text-[10px] text-[#565F52] mt-1">{msg}</p>}
    </div>
  );
};
