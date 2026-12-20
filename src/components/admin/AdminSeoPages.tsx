import React, { useEffect, useState } from 'react';
import { Search, Save, ExternalLink, RefreshCw } from 'lucide-react';
import { SEO_PAGES, SeoMap, SeoPageId, fetchSeo, saveSeo } from '../../firebase/seoService';

const EMPTY: SeoMap = {};

/**
 * Per-page SEO: title and description for the home, shop, B2B and product pages.
 * Saved text overrides the built-in tags; a blank field leaves the page's own
 * title/description in place, so a half-filled form cannot blank the search result.
 */
export const AdminSeoPages: React.FC = () => {
  const [form, setForm] = useState<SeoMap>(EMPTY);
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving'>('loading');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  const load = async () => {
    setStatus('loading');
    const seo = await fetchSeo(true);
    setForm(seo);
    setStatus('ready');
    if (!seo || !Object.keys(seo).length) setMessage('Abhi koi SEO text saved nahi hai - site apne purane title/description dikha rahi hai.');
  };

  useEffect(() => { void load(); }, []);

  const set = (id: SeoPageId, key: 'title' | 'description', value: string) => {
    setForm((f) => ({ ...f, [id]: { title: f[id]?.title || '', description: f[id]?.description || '', [key]: value } }));
  };

  const save = async () => {
    setStatus('saving');
    setError(false);
    setMessage('');
    try {
      await saveSeo(form);
      setStatus('ready');
      setMessage('Save ho gaya - site par agle 1 minute me naya title/description dikhega.');
    } catch (e) {
      setStatus('ready');
      setError(true);
      setMessage(e instanceof Error ? e.message : 'Save failed.');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#FBFAF5] border border-[#CBCFB9] p-5 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CBCFB9] pb-2">
          <h4 className="font-bold text-sm font-heading text-[#0F1913] flex items-center gap-2">
            <Search className="w-4 h-4 text-[#A87C1F]" /> Page SEO (Google me kya dikhega)
          </h4>
          <button type="button" onClick={() => void load()} className="text-[11px] font-bold text-[#3C6656] underline flex items-center gap-1">
            <RefreshCw className="w-3.5 h-3.5" /> Reload
          </button>
        </div>

        <p className="text-[11px] text-[#565F52]">
          Khaali chhodne par page apna purana title/description dikhata rahega. Product pages ke liye template me {'{name}'} aur {'{price}'} likh sakte hain.
        </p>

        {SEO_PAGES.map((page) => (
          <div key={page.id} className="bg-white border border-[#CBCFB9] rounded-lg p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-[#182620]">{page.label} <span className="font-normal text-[10px] text-[#565F52]">- {page.hint}</span></p>
              {page.path !== '/products/' && (
                <a href={page.path} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-[#3C6656] underline flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" /> kholo
                </a>
              )}
            </div>
            <input
              type="text"
              value={form[page.id]?.title || ''}
              onChange={(e) => set(page.id, 'title', e.target.value)}
              maxLength={200}
              placeholder="Page title (60-65 characters best)"
              className="w-full bg-white border border-[#CBCFB9] rounded p-2 focus:border-[#A87C1F] focus:outline-none"
            />
            <textarea
              value={form[page.id]?.description || ''}
              onChange={(e) => set(page.id, 'description', e.target.value)}
              rows={2}
              maxLength={400}
              placeholder="Page description (150-160 characters best)"
              className="w-full bg-white border border-[#CBCFB9] rounded p-2 focus:border-[#A87C1F] focus:outline-none"
            />
            <p className="text-[10px] text-[#565F52]">
              {(form[page.id]?.title || '').length}/200 title · {(form[page.id]?.description || '').length}/400 description
            </p>
          </div>
        ))}

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void save()}
            disabled={status === 'saving' || status === 'loading'}
            className="px-4 py-2 rounded bg-[#182620] text-white font-bold disabled:opacity-50 flex items-center gap-2"
          >
            <Save className="w-3.5 h-3.5" /> {status === 'saving' ? 'Save ho raha hai...' : 'Save SEO'}
          </button>
        </div>

        {message && <p className={`text-[11px] font-bold ${error ? 'text-[#B3261E]' : 'text-[#3C6656]'}`} role="status">{message}</p>}
      </div>
    </div>
  );
};
