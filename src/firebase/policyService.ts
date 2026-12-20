import { auth } from './config';
import { ORDER_SERVICE_ORIGIN } from '../customer-stage/orderRuntime';

export type PolicyId = 'shipping' | 'returns' | 'terms' | 'payment';

export interface PolicyPage {
  id: PolicyId;
  title: string;
  body: string;
  updatedAt?: string;
}

export const POLICY_PAGES: { id: PolicyId; label: string; path: string }[] = [
  { id: 'shipping', label: 'Shipping & Delivery', path: '/shipping-policy.html' },
  { id: 'returns', label: 'Returns & Refunds', path: '/return-refund-policy.html' },
  { id: 'terms', label: 'Terms & Conditions', path: '/terms-and-conditions.html' },
  { id: 'payment', label: 'Payment Policy', path: '/payment-policy.html' },
];

export async function fetchPublicPolicy(id: PolicyId): Promise<PolicyPage | null> {
  try {
    const res = await fetch(ORDER_SERVICE_ORIGIN + '/api/public/policy?id=' + encodeURIComponent(id), { credentials: 'omit', cache: 'no-store' });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    const page = data?.policy;
    if (!page || typeof page.body !== 'string') return null;
    return { id, title: String(page.title || ''), body: String(page.body || ''), updatedAt: page.updatedAt };
  } catch {
    return null;
  }
}

export async function savePolicyPage(page: { id: PolicyId; title: string; body: string }): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Could not save - your session may have expired. Reload and sign in again.');
  let res: Response;
  try {
    res = await fetch(ORDER_SERVICE_ORIGIN + '/api/owner/policy-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(page),
    });
  } catch {
    throw new Error('Could not reach the server. Check your internet and try again.');
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((data && data.error) || ('Save failed (' + res.status + ')')));
}
