import React, { useMemo, useRef, useState } from 'react';
import { saveExport } from '../lib/exportFile';
import { inr, money } from './exportStore';

/*
 Shared list engine for the export desk.
 Boss's rule for every list in the management software: Add, Edit, Delete,
 Import (CSV / XLSX / TXT) and Export (PDF, CSV, XLSX, TXT), a search box, a
 table (never cards) and a Back that the window header already provides.
*/

export type Field = {
  key: string;
  label: string;
  type?: 'text' | 'number' | 'date' | 'select' | 'textarea';
  options?: string[];
  width?: string;
  money?: boolean;
  required?: boolean;
};

export type Column = { key: string; label: string; money?: boolean; badge?: boolean; width?: string; format?: (row: any) => string };

const cell = (row: any, col: Column) => {
  if (col.format) return col.format(row);
  const v = row?.[col.key];
  if (col.money) return row?.currency ? money(Number(v || 0), row.currency) : inr(Number(v || 0));
  if (v === undefined || v === null || v === '') return '';
  return String(v);
};

const downloadBlob = async (blob: Blob, name: string) => saveExport(blob, name);

export async function exportRows(format: 'csv' | 'txt' | 'xlsx' | 'pdf', title: string, columns: Column[], rows: any[], company: string) {
  const stamp = new Date().toISOString().slice(0, 10);
  const base = 'UDECS-' + title.replace(/[^A-Za-z0-9]+/g, '-') + '-' + stamp;
  const plain = rows.map((r) => columns.map((c) => cell(r, c)));
  if (format === 'csv') {
    const body = [columns.map((c) => '"' + c.label + '"').join(','), ...plain.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','))].join('\r\n');
    await downloadBlob(new Blob([body], { type: 'text/csv;charset=utf-8' }), base + '.csv');
    return;
  }
  if (format === 'txt') {
    const width = columns.map((c) => Math.max(c.label.length, ...plain.map((r) => String(r[columns.indexOf(c)] || '').length)) + 2);
    const line = (vals: string[]) => vals.map((v, i) => String(v).padEnd(width[i])).join('');
    const body = [title + ' - ' + company + ' - ' + stamp, '', line(columns.map((c) => c.label)), line(width.map((w) => '-'.repeat(w))), ...plain.map((r) => line(r))].join('\n');
    await downloadBlob(new Blob([body], { type: 'text/plain;charset=utf-8' }), base + '.txt');
    return;
  }
  if (format === 'xlsx') {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(title.slice(0, 31) || 'Export');
    ws.getCell('A1').value = company;
    ws.getCell('A1').font = { bold: true, size: 14 };
    ws.getCell('A2').value = 'UDECS | udecs.store | ' + title + ' | ' + stamp;
    ws.addRow([]);
    ws.addRow(columns.map((c) => c.label)).font = { bold: true };
    plain.forEach((r) => ws.addRow(r));
    columns.forEach((c, i) => { ws.getColumn(i + 1).width = Math.max(14, c.label.length + 6); });
    const buf = await wb.xlsx.writeBuffer();
    await downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), base + '.xlsx');
    return;
  }
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  pdf.setFontSize(12);
  pdf.text(company, 12, 14);
  pdf.setFontSize(8);
  pdf.text('UDECS | udecs.store | ' + title + ' | ' + stamp, 12, 20);
  let y = 28;
  const usable = 273;
  const colW = columns.map((c) => Math.max(18, Math.floor(usable / columns.length)));
  pdf.setFont('helvetica', 'bold');
  columns.forEach((c, i) => pdf.text(c.label, 12 + colW.slice(0, i).reduce((a, b) => a + b, 0), y));
  pdf.setFont('helvetica', 'normal');
  y += 5;
  plain.forEach((r) => {
    const lines = r.map((v, i) => pdf.splitTextToSize(String(v), colW[i] - 3));
    const h = Math.max(...lines.map((l: string[]) => l.length)) * 3.6 + 1.5;
    if (y + h > 200) { pdf.addPage(); y = 18; }
    lines.forEach((l: string[], i: number) => pdf.text(l, 12 + colW.slice(0, i).reduce((a, b) => a + b, 0), y + 3));
    y += h;
  });
  await downloadBlob(pdf.output('blob'), base + '.pdf');
}

