// Two-page GST invoice PDF: page 1 the UDECS welcome card, page 2 (and further
// pages for long orders) the tax invoice. Built with jsPDF in the browser, so
// the static site needs no server. The rupee sign comes from a small embedded
// font because the PDF base fonts have no U+20B9 glyph.
import { jsPDF } from 'jspdf';
import type { CompanyInfo, Order } from '../types';
import { isInvoiceNumber } from './number';

const RUPEE = '\u20B9';
const A4: [number, number] = [595.28, 841.89];

// Colours (RGB 0-255)
const NAVY: [number, number, number] = [26, 38, 79];
const DRAFT_RED: [number, number, number] = [142, 33, 29];
const ORANGE: [number, number, number] = [245, 122, 33];
const GOLD: [number, number, number] = [199, 158, 71];
const GREY: [number, number, number] = [107, 120, 143];
const RULE: [number, number, number] = [217, 224, 235];
const CARD_BG: [number, number, number] = [239, 244, 248];
const CARD_NAVY: [number, number, number] = [29, 54, 88];
const CARD_ORANGE: [number, number, number] = [214, 129, 69];
const CARD_BODY: [number, number, number] = [41, 56, 79];

const DESIGN_W = 1241; // width of the approved welcome-card artwork
const LOGO_RATIO = 1344 / 1400;

export type InvoiceVariant = 'a4' | 'a5';

export interface InvoiceOptions {
  invoiceNo?: string;
  variant?: InvoiceVariant;
  welcome?: boolean;
  /** Loads an asset as a data URL. Defaults to fetching from /invoice/. */
  loadAsset?: (name: string) => Promise<string>;
}

