/* Export desk record shapes shared by the tab, the PDF builders and the exports. */

export type Buyer = {
  id: string;
  name: string;
  country: string;
  address: string;
  contactPerson: string;
  email: string;
  phone: string;
  currency: string;
  incoterm: string;
  paymentTerms: string;
  note: string;
};

export type ExportItem = {
  id: string;
  description: string;
  hsCode: string;
  qty: number;
  unit: string;
  unitPrice: number;
  netKg: number;
  grossKg: number;
};

export type ExportDoc = {
  id: string;
  number: string;
  date: string;
  buyerId: string;
  currency: string;
  incoterm: string;
  portOfLoading: string;
  portOfDischarge: string;
  paymentTerms: string;
  items: ExportItem[];
  freight: number;
  insurance: number;
  notes: string;
  status: string;
};

export type ProductMaster = {
  id: string;
  productId: string;
  name: string;
  sku: string;
  hsn: string;
  hsCode: string;
  description: string;
  unit: string;
  netKg: number;
  grossKg: number;
  fobUSD: number;
  category: string;
};

export type PackingItem = {
  id: string;
  marks: string;
  description: string;
  qty: number;
  unit: string;
  netKg: number;
  grossKg: number;
  dims: string;
};

export type PackingList = {
  id: string;
  number: string;
  date: string;
  invoiceNo: string;
  buyerId: string;
  portOfLoading: string;
  portOfDischarge: string;
  containerNo: string;
  items: PackingItem[];
  note: string;
};

export type ShippingBill = {
  id: string;
  invoiceNo: string;
  buyerId: string;
  sbNo: string;
  sbDate: string;
  port: string;
  cha: string;
  leoNo: string;
  egmNo: string;
  invoiceValue: number;
  currency: string;
  rodtep: string;
  drawback: string;
  status: string;
  note: string;
};

export type Licence = {
  id: string;
  type: string;
  number: string;
  authority: string;
  issuedOn: string;
  validTill: string;
  note: string;
};

export type DocRow = {
  id: string;
  name: string;
  category: string;
  refNo: string;
  date: string;
  invoiceNo: string;
  note: string;
  link: string;
};

export type Realisation = {
  id: string;
  invoiceNo: string;
  buyerId: string;
  currency: string;
  invoiceValue: number;
  amountReceived: number;
  fircIrm: string;
  bank: string;
  receivedOn: string;
  inrRate: number;
  status: string;
  note: string;
};

export const emptyBuyer = (id: string): Buyer => ({
  id, name: '', country: '', address: '', contactPerson: '', email: '', phone: '',
  currency: 'USD', incoterm: 'FOB', paymentTerms: '30% advance, 70% against BL copy', note: '',
});

export const emptyItem = (id: string): ExportItem => ({
  id, description: '', hsCode: '', qty: 1, unit: 'PCS', unitPrice: 0, netKg: 0, grossKg: 0,
});

export const emptyDoc = (id: string, number: string, date: string): ExportDoc => ({
  id, number, date, buyerId: '', currency: 'USD', incoterm: 'FOB', portOfLoading: 'INCCU - Kolkata Sea',
  portOfDischarge: '', paymentTerms: '30% advance, 70% against BL copy', items: [emptyItem(id + '-1')],
  freight: 0, insurance: 0, notes: 'Supply for export - zero rated under LUT', status: 'Draft',
});

export const docTotals = (doc: ExportDoc) => {
  const goods = doc.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.unitPrice || 0), 0);
  const total = goods + Number(doc.freight || 0) + Number(doc.insurance || 0);
  const netKg = doc.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.netKg || 0), 0);
  const grossKg = doc.items.reduce((s, i) => s + Number(i.qty || 0) * Number(i.grossKg || 0), 0);
  return { goods, total, netKg, grossKg };
};
