import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Landmark } from 'lucide-react';
import { UltraModal, UltraField, UltraButton, UltraSection, IFSC_RE, lookupIfsc, ifscBankFromCode, UltraIfscState, type IfscInfo } from './ultra-form/UltraForm';

/* Add / Edit account - Ultra form (Boss, 13 Dec). Pehla form jo naye design language par hai;
   baaki forms (customer, product, order, expense, staff, quotation) isi pattern par aayenge. */

export const ACCOUNT_TYPES = ['Current', 'Savings', 'OD', 'Cash', 'UPI', 'Wallet', 'Loan'];
const BANK_TYPES = ['Current', 'Savings', 'OD', 'Loan'];

export type AccountDraft = {
  id: string; name: string; holder: string; accountNumber: string; type: string;
  ifsc: string; branch: string; openingBalance: string; openingDate: string; note: string; active: boolean;
};

export const emptyAccountDraft = (): AccountDraft => ({
  id: '', name: '', holder: '', accountNumber: '', type: 'Current',
  ifsc: '', branch: '', openingBalance: '', openingDate: new Date().toISOString().slice(0, 10), note: '', active: true,
});

type Errors = Partial<Record<keyof AccountDraft, string>>;

export function validateAccount(f: AccountDraft, existing: { id: string; name?: string; accountNumber?: string; ifsc?: string }[]): { errors: Errors; warns: Errors } {
  const errors: Errors = {};
  const warns: Errors = {};
  const isBank = BANK_TYPES.includes(f.type);
  const name = f.name.trim();
  if (name.length < 2) errors.name = 'Bank ya account ka naam likhiye (kam se kam 2 akshar).';
  else if (name.length > 120) errors.name = 'Naam 120 akshar se chhota rakhiye.';

  if (isBank) {
    const num = f.accountNumber.replace(/\s+/g, '');
    if (!num) errors.accountNumber = 'Account number daaliye - bank account ke bina entry adhuri rahegi.';
    else if (!/^\d+$/.test(num)) errors.accountNumber = 'Account number me sirf ank (0-9) chalte hain.';
    else if (num.length < 9 || num.length > 18) errors.accountNumber = 'Account number 9 se 18 ank ka hota hai - aapne ' + num.length + ' ank daale.';

    const ifsc = f.ifsc.trim().toUpperCase();
    if (!ifsc) errors.ifsc = 'IFSC daaliye (jaise HDFC0001234).';
    else if (!IFSC_RE.test(ifsc)) errors.ifsc = 'IFSC 11 akshar ka hota hai: 4 akshar + 0 + 6 (jaise HDFC0001234).';
  }

  const bal = f.openingBalance.trim();
  if (bal && !/^-?\d+(\.\d{1,2})?$/.test(bal)) errors.openingBalance = 'Opening balance sirf number me likhiye (jaise 25000 ya 25000.50).';
  if (f.openingDate && !/^\d{4}-\d{2}-\d{2}$/.test(f.openingDate)) errors.openingDate = 'Opening date sahi format me chuniye.';

  const numKey = f.accountNumber.replace(/\s+/g, '');
  const dupNum = numKey ? existing.find((a) => a.id !== f.id && String(a.accountNumber || '').replace(/\s+/g, '') === numKey) : undefined;
  const dupName = existing.find((a) => a.id !== f.id && String(a.name || '').trim().toLowerCase() === name.toLowerCase());
  if (dupNum) warns.accountNumber = 'Ye account number pehle se "' + String(dupNum.name || '') + '" me hai. Dubara save karne par do entry ban jayengi.';
  else if (dupName) warns.name = 'Isi naam ka account pehle se hai. Naam alag rakhiye (jaise HDFC Current - 2) taaki pehchaan ho.';

  return { errors, warns };
}

