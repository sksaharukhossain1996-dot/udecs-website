import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '../firebase/config';
import { ORDER_SERVICE_ORIGIN } from '../customer-stage/orderRuntime';
import { Users, Search, Download, Upload, Phone, MapPin, CalendarClock, Pencil, Trash2, Plus } from 'lucide-react';
import { UltraModal, UltraField, UltraButton, UltraSection, UltraToast } from '../components/admin/ultra-form/UltraForm';
import '../components/admin/ultra-form/ultra-form.css';
import './leads.css';

/* UNICK Digital Solutions - Leads (Boss, 13 Dec 23:00). UltraForm design language.
   Owner-only list: business leads jinke paas WhatsApp/phone hai. Sab writes worker se, audit ke saath. */

export const LEAD_STATES = ['West Bengal', 'Odisha', 'Jharkhand', 'Bihar', 'Assam', 'Delhi', 'Uttar Pradesh', 'Maharashtra', 'Other'];
export const LEAD_COUNTRIES = ['India', 'Bangladesh', 'Nepal', 'Bhutan', 'Other'];
export const LEAD_TYPES = ['furniture', 'interior', 'tiles', 'kirana', 'hardware', 'sanitary', 'construction', 'electronics', 'other'];
export const LEAD_SOURCES = ['Google Maps', 'JustDial', 'referral', 'khud aaya', 'listing', 'WhatsApp', 'other'];
export const LEAD_STATUSES = ['naya', 'message bheja', 'baat hui', 'client bana', 'nahi chahiye'];

export type Lead = {
  id: string; business: string; contact: string; phone: string; area: string;
  state: string; country: string; businessType: string; source: string;
  status: string; nextFollowUp: string; note: string;
};

export const blankLead = (): Lead => ({
  id: '', business: '', contact: '', phone: '', area: '',
  state: 'West Bengal', country: 'India', businessType: 'furniture', source: 'listing',
  status: 'naya', nextFollowUp: '', note: '',
});

/* Boss ki di hui 4 leads - phone numbers bilkul waise hi, jaise bheje gaye. */
export const SEED_LEADS: Lead[] = [
  { id: 'LEAD-seed-1', business: 'BERA Interior Decoration', contact: '', phone: '8918713128', area: 'Rasan, Egra', state: 'West Bengal', country: 'India', businessType: 'interior', source: 'listing', status: 'naya', nextFollowUp: '', note: '' },
  { id: 'LEAD-seed-2', business: "Dey's Furniture", contact: '', phone: '8509059342', area: 'SDO Office Road, Egra', state: 'West Bengal', country: 'India', businessType: 'furniture', source: 'listing', status: 'naya', nextFollowUp: '', note: '' },
  { id: 'LEAD-seed-3', business: 'New Loknath Furniture', contact: 'Gurupada Hazra', phone: '9564304619', area: 'Central Bus Stand ke paas, Egra', state: 'West Bengal', country: 'India', businessType: 'furniture', source: 'listing', status: 'naya', nextFollowUp: '', note: '' },
  { id: 'LEAD-seed-4', business: 'Pahari Construction', contact: '', phone: '9167076202', area: 'Khar Bazar, Egra', state: 'West Bengal', country: 'India', businessType: 'tiles', source: 'listing', status: 'naya', nextFollowUp: '', note: 'Orientbell Tiles' },
];

const digits = (v: string) => String(v || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
const today = () => new Date().toISOString().slice(0, 10);

export function validateLead(f: Lead, all: Lead[]): { errors: Partial<Record<keyof Lead, string>>; warns: Partial<Record<keyof Lead, string>> } {
  const errors: Partial<Record<keyof Lead, string>> = {};
  const warns: Partial<Record<keyof Lead, string>> = {};
  if (f.business.trim().length < 2) errors.business = 'Business / dukaan ka naam likhiye.';
  const ph = digits(f.phone);
  if (!ph) errors.phone = 'WhatsApp number daaliye - isi par baat hogi.';
  else if (!/^\d{10}$/.test(ph)) errors.phone = 'Phone 10 ank ka hota hai - aapne ' + ph.length + ' ank daale.';
  else {
    const dup = all.find((r) => r.id !== f.id && digits(r.phone) === ph);
    if (dup) warns.phone = 'Ye number pehle se "' + dup.business + '" me hai.';
  }
  if (f.nextFollowUp && !/^\d{4}-\d{2}-\d{2}$/.test(f.nextFollowUp)) errors.nextFollowUp = 'Follow-up date sahi chuniye.';
  if (f.note.length > 600) errors.note = 'Note 600 akshar se chhota rakhiye.';
  return { errors, warns };
}

async function ownerFetch(path: string, init?: RequestInit) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Owner sign-in required. Reload and sign in again.');
  const r = await fetch(ORDER_SERVICE_ORIGIN + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, ...(init?.headers || {}) },
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((d && d.error) || ('Request failed (' + r.status + ')'));
  return d as any;
}

