import { saveExport } from '../lib/exportFile';
import { docTotals, type Buyer, type ExportDoc, type PackingList, type ShippingBill } from './types';
import { ddmmyyyy, inr } from './exportStore';

/*
 PDF builders for the export desk. Everything is drawn on the UDECS letterhead:
 original logo, legal name, proprietor, address, IEC + GSTIN line, phone and
 email. The same builder serves the proforma, the commercial invoice and the
 e-Sanchit upload copy (same content, file name without spaces, under 1 MB).
*/

export type Letterhead = {
  legalName: string;
  proprietor: string;
  address: string;
  gstin: string;
  iec: string;
  phone: string;
  email: string;
  website: string;
};

const NAVY: [number, number, number] = [24, 55, 88];
const GOLD: [number, number, number] = [233, 139, 34];
const GREY: [number, number, number] = [110, 124, 140];

const words = (n: number) => {
  const a = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const b = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const two = (x: number): string => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
  const three = (x: number): string => (x >= 100 ? a[Math.floor(x / 100)] + ' hundred' + (x % 100 ? ' ' + two(x % 100) : '') : two(x));
  if (!n) return 'zero';
  let out = '';
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = Math.floor(n % 1000);
  if (crore) out += three(crore) + ' crore ';
  if (lakh) out += three(lakh) + ' lakh ';
  if (thousand) out += three(thousand) + ' thousand ';
  if (rest) out += three(rest);
  return out.trim();
};

export const amountInWords = (value: number, currency: string) => {
  const whole = Math.floor(Math.abs(Number(value) || 0));
  const paise = Math.round((Math.abs(Number(value) || 0) - whole) * 100);
  const name = currency === 'INR' ? 'Rupees' : currency === 'USD' ? 'US Dollars' : currency === 'EUR' ? 'Euros' : currency === 'GBP' ? 'Pounds' : currency;
  const tail = paise ? ' and ' + words(paise) + ' cents only' : ' only';
  return (name + ' ' + words(whole) + tail).replace(/\s+/g, ' ').replace(/^(\w)/, (m) => m.toUpperCase());
};

const loadLogo = async (): Promise<string | null> => {
  for (const path of ['/UDECS_Logo_Export.png', '/app-logo.png', '/6-udecs-app-logo.jpg']) {
    try {
      const res = await fetch(path);
      if (!res.ok) continue;
      const blob = await res.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch {
      /* try the next logo path */
    }
  }
  return null;
};

const letterhead = async (pdf: any, lh: Letterhead, title: string, subtitle: string) => {
  const logo = await loadLogo();
  if (logo) {
    try {
      pdf.addImage(logo, 'PNG', 12, 9, 17, 17);
    } catch {
      /* logo format not supported by the PDF engine - text head still prints */
    }
  }
  pdf.setTextColor(...NAVY);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(13);
  pdf.text(lh.legalName, 33, 15);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.4);
  pdf.text('Proprietor: ' + lh.proprietor, 33, 20);
  pdf.text(lh.address, 33, 24, { maxWidth: 110 });
  pdf.setTextColor(...GREY);
  pdf.text('IEC: ' + lh.iec + '   |   GSTIN: ' + lh.gstin, 33, 31);
  pdf.text('+91 ' + lh.phone + '   |   ' + lh.email + '   |   ' + lh.website, 33, 35);
  pdf.setDrawColor(...GOLD);
  pdf.setLineWidth(0.8);
  pdf.line(12, 39, 198, 39);
  pdf.setDrawColor(...NAVY);
  pdf.setLineWidth(0.3);
  pdf.line(12, 40.4, 198, 40.4);
  pdf.setTextColor(...NAVY);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11);
  pdf.text(title, 105, 48, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7.4);
  pdf.setTextColor(...GREY);
  if (subtitle) pdf.text(subtitle, 105, 52.5, { align: 'center' });
  return 58;
};

const boxed = (pdf: any, x: number, y: number, w: number, h: number, heading: string, lines: string[]) => {
  const wrapped: string[][] = lines.filter(Boolean).map((line) => pdf.splitTextToSize(String(line), w - 4));
  const needed = 9 + wrapped.reduce((sum, parts) => sum + parts.length * 3.7, 0);
  const height = Math.max(h, needed);
  pdf.setDrawColor(190, 202, 216);
  pdf.setLineWidth(0.25);
  pdf.rect(x, y, w, height);
  pdf.setFillColor(243, 247, 252);
  pdf.rect(x, y, w, 5, 'F');
  pdf.setTextColor(...NAVY);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  pdf.text(heading, x + 2, y + 3.6);
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(35, 50, 68);
  let cy = y + 8;
  wrapped.forEach((parts) => {
    parts.forEach((part) => {
      pdf.text(part, x + 2, cy);
      cy += 3.7;
    });
  });
  return height;
};

