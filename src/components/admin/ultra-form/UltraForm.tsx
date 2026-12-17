import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, X } from 'lucide-react';
import './ultra-form.css';

/* UDECS Management - Ultra form design language (Boss, 13 Dec: "saare forms Ultra class").
   Har form yahi parts use karega, isliye sab jagah same button, same error style, same spacing. */

export const UltraModal: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, subtitle, icon, onClose, children, footer }) => (
  <div className="uf-scrim" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="uf-card" role="dialog" aria-modal="true" aria-label={title}>
      <div className="uf-head">
        {icon ? <span className="uf-head-icon">{icon}</span> : null}
        <div>
          <h3>{title}</h3>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        <button type="button" className="btn btn-secondary uf-x" onClick={onClose} aria-label="Close"><X size={17} /></button>
      </div>
      <div className="uf-body">{children}</div>
      {footer ? <div className="uf-foot">{footer}</div> : null}
    </div>
  </div>
);

export const UltraSection: React.FC<{ label: string }> = ({ label }) => (
  <p className="uf-section">{label}</p>
);

export const UltraField: React.FC<{
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  warn?: string;
  span2?: boolean;
  children: React.ReactNode;
}> = ({ label, htmlFor, required, hint, error, warn, span2, children }) => (
  <div className={`uf-field${span2 ? ' uf-span2' : ''}`}>
    <label className="uf-label" htmlFor={htmlFor}>
      {label}
      {required ? <span className="uf-req">*</span> : null}
    </label>
    {children}
    {error ? (
      <p className="uf-err" role="alert"><AlertCircle size={13} style={{ marginTop: 2, flex: '0 0 auto' }} /> {error}</p>
    ) : hint ? (
      <p className="uf-hint">{hint}</p>
    ) : null}
    {warn && !error ? <p className="uf-warn"><AlertCircle size={13} style={{ marginTop: 2, flex: '0 0 auto' }} /> <span>{warn}</span></p> : null}
  </div>
);

export const UltraButton: React.FC<{
  variant?: 'primary' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  type?: 'button' | 'submit';
  onClick?: () => void;
  children: React.ReactNode;
}> = ({ variant = 'ghost', loading, disabled, type = 'button', onClick, children }) => (
  <button
    type={type}
    className={`uf-btn uf-btn-${variant}`}
    disabled={disabled || loading}
    aria-busy={loading ? true : undefined}
    onClick={onClick}
  >
    {loading ? <span className="uf-spin" style={{ borderTopColor: variant === 'primary' ? '#2a1600' : '#f59625' }} /> : null}
    {children}
  </button>
);

export const UltraToast: React.FC<{ message: string; onDone?: () => void; ms?: number }> = ({ message, onDone, ms = 3200 }) => {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => done.current && done.current(), ms);
    return () => clearTimeout(t);
  }, [message, ms]);
  if (!message) return null;
  return <div className="uf-toast" role="status"><i />{message}</div>;
};

/* ---------------- IFSC lookup ----------------
   IFSC hi ek cheez hai jo bahar jaati hai (free public API, koi key nahi). Baaki koi field
   network par nahi jaata. API na chale to local bank-prefix list se bank ka naam aata hai
   (branch offline nahi mil sakta - us waqt helper text batata hai ki branch khud bharein). */
const BANK_BY_PREFIX: Record<string, string> = {
  HDFC: 'HDFC Bank', ICIC: 'ICICI Bank', SBIN: 'State Bank of India', UTIB: 'Axis Bank',
  KKBK: 'Kotak Mahindra Bank', YESB: 'Yes Bank', IDFB: 'IDFC First Bank', PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda', CNRB: 'Canara Bank', UBIN: 'Union Bank of India', IOBA: 'Indian Overseas Bank',
  BKID: 'Bank of India', CBIN: 'Central Bank of India', UCBA: 'UCO Bank', PSIB: 'Punjab & Sind Bank',
  IDIB: 'Indian Bank', ANDB: 'Andhra Bank', ALLA: 'Allahabad Bank', CORP: 'Corporation Bank',
  VYSA: 'Vijaya Bank', DENA: 'Dena Bank', ORBC: 'Oriental Bank of Commerce', SYNB: 'Syndicate Bank',
  INDB: 'IndusInd Bank', RATN: 'RBL Bank', FDRL: 'Federal Bank', SIBL: 'South Indian Bank',
  KVBL: 'Karur Vysya Bank', CIUB: 'City Union Bank', TMBL: 'Tamilnad Mercantile Bank',
  JSBP: 'Janata Sahakari Bank', HSBC: 'HSBC', CITI: 'Citibank', SCBL: 'Standard Chartered',
  AUBL: 'AU Small Finance Bank', ESFB: 'Equitas Small Finance Bank', UJVN: 'Ujjivan Small Finance Bank',
  IPOS: 'India Post Payments Bank', AIRP: 'Airtel Payments Bank', PYTM: 'Paytm Payments Bank',
  FINO: 'Fino Payments Bank', JAKA: 'J&K Bank', KARB: 'Karnataka Bank', DLXB: 'Dhanlaxmi Bank',
  DCBL: 'DCB Bank', BDBL: 'Bandhan Bank', CSBK: 'CSB Bank', NESF: 'North East Small Finance Bank',
  SVCB: 'SVC Co-operative Bank', SRCB: 'Saraswat Co-operative Bank', PMCB: 'Punjab & Maharashtra Co-op Bank',
};

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

export type IfscInfo = { bank: string; branch: string; city?: string; source: 'api' | 'local' };

export function ifscBankFromCode(code: string): string {
  const c = String(code || '').toUpperCase();
  return c.length >= 4 ? BANK_BY_PREFIX[c.slice(0, 4)] || '' : '';
}

export async function lookupIfsc(code: string, signal?: AbortSignal): Promise<IfscInfo | null> {
  const c = String(code || '').toUpperCase().trim();
  if (!IFSC_RE.test(c)) return null;
  try {
    const r = await fetch('https://ifsc.razorpay.com/' + c, { signal, headers: { accept: 'application/json' } });
    if (r.ok) {
      const j: any = await r.json();
      const bank = String(j.BANK || '').trim();
      const branch = String(j.BRANCH || '').trim();
      if (bank) return { bank, branch, city: String(j.CITY || j.CENTRE || '').trim() || undefined, source: 'api' };
    }
  } catch { /* offline / API down - local list se kaam chalega */ }
  const local = ifscBankFromCode(c);
  return local ? { bank: local, branch: '', source: 'local' } : null;
}

export const UltraIfscState: React.FC<{ info: IfscInfo | null }> = ({ info }) => {
  if (!info) return null;
  return (
    <span className="uf-chip" title={info.branch ? info.bank + ' - ' + info.branch : info.bank}>
      <Check size={12} />
      <span>{info.bank}{info.branch ? ' — ' + info.branch : ' — branch khud bharein'}</span>
    </span>
  );
};

export const useToast = () => {
  const [toast, setToast] = useState('');
  const show = (m: string) => setToast(m);
  const clear = () => setToast('');
  return { toast, show, clear };
};
