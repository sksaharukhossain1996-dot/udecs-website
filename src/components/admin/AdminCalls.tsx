import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from '../../firebase/config';
import { PageExport } from '../../lib/PageExport';
import { refreshStamp } from '../../lib/refreshStatus';

// Boss 26 Dec 2026: "kitna call ho raha hai, kisko, kitna minute, aur kya baat hui - sab live data".
// Reads the Plivo call log the udecs-api worker writes to KV (POST /plivo/incoming -> plivo:call:*).
// Owner-only: the worker checks the Firebase ID token against the owner email list.
// Nothing here writes, dials, or changes an order. Read + recording playback only.

const CALLS_API = 'https://udecs-api.sksaharukhossain1996.workers.dev';
const COST_PER_MIN = 0.38; // Plivo India domestic, both directions (checked 26 Dec 2026)
const PULSE_SEC = 30; // India billing pulse

type CallRow = {
  at?: string;
  timeIst?: string;
  day?: string;
  month?: string;
  caller?: string;
  called?: string;
  business?: string;
  callUuid?: string;
  direction?: string;
  status?: string;
  duration?: number | string;
  recordingUrl?: string;
  hangupCause?: string;
  endedAt?: string;
  source?: string;
  dry?: boolean;
  callerReply?: string;
  summary?: string;
  transcript?: string;
  transcriptStatus?: string;
  transcriptError?: string;
  ownerWhatsApp?: string;
  ownerEmail?: string;
  error?: string;
};

type Totals = { calls: number; answered: number; missed: number; seconds: number };

const emptyTotals = (): Totals => ({ calls: 0, answered: 0, missed: 0, seconds: 0 });

const money = (n: number) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function billedMinutes(sec: number) {
  if (!sec || !Number.isFinite(sec)) return 0;
  return (Math.ceil(sec / PULSE_SEC) * PULSE_SEC) / 60;
}

function phone(v?: string) {
  const raw = String(v || '');
  if (/^\+91\d{10}$/.test(raw)) return '+91 ' + raw.slice(3, 8) + ' ' + raw.slice(8);
  return raw || '-';
}

function durationText(sec: number) {
  if (!sec || !Number.isFinite(sec)) return '-';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m + ':' + (s < 10 ? '0' : '') + s;
}

function statusOf(c: CallRow): { label: string; bg: string; fg: string; bd: string } {
  const s = String(c.status || '').toLowerCase();
  if (c.error) return { label: 'Error', bg: '#fef2f2', fg: '#991b1b', bd: '#fecaca' };
  if (s.includes('miss')) return { label: 'Missed', bg: '#fef2f2', fg: '#991b1b', bd: '#fecaca' };
  if (s.includes('busy')) return { label: 'Busy', bg: '#fffbeb', fg: '#92400e', bd: '#fde68a' };
  if (s.includes('fail') || s.includes('cancel')) return { label: 'Failed', bg: '#fef2f2', fg: '#991b1b', bd: '#fecaca' };
  if (s.includes('progress') || s.includes('ring') || s.includes('live')) return { label: 'Live', bg: '#eff6ff', fg: '#1e3a8a', bd: '#bfdbfe' };
  if (s.includes('answer') || s.includes('complet')) return { label: 'Answered', bg: '#ecfdf5', fg: '#065f46', bd: '#a7f3d0' };
  return { label: c.status || 'Unknown', bg: '#f1f5f9', fg: '#334155', bd: '#e2e8f0' };
}