const table = (pdf: any, y: number, cols: { title: string; width: number; align?: 'left' | 'right' | 'center' }[], rows: string[][], footNote?: string) => {
  const startX = 12;
  const headH = 6;
  pdf.setFillColor(...NAVY);
  pdf.rect(startX, y, 186, headH, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(7);
  let x = startX;
  cols.forEach((c) => {
    const tx = c.align === 'right' ? x + c.width - 2 : c.align === 'center' ? x + c.width / 2 : x + 2;
    pdf.text(c.title, tx, y + 4, { align: c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left' });
    x += c.width;
  });
  let cy = y + headH;
  pdf.setFont('helvetica', 'normal');
  pdf.setTextColor(30, 42, 58);
  rows.forEach((row, index) => {
    const lines = row.map((cell, i) => pdf.splitTextToSize(String(cell ?? ''), cols[i].width - 4));
    const height = Math.max(5, Math.max(...lines.map((l: string[]) => l.length)) * 3.6 + 2);
    if (cy + height > 268) {
      pdf.addPage();
      cy = 18;
    }
    if (index % 2 === 1) {
      pdf.setFillColor(248, 250, 253);
      pdf.rect(startX, cy, 186, height, 'F');
    }
    pdf.setDrawColor(214, 223, 233);
    pdf.line(startX, cy + height, startX + 186, cy + height);
    let cx = startX;
    row.forEach((cell, i) => {
      const c = cols[i];
      const tx = c.align === 'right' ? cx + c.width - 2 : c.align === 'center' ? cx + c.width / 2 : cx + 2;
      pdf.text(lines[i], tx, cy + 4, { align: c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left' });
      cx += c.width;
    });
    cy += height;
  });
  if (footNote) {
    pdf.setFontSize(6.6);
    pdf.setTextColor(...GREY);
    pdf.text(footNote, startX, cy + 4, { maxWidth: 186 });
    cy += 6;
  }
  return cy;
};

const signBlock = (pdf: any, y: number, lh: Letterhead, label: string) => {
  pdf.setDrawColor(190, 202, 216);
  pdf.setLineWidth(0.25);
  pdf.rect(12, y, 100, 26);
  pdf.setFontSize(6.8);
  pdf.setTextColor(35, 50, 68);
  pdf.text('Declaration: the goods described above are of Indian origin and the invoice value is true and correct.', 14, y + 4, { maxWidth: 96 });
  pdf.text('Supply meant for export - zero rated under LUT. Not for domestic consumption.', 14, y + 12, { maxWidth: 96 });
  pdf.setFont('helvetica', 'bold');
  pdf.text('For ' + lh.legalName, 148, y + 16, { align: 'center' });
  pdf.setFont('helvetica', 'normal');
  pdf.text('Authorised signatory', 148, y + 22, { align: 'center' });
  pdf.setDrawColor(...NAVY);
  pdf.line(120, y + 17.5, 178, y + 17.5);
  pdf.setTextColor(...GREY);
  pdf.setFontSize(6.4);
  pdf.text(lh.website + '  |  Your trust, our priority', 105, 288, { align: 'center' });
};

export async function buildExportPdf(opts: {
  kind: 'PROFORMA INVOICE' | 'COMMERCIAL INVOICE';
  letterhead: Letterhead;
  doc: ExportDoc;
  buyer?: Buyer;
}) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const { doc, buyer, letterhead: lh } = opts;
  const totals = docTotals(doc);
  let y = await letterhead(pdf, lh, opts.kind, (opts.kind === 'PROFORMA INVOICE' ? 'Proforma' : 'Invoice') + ' No. ' + doc.number + '  |  Date ' + ddmmyyyy(doc.date) + '  |  ' + doc.incoterm + '  |  ' + doc.currency);

  const boxA = boxed(pdf, 12, y, 90, 32, 'EXPORTER / SELLER', [
    lh.legalName,
    lh.address,
    'IEC: ' + lh.iec + '  GSTIN: ' + lh.gstin,
    '+91 ' + lh.phone + '  ' + lh.email,
  ]);
  const boxB = boxed(pdf, 108, y, 90, 32, 'CONSIGNEE / BUYER', [
    buyer?.name || 'Buyer not selected',
    buyer?.address || '',
    buyer?.country || '',
    buyer ? 'Contact: ' + (buyer.contactPerson || '-') + '  ' + (buyer.phone || '') : '',
  ]);
  y += Math.max(boxA, boxB) + 5;

  boxed(pdf, 12, y, 60, 22, 'SHIPMENT', [
    'Port of loading: ' + (doc.portOfLoading || '-'),
    'Port of discharge: ' + (doc.portOfDischarge || '-'),
  ]);
  boxed(pdf, 75, y, 60, 22, 'TERMS', [
    'Incoterm: ' + (doc.incoterm || '-'),
    'Payment: ' + (doc.paymentTerms || '-'),
  ]);
  boxed(pdf, 138, y, 60, 22, 'CURRENCY', [
    'Invoice currency: ' + doc.currency,
    'Status: ' + (doc.status || 'Draft'),
  ]);
  y += 26;

  const cols = [
    { title: '#', width: 8, align: 'center' as const },
    { title: 'DESCRIPTION OF GOODS', width: 78 },
    { title: 'HS CODE', width: 20, align: 'center' as const },
    { title: 'QTY', width: 14, align: 'right' as const },
    { title: 'UNIT', width: 12, align: 'center' as const },
    { title: 'RATE', width: 22, align: 'right' as const },
    { title: 'AMOUNT', width: 32, align: 'right' as const },
  ];
  const rows = doc.items.map((item, index) => [
    String(index + 1),
    item.description,
    item.hsCode,
    String(item.qty),
    item.unit,
    Number(item.unitPrice).toFixed(2),
    (Number(item.qty) * Number(item.unitPrice)).toFixed(2),
  ]);
  rows.push(['', 'Freight', '', '', '', '', Number(doc.freight || 0).toFixed(2)]);
  rows.push(['', 'Insurance', '', '', '', '', Number(doc.insurance || 0).toFixed(2)]);
  y = table(pdf, y, cols, rows, 'Goods net weight ' + totals.netKg.toFixed(2) + ' kg  |  gross ' + totals.grossKg.toFixed(2) + ' kg');

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.setTextColor(...NAVY);
  pdf.text('TOTAL ' + doc.currency + ' ' + totals.total.toFixed(2), 198, y + 6, { align: 'right' });
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(7);
  pdf.setTextColor(35, 50, 68);
  pdf.text('Amount in words: ' + amountInWords(totals.total, doc.currency), 12, y + 6, { maxWidth: 130 });
  if (doc.notes) pdf.text(doc.notes, 12, y + 14, { maxWidth: 186 });
  signBlock(pdf, Math.min(y + 24, 258), lh, opts.kind);
  return pdf;
}

export async function buildPackingListPdf(opts: { letterhead: Letterhead; list: PackingList; buyer?: Buyer }) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const { list, buyer, letterhead: lh } = opts;
  let y = await letterhead(pdf, lh, 'PACKING LIST', 'Packing list No. ' + list.number + '  |  Date ' + ddmmyyyy(list.date) + '  |  Against invoice ' + (list.invoiceNo || '-'));
  boxed(pdf, 12, y, 90, 28, 'EXPORTER / SELLER', [lh.legalName, lh.address, 'IEC: ' + lh.iec + '  GSTIN: ' + lh.gstin]);
  boxed(pdf, 108, y, 90, 28, 'CONSIGNEE / BUYER', [buyer?.name || 'Buyer not selected', buyer?.address || '', buyer?.country || '']);
  y += 32;
  boxed(pdf, 12, y, 60, 20, 'ROUTE', ['Loading: ' + (list.portOfLoading || '-'), 'Discharge: ' + (list.portOfDischarge || '-')]);
  boxed(pdf, 75, y, 60, 20, 'CONTAINER', [list.containerNo || 'To be advised', 'Marks as per cartons']);
  boxed(pdf, 138, y, 60, 20, 'TOTALS', ['Total quantity: ' + list.items.reduce((s, i) => s + Number(i.qty || 0), 0)]);
  y += 24;
  const cols = [
    { title: 'MARKS', width: 26 },
    { title: 'DESCRIPTION', width: 66 },
    { title: 'QTY', width: 16, align: 'right' as const },
    { title: 'UNIT', width: 14, align: 'center' as const },
    { title: 'NET KG', width: 20, align: 'right' as const },
    { title: 'GROSS KG', width: 22, align: 'right' as const },
    { title: 'DIMENSIONS', width: 22 },
  ];
  const rows = list.items.map((i) => [i.marks, i.description, String(i.qty), i.unit, Number(i.netKg).toFixed(2), Number(i.grossKg).toFixed(2), i.dims]);
  const totalNet = list.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.netKg || 0), 0);
  const totalGross = list.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.grossKg || 0), 0);
  rows.push(['', 'TOTAL', '', '', totalNet.toFixed(2), totalGross.toFixed(2), '']);
  y = table(pdf, y, cols, rows);
  if (list.note) {
    pdf.setFontSize(7);
    pdf.setTextColor(35, 50, 68);
    pdf.text(list.note, 12, y + 6, { maxWidth: 186 });
  }
  signBlock(pdf, Math.min(y + 18, 258), lh, 'PACKING LIST');
  return pdf;
}

