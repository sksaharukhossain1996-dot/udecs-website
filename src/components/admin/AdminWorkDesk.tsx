import React, { useEffect, useState } from 'react';
import { db } from '../../firebase/config';
import { doc, onSnapshot } from 'firebase/firestore';

/* Work Desk: Boss ne 21 Dec 21:30 par kaha tha "jahan main sab dekh sakun kya
   kaam kar raha hai". Ye page sirf data dikhata hai - koi action nahi karta.
   Data Firestore ke admin-only doc productsPrivate/workDesk se aata hai, taaki update
   ke liye build/deploy ki zarurat na pade. Public file nahi hai - bina login koi padh nahi sakta. Sirf Management dashboard ke andar (login ke
   peeche) khulta hai; admin-app.html noindex hai. */

type DeskRow = { name: string; updatedAt: string; status: string };
type DeskData = { updatedAt?: string; running?: DeskRow[]; complete?: DeskRow[]; needsAnswer?: DeskRow[] };

const IST = 'Asia/Kolkata';

function when(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: IST, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true,
  });
}

function Section({ title, hint, tone, rows }: { title: string; hint: string; tone: 'green' | 'sand' | 'gold'; rows: DeskRow[] }) {
  const bar = tone === 'green' ? 'bg-[#3C6656]' : tone === 'gold' ? 'bg-[#CC9A2E]' : 'bg-[#B9BFAE]';
  const chip = tone === 'green'
    ? 'bg-[#E4E8D9] text-[#3C6656]'
    : tone === 'gold'
      ? 'bg-[#FBFAF5] text-[#8A6A1E] border border-[#CC9A2E]/60'
      : 'bg-[#FBFAF5] text-[#565F52] border border-[#CBCFB9]';
  return (
    <section className="bg-white rounded-lg border border-[#CBCFB9] shadow-xs overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#CBCFB9]">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2.5 h-2.5 rounded-full ${bar} shrink-0`} />
          <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider truncate">{title}</h3>
          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${chip}`}>{rows.length}</span>
        </div>
        <span className="text-[11px] text-[#565F52] text-right">{hint}</span>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-6 text-xs text-[#565F52]">Abhi is section me kuch nahi hai.</p>
      ) : (
        <>
          {/* Desktop: table */}
          <div className="hidden sm:block">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F1F0E8] text-[#565F52] uppercase text-[10px]">
                  <th className="px-4 py-2 font-bold w-[38%]">Kaam</th>
                  <th className="px-4 py-2 font-bold w-[18%]">Aakhri update</th>
                  <th className="px-4 py-2 font-bold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#CBCFB9]/50">
                {rows.map((r, i) => (
                  <tr key={`${r.name}-${i}`} className="align-top">
                    <td className="px-4 py-3 font-semibold text-[#0F1913]">{r.name}</td>
                    <td className="px-4 py-3 text-[#565F52] whitespace-nowrap">{when(r.updatedAt)}</td>
                    <td className="px-4 py-3 text-[#0F1913]">{r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: cards */}
          <div className="sm:hidden divide-y divide-[#CBCFB9]/60">
            {rows.map((r, i) => (
              <div key={`${r.name}-m-${i}`} className="px-4 py-3 space-y-1">
                <p className="text-sm font-bold text-[#0F1913]">{r.name}</p>
                <p className="text-[11px] text-[#565F52]">{when(r.updatedAt)}</p>
                <p className="text-xs text-[#0F1913]">{r.status}</p>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export function AdminWorkDesk() {
  const [data, setData] = useState<DeskData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Data sirf Firestore ke admin-only doc se aata hai (productsPrivate/workDesk).
    // Public file nahi hai, isliye bina login koi ise padh nahi sakta.
    const unsub = onSnapshot(doc(db, 'productsPrivate', 'workDesk'), (snap) => {
      if (!snap.exists()) { setData({}); setError(''); setLoading(false); return; }
      const raw = (snap.data() as any)?.json;
      try {
        setData(typeof raw === 'string' ? (JSON.parse(raw) as DeskData) : (raw as DeskData));
        setError('');
      } catch {
        setError('Work Desk data ka format theek nahi hai.');
      }
      setLoading(false);
    }, (e) => {
      setError('Work Desk data sirf owner login ke saath khulta hai. (' + (e?.code || 'permission') + ')');
      setLoading(false);
    });
    return () => unsub();
  }, []);

  return (
    <div className="p-4 sm:p-6 space-y-4 bg-[#EEF0E7] min-h-full">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-heading font-bold text-xl text-[#0F1913]">Work Desk</h2>
          <p className="text-xs text-[#565F52]">Har kaam ka status - running, complete aur jo aapke jawab par ruka hai.</p>
        </div>
        <p className="text-[11px] text-[#565F52]">
          {data?.updatedAt ? 'Aakhri update: ' + when(data.updatedAt) : 'Aakhri update: —'}
        </p>
      </div>

      {loading && <p className="text-sm text-[#565F52]">Load ho raha hai…</p>}
      {error && (
        <p role="alert" className="text-sm text-[#8A2B1E] bg-[#FBFAF5] border border-[#CBCFB9] rounded-lg px-4 py-3">{error}</p>
      )}

      {data && (
        <div className="space-y-4">
          <Section title="Running" hint="abhi chal raha hai" tone="green" rows={data.running || []} />
          <Section title="Complete" hint="aaj / kal khatam hua" tone="sand" rows={data.complete || []} />
          <Section title="Aapka jawab chahiye" hint="Boss ke faisle par ruka hai" tone="gold" rows={data.needsAnswer || []} />
        </div>
      )}
    </div>
  );
}

export default AdminWorkDesk;