const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { value += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else value += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t' || ch === ';') { row.push(value); value = ''; }
    else if (ch === '\n') { row.push(value); rows.push(row); row = []; value = ''; }
    else if (ch !== '\r') value += ch;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim()));
};

export function ExportTable(props: {
  title: string;
  columns: Column[];
  fields: Field[];
  rows: any[];
  company: string;
  onSave: (row: any) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  makeEmpty: () => any;
  idPrefix: string;
  extraHeader?: React.ReactNode;
  renderRowActions?: (row: any) => React.ReactNode;
  importHint?: string;
  /** Bulk import: one write for the whole file. Returns true when the server accepted it. */
  onImportMany?: (rows: any[]) => Promise<boolean>;
}) {
  const { title, columns, fields, rows, company, onSave, onDelete, makeEmpty, idPrefix } = props;
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<any | null>(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const view = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => columns.some((c) => String(r[c.key] ?? '').toLowerCase().includes(q)));
  }, [rows, search, columns]);

  const runExport = async (format: 'csv' | 'txt' | 'xlsx' | 'pdf') => {
    setBusy(format);
    setMsg('');
    try {
      await exportRows(format, title, columns, view, company);
      setMsg('Saved ' + format.toUpperCase());
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const runImport = async (file: File) => {
    setBusy('import');
    setMsg('');
    try {
      let grid: string[][] = [];
      if (/\.xlsx?$/i.test(file.name)) {
        const { default: ExcelJS } = await import('exceljs');
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(await file.arrayBuffer());
        const ws = wb.worksheets[0];
        ws.eachRow((row: any) => {
          const values = (row.values as any[]).slice(1).map((v) => (v === null || v === undefined ? '' : String(v)));
          if (values.some((v) => v.trim())) grid.push(values);
        });
      } else {
        grid = parseCsv(await file.text());
      }
      if (grid.length < 2) throw new Error('No data rows found in the file.');
      // Column matching ignores case, spaces, underscores and punctuation, so
      // "Buyer Name", "buyer_name" and "BuyerName" all find the same column.
      const norm = (v: any) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const header = grid[0].map((h) => norm(h));
      const map = fields.map((f) => {
        const want = [norm(f.label), norm(f.key)];
        return header.findIndex((h) => h && want.includes(h));
      });
      if (!map.some((i) => i >= 0)) {
        throw new Error('Header row does not match this list. Expected columns: ' + fields.slice(0, 6).map((f) => f.label).join(', ') + (fields.length > 6 ? ', ...' : '') + '. Export this list first and keep the same column names.');
      }
      const incoming: any[] = [];
      for (const line of grid.slice(1)) {
        const row: any = { ...makeEmpty(), id: idPrefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) };
        let filled = false;
        fields.forEach((f, i) => {
          if (map[i] < 0) return;
          const raw = String(line[map[i]] ?? '').trim();
          if (raw) filled = true;
          row[f.key] = f.type === 'number' ? Number(raw.replace(/[^\d.-]/g, '') || 0) : raw;
        });
        if (filled) incoming.push(row);
      }
      if (!incoming.length) throw new Error('Every row in the file was blank.');
      let savedToServer = true;
      if (props.onImportMany) {
        savedToServer = await props.onImportMany(incoming);
      } else {
        for (const row of incoming) await onSave(row);
      }
      setMsg(incoming.length + ' row' + (incoming.length === 1 ? '' : 's') + ' imported into ' + title + (savedToServer ? '' : ' - saved on this device only, server sync pending'));
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="ed-list">
      <div className="ed-toolbar">
        <input className="ed-search" placeholder={'Search ' + title.toLowerCase() + '...'} value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="ed-btn ed-primary" onClick={() => setForm(makeEmpty())}>+ Add</button>
        <button className="ed-btn" disabled={!form} onClick={() => setForm(null)} style={{ display: 'none' }}>Close</button>
        <button className="ed-btn" onClick={() => fileRef.current?.click()} disabled={busy === 'import'}>{busy === 'import' ? 'Importing...' : 'Import'}</button>
        <button className="ed-btn" onClick={() => runExport('pdf')} disabled={!view.length || !!busy}>PDF</button>
        <button className="ed-btn" onClick={() => runExport('xlsx')} disabled={!view.length || !!busy}>XLSX</button>
        <button className="ed-btn" onClick={() => runExport('csv')} disabled={!view.length || !!busy}>CSV</button>
        <button className="ed-btn" onClick={() => runExport('txt')} disabled={!view.length || !!busy}>TXT</button>
        <span className="ed-count">{view.length} record{view.length === 1 ? '' : 's'}</span>
        {props.extraHeader}
      </div>
      <input ref={fileRef} type="file" accept=".csv,.txt,.xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void runImport(f); }} />
      {msg && <p className="ed-msg">{msg}</p>}
      {props.importHint && <p className="ed-hint">{props.importHint}</p>}
      <div className="ed-table-wrap">
        <table className="ed-table">
          <thead>
            <tr>
              <th style={{ width: 42 }}>#</th>
              {columns.map((c) => <th key={c.key} style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}
              <th style={{ width: 128 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {view.length === 0 && (
              <tr><td colSpan={columns.length + 2} className="ed-empty">No records yet. Use + Add or Import.</td></tr>
            )}
            {view.map((row, index) => (
              <tr key={row.id}>
                <td>{index + 1}</td>
                {columns.map((c) => (
                  <td key={c.key}>{c.badge ? <span className={'ed-badge ed-badge-' + String(row[c.key] || '').toLowerCase().replace(/[^a-z]/g, '')}>{cell(row, c)}</span> : cell(row, c)}</td>
                ))}
                <td className="ed-actions">
                  <button className="ed-mini" onClick={() => setForm({ ...makeEmpty(), ...row })}>Edit</button>
                  <button className="ed-mini ed-danger" onClick={() => { if (window.confirm('Delete this record? It is removed from every device.')) void onDelete(row.id); }}>Delete</button>
                  {props.renderRowActions?.(row)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="ed-modal" role="dialog" aria-modal="true">
          <div className="ed-modal-box">
            <div className="ed-modal-head">
              <strong>{rows.some((r) => r.id === form.id) ? 'Edit' : 'Add'} - {title}</strong>
              <button className="ed-mini" onClick={() => setForm(null)}>Close</button>
            </div>
            <div className="ed-form">
              {fields.map((f) => (
                <label key={f.key} className={f.type === 'textarea' ? 'ed-field ed-wide' : 'ed-field'}>
                  <span>{f.label}{f.required ? ' *' : ''}</span>
                  {f.type === 'select' ? (
                    <select value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })}>
                      <option value="">Select</option>
                      {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ) : f.type === 'textarea' ? (
                    <textarea rows={2} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
                  ) : (
                    <input
                      type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                      step={f.type === 'number' ? '0.01' : undefined}
                      value={form[f.key] ?? ''}
                      onChange={(e) => setForm({ ...form, [f.key]: f.type === 'number' ? Number(e.target.value) : e.target.value })}
                    />
                  )}
                </label>
              ))}
            </div>
            <div className="ed-modal-foot">
              <button className="ed-btn" onClick={() => setForm(null)}>Cancel</button>
              <button
                className="ed-btn ed-primary"
                onClick={async () => {
                  const missing = fields.filter((f) => f.required && !String(form[f.key] ?? '').trim());
                  if (missing.length) { setMsg('Required: ' + missing.map((f) => f.label).join(', ')); return; }
                  setBusy('save');
                  await onSave(form);
                  setBusy('');
                  setForm(null);
                  setMsg('Saved');
                }}
                disabled={busy === 'save'}
              >
                {busy === 'save' ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
