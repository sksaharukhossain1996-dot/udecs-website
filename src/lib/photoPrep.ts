// Shared photo preparation for the management dashboard. Photos are stored on the
// product document itself (compressed JPEG data URLs), so no storage bucket is needed.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 110000;

export function isPreparedPhoto(value: string) {
  return /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(value) && value.length <= MAX_PHOTO_BYTES;
}

export async function preparePhoto(file: File): Promise<string> {
  if (!PHOTO_TYPES.includes(file.type) || file.size > 10000000) throw Error('Use JPG, PNG or WebP photos, up to10MB each.');
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [.8, .65, .5, .35]) {
    const data = canvas.toDataURL('image/jpeg', quality);
    if (data.length <= MAX_PHOTO_BYTES) return data;
  }
  throw Error('Photo is too detailed. Choose a smaller photo.');
}

export async function preparePhotos(files: File[]): Promise<string[]> {
  if (files.length > MAX_PHOTOS) throw Error('Choose up to6 photos.');
  const out: string[] = [];
  for (const file of files) out.push(await preparePhoto(file));
  return out;
}
