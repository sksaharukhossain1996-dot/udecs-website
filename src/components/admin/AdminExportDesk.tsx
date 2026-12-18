import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../context/StoreContext';
import '../../export-desk/exportDesk.css';
import { useExportList, syncLabel, inr, money, nextNumber, today, isoToday, ddmmyyyy, daysBetween, newId } from '../../export-desk/exportStore';
import { ExportTable, type Column, type Field } from '../../export-desk/ExportTable';
import { ExportDocEditor } from '../../export-desk/ExportDocEditor';
import { CURRENCIES, INCOTERMS, INDIAN_PORTS, suggestHs } from '../../export-desk/hsCodes';
import type { Letterhead } from '../../export-desk/pdfDocs';
import { emptyBuyer, emptyDoc, docTotals, type Buyer, type ExportDoc, type PackingList, type ProductMaster, type ShippingBill, type Licence, type DocRow, type Realisation } from '../../export-desk/types';
import { buildPackingListPdf, buildShippingBillSheetPdf, docSizeNote, savePdfFile } from '../../export-desk/pdfDocs';

/*
 Export desk - Phase 1 of the export/import module inside the UDECS Management
 software. Everything lives in one tab: buyer master, product + HS master,
 proforma, commercial invoice, packing list, shipping bill data, licence
 register, document vault, realisation tracker and reports.
 Nothing here replaces an existing tab; the design follows the Classic Elite
 window Boss picked on 12 Dec (navy header, gold accent, tables, DD/MM/YYYY).
*/

const SECTIONS = [
  { id: 'dashboard', label: 'Export Dashboard' },
  { id: 'buyers', label: 'Buyers' },
  { id: 'products', label: 'Products & HS' },
  { id: 'proforma', label: 'Proforma Invoice' },
  { id: 'invoice', label: 'Commercial Invoice' },
  { id: 'packing', label: 'Packing List' },
  { id: 'shipping', label: 'Shipping Bill Data' },
  { id: 'licences', label: 'IEC & Licences' },
  { id: 'documents', label: 'Document Vault' },
  { id: 'realisation', label: 'Realisation (eBRC)' },
  { id: 'reports', label: 'Reports' },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];

