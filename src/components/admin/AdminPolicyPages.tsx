import React, { useEffect, useState } from 'react';
import { FileText, Save, ExternalLink, RefreshCw } from 'lucide-react';
import { POLICY_PAGES, PolicyId, fetchPublicPolicy, savePolicyPage } from '../../firebase/policyService';

/**
 * Policy page editor: shipping, returns, terms and payment text live in Firestore
 * (doc per page) and the storefront reads the same text through the public API.
 * Blank body = the page keeps its built-in text, so an empty save can never
 * publish an empty policy to customers.
 */
export const AdminPolicyPages: React.FC = () => {
  const [active, setActive] = useState<PolicyId>('shipping');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | 'saved' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');

  const load = async (id: PolicyId) => {
    setStatus('loading');
    setMessage('');
    const page = await fetchPublicPolicy(id);
    setTitle(page?.title || '');
    setBody(page?.body || '');
    setUpdatedAt(page?.updatedAt || '');
    setStatus('ready');
    if (!page) setMessage('Is page ka koi saved text nahi hai - site abhi built-in text dikha rahi hai.');
  };

  useEffect(() => { void load(active); }, [active]);

  const save = async () => {
    setStatus('saving');
    setMessage('');
    try {
      await savePolicyPage({ id: active, title: title.trim(), body });
      setStatus('saved');
      setUpdatedAt(new Date().toISOString());
      setMessage('Save ho gaya - site par agle 1 minute me dikhega.');
    } catch (e) {
      setStatus('error');
      setMessage(e instanceof Error ? e.message : 'Save failed.');
    }
  };

  const meta = POLICY_PAGES.find((p) => p.id === active)!;

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#FBFAF5] border border-[#CBCFB9] p-5 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CBCFB9] pb-2">
          <h4 className="font-bold text-sm font-heading text-[#0F1913] flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#A87C1F]" /> Policy pages (site par wahi text dikhega)
          </h4>
          <a href={meta.path} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-[#3C6656] underline flex items-center gap-1">
            <ExternalLink className="w-3.5 h-3.5" /> Page kholo
          </a>
        </div>

        <div className="flex flex-wrap gap-2">
          {POLICY_PAGES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setActive(p.id)}
              className={`px-3 py-1.5 rounded border text-[11px] font-bold ${active === p.id ? 'bg-[#182620] text-white border-[#182620]' : 'bg-white text-[#565F52] border-[#CBCFB9]'}`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div>
          <label className="block font-bold mb-1 text-[#182620]">Page title</label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            placeholder={meta.label}
            className="w-full bg-white border border-[#CBCFB9] rounded p-2.5 focus:border-[#A87C1F] focus:outline-none"
          />
        </div>

        <div>
          <label className="block font-bold mb-1 text-[#182620]">Page text</label>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={16}
            maxLength={20000}
            placeholder={'Ek line = ek paragraph. Khaali chhodo to page apna built-in text dikhata rahega.'}
            className="w-full bg-white border border-[#CBCFB9] rounded p-2.5 font-mono text-[11px] leading-6 focus:border-[#A87C1F] focus:outline-none"
          />
          <p className="mt-1 text-[10px] text-[#565F52]">{body.length} / 20000 characters · {body.split('\n').filter((l) => l.trim()).length} paragraph</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void save()}
            disabled={status === 'saving' || status === 'loading' || !title.trim()}
            className="px-4 py-2 rounded bg-[#182620] text-white font-bold disabled:opacity-50 flex items-center gap-2"
          >
            <Save className="w-3.5 h-3.5" /> {status === 'saving' ? 'Save ho raha hai...' : 'Save page'}
          </button>
          <button
            type="button"
            onClick={() => void load(active)}
            className="px-3 py-2 rounded border border-[#CBCFB9] bg-white font-bold text-[#565F52] flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reload
          </button>
          {updatedAt && <span className="text-[10px] text-[#565F52]">Last saved: {new Date(updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</span>}
        </div>

        {message && (
          <p className={`text-[11px] font-bold ${status === 'error' ? 'text-[#B3261E]' : 'text-[#3C6656]'}`} role="status">{message}</p>
        )}
      </div>
    </div>
  );
};
