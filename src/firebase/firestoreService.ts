import { requiresExternalGoogleBrowser } from './googleSignInEnvironment';
import { ORDER_SERVICE_ORIGIN } from '../customer-stage/orderRuntime';
import {prepareIndexMutation} from '../../public/catalog-index-core.mjs';
import { validateFulfilment } from '../lib/orderEmailSafety';
import {
  collection,
  orderBy,
  limit,
  query,
  doc,
  getDocs,
  getDoc,
  getDocFromServer,
  setDoc,
  updateDoc,
  runTransaction,
  deleteDoc,
  onSnapshot,
} from 'firebase/firestore';
import { db, auth, googleProvider } from './config';

// Boss 6:22 PM item 1: settings / company / audit log writes owner-only worker se.
async function ownerWrite(path: string, body: any): Promise<any> {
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
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((data && (data as any).error) || ('Save failed (' + res.status + ')')));
  return data;
}
import { signInWithPopup, signOut, GoogleAuthProvider, User } from 'firebase/auth';
import { handleFirestoreError, OperationType } from './errors';
import { subscribeToProductsDelta } from './productSync';
import { Product, Order, SiteContent, CompanyInfo, AuditLog } from '../types';
import { clearGmailToken } from '../services/gmailService';

// Admin bootstrap emails
export const ADMIN_EMAILS = [
  'sksaharukhossain1996@gmail.com',
  'ecommerceunickdigital@gmail.com',
];
export const ADMIN_EMAIL = 'sksaharukhossain1996@gmail.com';

export const isAuthorizedAdminEmail = (email?: string | null): boolean => {
  if (!email) return false;
  return ADMIN_EMAILS.includes(email.toLowerCase());
};

export interface B2BInquiry {
  id: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email?: string;
  gstin?: string;
  category?: string;
  estVolume?: string;
  notes?: string;
  status: 'new' | 'contacted' | 'quoted' | 'closed';
  createdAt: string;
}

// -------------------------------------------------------------
// Authentication Helpers
// -------------------------------------------------------------
export async function signInWithGoogle(): Promise<User | null> {
  if (requiresExternalGoogleBrowser(navigator.userAgent, location.protocol, location.hostname)) {
    throw Object.assign(new Error('Open staff Google sign-in in your normal browser.'), {code: 'auth/external-browser-required'});
  }
  try {
    const result = await signInWithPopup(auth, googleProvider);
    // Staff identity is not Gmail authorization. Mailbox consent stays separate.
    return result.user;
  } catch (error) {
    console.error('Google Sign-In Error:', error);
    throw error;
  }
}

export async function logOutFirebase(): Promise<void> {
  try {
    await signOut(auth);
    clearGmailToken();
  } catch (error) {
    console.error('Firebase Sign-Out Error:', error);
    throw error;
  }
}