function istTime(c: CallRow) {
  if (c.timeIst) return c.timeIst;
  const t = Date.parse(String(c.at || ''));
  if (!Number.isFinite(t)) return '-';
  return new Date(t).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function dayKey(c: CallRow) {
  if (c.day) return c.day;
  const t = Date.parse(String(c.at || ''));
  if (!Number.isFinite(t)) return '';
  return new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
}

function recordingId(url?: string) {
  if (!url) return '';
  const clean = String(url).split('?')[0];
  const base = clean.substring(clean.lastIndexOf('/') + 1);
  return base.replace(/\.(mp3|wav)$/i, '');
}

// The worker counters are not documented field-by-field, so read them tolerantly and
// fall back to counting the rows we actually loaded. Never invent a number.
function readTotals(raw: any): Totals | null {
  if (!raw) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return { ...emptyTotals(), calls: raw };
  if (typeof raw !== 'object') return null;
  const n = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const calls = n(raw.calls) ?? n(raw.total) ?? n(raw.count);
  if (calls === undefined) return null;
  const minutes = n(raw.minutes) ?? n(raw.talkMinutes);
  const seconds = n(raw.seconds) ?? (minutes !== undefined ? minutes * 60 : 0);
  return {
    calls,
    answered: n(raw.answered) ?? n(raw.answeredCalls) ?? 0,
    missed: n(raw.missed) ?? n(raw.missedCalls) ?? 0,
    seconds: seconds || 0,
  };
}

export function AdminCalls() {
  const [rows, setRows] = useState<CallRow[]>([]);
  const [numbers, setNumbers] = useState<Array<{ number: string; business?: string }>>([]);
  const [serverTotals, setServerTotals] = useState<{ today: Totals | null; month: Totals | null }>({ today: null, month: null });
  const [nextCursor, setNextCursor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [range, setRange] = useState<'today' | '7d' | 'month'>('today');
  const [business, setBusiness] = useState('');
  const [direction, setDirection] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<CallRow | null>(null);
  const [audio, setAudio] = useState('');
  const [audioMsg, setAudioMsg] = useState('');
  const [audioBusy, setAudioBusy] = useState(false);
  const runId = useRef(0);

  const fromDate = useMemo(() => {
    const d = new Date();
    if (range === 'today') {
      d.setHours(0, 0, 0, 0);
    } else if (range === '7d') {
      d.setDate(d.getDate() - 6);
      d.setHours(0, 0, 0, 0);
    } else {
      d.setDate(1);
      d.setHours(0, 0, 0, 0);
    }
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  }, [range]);

  const load = useCallback(
    async (append = false) => {
      const myRun = ++runId.current;
      setBusy(true);
      setError('');
      setMsg('');
      try {
        const user = auth.currentUser;
        if (!user || !user.emailVerified) throw new Error('Owner sign-in required. Sign in with your UDECS owner account.');
        const token = await user.getIdToken();
        const params = new URLSearchParams();
        params.set('from', fromDate);
        params.set('limit', '100');
        if (business) params.set('business', business);
        if (append && nextCursor) params.set('cursor', nextCursor);
        const res = await fetch(CALLS_API + '/plivo/calls?' + params.toString(), {
          headers: { Authorization: 'Bearer ' + token },
          cache: 'no-store',
          signal: AbortSignal.timeout(15000),
        });
        const data = await res.json().catch(() => ({}));
        if (auth.currentUser?.uid !== user.uid) return;
        if (!res.ok) throw new Error((data && data.error) || 'Calls could not be loaded (' + res.status + ').');
        const calls: CallRow[] = Array.isArray(data.calls) ? data.calls : [];
        if (!Array.isArray(data.calls)) throw new Error('Unexpected answer from the calls service. Nothing shown.');
        if (myRun !== runId.current) return;
        setRows((prev) => (append ? prev.concat(calls) : calls));
        setNumbers(Array.isArray(data.numbers) ? data.numbers : []);
        setServerTotals({ today: readTotals(data.totals?.today), month: readTotals(data.totals?.month) });
        setNextCursor(typeof data.nextCursor === 'string' ? data.nextCursor : '');
        setMsg(refreshStamp(calls.length + (append ? ' more calls' : ' calls'), append ? undefined : calls.length));
      } catch (e: any) {
        if (myRun !== runId.current) return;
        setRows([]);
        setError(String((e && e.message) || e));
      } finally {
        if (myRun === runId.current) setBusy(false);
      }
    },
    [business, fromDate, nextCursor]
  );

  useEffect(() => {
    void load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDate, business]);

  const view = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((c) => {
        const d = dayKey(c);
        if (d && d < fromDate) return false;
        if (direction && String(c.direction || '').toLowerCase() !== direction) return false;
        if (q) {
          const hay = [c.caller, c.called, c.business, c.hangupCause, c.callerReply].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      })
      .sort((a, b) => (Date.parse(String(b.at || '')) || 0) - (Date.parse(String(a.at || '')) || 0));
  }, [rows, direction, search, fromDate]);

  const counted = useMemo(() => {
    const today = dayKey({ at: new Date().toISOString() });
    const monthPrefix = today.slice(0, 7);
    const acc = { today: emptyTotals(), month: emptyTotals() };
    for (const c of rows) {
      const d = dayKey(c);
      const sec = Number(c.duration || 0) || 0;
      const st = String(c.status || '').toLowerCase();
      const answered = st.includes('answer') || st.includes('complet');
      const missed = st.includes('miss');
      const buckets: Totals[] = [];
      if (d === today) buckets.push(acc.today);
      if (d.slice(0, 7) === monthPrefix) buckets.push(acc.month);
      for (const b of buckets) {
        b.calls += 1;
        if (answered) {
          b.answered += 1;
          b.seconds += sec;
        }
        if (missed) b.missed += 1;
      }
    }
    return acc;
  }, [rows]);

  const todayTotals = serverTotals.today || counted.today;
  const monthTotals = serverTotals.month || counted.month;
  const totalsLabel = serverTotals.today || serverTotals.month ? 'server counters' : 'loaded calls only';

  async function playRecording(c: CallRow) {
    setAudio('');
    setAudioMsg('');
    const id = recordingId(c.recordingUrl);
    if (!id) {
      setAudioMsg('This call has no recording.');
      return;
    }
    setAudioBusy(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Session expired. Reload and sign in again.');
      const res = await fetch(CALLS_API + '/plivo/recording/' + encodeURIComponent(id), {
        headers: { Authorization: 'Bearer ' + token },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error((d && d.error) || (res.status === 503 ? 'Recording playback is not enabled yet.' : 'Recording could not be fetched (' + res.status + ').'));
      }
      const blob = await res.blob();
      setAudio(URL.createObjectURL(blob));
    } catch (e: any) {
      setAudioMsg(String((e && e.message) || e));
    } finally {
      setAudioBusy(false);
    }
  }

  function exportCsv() {
    const head = ['Time (IST)', 'Business', 'Direction', 'Number', 'Duration', 'Billed min', 'Est cost (Rs)', 'Status', 'Hangup cause', 'Caller reply', 'Recording', 'Call ID'];
    const cell = (v: any) => '"' + String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';
    const lines = [head.map(cell).join(',')];
    for (const c of view) {
      const num = String(c.direction || '').toLowerCase() === 'outbound' ? c.called : c.caller;
      const sec = Number(c.duration || 0) || 0;
      lines.push(
        [istTime(c), c.business || '', c.direction || '', num, durationText(sec), billedMinutes(sec).toFixed(1), (billedMinutes(sec) * COST_PER_MIN).toFixed(2), statusOf(c).label, c.hangupCause || '', c.callerReply || '', c.recordingUrl ? 'yes' : '', c.callUuid || '']
          .map(cell)
          .join(',')
      );
    }
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'udecs-calls-' + new Date().toISOString().slice(0, 10) + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const th: React.CSSProperties = { textAlign: 'left', padding: '8px 10px', fontSize: 12, color: '#64748b', fontWeight: 600, whiteSpace: 'nowrap' };
  const td: React.CSSProperties = { padding: '9px 10px', fontSize: 13, color: '#0f172a', borderTop: '1px solid #e2e8f0', verticalAlign: 'top' };
  const input: React.CSSProperties = { width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 };
  const card: React.CSSProperties = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px', minWidth: 140, flex: '1 1 150px' };
  const kpiLabel: React.CSSProperties = { fontSize: 11, letterSpacing: '.5px', textTransform: 'uppercase', color: '#64748b', fontWeight: 700 };
  const kpiValue: React.CSSProperties = { fontSize: 22, fontWeight: 800, color: '#0f172a', lineHeight: 1.2, marginTop: 2 };
  const kpiHint: React.CSSProperties = { fontSize: 11.5, color: '#64748b', marginTop: 2 };
  const pill = (s: { bg: string; fg: string; bd: string; label: string }) => (
    <span style={{ background: s.bg, color: s.fg, border: '1px solid ' + s.bd, borderRadius: 999, padding: '2px 8px', fontSize: 11.5, fontWeight: 700 }}>{s.label}</span>
  );

  return (
    <div style={{ padding: 16 }}>
      <style>{`@media(max-width:640px){.calls-table{display:none}.calls-cards{display:block}.calls-kpi{min-width:0!important}.calls-kpi b{font-size:19px!important}}@media(min-width:641px){.calls-cards{display:none}}`}</style>
      <PageExport tab="calls" />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', margin: '4px 0 12px' }}>
        <h2 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>Calls</h2>
        <span style={{ fontSize: 12, color: '#64748b' }}>
          {numbers.length ? numbers.map((n) => (n.business ? n.business + ' \u00b7 ' : '') + n.number).join('  |  ') : 'Plivo voice line'} {' \u00b7 '}talk time billed at {money(COST_PER_MIN)}/min, 30-second pulse
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={exportCsv} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Export CSV</button>
          <button type="button" disabled={busy} onClick={() => void load(false)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>{busy ? 'Loading...' : 'Reload'}</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(165px,1fr))', gap: 10, marginBottom: 12 }}>
        <div className="calls-kpi" style={{ ...card, borderLeft: '3px solid #1d4ed8' }}>
          <div style={kpiLabel}>Today</div>
          <div style={kpiValue}><b style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>{todayTotals.calls}</b></div>
          <div style={kpiHint}>{todayTotals.answered} answered {'\u00b7'} {todayTotals.missed} missed</div>
        </div>
        <div className="calls-kpi" style={card}>
          <div style={kpiLabel}>Today talk time</div>
          <div style={kpiValue}><b style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>{billedMinutes(todayTotals.seconds).toFixed(1)} min</b></div>
          <div style={kpiHint}>approx {money(billedMinutes(todayTotals.seconds) * COST_PER_MIN)}</div>
        </div>
        <div className="calls-kpi" style={card}>
          <div style={kpiLabel}>This month</div>
          <div style={kpiValue}><b style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>{monthTotals.calls}</b></div>
          <div style={kpiHint}>{monthTotals.answered} answered {'\u00b7'} {monthTotals.missed} missed</div>
        </div>
        <div className="calls-kpi" style={card}>
          <div style={kpiLabel}>Month talk time</div>
          <div style={kpiValue}><b style={{ fontSize: 22, fontWeight: 800, color: '#0f172a' }}>{billedMinutes(monthTotals.seconds).toFixed(1)} min</b></div>
          <div style={kpiHint}>approx {money(billedMinutes(monthTotals.seconds) * COST_PER_MIN)}</div>
        </div>
      </div>
      <div style={{ fontSize: 11.5, color: '#64748b', margin: '-6px 0 10px' }}>
        Counts from {totalsLabel}. Cost is an estimate from call duration; Plivo's own invoice is the final figure.
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ display: 'flex', background: '#fff', border: '1px solid #cbd5e1', borderRadius: 999, padding: 3 }}>
          {(['today', '7d', 'month'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              style={{ border: 0, background: range === r ? '#1d4ed8' : 'transparent', color: range === r ? '#fff' : '#475569', borderRadius: 999, padding: '6px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}
            >
              {r === 'today' ? 'Today' : r === '7d' ? '7 days' : 'This month'}
            </button>
          ))}
        </div>
        <select value={business} onChange={(e) => setBusiness(e.target.value)} style={{ ...input, maxWidth: 180 }}>
          <option value="">All businesses</option>
          {(numbers.length ? Array.from(new Set(numbers.map((n) => n.business).filter(Boolean))) : ['UDECS', 'UNICK']).map((b) => (
            <option key={String(b)} value={String(b)}>{String(b)}</option>
          ))}
        </select>
        <select value={direction} onChange={(e) => setDirection(e.target.value)} style={{ ...input, maxWidth: 160 }}>
          <option value="">In + out</option>
          <option value="inbound">Incoming</option>
          <option value="outbound">Outgoing</option>
        </select>
        <input placeholder="Search number or reason..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ ...input, maxWidth: 280 }} />
      </div>

      {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {msg && !error && <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', padding: '10px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{msg}</div>}

      <div className="calls-table" style={{ overflowX: 'auto', background: '#fff', borderRadius: 10, border: '1px solid #e2e8f0' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 880 }}>
          <thead>
            <tr>
              <th style={th}>Time (IST)</th>
              <th style={th}>Business</th>
              <th style={th}>Direction</th>
              <th style={th}>Number</th>
              <th style={th}>Duration</th>
              <th style={th}>Status</th>
              <th style={th}>Caller reply</th>
              <th style={th}>Recording</th>
            </tr>
          </thead>
          <tbody>
            {busy && rows.length === 0 && <tr><td style={td} colSpan={8}>Loading calls...</td></tr>}
            {!busy && view.length === 0 && <tr><td style={td} colSpan={8}>{error ? 'Nothing loaded.' : 'No calls in this range yet.'}</td></tr>}
            {view.map((c, i) => {
              const st = statusOf(c);
              const sec = Number(c.duration || 0) || 0;
              const num = String(c.direction || '').toLowerCase() === 'outbound' ? c.called : c.caller;
              return (
                <tr key={(c.callUuid || '') + i} onClick={() => { setOpen(c); setAudio(''); setAudioMsg(''); }} style={{ cursor: 'pointer' }}>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{istTime(c)}</td>
                  <td style={td}>
                    <span style={{ background: '#eef4f1', border: '1px solid #d3e3dc', color: '#3C6656', borderRadius: 6, padding: '1px 6px', fontSize: 11, fontWeight: 700 }}>{c.business || '-'}</span>
                    {c.dry ? <span style={{ marginLeft: 6, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 6, padding: '1px 6px', fontSize: 10.5, fontWeight: 700 }}>TEST</span> : null}
                  </td>
                  <td style={td}>{String(c.direction || '').toLowerCase() === 'outbound' ? 'Out' : 'In'}</td>
                  <td style={{ ...td, fontWeight: 700, whiteSpace: 'nowrap' }}>{phone(num)}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>{durationText(sec)}</td>
                  <td style={td}>{pill(st)}</td>
                  <td style={{ ...td, color: '#64748b', maxWidth: 220 }}>{c.callerReply ? 'Replied' : '-'}</td>
                  <td style={td}>{c.recordingUrl ? <span style={{ color: '#1d4ed8', fontWeight: 700 }}>Play</span> : '-'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="calls-cards" style={{ marginTop: 2 }}>
        {!busy && view.length === 0 && <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: 14, fontSize: 13, color: '#64748b' }}>{error ? 'Nothing loaded.' : 'No calls in this range yet.'}</div>}
        {view.map((c, i) => {
          const st = statusOf(c);
          const sec = Number(c.duration || 0) || 0;
          const num = String(c.direction || '').toLowerCase() === 'outbound' ? c.called : c.caller;
          return (
            <div key={'m' + (c.callUuid || '') + i} onClick={() => { setOpen(c); setAudio(''); setAudioMsg(''); }} style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '11px 12px', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 15, color: '#0f172a' }}>{phone(num)}</strong>
                <span style={{ fontSize: 11.5, color: '#64748b' }}>{String(c.direction || '').toLowerCase() === 'outbound' ? 'Out' : 'In'}</span>
                <span style={{ marginLeft: 'auto', fontSize: 12, color: '#64748b', fontWeight: 600 }}>{istTime(c)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 7, flexWrap: 'wrap' }}>
                <span style={{ background: '#eef4f1', border: '1px solid #d3e3dc', color: '#3C6656', borderRadius: 6, padding: '1px 6px', fontSize: 11, fontWeight: 700 }}>{c.business || '-'}</span>
                {c.dry ? <span style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 6, padding: '1px 6px', fontSize: 10.5, fontWeight: 700 }}>TEST</span> : null}
                {pill(st)}
                <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>{durationText(sec)}</span>
                {c.recordingUrl ? <span style={{ marginLeft: 'auto', color: '#1d4ed8', fontWeight: 700, fontSize: 12.5 }}>Play</span> : null}
              </div>
            </div>
          );
        })}
      </div>

      {nextCursor && (
        <div style={{ marginTop: 10 }}>
          <button type="button" disabled={busy} onClick={() => void load(true)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>{busy ? 'Loading...' : 'Load older calls'}</button>
        </div>
      )}

      {open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,.45)', display: 'flex', justifyContent: 'flex-end', zIndex: 60 }} onClick={() => setOpen(null)}>
          <div style={{ background: '#fff', width: '100%', maxWidth: 460, height: '100%', overflowY: 'auto', padding: 18 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, color: '#0f172a' }}>
                  {String(open.direction || '').toLowerCase() === 'outbound' ? 'Call to ' : 'Call from '}
                  {phone(String(open.direction || '').toLowerCase() === 'outbound' ? open.called : open.caller)}
                </h3>
                <div style={{ fontSize: 12, color: '#64748b' }}>{istTime(open)} {'\u00b7'} {open.business || '-'} {'\u00b7'} {statusOf(open).label}</div>
              </div>
              <button type="button" onClick={() => setOpen(null)} style={{ marginLeft: 'auto', padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', background: '#fff', fontSize: 13, cursor: 'pointer' }}>Close</button>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <tbody>
                {[
                  ['Direction', String(open.direction || '').toLowerCase() === 'outbound' ? 'Outgoing' : 'Incoming'],
                  ['Our number', phone(String(open.direction || '').toLowerCase() === 'outbound' ? open.caller : open.called)],
                  ['Customer', phone(String(open.direction || '').toLowerCase() === 'outbound' ? open.called : open.caller)],
                  ['Business', open.business || '-'],
                  ['Started', istTime(open)],
                  ['Duration', durationText(Number(open.duration || 0))],
                  ['Billed', billedMinutes(Number(open.duration || 0)).toFixed(1) + ' min, approx ' + money(billedMinutes(Number(open.duration || 0)) * COST_PER_MIN)],
                  ['Status', statusOf(open).label],
                  ['Hangup cause', open.hangupCause || '-'],
                  ['Caller got reply', open.callerReply ? String(open.callerReply) : '-'],
                  ['Owner alerted', [open.ownerWhatsApp ? 'WhatsApp' : '', open.ownerEmail ? 'Email' : ''].filter(Boolean).join(' + ') || '-'],
                  ['Call ID', open.callUuid || '-'],
                ].map(([k, v]) => (
                  <tr key={String(k)}>
                    <td style={{ padding: '5px 0', fontSize: 12, color: '#64748b', width: 130 }}>{k}</td>
                    <td style={{ padding: '5px 0', fontSize: 13, color: '#0f172a', fontWeight: 600, wordBreak: 'break-word' }}>{String(v)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {open.error ? (
              <div style={{ marginTop: 12, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', padding: '10px 12px', borderRadius: 8, fontSize: 13 }}>{open.error}</div>
            ) : null}

            <h4 style={{ margin: '16px 0 8px', fontSize: 12, letterSpacing: '.5px', textTransform: 'uppercase', color: '#64748b' }}>Recording</h4>
            {open.recordingUrl ? (
              <div>
                <button type="button" disabled={audioBusy} onClick={() => void playRecording(open)} style={{ padding: '8px 12px', borderRadius: 8, border: '1px solid #1d4ed8', background: '#1d4ed8', color: '#fff', fontSize: 13, cursor: 'pointer' }}>{audioBusy ? 'Fetching...' : 'Play recording'}</button>
                {audio && <audio controls autoPlay src={audio} style={{ width: '100%', marginTop: 10 }} />}
                {audioMsg && <div style={{ marginTop: 8, background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', padding: '8px 10px', borderRadius: 8, fontSize: 12.5 }}>{audioMsg}</div>}
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>Recording is stored by Plivo (free for 90 days) and played through our worker, so the Plivo password never reaches this screen.</div>
              </div>
            ) : (
              <div style={{ fontSize: 13, color: '#64748b' }}>No recording for this call.</div>
            )}

            <h4 style={{ margin: '16px 0 8px', fontSize: 12, letterSpacing: '.5px', textTransform: 'uppercase', color: '#64748b' }}>What was said</h4>
            {String(open.transcriptStatus || '').toLowerCase() === 'failed' ? (
              <div>
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#991b1b', fontWeight: 600 }}>
                  Transcription failed for this call.{open.transcriptError ? ' ' + open.transcriptError : ' The reason was not recorded.'}
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>The call and its recording are fine. Nothing is filled in to cover the gap.</div>
              </div>
            ) : open.summary || open.transcript ? (
              <div>
                {open.summary ? <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#334155' }}>{open.summary}</div> : null}
                {open.transcript ? (
                  <details style={{ marginTop: 8 }}>
                    <summary style={{ cursor: 'pointer', fontSize: 12.5, color: '#1d4ed8', fontWeight: 700 }}>Full transcript</summary>
                    <div style={{ marginTop: 6, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', fontSize: 12.5, color: '#334155', whiteSpace: 'pre-wrap' }}>{open.transcript}</div>
                  </details>
                ) : null}
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>Made from the recording by Whisper in our worker. Check the transcript before acting on it, especially for Bangla.</div>
              </div>
            ) : (
              <div>
                <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#334155' }}>
                  No transcript for this call yet. {open.recordingUrl ? 'Listen to the recording, or run transcription once it is switched on.' : 'This call has no recording.'}
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 8 }}>Nothing on this screen is generated or guessed. If there is no text here, the call has not been transcribed.</div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminCalls;