const LeadForm: React.FC<{
  initial: Lead; all: Lead[]; saving: boolean; saveError?: string;
  onClose: () => void; onSubmit: (l: Lead) => void;
}> = ({ initial, all, saving, saveError, onClose, onSubmit }) => {
  const [f, setF] = useState<Lead>(initial);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const { errors, warns } = useMemo(() => validateLead(f, all), [f, all]);
  const set = (p: Partial<Lead>) => setF((prev) => ({ ...prev, ...p }));
  const show = (k: keyof Lead) => (submitted || touched[k as string]) && errors[k] ? errors[k] : undefined;

  const submit = () => {
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    onSubmit({ ...f, phone: digits(f.phone) });
  };

  return (
    <UltraModal
      title={f.id ? 'Edit lead' : 'Add lead'}
      subtitle="Business ki ek row. Phone wahi rakhiye jo WhatsApp par hai - usi par baat hogi."
      icon={<Users size={20} />}
      onClose={onClose}
      footer={<>
        <UltraButton onClick={onClose} disabled={saving}>Cancel</UltraButton>
        <UltraButton variant="primary" loading={saving} onClick={submit}>{saving ? 'Saving...' : (f.id ? 'Save changes' : 'Save lead')}</UltraButton>
      </>}
    >
      {saveError ? <p className="uf-warn" style={{ marginBottom: 14 }}><span>{saveError}</span></p> : null}
      <UltraSection label="Business" />
      <div className="uf-grid">
        <UltraField label="Business / dukaan ka naam" htmlFor="ld-biz" required span2 error={show('business')}
          hint={f.business ? undefined : 'Jaise "Dey\'s Furniture" - jis naam se pehchanenge.'}>
          <input id="ld-biz" className="uf-input" value={f.business} aria-invalid={show('business') ? true : undefined}
            placeholder="e.g. Dey's Furniture"
            onChange={(e) => set({ business: e.target.value })} onBlur={() => setTouched((t) => ({ ...t, business: true }))} />
        </UltraField>
        <UltraField label="Contact person" htmlFor="ld-contact" hint="Khali chhod sakte hain - malik ka naam pata ho to likhiye.">
          <input id="ld-contact" className="uf-input" value={f.contact} placeholder="e.g. Gurupada Hazra"
            onChange={(e) => set({ contact: e.target.value })} />
        </UltraField>
        <UltraField label="Phone (WhatsApp)" htmlFor="ld-phone" required error={show('phone')} warn={warns.phone}
          hint={digits(f.phone) ? digits(f.phone).length + '/10 ank' : '10 ank, +91 ke bina.'}>
          <input id="ld-phone" className="uf-input" value={f.phone} inputMode="numeric" aria-invalid={show('phone') ? true : undefined}
            placeholder="e.g. 9876543210"
            onChange={(e) => set({ phone: e.target.value.replace(/[^\d\s+]/g, '') })}
            onBlur={() => setTouched((t) => ({ ...t, phone: true }))} />
        </UltraField>
        <UltraField label="Area / city" htmlFor="ld-area" hint="Jahan dukaan hai - jaise Rasan, Egra.">
          <input id="ld-area" className="uf-input" value={f.area} placeholder="e.g. Khar Bazar, Egra"
            onChange={(e) => set({ area: e.target.value })} />
        </UltraField>
        <UltraField label="Business type" htmlFor="ld-type">
          <select id="ld-type" className="uf-select" value={f.businessType} onChange={(e) => set({ businessType: e.target.value })}>
            {LEAD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </UltraField>
        <UltraField label="State" htmlFor="ld-state">
          <select id="ld-state" className="uf-select" value={f.state} onChange={(e) => set({ state: e.target.value })}>
            {LEAD_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </UltraField>
        <UltraField label="Country" htmlFor="ld-country">
          <select id="ld-country" className="uf-select" value={f.country} onChange={(e) => set({ country: e.target.value })}>
            {LEAD_COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </UltraField>
      </div>

      <div className="uf-divider" />
      <UltraSection label="Follow-up" />
      <div className="uf-grid">
        <UltraField label="Source" htmlFor="ld-source" hint="Lead kahan se aaya.">
          <select id="ld-source" className="uf-select" value={f.source} onChange={(e) => set({ source: e.target.value })}>
            {LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </UltraField>
        <UltraField label="Status" htmlFor="ld-status">
          <select id="ld-status" className="uf-select" value={f.status} onChange={(e) => set({ status: e.target.value })}>
            {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </UltraField>
        <UltraField label="Next follow-up" htmlFor="ld-next" error={show('nextFollowUp')} hint="Khali chhodein to list me 'date nahi' dikhega.">
          <input id="ld-next" type="date" className="uf-input" value={f.nextFollowUp}
            onChange={(e) => set({ nextFollowUp: e.target.value })} />
        </UltraField>
        <UltraField label="Note" htmlFor="ld-note" span2 error={show('note')} hint="Kuch khaas - jaise kaun sa brand ya kya chahiye.">
          <textarea id="ld-note" className="uf-textarea" value={f.note} placeholder="e.g. Orientbell Tiles ka dealer"
            onChange={(e) => set({ note: e.target.value })} />
        </UltraField>
      </div>
    </UltraModal>
  );
};

export const Leads: React.FC<{ previewRows?: Lead[] }> = ({ previewRows }) => {
  const preview = Array.isArray(previewRows);
  const [rows, setRows] = useState<Lead[]>(previewRows || []);
  const [loaded, setLoaded] = useState(preview);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Lead | null>(null);
  const [del, setDel] = useState<Lead | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [areaFilter, setAreaFilter] = useState('all');
  const [sortByFollowUp, setSortByFollowUp] = useState(true);
  const importRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    if (preview) return;
    setError('');
    try {
      const d = await ownerFetch('/api/owner/leads', { method: 'GET' });
      const list: Lead[] = (d.leads || []).map((r: any) => ({
        id: r.id, business: r.business || '', contact: r.contact || '', phone: r.phone || '', area: r.area || '',
        state: r.state || 'West Bengal', country: r.country || 'India', businessType: r.businessType || 'other',
        source: r.source || 'listing', status: r.status || 'naya', nextFollowUp: r.nextFollowUp || '', note: r.note || '',
      }));
      if (list.length === 0) {
        // Pehli baar: Boss ki 4 di hui leads seed karo (fixed id, dobara nahi banti).
        for (const s of SEED_LEADS) await ownerFetch('/api/owner/leads-save', { method: 'POST', body: JSON.stringify(s) });
        const again = await ownerFetch('/api/owner/leads', { method: 'GET' });
        setRows((again.leads || []).map((r: any) => ({ ...r })));
      } else {
        setRows(list);
      }
      setLoaded(true);
    } catch (e: any) {
      setError(String(e?.message || e));
      setLoaded(true);
    }
  }, [preview]);

  useEffect(() => { void load(); }, [load]);

  const save = async (lead: Lead) => {
    setBusy(true); setError('');
    try {
      const id = lead.id || ('LEAD-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6));
      await ownerFetch('/api/owner/leads-save', { method: 'POST', body: JSON.stringify({ ...lead, id }) });
      setForm(null);
      setToast(lead.id ? 'Lead update ho gaya - server par save.' : 'Naya lead save ho gaya.');
      if (!preview) await load(); else setRows((r) => (lead.id ? r.map((x) => (x.id === lead.id ? { ...lead, id } : x)) : [{ ...lead, id }, ...r]));
    } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); }
  };

  const remove = async () => {
    if (!del) return;
    setBusy(true); setError('');
    try {
      await ownerFetch('/api/owner/leads-delete', { method: 'POST', body: JSON.stringify({ id: del.id }) });
      setDel(null); setToast('Lead list se hata diya (record audit me rahega).');
      if (!preview) await load(); else setRows((r) => r.filter((x) => x.id !== del.id));
    } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); }
  };

  const areas = useMemo(() => Array.from(new Set(rows.map((r) => r.area).filter(Boolean))).sort(), [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (status !== 'all' && r.status !== status) return false;
      if (stateFilter !== 'all' && r.state !== stateFilter) return false;
      if (areaFilter !== 'all' && r.area !== areaFilter) return false;
      if (!q) return true;
      return [r.business, r.contact, r.phone, r.area, r.note, r.businessType].some((v) => String(v || '').toLowerCase().includes(q));
    });
    if (sortByFollowUp) {
      list = [...list].sort((a, b) => {
        const av = a.nextFollowUp || '9999-12-31', bv = b.nextFollowUp || '9999-12-31';
        return av.localeCompare(bv);
      });
    }
    return list;
  }, [rows, search, status, stateFilter, areaFilter, sortByFollowUp]);

  const counts = useMemo(() => {
    const t = today();
    return {
      fresh: rows.filter((r) => r.status === 'naya').length,
      due: rows.filter((r) => r.nextFollowUp && r.nextFollowUp <= t && r.status !== 'client bana' && r.status !== 'nahi chahiye').length,
      won: rows.filter((r) => r.status === 'client bana').length,
    };
  }, [rows]);

  const exportCsv = () => {
    const head = ['business', 'contact', 'phone', 'area', 'state', 'country', 'businessType', 'source', 'status', 'nextFollowUp', 'note'];
    const cell = (v: any) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const csv = [head.join(','), ...visible.map((r) => head.map((h) => cell((r as any)[h])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'udecs-leads-' + today() + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    setToast(visible.length + ' lead CSV me export ho gayi.');
  };

  const importCsv = async (file: File) => {
    setBusy(true); setError('');
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) throw new Error('CSV me header ke baad kam se kam ek row chahiye.');
      const split = (line: string) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)!.map((c) => c.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim());
      const head = split(lines[0]).map((h) => h.toLowerCase());
      const idx = (k: string) => head.indexOf(k.toLowerCase());
      let added = 0, skipped = 0;
      for (const line of lines.slice(1)) {
        const c = split(line);
        const lead: Lead = {
          ...blankLead(),
          business: c[idx('business')] || '',
          contact: c[idx('contact')] || '',
          phone: c[idx('phone')] || '',
          area: c[idx('area')] || '',
          state: c[idx('state')] || 'West Bengal',
          country: c[idx('country')] || 'India',
          businessType: c[idx('businesstype')] || 'other',
          source: c[idx('source')] || 'listing',
          status: c[idx('status')] || 'naya',
          nextFollowUp: c[idx('nextfollowup')] || '',
          note: c[idx('note')] || '',
        };
        if (Object.keys(validateLead(lead, rows).errors).length) { skipped++; continue; }
        const id = 'LEAD-imp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
        await ownerFetch('/api/owner/leads-save', { method: 'POST', body: JSON.stringify({ ...lead, id }) });
        added++;
      }
      setToast(added + ' lead import hui' + (skipped ? ', ' + skipped + ' row chhod di (naam ya phone galat)' : '') + '.');
      if (!preview) await load();
    } catch (e: any) { setError(String(e?.message || e)); } finally { setBusy(false); if (importRef.current) importRef.current.value = ''; }
  };

  return (
    <div className="ld-wrap">
      <UltraToast key={toast} message={toast} onDone={() => setToast('')} />

      <header className="ld-head">
        <div>
          <p className="ld-kicker">UNICK DIGITAL SOLUTIONS</p>
          <h2>Leads</h2>
          <p className="ld-sub">Dukaan-wise lead list. Phone wahi jo WhatsApp par hai - usi par baat hoti hai.</p>
        </div>
        <div className="ld-actions">
          <input ref={importRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importCsv(f); }} />
          <button type="button" className="ld-btn" onClick={() => importRef.current?.click()} disabled={busy}><Upload size={15} /> Import CSV</button>
          <button type="button" className="ld-btn" onClick={exportCsv} disabled={busy || !rows.length}><Download size={15} /> Export CSV</button>
          <button type="button" className="ld-btn ld-btn-primary" onClick={() => setForm(blankLead())} disabled={busy}><Plus size={15} /> Add lead</button>
        </div>
      </header>

      <div className="ld-counters">
        <div className="ld-count"><span>{counts.fresh}</span><small>naye lead</small></div>
        <div className="ld-count ld-count-warn"><span>{counts.due}</span><small>follow-up aaj / overdue</small></div>
        <div className="ld-count ld-count-ok"><span>{counts.won}</span><small>client bane</small></div>
        <div className="ld-count"><span>{rows.length}</span><small>total</small></div>
      </div>

      <div className="ld-filters">
        <label className="ld-search"><Search size={15} /><input value={search} placeholder="Naam, phone, area ya note se khojein" onChange={(e) => setSearch(e.target.value)} /></label>
        <select className="ld-sel" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Sab status</option>
          {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="ld-sel" value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
          <option value="all">Sab state</option>
          {LEAD_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="ld-sel" value={areaFilter} onChange={(e) => setAreaFilter(e.target.value)}>
          <option value="all">Sab area</option>
          {areas.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <label className="ld-check"><input type="checkbox" checked={sortByFollowUp} onChange={(e) => setSortByFollowUp(e.target.checked)} /> Follow-up date se sort</label>
      </div>

      {error ? <p className="uf-warn" style={{ margin: '10px 0' }}><span>{error}</span></p> : null}
      {!loaded ? <p className="ld-empty">Load ho raha hai...</p> : null}

      {loaded && !visible.length ? <p className="ld-empty">Is view me koi lead nahi. "Add lead" se naya jodein.</p> : null}

      {visible.length ? (
        <div className="ld-tablewrap">
          <table className="ld-table">
            <thead>
              <tr>
                <th>Business</th><th>Contact</th><th>Phone</th><th>Area / city</th><th>State</th><th>Country</th>
                <th>Type</th><th>Source</th><th>Status</th><th>Follow-up</th><th>Note</th><th></th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td data-label="Business"><b>{r.business}</b></td>
                  <td data-label="Contact">{r.contact || <span className="ld-muted">-</span>}</td>
                  <td data-label="Phone"><a href={'tel:+91' + r.phone} className="ld-phone"><Phone size={13} />{r.phone}</a></td>
                  <td data-label="Area / city"><span className="ld-area"><MapPin size={13} />{r.area || '-'}</span></td>
                  <td data-label="State">{r.state}</td>
                  <td data-label="Country">{r.country}</td>
                  <td data-label="Type"><span className="ld-tag">{r.businessType}</span></td>
                  <td data-label="Source"><span className="ld-tag ld-tag-soft">{r.source}</span></td>
                  <td data-label="Status"><span className={'ld-status ld-status-' + r.status.replace(/\s+/g, '-')}>{r.status}</span></td>
                  <td data-label="Follow-up">{r.nextFollowUp ? <span className={'ld-due' + (r.nextFollowUp <= today() ? ' ld-due-now' : '')}><CalendarClock size={13} />{r.nextFollowUp}</span> : <span className="ld-muted">-</span>}</td>
                  <td data-label="Note">{r.note || <span className="ld-muted">-</span>}</td>
                  <td className="ld-row-actions">
                    <button type="button" title="Edit" onClick={() => setForm({ ...r })} disabled={busy}><Pencil size={14} /></button>
                    <button type="button" title="Delete" onClick={() => setDel(r)} disabled={busy}><Trash2 size={14} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {form ? (
        <LeadForm initial={form} all={rows} saving={busy} saveError={error}
          onClose={() => setForm(null)} onSubmit={(l) => void save(l)} />
      ) : null}

      {del ? (
        <UltraModal title="Lead hata dein?" subtitle="List se hat jayega, record audit me rahega." icon={<Trash2 size={19} />}
          onClose={() => setDel(null)}
          footer={<>
            <UltraButton onClick={() => setDel(null)} disabled={busy}>Cancel</UltraButton>
            <UltraButton variant="primary" loading={busy} onClick={() => void remove()}>Haan, hata dein</UltraButton>
          </>}>
          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6 }}>
            <b>{del.business}</b> | {del.phone} | {del.area || 'area nahi'}<br />
            Ye row list se hat jayegi. Koi WhatsApp message ya call nahi jaata.
          </p>
        </UltraModal>
      ) : null}
    </div>
  );
};