export const AccountForm: React.FC<{
  initial: AccountDraft;
  existing: { id: string; name?: string; accountNumber?: string; ifsc?: string }[];
  saving: boolean;
  saveError?: string;
  onClose: () => void;
  onSubmit: (payload: AccountDraft) => void;
}> = ({ initial, existing, saving, saveError, onClose, onSubmit }) => {
  const [f, setF] = useState<AccountDraft>(initial);
  const [touched, setTouched] = useState<Partial<Record<keyof AccountDraft, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [info, setInfo] = useState<IfscInfo | null>(null);
  const [looking, setLooking] = useState(false);
  const autoName = useRef('');
  const autoBranch = useRef('');

  const { errors, warns } = useMemo(() => validateAccount(f, existing), [f, existing]);
  const isBank = BANK_TYPES.includes(f.type);

  const set = (patch: Partial<AccountDraft>) => setF((prev) => ({ ...prev, ...patch }));
  const show = (k: keyof AccountDraft) => (submitted || touched[k]) && errors[k] ? errors[k] : undefined;

  /* IFSC daalte hi bank + branch apne aap. Sirf IFSC bahar jaata hai (public API), koi doosra field nahi. */
  useEffect(() => {
    const code = f.ifsc.trim().toUpperCase();
    if (!isBank) { setInfo(null); return; }
    if (!IFSC_RE.test(code)) { setInfo(null); return; }
    const ctrl = new AbortController();
    let alive = true;
    setLooking(true);
    lookupIfsc(code, ctrl.signal)
      .then((res) => {
        if (!alive) return;
        setInfo(res);
        if (res) {
          setF((prev) => {
            const next = { ...prev };
            if (!prev.name.trim() || prev.name === autoName.current) { next.name = res.bank; autoName.current = res.bank; }
            if (res.branch && (!prev.branch.trim() || prev.branch === autoBranch.current)) { next.branch = res.branch; autoBranch.current = res.branch; }
            return next;
          });
        }
      })
      .catch(() => { if (alive) setInfo(ifscBankFromCode(code) ? { bank: ifscBankFromCode(code), branch: '', source: 'local' } : null); })
      .finally(() => { if (alive) setLooking(false); });
    return () => { alive = false; ctrl.abort(); };
  }, [f.ifsc, isBank]);

  const submit = () => {
    setSubmitted(true);
    if (Object.keys(errors).length > 0) return;
    onSubmit({ ...f, ifsc: f.ifsc.trim().toUpperCase(), accountNumber: f.accountNumber.replace(/\s+/g, '') });
  };

  const bankHint = isBank
    ? 'Bank account ke liye account number aur IFSC zaroori hai.'
    : 'Cash / UPI / Wallet me bank details nahi lagti - sirf naam aur balance.';

  return (
    <UltraModal
      title={f.id ? 'Edit account' : 'Add account'}
      subtitle="Bank, cash aur wallet accounts yahan se jodein. Save karte hi balance opening se count hoga."
      icon={<Landmark size={20} />}
      onClose={onClose}
      footer={
        <>
          <UltraButton onClick={onClose} disabled={saving}>Cancel</UltraButton>
          <UltraButton variant="primary" loading={saving} onClick={submit}>{saving ? 'Saving...' : (f.id ? 'Save changes' : 'Save account')}</UltraButton>
        </>
      }
    >
      {saveError ? <p className="uf-warn" style={{ marginBottom: 14 }}><span>{saveError}</span></p> : null}

      <UltraField label="Account type" htmlFor="uf-type" required hint={bankHint}>
        <select id="uf-type" className="uf-select" value={f.type}
          onChange={(e) => set({ type: e.target.value, ...(BANK_TYPES.includes(e.target.value) ? {} : { accountNumber: '', ifsc: '', branch: '' }) })}>
          {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </UltraField>

      <div className="uf-divider" />
      <UltraSection label="Account details" />
      <div className="uf-grid">
        <UltraField label="Bank / account name" htmlFor="uf-name" required span2
          error={show('name')} warn={warns.name}
          hint={f.name.trim() ? undefined : 'Jaise "HDFC Current" ya "Cash counter" - jo aap roz pehchanenge.'}>
          <input id="uf-name" className="uf-input" value={f.name} aria-invalid={show('name') ? true : undefined}
            placeholder="e.g. HDFC Current"
            onChange={(e) => set({ name: e.target.value })} onBlur={() => setTouched((t) => ({ ...t, name: true }))} />
        </UltraField>

        <UltraField label="Account holder" htmlFor="uf-holder" hint="Jis naam par account khula hai (cheque/verification ke liye).">
          <input id="uf-holder" className="uf-input" value={f.holder} placeholder="e.g. UDECS Commerce Solutions"
            onChange={(e) => set({ holder: e.target.value })} />
        </UltraField>

        {isBank ? (
          <UltraField label="Account number" htmlFor="uf-acc" required
            error={show('accountNumber')} warn={warns.accountNumber}
            hint={f.accountNumber ? f.accountNumber.replace(/\s+/g, '').length + ' ank' : '9 se 18 ank. Sirf ank, koi space ya - nahi.'}>
            <input id="uf-acc" className="uf-input" value={f.accountNumber} inputMode="numeric" aria-invalid={show('accountNumber') ? true : undefined}
              placeholder="e.g. 50100234567890"
              onChange={(e) => set({ accountNumber: e.target.value.replace(/[^\d\s]/g, '') })}
              onBlur={() => setTouched((t) => ({ ...t, accountNumber: true }))} />
          </UltraField>
        ) : null}

        {isBank ? (
          <UltraField label="IFSC" htmlFor="uf-ifsc" required
            error={show('ifsc')}
            hint="11 akshar: 4 bank + 0 + 6. Daalte hi bank aur branch apne aap bhar jaate hain.">
            <div className="uf-affix">
              <input id="uf-ifsc" className="uf-input" value={f.ifsc} maxLength={11} aria-invalid={show('ifsc') ? true : undefined}
                placeholder="e.g. HDFC0001234" style={{ textTransform: 'uppercase', letterSpacing: 1 }}
                onChange={(e) => set({ ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })}
                onBlur={() => setTouched((t) => ({ ...t, ifsc: true }))} />
              {looking ? <span className="uf-affix-right"><span className="uf-spin" /></span> : null}
            </div>
          </UltraField>
        ) : null}

        {isBank ? (
          <UltraField label="Branch" htmlFor="uf-branch" hint={info && !info.branch ? 'IFSC se branch nahi mila - khud likh dijiye.' : 'IFSC daalne par apne aap bhar jata hai.'}>
            <input id="uf-branch" className="uf-input" value={f.branch} placeholder="e.g. NARIMAN POINT"
              onChange={(e) => { autoBranch.current = ''; set({ branch: e.target.value }); }} />
          </UltraField>
        ) : null}

        {isBank && info ? <div className="uf-span2"><UltraIfscState info={info} /></div> : null}
      </div>

      <div className="uf-divider" />
      <UltraSection label="Opening balance" />
      <div className="uf-grid">
        <UltraField label="Opening balance" htmlFor="uf-bal" error={show('openingBalance')}
          hint="Aaj jitna balance hai. Khali chhodne par 0 mana jayega.">
          <div className="uf-affix">
            <span className="uf-affix-prefix">₹</span>
            <input id="uf-bal" className="uf-input" value={f.openingBalance} inputMode="decimal" aria-invalid={show('openingBalance') ? true : undefined}
              placeholder="0"
              onChange={(e) => set({ openingBalance: e.target.value.replace(/[^\d.\-]/g, '') })}
              onBlur={() => setTouched((t) => ({ ...t, openingBalance: true }))} />
          </div>
        </UltraField>
        <UltraField label="Opening date" htmlFor="uf-baldate" error={show('openingDate')} hint="Is tareekh se balance gina jayega.">
          <input id="uf-baldate" type="date" className="uf-input" value={f.openingDate}
            onChange={(e) => set({ openingDate: e.target.value })} />
        </UltraField>
      </div>

      <div className="uf-divider" />
      <div className="uf-grid">
        <UltraField label="Note" htmlFor="uf-note" span2 hint="Kuch khaas ho to likh dein - sirf aapke liye, kisi ko nahi dikhta.">
          <textarea id="uf-note" className="uf-textarea" value={f.note} placeholder="e.g. Salary account, chequebook 2 blocks"
            onChange={(e) => set({ note: e.target.value })} />
        </UltraField>
        <label className="uf-check uf-span2">
          <input type="checkbox" checked={f.active !== false} onChange={(e) => set({ active: e.target.checked })} />
          <span><b>Active account</b><br /><span style={{ fontSize: 11.5, color: '#7a8ba0' }}>Band karne par list me dikhega par nayi entry me nahi.</span></span>
        </label>
      </div>
    </UltraModal>
  );
};
