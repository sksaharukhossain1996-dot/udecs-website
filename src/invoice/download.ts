// Downloads the two-page GST invoice PDF (welcome card + tax invoice).
import { saveExport } from '../lib/exportFile';
import type { InvoiceVariant } from './pdf';
import type { CompanyInfo, Order } from '../types';

// The PDF engine (jsPDF + the welcome-card artwork) loads only when someone
// actually downloads an invoice, so it stays out of the storefront bundle.
const knownNumbers: Record<string, string> = {};

/**
 * The order service owns the counter (UDS-<YYYYMMDD>/<serial>) and stores the
 * number on the order. Ask it first; if it is not reachable (older deployment,
 * or an admin session that is not a customer) fall back to whatever the order
 * document already carries, then to the legacy reference.
 */
async function invoiceNumberForDownload(order: Order): Promise<string> {
  const { storedInvoiceNumber } = await import('./pdf');
  const stored = storedInvoiceNumber(order) || knownNumbers[order.id] || '';
  if (stored) return stored;
  try {
    const { customerOrderClient } = await import('../customer-stage/orderRuntime');
    const client = customerOrderClient() as unknown as { invoiceNumber?: (id: string) => Promise<{ invoiceNumber?: string }> };
    if (typeof client.invoiceNumber !== 'function') return '';
    const res = await client.invoiceNumber(order.id);
    const value = res && typeof res.invoiceNumber === 'string' ? res.invoiceNumber : '';
    const { isInvoiceNumber } = await import('./number');
    if (isInvoiceNumber(value)) {
      knownNumbers[order.id] = value;
      return value;
    }
  } catch {
    // numbering endpoint unavailable - keep the fallback reference
  }
  return '';
}

export async function downloadInvoicePdf(order: Order, company: CompanyInfo, variant: InvoiceVariant = 'a4'): Promise<string> {
  const { buildInvoicePdf, invoiceFileName } = await import('./pdf');
  const invoiceNo = await invoiceNumberForDownload(order);
  const blob = await buildInvoicePdf(order, company, { variant, invoiceNo: invoiceNo || undefined });
  return await saveExport(blob, invoiceFileName(order));
}
