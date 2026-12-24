// Read-only reader for the owner money records (expenses, suppliers, accounts, transactions).
// These Firestore collections have no client read rule, so the dashboard reads them through
// the read-only udecs-money-api worker: verified owner sign-in, no write path.
import { auth } from '../firebase/config';

export const MONEY_API_ORIGIN = 'https://udecs-money-api.sksaharukhossain1996.workers.dev';

export async function loadMoneyRecords<T>(path: string): Promise<T[]> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Sign in again to load these records.');
  const res = await fetch(MONEY_API_ORIGIN + path, {
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Records could not be loaded (' + res.status + ')');
  const data: any = await res.json().catch(() => ({}));
  const rows = Array.isArray(data && data.rows) ? data.rows : [];
  return rows.filter((r: any) => r && r.deleted !== true) as T[];
}