// -------------------------------------------------------------
// Products Service
// -------------------------------------------------------------
export async function fetchProductsFromFirestore(): Promise<Product[]> {
  const path = 'products';
  try {
    const querySnapshot = await getDocs(collection(db, path));
    const items: Product[] = [];
    querySnapshot.forEach((docSnap) => {
      items.push({ id: docSnap.id, ...(docSnap.data() as Omit<Product, 'id'>) });
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToProducts(
  onUpdate: (products: Product[]) => void,
  onError?: (err: any) => void
) {
  return subscribeToProductsDelta(onUpdate, () => {}, () => subscribeToProductsFull(onUpdate, onError));
}

export function subscribeToProductsFull(
  onUpdate: (products: Product[]) => void,
  onError?: (err: any) => void
) {
  const path = 'products';
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  const load = async () => {
    if (stopped) return;
    try {
      const snapshot = await getDocs(collection(db, path));
      if (stopped) return;
      const items: Product[] = [];
      snapshot.forEach((docSnap) => {
        items.push({ id: docSnap.id, ...(docSnap.data() as Omit<Product, 'id'>) });
      });
      onUpdate(items);
    } catch (error) {
      if (stopped) return;
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  };
  void load();
  // Bounded fallback only: one read, then a slow refresh. A collection-wide listener here
  // multiplied Firestore reads across every open tab and device.
  timer = setInterval(() => { void load(); }, 5 * 60 * 1000);
  return () => { stopped = true; if (timer) clearInterval(timer); };
}


import { PRODUCT_PRIVATE_FIELDS, splitProductFields } from '../lib/productPrivacy';

export async function saveProductToFirestore(product: Product): Promise<void> {
  const path = `products/${product.id}`;
  try {
    const fields = {
      name: product.name,
      nameBn: product.nameBn || product.name,
      nameHi: product.nameHi || product.name,
      category: product.category,
      sku: product.sku,
      hsn: product.hsn,
      price: Number(product.price),
      wholesalePrice: Number(product.wholesalePrice || 0),
      minWholesaleQty: Number(product.minWholesaleQty || 1),
      stock: Number(product.stock),
      minStockAlert: Number(product.minStockAlert || 5),
      rating: Number(product.rating || 5),
      reviewsCount: Number(product.reviewsCount || 1),
      imageIcon: product.imageIcon || 'i-pot',
      imageUrl: product.imageUrl || '',
      productLink: product.productLink || '',
      description: product.description || '',
      descriptionBn: product.descriptionBn || '',
      gstRate: Number(product.gstRate || 18),
      featured: Boolean(product.featured),
      ...(product.supplier ? { supplier: product.supplier, supplierInStock: product.supplierInStock === true, stockManaged: product.stockManaged !== false, shippingMode: product.shippingMode || '', gstExtra: product.gstExtra === true, minimumOrderQty: product.minimumOrderQty || 1, quantityStep: product.quantityStep || 1, sourceCheckedAt: product.sourceCheckedAt || '', sourceRate: product.sourceRate || 0, hsnBasis: product.hsnBasis || '' } : {}),
      updatedAt: new Date().toISOString(),
    };
    await runTransaction(db, async tx => {
      const ref=doc(db,'products',product.id), before=await tx.get(ref);
      const { pub, priv } = splitProductFields(fields);
      const indexWrite=await prepareIndexMutation(tx,db,doc,product.id,before.exists()?before.data():null,pub);
      tx.set(ref,pub);
      tx.set(doc(db,'productsPrivate',product.id),priv,{merge:true});
      indexWrite();
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProductFromFirestore(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await runTransaction(db,async tx=>{const ref=doc(db,'products',productId);const before=await tx.get(ref);if(!before.exists())return;const indexWrite=await prepareIndexMutation(tx,db,doc,productId,before.data(),null);tx.delete(ref);tx.delete(doc(db,'productsPrivate',productId));indexWrite();});
    window.dispatchEvent(new Event('udecs-products-resync'));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// -------------------------------------------------------------
// Orders Service
// -------------------------------------------------------------
export async function saveOrderToFirestore(order: Order): Promise<void> {
  const path = `orders/${order.id}`;
  try {
    await setDoc(doc(db, 'orders', order.id), {
      customerName: order.customerName,
      customerEmail: order.customerEmail || '',
      customerPhone: order.customerPhone,
      shippingAddress: order.shippingAddress,
      city: order.city || '',
      state: order.state || '',
      pincode: order.pincode || '',
      gstin: order.gstin || '',
      items: order.items || [],
      subtotal: Number(order.subtotal || 0),
      taxableAmount: Number(order.taxableAmount || 0),
      cgst: Number(order.cgst || 0),
      sgst: Number(order.sgst || 0),
      igst: Number(order.igst || 0),
      totalGst: Number(order.totalGst || 0),
      shippingFee: Number(order.shippingFee || 0),
      totalAmount: Number(order.totalAmount),
      currency: order.currency || 'INR',
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      payuTxnId: order.payuTxnId || '',
      orderStatus: order.orderStatus,
      trackingNumber: order.trackingNumber || '',
      courierName: order.courierName || '',
      createdAt: order.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateOrderStatusInFirestore(
  orderId: string,
  status: Order['orderStatus'],
  trackingNumber?: string,
  courierName?: string
): Promise<void> {
  const path = `orders/${orderId}`;
  try {
    const updates: Record<string, any> = {
      orderStatus: status,
      updatedAt: new Date().toISOString(),
    };
    if (trackingNumber !== undefined) updates.trackingNumber = trackingNumber;
    if (courierName !== undefined) updates.courierName = courierName;
    await runTransaction(db, async (transaction) => {
      const ref = doc(db, 'orders', orderId);
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists()) throw new Error('This order is not on the server.');
      validateFulfilment({ ...snapshot.data(), id: snapshot.id } as Order, status);
      transaction.update(ref, updates);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function getServerOrder(orderId: string): Promise<Order | null> {
  const snapshot = await getDocFromServer(doc(db, 'orders', orderId));
  return snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } as Order : null;
}

export function subscribeToOrders(
  onUpdate: (orders: Order[]) => void,
  onError?: (err: any) => void
) {
  // Firestore reads are billed per document. The dashboard only needs the newest
  // orders, so the listener is capped instead of pulling the whole collection on
  // every open. Older orders stay reachable through the paged order routes.
  const recentOrders = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200));
  return onSnapshot(recentOrders, { includeMetadataChanges: true }, (snapshot) => {
    // Cached/local writes are not a verified server order list.
    if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    onUpdate(snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as Order));
  }, error => { onUpdate([]); onError?.(error); });
}

// -------------------------------------------------------------
// Site Content CMS Service
// -------------------------------------------------------------
export async function fetchSiteContentFromFirestore(): Promise<SiteContent | null> {
  const path = 'siteContent/main';
  try {
    const docSnap = await getDoc(doc(db, 'siteContent', 'main'));
    if (docSnap.exists()) {
      return docSnap.data() as SiteContent;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export type WhatsAppReplyLanguage = 'auto' | 'en' | 'hinglish' | 'hi';

/** Store-wide language for every WhatsApp reply to a customer (Boss 15 Dec). Default English. */
export async function fetchWhatsAppReplyLanguage(): Promise<WhatsAppReplyLanguage> {
  try {
    const res = await fetch(ORDER_SERVICE_ORIGIN + '/api/public/whatsapp-language');
    const data = await res.json().catch(() => ({}));
    const stored = String((data && (data as any).languageMode) || 'en');
    return (['auto', 'en', 'hinglish', 'hi'] as string[]).includes(stored) ? (stored as WhatsAppReplyLanguage) : 'en';
  } catch {
    return 'en';
  }
}

export async function saveWhatsAppReplyLanguage(mode: WhatsAppReplyLanguage): Promise<void> {
  await ownerWrite('/api/owner/whatsapp-language', { languageMode: mode });
}

export async function saveSiteContentToFirestore(content: SiteContent): Promise<void> {
  await ownerWrite('/api/owner/site-content-save', { data: content });
}

// -------------------------------------------------------------
// Company Info Service
// -------------------------------------------------------------
export async function fetchCompanyFromFirestore(): Promise<CompanyInfo | null> {
  const path = 'company/info';
  try {
    const docSnap = await getDoc(doc(db, 'company', 'info'));
    if (docSnap.exists()) {
      return docSnap.data() as CompanyInfo;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveCompanyToFirestore(info: CompanyInfo): Promise<void> {
  await ownerWrite('/api/owner/company-save', { data: info });
}

// -------------------------------------------------------------
// Inquiries (B2B Wholesale) Service
// -------------------------------------------------------------
export async function submitInquiryToFirestore(inquiry: Omit<B2BInquiry, 'id' | 'createdAt' | 'status'>): Promise<string> {
  const id = `INQ-${Date.now()}`;
  const path = `inquiries/${id}`;
  try {
    await setDoc(doc(db, 'inquiries', id), {
      businessName: inquiry.businessName,
      contactPerson: inquiry.contactPerson,
      phone: inquiry.phone,
      email: inquiry.email || '',
      gstin: inquiry.gstin || '',
      category: inquiry.category || 'wholesale',
      estVolume: inquiry.estVolume || '',
      notes: inquiry.notes || '',
      status: 'new',
      createdAt: new Date().toISOString(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

// -------------------------------------------------------------
// Audit Logs Service
// -------------------------------------------------------------
export async function saveAuditLogInFirestore(log: AuditLog): Promise<void> {
  await ownerWrite('/api/owner/audit-log-save', {
    id: log.id,
    data: {
      timestamp: log.timestamp,
      user: log.user,
      role: log.role,
      action: log.action,
      module: log.module || 'SYSTEM',
      details: log.details,
      ip: log.ip || '127.0.0.1',
    },
  });
}
