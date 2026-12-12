// Downloads the two-page GST invoice PDF (welcome card + tax invoice).
import { saveExport } from '../lib/exportFile';
import { buildInvoicePdf, invoiceFileName, type InvoiceVariant } from './pdf';
import type { CompanyInfo, Order } from '../types';

export async function downloadInvoicePdf(order: Order, company: CompanyInfo, variant: InvoiceVariant = 'a4'): Promise<string> {
  const blob = await buildInvoicePdf(order, company, { variant });
  return await saveExport(blob, invoiceFileName(order));
}