export function money(n: number): string {
  return RUPEE + (Math.round(Number(n || 0) * 100) / 100).toFixed(2);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function two(n: number): string {
  return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
}

export function inWords(num: number): string {
  let n = Math.floor(Number(num || 0));
  if (!n) return 'Zero';
  const out: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const th = Math.floor(n / 1000); n %= 1000;
  const hu = Math.floor(n / 100); n %= 100;
  if (crore) out.push(inWords(crore) + ' Crore');
  if (lakh) out.push(two(lakh) + ' Lakh');
  if (th) out.push(two(th) + ' Thousand');
  if (hu) out.push(ONES[hu] + ' Hundred');
  if (n) out.push(two(n));
  return out.join(' ');
}

function wrap(text: string, maxChars: number): string[] {
  const words = String(text || '').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if ((line + ' ' + w).trim().length > maxChars) { if (line) lines.push(line.trim()); line = w; }
    else line += ' ' + w;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

async function browserAsset(name: string): Promise<string> {
  const res = await fetch('/invoice/' + name, { cache: 'force-cache' });
  if (!res.ok) throw new Error('Invoice asset missing: ' + name);
  const buf = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
  const type = name.endsWith('.ttf') ? 'font/ttf' : 'image/jpeg';
  return 'data:' + type + ';base64,' + btoa(bin);
}

type Align = 'left' | 'right' | 'center';

/** Draws text, switching to the embedded font for the rupee sign. */
function drawText(doc: jsPDF, text: string, x: number, y: number, opts: {
  size?: number;
  font?: 'helvetica' | 'times';
  style?: 'normal' | 'bold' | 'italic' | 'bolditalic';
  color?: [number, number, number];
  align?: Align;
  spacing?: number;
} = {}): void {
  const size = opts.size ?? 9;
  const font = opts.font ?? 'helvetica';
  const style = opts.style ?? 'normal';
  const align = opts.align ?? 'left';
  const color = opts.color ?? ([0, 0, 0] as [number, number, number]);
  doc.setTextColor(color[0], color[1], color[2]);
  doc.setFontSize(size);
  if (opts.spacing) doc.setCharSpace(opts.spacing);
  const s = String(text ?? '');
  if (!s.includes(RUPEE)) {
    doc.setFont(font, style);
    doc.text(s, x, y, { align });
    if (opts.spacing) doc.setCharSpace(0);
    return;
  }
  const parts = s.split(RUPEE);
  doc.setFont(font, style);
  const widths = parts.map((p) => doc.getTextWidth(p));
  doc.setFont('rupee', 'normal');
  const rw = doc.getTextWidth(RUPEE);
  const total = widths.reduce((a, b) => a + b, 0) + rw * (parts.length - 1);
  let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
  parts.forEach((part, i) => {
    if (i > 0) {
      doc.setFont('rupee', 'normal');
      doc.text(RUPEE, cx, y);
      cx += rw;
    }
    if (part) {
      doc.setFont(font, style);
      doc.text(part, cx, y);
      cx += widths[i];
    }
  });
  if (opts.spacing) doc.setCharSpace(0);
}

function fillRect(doc: jsPDF, x: number, y: number, w: number, h: number, color: [number, number, number]): void {
  doc.setFillColor(color[0], color[1], color[2]);
  doc.rect(x, y, w, h, 'F');
}

function hLine(doc: jsPDF, x1: number, y: number, x2: number, color: [number, number, number], width = 0.6): void {
  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setLineWidth(width);
  doc.line(x1, y, x2, y);
}

// ---- page 1: the welcome card ---------------------------------------------
// jsPDF measures from the top-left corner, so the card artwork coordinates
// (measured from the top of the approved image) map straight across.
function welcomePage(doc: jsPDF, assets: Record<string, string>, company: CompanyInfo): void {
  const k = A4[0] / DESIGN_W;
  const X = (px: number) => px * k;
  const Y = (py: number) => py * k;
  const img = (name: string, x: number, y: number, w: number, h: number) => {
    const src = assets[name];
    if (src) doc.addImage(src, 'JPEG', X(x), Y(y), X(w), X(h), undefined, 'FAST');
  };

  fillRect(doc, 0, 0, A4[0], A4[1], CARD_BG);
  if (assets['watermark.jpg']) doc.addImage(assets['watermark.jpg'], 'JPEG', X(430), Y(470), X(820), X(820) * LOGO_RATIO, undefined, 'FAST');

  img('orn-tl.jpg', 0, 0, 430, 430);
  img('orn-tr.jpg', 860, 0, 381, 420);
  img('orn-bl.jpg', 0, 1420, 330, 330);
  img('orn-br.jpg', 911, 1420, 330, 330);
  img('orn-mid-l.jpg', 38, 380, 32, 990);
  img('orn-mid-r.jpg', 1178, 380, 36, 990);
  img('orn-circle.jpg', 826, 126, 348, 318);
  img('logo-welcome.jpg', 107, 142, 313, 297);
  img('pray.jpg', 101, 951, 104, 104);

  const fit = (str: string, targetPx: number, font: 'helvetica' | 'times', style: 'normal' | 'bold' | 'italic' | 'bolditalic'): number => {
    doc.setFont(font, style);
    doc.setFontSize(100);
    return (100 * (targetPx * k)) / doc.getTextWidth(str);
  };

  const noteStr = 'A LITTLE NOTE FOR YOU';
  const noteSp = X(1.6);
  drawText(doc, noteStr, X(107), Y(549), { size: fit(noteStr, 372 - noteSp * (noteStr.length - 1), 'helvetica', 'normal'), color: [89, 107, 133], spacing: noteSp });

  drawText(doc, 'Welcome to', X(103), Y(704), { size: fit('Welcome to', 474, 'times', 'bold'), font: 'times', style: 'bold', color: CARD_NAVY });
  drawText(doc, 'UDECS family', X(103), Y(816), { size: fit('UDECS family', 590, 'times', 'bold'), font: 'times', style: 'bold', color: CARD_NAVY });

  doc.setDrawColor(CARD_ORANGE[0], CARD_ORANGE[1], CARD_ORANGE[2]);
  doc.setLineWidth(X(6));
  doc.line(X(107), Y(904), X(517), Y(904));

  const bodySize = fit('Thank you for choosing UDECS.', 537, 'helvetica', 'normal');
  drawText(doc, 'Your trust means a lot to us.', X(107), Y(1105), { size: bodySize, color: CARD_BODY });
  drawText(doc, 'Thank you for choosing UDECS.', X(107), Y(1176), { size: bodySize, color: CARD_BODY });

  fillRect(doc, X(106), Y(1238), X(5), X(123), CARD_ORANGE);
  const tagSize = fit('our Priority...', 269, 'times', 'bolditalic');
  drawText(doc, 'Your trust', X(151), Y(1283), { size: tagSize, font: 'times', style: 'bolditalic', color: CARD_NAVY });
  drawText(doc, 'our Priority...', X(149), Y(1346), { size: tagSize, font: 'times', style: 'bolditalic', color: CARD_NAVY });

  const site = company.domain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  drawText(doc, site, X(108), Y(1437), { size: fit(site, 280, 'helvetica', 'bold'), style: 'bold', color: CARD_NAVY, spacing: X(3) });
  const contactSize = fit(company.emailGmail, 536, 'helvetica', 'normal');
  drawText(doc, 'WhatsApp: ' + company.whatsapp, X(107), Y(1540), { size: contactSize, color: CARD_BODY });
  drawText(doc, company.emailGmail, X(107), Y(1603), { size: contactSize, color: CARD_BODY });
}

function paymentLabel(order: Order): string {
  const method = String(order.paymentMethod || '').toUpperCase();
  const status = String(order.paymentStatus || 'pending');
  if (method === 'COD') return 'Cash on delivery';
  const ref = order.payuTxnId ? ' \u00b7 Ref ' + order.payuTxnId : '';
  return 'Online - ' + method.toLowerCase() + ' (' + status + ')' + ref;
}

// ---- page 2+: the tax invoice (variant A, premium white) -------------------
// Every y below is measured down from the top edge of the page.
function invoicePages(doc: jsPDF, order: Order, company: CompanyInfo, invoiceNo: string, assets: Record<string, string>): void {
  const H = A4[1];
  const L = 46;
  const R = 549;
  const created = new Date(order.createdAt || Date.now());
  const dateStr = created.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

  const items = (order.items || []).map((it) => {
    const gross = Number(it.totalPrice ?? Number(it.unitPrice) * Number(it.quantity));
    const rate = Number(it.gstRate ?? 18);
    const tax = Number(it.taxAmount ?? 0);
    const taxable = Number(it.unitPrice) * Number(it.quantity) - tax;
    return {
      name: it.name,
      hsn: it.hsn || '-',
      qty: Number(it.quantity),
      rate: Number(it.unitPrice),
      gstRate: rate,
      taxable: Number.isFinite(taxable) && taxable > 0 ? taxable : gross / (1 + rate / 100),
    };
  });
  const total = Number(order.totalAmount || 0);
  const itemTaxableSum = items.reduce((s, i) => s + i.taxable, 0);
  const storedTaxable = Number(order.taxableAmount ?? NaN);
  // One document, one truth: the recorded order taxable is what the totals show,
  // so the line rows are scaled to add up to it. When they already agree (the
  // normal case) nothing moves; when they disagree the invoice can no longer
  // print two different taxable values on the same page.
  const taxable = Number.isFinite(storedTaxable) ? storedTaxable : itemTaxableSum;
  if (Number.isFinite(storedTaxable) && items.length && itemTaxableSum > 0 && Math.abs(itemTaxableSum - storedTaxable) > 0.05) {
    const scale = storedTaxable / itemTaxableSum;
    items.forEach((i) => { i.taxable = Math.round(i.taxable * scale * 100) / 100; });
  }
  const cgst = Number(order.cgst || 0);
  const sgst = Number(order.sgst || 0);
  const igst = Number(order.igst || 0);
  const delivery = Number(order.shippingFee || 0) + Number(order.smallOrderDeliveryFee || 0) + Number(order.shoppingCharge || 0);

  if (assets['logo.jpg']) doc.addImage(assets['logo.jpg'], 'JPEG', L, 44, 52 / LOGO_RATIO, 52, undefined, 'FAST');
  drawText(doc, 'TAX INVOICE', R, 58, { size: 17, font: 'times', style: 'bold', color: NAVY, align: 'right', spacing: 1.6 });
  drawText(doc, 'Invoice ' + invoiceNo, R, 74, { size: 8.5, color: GREY, align: 'right' });
  drawText(doc, dateStr, R, 86, { size: 8.5, color: GREY, align: 'right' });
  // Boss 18 Dec: this document is a draft, not a filed tax invoice.
  drawText(doc, 'DRAFT ONLY - NOT A TAX INVOICE', R, 100, { size: 8, font: 'times', style: 'bold', color: DRAFT_RED, align: 'right', spacing: 0.6 });
  hLine(doc, L, 112, R, GOLD, 1.2);

  drawText(doc, company.legalName || company.name, L, 132, { size: 8.5, style: 'bold', color: NAVY });
  drawText(doc, 'GSTIN ' + company.gstin + '   \u00b7   ' + company.whatsapp, L, 144, { size: 8, color: GREY });
  drawText(doc, company.address, L, 155, { size: 7.6, color: GREY });

  let y = 190;
  drawText(doc, 'BILL TO', L, y, { size: 7, color: GREY, spacing: 1.4 });
  drawText(doc, order.customerName || '-', L, y + 16, { size: 11.5, style: 'bold', color: NAVY });
  const addr = wrap([order.shippingAddress, order.city, order.state, order.pincode].filter(Boolean).join(', '), 46);
  addr.slice(0, 3).forEach((line, i) => drawText(doc, line, L, y + 30 + i * 11, { size: 8.4, color: GREY }));
  drawText(doc, (order.customerPhone || '') + (order.customerEmail ? '  \u00b7  ' + order.customerEmail : ''), L, y + 30 + Math.min(3, addr.length) * 11, { size: 8, color: GREY });

  drawText(doc, 'Place of supply  ' + company.state + ' (' + company.stateCode + ')', R, y, { size: 8, color: GREY, align: 'right' });
  drawText(doc, 'Payment  ' + paymentLabel(order), R, y + 13, { size: 8, color: GREY, align: 'right' });
  drawText(doc, 'Order  ' + order.id, R, y + 26, { size: 8, color: GREY, align: 'right' });

  const tableHead = () => {
    drawText(doc, 'ITEM', L, y, { size: 7, color: GREY, spacing: 1.2 });
    drawText(doc, 'HSN', 352, y, { size: 7, color: GREY, align: 'right' });
    drawText(doc, 'QTY', 390, y, { size: 7, color: GREY, align: 'right' });
    drawText(doc, 'RATE', 450, y, { size: 7, color: GREY, align: 'right' });
    drawText(doc, 'TAXABLE', 510, y, { size: 7, color: GREY, align: 'right' });
    drawText(doc, 'GST', R, y, { size: 7, color: GREY, align: 'right' });
    hLine(doc, L, y + 6, R, RULE, 0.7);
  };
  y += 108;
  tableHead();
  y += 22;

  items.forEach((it) => {
    if (y > H - 200) {
      doc.addPage();
      y = 96;
      drawText(doc, 'Invoice ' + invoiceNo + ' continued', L, y - 24, { size: 8, color: GREY });
      tableHead();
      y += 22;
    }
    const lines = wrap(it.name, 44).slice(0, 2);
    lines.forEach((line, i) => drawText(doc, line, L, y + i * 10, { size: 8.6, color: [31, 38, 56] }));
    drawText(doc, it.hsn, 352, y, { size: 8.4, color: GREY, align: 'right' });
    drawText(doc, String(it.qty), 390, y, { size: 8.4, color: GREY, align: 'right' });
    drawText(doc, money(it.rate), 450, y, { size: 8.4, color: GREY, align: 'right' });
    drawText(doc, money(it.taxable), 510, y, { size: 8.4, align: 'right' });
    drawText(doc, it.gstRate + '%', R, y, { size: 8.4, color: GREY, align: 'right' });
    y += Math.max(18, lines.length * 10 + 6);
    hLine(doc, L, y - 6, R, RULE, 0.4);
  });

  y += 16;
  const row = (label: string, value: string, bold = false) => {
    drawText(doc, label, 370, y, { size: 8.6, style: bold ? 'bold' : 'normal', color: bold ? NAVY : GREY });
    drawText(doc, value, R, y, { size: 8.6, style: bold ? 'bold' : 'normal', color: bold ? NAVY : [31, 38, 56], align: 'right' });
    y += 14;
  };
  row('Taxable value', money(taxable));
  if (cgst > 0) row('CGST', money(cgst));
  if (sgst > 0) row('SGST', money(sgst));
  if (igst > 0) row('IGST', money(igst));
  if (delivery > 0) row('Delivery', money(delivery));
  hLine(doc, 370, y - 8, R, ORANGE, 0.6);
  row('TOTAL', money(total), true);

  drawText(doc, 'Rupees ' + inWords(Math.round(total)) + ' only', L, y + 4, { size: 6.8, style: 'italic', color: NAVY });
  hLine(doc, L, y + 18, L + 90, ORANGE, 0.5);
  drawText(doc, 'Payment  ' + paymentLabel(order), L, y + 32, { size: 6.8, color: GREY });
  drawText(doc, 'Delivery  ' + [order.shippingAddress, order.city, order.pincode].filter(Boolean).join(', '), L, y + 44, { size: 6.8, color: GREY });
  drawText(doc, 'Thank you for shopping with UDECS STORE.', L, y + 56, { size: 7.2, style: 'italic', color: NAVY });

  drawText(doc, 'Declaration: invoice shows the actual price of the goods described and all particulars are true and correct. Goods once sold are subject to the store return policy. Computer generated invoice.', L, H - 44, { size: 6, color: GREY });
  drawText(doc, 'For ' + (company.legalName || company.name), R, H - 34, { size: 6.8, style: 'bold', color: NAVY, align: 'right' });
  hLine(doc, L, H - 26, R, RULE, 0.4);
  drawText(doc, 'UDECS STORE  \u00b7  ' + company.gstin + '  \u00b7  ' + company.emailGmail, L, H - 16, { size: 6, color: GREY });
}

/** The number stored on the order by the order service (UDS-<YYYYMMDD>/<n>). */
export function storedInvoiceNumber(order: Order): string {
  const value = (order as Order & { invoiceNumber?: string }).invoiceNumber;
  return isInvoiceNumber(value) ? value : '';
}

/** Legacy fallback for orders saved before invoice numbering existed. */
export function invoiceNumberFor(order: Order): string {
  const d = new Date(order.createdAt || Date.now());
  const y = d.getFullYear();
  const start = d.getMonth() + 1 >= 4 ? y : y - 1;
  const fy = String(start).slice(2) + '-' + String(start + 1).slice(2);
  const digits = String(order.id || '').match(/[0-9]{3,}$/);
  const tail = digits ? digits[0] : (String(order.id || '').replace(/[^0-9a-zA-Z]/g, '').slice(-6).toUpperCase() || '000001');
  return 'UD/' + fy + '/' + tail;
}

export function invoiceFileName(order: Order): string {
  return 'UDECS-invoice-' + String(order.id || 'order').replace(/[^0-9a-zA-Z-]/g, '') + '.pdf';
}

function toBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

/** Builds the 2-page invoice PDF. */
export async function buildInvoicePdf(order: Order, company: CompanyInfo, opts: InvoiceOptions = {}): Promise<Blob> {
  const load = opts.loadAsset ?? browserAsset;
  const names = ['logo.jpg', 'logo-welcome.jpg', 'watermark.jpg', 'orn-tl.jpg', 'orn-tr.jpg', 'orn-bl.jpg', 'orn-br.jpg', 'orn-mid-l.jpg', 'orn-mid-r.jpg', 'orn-circle.jpg', 'pray.jpg'];
  const assets: Record<string, string> = {};
  await Promise.all(names.map(async (n) => { assets[n] = await load(n); }));

  const doc = new jsPDF({ unit: 'pt', format: [A4[0], A4[1]], compress: true });
  doc.addFileToVFS('rupee.ttf', toBase64(await load('rupee-subset.ttf')));
  doc.addFont('rupee.ttf', 'rupee', 'normal');

  const invoiceNo = opts.invoiceNo || storedInvoiceNumber(order) || invoiceNumberFor(order);
  if (opts.welcome !== false) {
    welcomePage(doc, assets, company);
    doc.addPage();
  }
  invoicePages(doc, order, company, invoiceNo, assets);
  return doc.output('blob');
}