export function AdminExportDesk({ startAt, openFirst }: { startAt?: string; openFirst?: boolean } = {}) {
  const { company, products, loadProductsOnce } = useStore();
  React.useEffect(() => { void loadProductsOnce(); }, [loadProductsOnce]);
  const [section, setSection] = useState<SectionId>((startAt as SectionId) || 'dashboard');
  const [openDoc, setOpenDoc] = useState<{ kind: 'PROFORMA INVOICE' | 'COMMERCIAL INVOICE'; doc: ExportDoc } | null>(null);
  const [notice, setNotice] = useState('');

  const buyers = useExportList<Buyer>('buyers');
  const master = useExportList<ProductMaster>('productMaster');
  const proformas = useExportList<ExportDoc>('proformas');
  const invoices = useExportList<ExportDoc>('invoices');
  const packing = useExportList<PackingList>('packingLists');
  const shipping = useExportList<ShippingBill>('shippingBills');
  const licences = useExportList<Licence>('licences');
  const docs = useExportList<DocRow>('documents');
  const realisation = useExportList<Realisation>('realisations');

  const letterhead: Letterhead = useMemo(() => ({
    legalName: company?.legalName && company.legalName !== 'SK Saharuk Hossain' ? company.legalName : 'UNICK DIGITAL E-COMMERCE SOLUTIONS',
    proprietor: 'SK SAHARUK HOSSAIN',
    address: company?.address || 'Garpurusottampur, Pratappur, Bahirgram, Purba Medinipur, West Bengal 721152, India',
    gstin: company?.gstin || '19AODPH1519N1ZS',
    iec: 'AODPH1519N',
    phone: '9845485437',
    email: company?.emailGmail || 'ecommerceunickdigital@gmail.com',
    website: 'udecs.store',
  }), [company]);

  const buyerName = (id: string) => buyers.rows.find((b) => b.id === id)?.name || '-';

  useEffect(() => {
    if (openFirst && !openDoc && section === 'invoice' && invoices.rows.length > 0) {
      setOpenDoc({ kind: 'COMMERCIAL INVOICE', doc: invoices.rows[0] });
    }
  }, [openFirst, openDoc, section, invoices.rows]);
  const syncState = buyers.state === 'synced' && master.state === 'synced' && invoices.state === 'synced' ? 'synced' : buyers.state === 'connecting' ? 'connecting' : 'local';

  const buyerColumns: Column[] = [
    { key: 'name', label: 'Buyer' },
    { key: 'country', label: 'Country' },
    { key: 'contactPerson', label: 'Contact' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'currency', label: 'Currency' },
    { key: 'incoterm', label: 'Incoterm' },
  ];
  const buyerFields: Field[] = [
    { key: 'name', label: 'Buyer name', required: true },
    { key: 'country', label: 'Country', required: true },
    { key: 'address', label: 'Address', type: 'textarea' },
    { key: 'contactPerson', label: 'Contact person' },
    { key: 'email', label: 'Email' },
    { key: 'phone', label: 'Phone' },
    { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES },
    { key: 'incoterm', label: 'Incoterm', type: 'select', options: INCOTERMS },
    { key: 'paymentTerms', label: 'Payment terms' },
    { key: 'note', label: 'Note', type: 'textarea' },
  ];

  const masterColumns: Column[] = [
    { key: 'name', label: 'Product' },
    { key: 'sku', label: 'SKU' },
    { key: 'hsCode', label: 'HS code' },
    { key: 'unit', label: 'Unit' },
    { key: 'fobUSD', label: 'FOB USD' },
    { key: 'netKg', label: 'Net kg' },
    { key: 'grossKg', label: 'Gross kg' },
    { key: 'category', label: 'Category' },
  ];
  const masterFields: Field[] = [
    { key: 'name', label: 'Product name', required: true },
    { key: 'sku', label: 'SKU' },
    { key: 'hsCode', label: 'HS code', required: true },
    { key: 'description', label: 'Export description', type: 'textarea' },
    { key: 'unit', label: 'Unit', type: 'select', options: ['PCS', 'SET', 'KGS', 'PAIR', 'BOX', 'DOZ'] },
    { key: 'fobUSD', label: 'FOB price USD', type: 'number' },
    { key: 'netKg', label: 'Net weight per unit (kg)', type: 'number' },
    { key: 'grossKg', label: 'Gross weight per unit (kg)', type: 'number' },
    { key: 'category', label: 'Category' },
  ];

  const docColumns = (label: string): Column[] => [
    { key: 'number', label: label + ' no.' },
    { key: 'date', label: 'Date', format: (r) => ddmmyyyy(r.date) },
    { key: 'buyerId', label: 'Buyer', format: (r) => buyerName(r.buyerId) },
    { key: 'currency', label: 'Currency' },
    { key: 'incoterm', label: 'Incoterm' },
    { key: 'status', label: 'Status', badge: true },
  ];
  const docFields: Field[] = [
    { key: 'number', label: 'Document no.', required: true },
    { key: 'date', label: 'Date', type: 'date' },
    { key: 'buyerId', label: 'Buyer', type: 'select', options: buyers.rows.map((b) => b.name) },
    { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES },
    { key: 'incoterm', label: 'Incoterm', type: 'select', options: INCOTERMS },
    { key: 'portOfLoading', label: 'Port of loading', type: 'select', options: INDIAN_PORTS },
    { key: 'portOfDischarge', label: 'Port of discharge' },
    { key: 'paymentTerms', label: 'Payment terms' },
    { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Sent to buyer', 'Accepted', 'Shipped', 'Realised'] },
    { key: 'notes', label: 'Note on the document', type: 'textarea' },
  ];

  const importCatalogue = async () => {
    const existing = new Set(master.rows.map((m) => m.productId || m.id));
    const rows: ProductMaster[] = [];
    (products || []).forEach((p: any) => {
      if (existing.has(p.id)) return;
      const hs = suggestHs(p.name, p.hsn);
      rows.push({
        id: newId('PM'),
        productId: p.id,
        name: p.name,
        sku: p.sku || '',
        hsn: p.hsn || '',
        hsCode: hs.hs,
        description: (p.name || '').slice(0, 90),
        unit: hs.unit,
        netKg: Number(p.weightKg || 0.5),
        grossKg: Number(p.weightKg || 0.5) + 0.1,
        fobUSD: Math.round((Number(p.price || 0) / 88) * 100) / 100,
        category: p.category || '',
      });
    });
    await master.save([...rows, ...master.rows]);
  };

  const buyerOptions = buyers.rows.map((b) => ({ id: b.id, name: b.name }));

  return (
    <div className="ed-root">
      <div className="ed-head">
        <div>
          <h1>Export Desk</h1>
          <p>Buyer, product and HS master, proforma, commercial invoice, packing list, shipping bill data, licences, documents and realisation - one place.</p>
        </div>
        <div className="ed-head-right">
          <span className={'ed-sync ed-sync-' + syncState}>{syncLabel(syncState as any)}</span>
          <span className="ed-chip">IEC {letterhead.iec}</span>
          <span className="ed-chip">GSTIN {letterhead.gstin}</span>
        </div>
      </div>

      {notice && <p className="ed-msg">{notice}</p>}
      <nav className="ed-tabs">
        {SECTIONS.map((s) => (
          <button key={s.id} className={section === s.id ? 'on' : ''} onClick={() => { setSection(s.id); setOpenDoc(null); }}>{s.label}</button>
        ))}
      </nav>

      {section === 'dashboard' && (
        <Dashboard buyers={buyers.rows} master={master.rows} invoices={invoices.rows} storeCount={(products || []).length} onGo={setSection} onImport={importCatalogue} />
      )}

      {section === 'buyers' && (
        <ExportTable
          title="Buyers"
          columns={buyerColumns}
          fields={buyerFields}
          rows={buyers.rows}
          company={letterhead.legalName}
          onSave={(row) => buyers.upsert({ ...emptyBuyer(newId('BUY')), ...row })}
          onImportMany={(rows) => buyers.upsertMany(rows.map((row) => ({ ...emptyBuyer(newId('BUY')), ...row })))}
          onDelete={buyers.remove}
          makeEmpty={() => emptyBuyer(newId('BUY'))}
          idPrefix="BUY"
          importHint="Import accepts CSV, TXT or XLSX. Keep the same column names as the export so the mapping stays exact."
        />
      )}

      {section === 'products' && (
        <>
          <div className="ed-toolbar">
            <button className="ed-btn ed-primary" onClick={() => void importCatalogue()}>Import catalogue from udecs.store ({(products || []).length} products)</button>
            <span className="ed-count">{master.rows.length} in the export master</span>
          </div>
          <ExportTable
            title="Products & HS"
            columns={masterColumns}
            fields={masterFields}
            rows={master.rows}
            company={letterhead.legalName}
            onSave={(row) => master.upsert({ ...row, hsCode: row.hsCode || suggestHs(row.name).hs })}
            onImportMany={(rows) => master.upsertMany(rows.map((row) => ({ ...row, hsCode: row.hsCode || suggestHs(row.name).hs })))}
            onDelete={master.remove}
            makeEmpty={() => ({ id: newId('PM'), productId: '', name: '', sku: '', hsn: '', hsCode: '', description: '', unit: 'PCS', netKg: 0, grossKg: 0, fobUSD: 0, category: '' })}
            idPrefix="PM"
            importHint="HS codes are a suggestion from the product name only. The shipping bill HS code is the exporter's legal declaration - confirm with the CHA."
          />
        </>
      )}

      {(section === 'proforma' || section === 'invoice') && (
        <>
          {openDoc ? (
            <ExportDocEditor
              kind={openDoc.kind}
              letterhead={letterhead}
              doc={openDoc.doc}
              buyers={buyers.rows}
              master={master.rows}
              onSave={async (doc) => { await (openDoc.kind === 'PROFORMA INVOICE' ? proformas : invoices).upsert(doc); }}
              onClose={() => setOpenDoc(null)}
            />
          ) : (
            <ExportTable
              title={section === 'proforma' ? 'Proforma Invoices' : 'Commercial Invoices'}
              columns={docColumns(section === 'proforma' ? 'Proforma' : 'Invoice')}
              fields={docFields}
              rows={(section === 'proforma' ? proformas : invoices).rows}
              company={letterhead.legalName}
              onSave={async (row) => {
                const list = section === 'proforma' ? proformas : invoices;
                const existing = list.rows.find((r) => r.id === row.id);
                const buyer = buyers.rows.find((b) => b.name === row.buyerId) || buyers.rows.find((b) => b.id === row.buyerId);
                const merged: ExportDoc = existing ? { ...existing, ...row, buyerId: buyer?.id || row.buyerId } : {
                  ...emptyDoc(row.id || newId('DOC'), row.number || nextNumber(section === 'proforma' ? 'PI' : 'EXP', list.rows.map((r) => r.number)), row.date || isoToday()),
                  ...row,
                  buyerId: buyer?.id || '',
                };
                await list.upsert(merged);
              }}
              onDelete={(section === 'proforma' ? proformas : invoices).remove}
              makeEmpty={() => {
                const list = section === 'proforma' ? proformas : invoices;
                return emptyDoc(newId('DOC'), nextNumber(section === 'proforma' ? 'PI' : 'EXP', list.rows.map((r) => r.number)), isoToday());
              }}
              idPrefix="DOC"
              renderRowActions={(row) => (
                <button className="btn btn-secondary ed-mini ed-open" onClick={() => setOpenDoc({ kind: section === 'proforma' ? 'PROFORMA INVOICE' : 'COMMERCIAL INVOICE', doc: row })}>Open</button>
              )}
            />
          )}
        </>
      )}
      {section === 'packing' && (
        <ExportTable
          title="Packing Lists"
          columns={[{ key: 'number', label: 'Packing list no.' }, { key: 'date', label: 'Date', format: (r) => ddmmyyyy(r.date) }, { key: 'invoiceNo', label: 'Invoice' }, { key: 'buyerId', label: 'Buyer', format: (r) => buyerName(r.buyerId) }, { key: 'containerNo', label: 'Container' }, { key: 'portOfLoading', label: 'Loading port' }]}
          fields={[
            { key: 'number', label: 'Packing list no.', required: true },
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'invoiceNo', label: 'Against invoice', type: 'select', options: invoices.rows.map((i) => i.number) },
            { key: 'buyerId', label: 'Buyer', type: 'select', options: buyers.rows.map((b) => b.name) },
            { key: 'portOfLoading', label: 'Port of loading', type: 'select', options: INDIAN_PORTS },
            { key: 'portOfDischarge', label: 'Port of discharge' },
            { key: 'containerNo', label: 'Container no.' },
            { key: 'note', label: 'Note', type: 'textarea' },
          ]}
          rows={packing.rows}
          company={letterhead.legalName}
          onSave={(row) => {
            const invoice = invoices.rows.find((i) => i.number === row.invoiceNo);
            const buyer = buyers.rows.find((b) => b.name === row.buyerId);
            const items = invoice ? invoice.items.map((it) => ({ id: it.id, marks: 'UDECS / ' + (buyer?.name || '').slice(0, 12), description: it.description, qty: it.qty, unit: it.unit, netKg: it.netKg, grossKg: it.grossKg, dims: '' })) : [];
            return packing.upsert({ ...row, buyerId: buyer?.id || row.buyerId, items: (row.items && row.items.length ? row.items : items) });
          }}
          onDelete={packing.remove}
          makeEmpty={() => ({ id: newId('PL'), number: nextNumber('PL', packing.rows.map((r) => r.number)), date: isoToday(), invoiceNo: '', buyerId: '', portOfLoading: 'INCCU - Kolkata Sea', portOfDischarge: '', containerNo: '', items: [], note: '' })}
          idPrefix="PL"
          renderRowActions={(row) => (
            <button className="btn btn-secondary ed-mini ed-open" onClick={async () => {
              try {
                const buyer = buyers.rows.find((b) => b.id === row.buyerId);
                const pdf = await buildPackingListPdf({ letterhead, list: row, buyer });
                const size = await savePdfFile(pdf, 'UDECS-Packing-List-' + String(row.number).replace(/[^A-Za-z0-9]/g, '-') + '.pdf');
                setNotice(docSizeNote(size));
              } catch (e) { setNotice((e as Error).message); }
            }}>PDF</button>
          )}
        />
      )}

      {section === 'shipping' && (
        <ExportTable
          title="Shipping Bill Data"
          columns={[{ key: 'invoiceNo', label: 'Invoice' }, { key: 'sbNo', label: 'Shipping bill no.' }, { key: 'sbDate', label: 'Date', format: (r) => ddmmyyyy(r.sbDate) }, { key: 'port', label: 'Port' }, { key: 'cha', label: 'CHA' }, { key: 'invoiceValue', label: 'Invoice value', money: true }, { key: 'currency', label: 'Cur' }, { key: 'status', label: 'Status', badge: true }]}
          fields={[
            { key: 'invoiceNo', label: 'Against invoice', type: 'select', options: invoices.rows.map((i) => i.number), required: true },
            { key: 'sbNo', label: 'Shipping bill no.' },
            { key: 'sbDate', label: 'Shipping bill date', type: 'date' },
            { key: 'port', label: 'Port code', type: 'select', options: INDIAN_PORTS },
            { key: 'cha', label: 'CHA name' },
            { key: 'leoNo', label: 'LEO no.' },
            { key: 'egmNo', label: 'EGM no.' },
            { key: 'invoiceValue', label: 'Invoice value', type: 'number' },
            { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES },
            { key: 'rodtep', label: 'RoDTEP' },
            { key: 'drawback', label: 'Drawback' },
            { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Filed', 'LEO done', 'EGM done', 'Closed'] },
            { key: 'note', label: 'Note', type: 'textarea' },
          ]}
          rows={shipping.rows}
          company={letterhead.legalName}
          onSave={(row) => shipping.upsert({ ...row, buyerId: invoices.rows.find((i) => i.number === row.invoiceNo)?.buyerId || row.buyerId })}
          onDelete={shipping.remove}
          makeEmpty={() => ({ id: newId('SB'), invoiceNo: '', buyerId: '', sbNo: '', sbDate: isoToday(), port: 'INCCU - Kolkata Sea', cha: '', leoNo: '', egmNo: '', invoiceValue: 0, currency: 'USD', rodtep: '', drawback: '', status: 'Draft', note: '' })}
          idPrefix="SB"
          importHint="This sheet is what the CHA types into ICEGATE. Nothing here is filed automatically - no GSP licence is used."
          renderRowActions={(row) => (
            <button className="btn btn-secondary ed-mini ed-open" onClick={async () => {
              try {
                const invoice = invoices.rows.find((i) => i.number === row.invoiceNo);
                const buyer = buyers.rows.find((b) => b.id === (invoice?.buyerId || row.buyerId));
                const pdf = await buildShippingBillSheetPdf({ letterhead, sb: row, buyer, invoice });
                const size = await savePdfFile(pdf, 'UDECS-Shipping-Bill-Sheet-' + String(row.invoiceNo || row.id).replace(/[^A-Za-z0-9]/g, '-') + '.pdf');
                setNotice(docSizeNote(size));
              } catch (e) { setNotice((e as Error).message); }
            }}>Sheet PDF</button>
          )}
        />
      )}

      {section === 'licences' && (
        <ExportTable
          title="IEC & Licences"
          columns={[{ key: 'type', label: 'Type' }, { key: 'number', label: 'Number' }, { key: 'authority', label: 'Issued by' }, { key: 'issuedOn', label: 'Issued on', format: (r) => ddmmyyyy(r.issuedOn) }, { key: 'validTill', label: 'Valid till', format: (r) => ddmmyyyy(r.validTill) }, { key: 'note', label: 'Note' }]}
          fields={[
            { key: 'type', label: 'Type', type: 'select', options: ['IEC', 'GST LUT', 'AD Code', 'RCMC', 'RoDTEP', 'Quality certificate', 'Other'], required: true },
            { key: 'number', label: 'Number', required: true },
            { key: 'authority', label: 'Issued by' },
            { key: 'issuedOn', label: 'Issued on', type: 'date' },
            { key: 'validTill', label: 'Valid till', type: 'date' },
            { key: 'note', label: 'Note', type: 'textarea' },
          ]}
          rows={licences.rows}
          company={letterhead.legalName}
          onSave={licences.upsert}
          onDelete={licences.remove}
          makeEmpty={() => ({ id: newId('LIC'), type: 'IEC', number: '', authority: '', issuedOn: isoToday(), validTill: '', note: '' })}
          idPrefix="LIC"
        />
      )}

      {section === 'documents' && (
        <ExportTable
          title="Document Vault"
          columns={[{ key: 'name', label: 'Document' }, { key: 'category', label: 'Category' }, { key: 'refNo', label: 'Reference no.' }, { key: 'date', label: 'Date', format: (r) => ddmmyyyy(r.date) }, { key: 'invoiceNo', label: 'Invoice' }, { key: 'note', label: 'Note' }]}
          fields={[
            { key: 'name', label: 'Document name', required: true },
            { key: 'category', label: 'Category', type: 'select', options: ['Commercial invoice', 'Packing list', 'Shipping bill', 'BL / AWB', 'Certificate of origin', 'FIRC / IRM', 'eBRC', 'LUT', 'IEC', 'Insurance', 'Inspection certificate', 'Other'] },
            { key: 'refNo', label: 'Reference no.' },
            { key: 'date', label: 'Date', type: 'date' },
            { key: 'invoiceNo', label: 'Against invoice', type: 'select', options: invoices.rows.map((i) => i.number) },
            { key: 'note', label: 'Note', type: 'textarea' },
            { key: 'link', label: 'File link (Drive / e-Sanchit)' },
          ]}
          rows={docs.rows}
          company={letterhead.legalName}
          onSave={docs.upsert}
          onDelete={docs.remove}
          makeEmpty={() => ({ id: newId('DOCV'), name: '', category: 'Commercial invoice', refNo: '', date: isoToday(), invoiceNo: '', note: '', link: '' })}
          idPrefix="DOCV"
          importHint="Keep one row per document so the vault index stays searchable. Files themselves stay in Drive / e-Sanchit; this register holds the reference."
        />
      )}

      {section === 'realisation' && (
        <ExportTable
          title="Realisation (eBRC)"
          columns={[{ key: 'invoiceNo', label: 'Invoice' }, { key: 'buyerId', label: 'Buyer' }, { key: 'currency', label: 'Cur' }, { key: 'invoiceValue', label: 'Invoice value', money: true }, { key: 'amountReceived', label: 'Received', money: true }, { key: 'fircIrm', label: 'FIRC / IRM no.' }, { key: 'bank', label: 'Bank' }, { key: 'receivedOn', label: 'Received on', format: (r) => ddmmyyyy(r.receivedOn) }, { key: 'ageing', label: 'Days' }, { key: 'status', label: 'Status', badge: true }]}
          fields={[
            { key: 'invoiceNo', label: 'Against invoice', type: 'select', options: invoices.rows.map((i) => i.number), required: true },
            { key: 'buyerId', label: 'Buyer', type: 'select', options: buyers.rows.map((b) => b.name) },
            { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES },
            { key: 'invoiceValue', label: 'Invoice value', type: 'number' },
            { key: 'amountReceived', label: 'Amount received', type: 'number' },
            { key: 'inrRate', label: 'INR rate', type: 'number' },
            { key: 'fircIrm', label: 'FIRC / IRM no.' },
            { key: 'bank', label: 'Bank', type: 'select', options: ['Canara Bank - Panskura', 'Other bank'] },
            { key: 'receivedOn', label: 'Received on', type: 'date' },
            { key: 'status', label: 'Status', type: 'select', options: ['Pending', 'Partly realised', 'Realised', 'Overdue', 'eBRC linked'] },
            { key: 'note', label: 'Note', type: 'textarea' },
          ]}
          rows={realisation.rows.map((r) => ({ ...r, buyerId: buyerName(r.buyerId), ageing: r.receivedOn ? daysBetween(r.receivedOn) : daysBetween('') }))}
          company={letterhead.legalName}
          onSave={(row) => {
            const buyer = buyers.rows.find((b) => b.name === row.buyerId || b.id === row.buyerId);
            return realisation.upsert({ ...row, buyerId: buyer?.id || row.buyerId });
          }}
          onDelete={realisation.remove}
          makeEmpty={() => ({ id: newId('REA'), invoiceNo: '', buyerId: '', currency: 'USD', invoiceValue: 0, amountReceived: 0, fircIrm: '', bank: 'Canara Bank - Panskura', receivedOn: isoToday(), inrRate: 0, status: 'Pending', note: '' })}
          idPrefix="REA"
          importHint="One row per inward remittance. The FIRC / IRM number is what DGFT maps to the eBRC on the portal."
        />
      )}

      {section === 'reports' && (
        <Reports invoices={invoices.rows} realisation={realisation.rows} buyers={buyers.rows} shipping={shipping.rows} />
      )}

      {buyerOptions.length === 0 && section === 'invoice' && <p className="ed-hint">Add a buyer first - the invoice picks the buyer, currency, Incoterm and payment terms from the buyer master.</p>}
    </div>
  );
}

function Dashboard(props: { buyers: Buyer[]; master: ProductMaster[]; invoices: ExportDoc[]; storeCount: number; onGo: (s: SectionId) => void; onImport: () => Promise<void> }) {
  const totalUsd = props.invoices.reduce((s, d) => s + docTotals(d).total, 0);
  const shipped = props.invoices.filter((d) => String(d.status).toLowerCase() === 'shipped').length;
  return (
    <div className="ed-dash">
      <div className="ed-kpis">
        <div className="ed-kpi"><span>Export value booked</span><strong>{money(totalUsd, 'USD')}</strong><small>{props.invoices.length} invoices</small></div>
        <div className="ed-kpi"><span>Buyers</span><strong>{props.buyers.length}</strong><small>across {new Set(props.buyers.map((b) => b.country)).size} countries</small></div>
        <div className="ed-kpi"><span>Products in export master</span><strong>{props.master.length}</strong><small>{props.storeCount} in the store catalogue</small></div>
        <div className="ed-kpi"><span>Shipped</span><strong>{shipped}</strong><small>{props.invoices.length - shipped} in progress</small></div>
      </div>
      <div className="ed-panel">
        <h2>Start here</h2>
        <ol>
          <li><button className="btn btn-secondary ed-link" onClick={() => void props.onImport()}>Import the {props.storeCount} store products into the export master</button> - HS codes are suggested, you confirm them.</li>
          <li><button className="btn btn-secondary ed-link" onClick={() => props.onGo('buyers')}>Add the first buyer</button> - country, currency, Incoterm and payment terms.</li>
          <li><button className="btn btn-secondary ed-link" onClick={() => props.onGo('proforma')}>Make a proforma invoice</button> - it prints on the UDECS letterhead with the IEC + GSTIN line.</li>
          <li><button className="btn btn-secondary ed-link" onClick={() => props.onGo('invoice')}>Turn it into a commercial invoice</button> - PDF, e-Sanchit copy and packing list follow.</li>
        </ol>
      </div>
      <div className="ed-panel">
        <h2>Auto sync</h2>
        <p>Every list is stored in the existing UDECS Firebase project, so the laptop, the phone app and the site read the same rows. A change on one device appears on the others in about a second. When the device is offline the change is kept and pushed when it reconnects.</p>
      </div>
    </div>
  );
}

function Reports(props: { invoices: ExportDoc[]; realisation: Realisation[]; buyers: Buyer[]; shipping: ShippingBill[] }) {
  const rows = props.invoices.map((d) => {
    const t = docTotals(d);
    const rea = props.realisation.filter((r) => r.invoiceNo === d.number);
    const received = rea.reduce((s, r) => s + Number(r.amountReceived || 0), 0);
    const lastFirc = rea.map((r) => r.receivedOn).filter(Boolean).sort().slice(-1)[0] || '';
    return { number: d.number, date: d.date, buyer: props.buyers.find((b) => b.id === d.buyerId)?.name || '-', currency: d.currency, value: t.total, received, pending: Math.max(0, t.total - received), days: lastFirc ? daysBetween(lastFirc) : daysBetween(d.date), status: d.status };
  });
  const totalValue = rows.reduce((s, r) => s + r.value, 0);
  const totalReceived = rows.reduce((s, r) => s + r.received, 0);
  const bucket = (from: number, to: number) => rows.filter((r) => r.pending > 0 && r.days >= from && r.days <= to).reduce((s, r) => s + r.pending, 0);
  const byBuyer = props.buyers.map((b) => ({ name: b.name, country: b.country, value: rows.filter((r) => r.buyer === b.name).reduce((s, r) => s + r.value, 0), pending: rows.filter((r) => r.buyer === b.name).reduce((s, r) => s + r.pending, 0) })).filter((b) => b.value > 0);
  return (
    <div className="ed-dash">
      <div className="ed-kpis">
        <div className="ed-kpi"><span>Invoiced</span><strong>{money(totalValue, 'USD')}</strong><small>{rows.length} invoices</small></div>
        <div className="ed-kpi"><span>Realised</span><strong>{money(totalReceived, 'USD')}</strong><small>{totalValue ? Math.round((totalReceived / totalValue) * 100) : 0}% of invoiced</small></div>
        <div className="ed-kpi"><span>Pending realisation</span><strong>{money(Math.max(0, totalValue - totalReceived), 'USD')}</strong><small>ageing below</small></div>
        <div className="ed-kpi"><span>Shipping bills filed</span><strong>{props.shipping.filter((s) => s.status && s.status !== 'Draft').length}</strong><small>{props.shipping.length} rows in the sheet</small></div>
      </div>
      <div className="ed-panel">
        <h2>Realisation ageing (pending value)</h2>
        <div className="ed-table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ed-table">
            <thead><tr><th>Bucket</th><th>Pending value</th></tr></thead>
            <tbody>
              <tr><td>0 - 30 days</td><td>{money(bucket(0, 30), 'USD')}</td></tr>
              <tr><td>31 - 60 days</td><td>{money(bucket(31, 60), 'USD')}</td></tr>
              <tr><td>61 - 90 days</td><td>{money(bucket(61, 90), 'USD')}</td></tr>
              <tr><td>90+ days</td><td>{money(bucket(91, 99999), 'USD')}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="ed-panel">
        <h2>Invoice-wise realisation</h2>
        <div className="ed-table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ed-table">
            <thead><tr><th>Invoice</th><th>Date</th><th>Buyer</th><th>Value</th><th>Received</th><th>Pending</th><th>Days</th><th>Status</th></tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={8} className="ed-empty">No invoices yet.</td></tr>}
              {rows.map((r) => (
                <tr key={r.number}><td>{r.number}</td><td>{ddmmyyyy(r.date)}</td><td>{r.buyer}</td><td className="ed-num">{money(r.value, r.currency)}</td><td className="ed-num">{money(r.received, r.currency)}</td><td className="ed-num">{money(r.pending, r.currency)}</td><td>{r.days}</td><td><span className={'ed-badge ed-badge-' + String(r.status || '').toLowerCase().replace(/[^a-z]/g, '')}>{r.status}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="ed-panel">
        <h2>Buyer-wise</h2>
        <div className="ed-table-wrap" style={{ maxHeight: 'none' }}>
          <table className="ed-table">
            <thead><tr><th>Buyer</th><th>Country</th><th>Invoiced</th><th>Pending</th></tr></thead>
            <tbody>
              {byBuyer.length === 0 && <tr><td colSpan={4} className="ed-empty">No buyer value yet.</td></tr>}
              {byBuyer.map((b) => <tr key={b.name}><td>{b.name}</td><td>{b.country}</td><td className="ed-num">{money(b.value, 'USD')}</td><td className="ed-num">{money(b.pending, 'USD')}</td></tr>)}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