export async function buildShippingBillSheetPdf(opts: { letterhead: Letterhead; sb: ShippingBill; buyer?: Buyer; invoice?: ExportDoc }) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const { sb, buyer, invoice, letterhead: lh } = opts;
  const y0 = await letterhead(pdf, lh, 'SHIPPING BILL DATA SHEET', 'Working sheet for the CHA / ICEGATE entry  |  Invoice ' + (sb.invoiceNo || '-'));
  const rows: string[][] = [
    ['Invoice no. and date', (invoice?.number || sb.invoiceNo || '-') + '  ' + (invoice ? ddmmyyyy(invoice.date) : '')],
    ['Exporter', lh.legalName + '  IEC ' + lh.iec + '  GSTIN ' + lh.gstin],
    ['AD code / bank', 'Canara Bank - AD code to be entered by CHA'],
    ['Buyer and country', (buyer?.name || '-') + '  ' + (buyer?.country || '')],
    ['Port of loading', invoice?.portOfLoading || '-'],
    ['Port of discharge', invoice?.portOfDischarge || '-'],
    ['Incoterm and terms', (invoice?.incoterm || '-') + '  ' + (invoice?.paymentTerms || '')],
    ['Invoice value', sb.currency + ' ' + Number(sb.invoiceValue || 0).toFixed(2)],
    ['Shipping bill no. / date', (sb.sbNo || 'to be filed') + '  ' + ddmmyyyy(sb.sbDate)],
    ['Port code / CHA', (sb.port || '-') + '  ' + (sb.cha || '-')],
    ['LEO no.', sb.leoNo || '-'],
    ['EGM no.', sb.egmNo || '-'],
    ['RoDTEP', sb.rodtep || 'declare at filing'],
    ['Drawback', sb.drawback || 'not claimed'],
    ['Status', sb.status || 'Draft'],
    ['Note', sb.note || ''],
  ];
  let y = table(pdf, y0, [{ title: 'FIELD', width: 60 }, { title: 'VALUE', width: 126 }], rows);
  if (invoice) {
    y += 6;
    const cols = [
      { title: 'DESCRIPTION', width: 82 },
      { title: 'HS CODE', width: 26, align: 'center' as const },
      { title: 'QTY', width: 18, align: 'right' as const },
      { title: 'UNIT', width: 16, align: 'center' as const },
      { title: 'UNIT VALUE', width: 22, align: 'right' as const },
      { title: 'AMOUNT', width: 22, align: 'right' as const },
    ];
    const itemRows = invoice.items.map((i) => [i.description, i.hsCode, String(i.qty), i.unit, Number(i.unitPrice).toFixed(2), (Number(i.qty) * Number(i.unitPrice)).toFixed(2)]);
    y = table(pdf, y, cols, itemRows, 'Item level data for the shipping bill. Confirm the RITC / HS code with the CHA before filing.');
  }
  pdf.setFontSize(6.4);
  pdf.setTextColor(...GREY);
  pdf.text(lh.website + '  |  Your trust, our priority', 105, 288, { align: 'center' });
  return pdf;
}

