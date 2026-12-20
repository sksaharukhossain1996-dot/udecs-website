import { auth } from './config';
import { ORDER_SERVICE_ORIGIN } from '../customer-stage/orderRuntime';

export type BannerSlot = 'hero-1' | 'hero-2' | 'hero-3';

export const BANNER_SLOTS: { slot: BannerSlot; label: string; hint: string }[] = [
  { slot: 'hero-1', label: 'Hero slide 1', hint: 'Home page ka pehla slide (kitchen / cookware)' },
  { slot: 'hero-2', label: 'Hero slide 2', hint: 'Doosra slide (home essentials)' },
  { slot: 'hero-3', label: 'Hero slide 3', hint: 'Teesra slide (wholesale / B2B)' },
];

export async function listBanners(): Promise<Partial<Record<BannerSlot, string>>> {
  try {
    const res = await fetch(ORDER_SERVICE_ORIGIN + '/api/public/banners', { credentials: 'omit', cache: 'no-store' });
    if (!res.ok) return {};
    const data: any = await res.json().catch(() => null);
    const banners = data?.banners;
    if (!banners || typeof banners !== 'object') return {};
    const out: Partial<Record<BannerSlot, string>> = {};
    for (const { slot } of BANNER_SLOTS) {
      const url = banners[slot];
      if (typeof url === 'string' && url) out[slot] = ORDER_SERVICE_ORIGIN + url + '&v=' + Date.now();
    }
    return out;
  } catch {
    return {};
  }
}

/** Shrinks a chosen photo in the browser so an upload stays small and fast. */
export function readBannerFile(file: File, maxWidth = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      reject(new Error('JPEG, PNG ya WebP photo chuno.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Photo padhi nahi ja saki. Dobara try karo.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Photo kharab lagti hai. Doosri photo chuno.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / (img.width || maxWidth));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.width || maxWidth) * scale));
        canvas.height = Math.max(1, Math.round((img.height || maxWidth) * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(String(reader.result)); return; }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

async function ownerPost(path: string, body: unknown): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Could not save - your session may have expired. Reload and sign in again.');
  let res: Response;
  try {
    res = await fetch(ORDER_SERVICE_ORIGIN + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the server. Check your internet and try again.');
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((data && data.error) || ('Save failed (' + res.status + ')')));
}

export const uploadBanner = (slot: BannerSlot, dataUrl: string) => ownerPost('/api/owner/banner-photo', { slot, dataUrl });
export const removeBanner = (slot: BannerSlot) => ownerPost('/api/owner/banner-remove', { slot });
