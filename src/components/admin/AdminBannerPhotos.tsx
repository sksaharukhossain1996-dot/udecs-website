import React, { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Upload, Trash2, ExternalLink } from 'lucide-react';
import { BANNER_SLOTS, BannerSlot, listBanners, readBannerFile, removeBanner, uploadBanner } from '../../firebase/bannerService';

/**
 * Banner photos for the three home-page hero slides. A slot with no photo keeps
 * the built-in artwork, so the home page can never go blank because of a
 * missing upload.
 */
export const AdminBannerPhotos: React.FC = () => {
  const [banners, setBanners] = useState<Partial<Record<BannerSlot, string>>>({});
  const [busy, setBusy] = useState<BannerSlot | ''>('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});

  const load = async () => {
    const list = await listBanners();
    setBanners(list);
  };

  useEffect(() => { void load(); }, []);

  const pick = async (slot: BannerSlot, file: File | null) => {
    if (!file) return;
    setBusy(slot);
    setError(false);
    setMessage('');
    try {
      const dataUrl = await readBannerFile(file);
      await uploadBanner(slot, dataUrl);
      setMessage(`${slot} photo save ho gayi - site par agle 1 minute me dikhegi.`);
      await load();
    } catch (e) {
      setError(true);
      setMessage(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy('');
      const input = inputs.current[slot];
      if (input) input.value = '';
    }
  };

  const remove = async (slot: BannerSlot) => {
    if (!confirm(`${slot} ki photo hata dein? Slide apni purani artwork dikhayega.`)) return;
    setBusy(slot);
    setError(false);
    try {
      await removeBanner(slot);
      setMessage(`${slot} photo hata di.`);
      await load();
    } catch (e) {
      setError(true);
      setMessage(e instanceof Error ? e.message : 'Remove failed.');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="bg-[#FBFAF5] border border-[#CBCFB9] p-5 rounded-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#CBCFB9] pb-2">
          <h4 className="font-bold text-sm font-heading text-[#0F1913] flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#A87C1F]" /> Banner photos (home page ke 3 slides)
          </h4>
          <a href="/" target="_blank" rel="noreferrer" className="text-[11px] font-bold text-[#3C6656] underline flex items-center gap-1">
            <ExternalLink className="w-3.5 h-3.5" /> Home page kholo
          </a>
        </div>

        <p className="text-[11px] text-[#565F52]">
          Photo na daalo to slide apni purani artwork dikhata rahega. Photo 5 MB se kam, JPEG/PNG/WebP. Upload par photo apne aap 1600px chaudai par chhoti ho jati hai.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {BANNER_SLOTS.map(({ slot, label, hint }) => (
            <div key={slot} className="bg-white border border-[#CBCFB9] rounded-lg p-3 space-y-2">
              <p className="font-bold text-[#182620]">{label}</p>
              <p className="text-[10px] text-[#565F52]">{hint}</p>
              <div className="h-28 rounded border border-dashed border-[#CBCFB9] overflow-hidden flex items-center justify-center bg-[#F5F6EF]">
                {banners[slot] ? (
                  <img src={banners[slot]} alt={`${label} preview`} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[10px] text-[#565F52] px-2 text-center">Koi photo nahi - built-in artwork chal raha hai</span>
                )}
              </div>
              <input
                ref={(el) => { inputs.current[slot] = el; }}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={(e) => void pick(slot, e.target.files?.[0] || null)}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => inputs.current[slot]?.click()}
                  disabled={busy === slot}
                  className="px-3 py-1.5 rounded bg-[#182620] text-white font-bold disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> {busy === slot ? 'Upload...' : banners[slot] ? 'Badlo' : 'Photo daalo'}
                </button>
                {banners[slot] && (
                  <button
                    type="button"
                    onClick={() => void remove(slot)}
                    disabled={busy === slot}
                    className="px-2 py-1.5 rounded border border-[#CBCFB9] bg-white text-[#B3261E] font-bold disabled:opacity-50"
                    title="Photo hatao"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {message && <p className={`text-[11px] font-bold ${error ? 'text-[#B3261E]' : 'text-[#3C6656]'}`} role="status">{message}</p>}
      </div>
    </div>
  );
};