export const savePdfFile = async (pdf: any, name: string) => {
  const blob: Blob = pdf.output('blob');
  await saveExport(blob, name);
  return blob.size;
};

/* e-Sanchit wants a PDF under 1 MB with no spaces in the file name. */
export const esanchitName = (docNumber: string) => String(docNumber || 'DOC').replace(/[^A-Za-z0-9]/g, '') + '.pdf';

export const docSizeNote = (bytes: number) =>
  bytes > 1024 * 1024 ? 'PDF is ' + (bytes / 1048576).toFixed(2) + ' MB - e-Sanchit limit is 1 MB, reduce line items' : 'Ready for e-Sanchit (' + Math.max(1, Math.round(bytes / 1024)) + ' KB, limit 1 MB)';

export const invoiceSummaryLine = (doc: ExportDoc) => {
  const t = docTotals(doc);
  return doc.number + ' - ' + doc.currency + ' ' + t.total.toFixed(2) + ' - ' + (doc.status || 'Draft');
};

export const realisationAgeing = (receivedOn: string, invoiceDate: string) => {
  const base = receivedOn || invoiceDate;
  if (!base) return 0;
  const d = new Date(String(base).slice(0, 10) + 'T00:00:00').getTime();
  return Number.isNaN(d) ? 0 : Math.max(0, Math.round((Date.now() - d) / 86400000));
};

export const invoiceValueInr = (doc: ExportDoc, rate: number) => docTotals(doc).total * Number(rate || 0);

export const money0 = (n: number) => inr(n);
