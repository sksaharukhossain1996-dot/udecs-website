// Downloads the two-page GST invoice PDF (welcome card + tax invoice).
import { saveExport } from '../lib/exportFile';
import type { InvoiceVariant } from './pdf';
import type { CompanyInfo, Order } from '../types';

// The PDF engine (jsPDF + the welcome-card artwork) loads only when someone
// actually downloads an invoice, so it stays out of the storefront bundle.
export async function downloadInvoicePdf(order: Order, company: CompanyInfo, variant: InvoiceVariant = 'a4'): Promise<string> {
  const { buildInvoicePdf, invoiceFileName, storedInvoiceNumber } = await import('./pdf');
  const blob = await buildInvoicePdf(order, company, { variant, invoiceNo: storedInvoiceNumber(order) || undefined });
  return await saveExport(blob, invoiceFileName(order));
}
