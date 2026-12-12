import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

const TZ = 'Asia/Kolkata';
const fmtDate = (d) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(d)) : '');
const fmtDateTime = (d) => (d ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(d)) : '');
const fmtNum = (n) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(n ?? 0);

export function displayValue(col, v, { pdf = false } = {}) {
  if (v === null || v === undefined) return '';
  switch (col.type) {
    case 'date': return fmtDate(v);
    case 'datetime': return fmtDateTime(v);
    case 'money': return `${pdf ? 'Rs. ' : '₹'}${fmtNum(v)}`;
    case 'number': return fmtNum(v);
    default: return String(v);
  }
}

/** Neutralise spreadsheet formula injection in user-supplied text. */
const safeText = (s) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

export function toCsv(report) {
  const esc = (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const lines = [report.columns.map((c) => esc(c.label)).join(',')];
  for (const row of report.rows) {
    lines.push(report.columns.map((c) => {
      const v = row[c.key];
      if (c.type === 'money' || c.type === 'number') return v ?? '';
      if (c.type === 'date') return v ? new Date(v).toISOString().slice(0, 10) : '';
      if (c.type === 'datetime') return v ? new Date(v).toISOString() : '';
      return esc(safeText(v == null ? '' : String(v)));
    }).join(','));
  }
  return '﻿' + lines.join('\r\n');
}

export async function toXlsx(report, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SRK Aryan FC';
  const ws = wb.addWorksheet(report.title.slice(0, 30));
  ws.addRow([report.title]).font = { bold: true, size: 14 };
  ws.addRow([`${meta.scope} · generated ${fmtDateTime(new Date())}`]).font = { color: { argb: 'FF666666' } };
  ws.addRow([]);
  const head = ws.addRow(report.columns.map((c) => c.label));
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB00020' } }; });
  report.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(12, Math.min(40, c.label.length + 6));
    if (c.type === 'money') col.numFmt = '"₹"#,##0.00';
    if (c.type === 'date') col.numFmt = 'dd-mmm-yyyy';
    if (c.type === 'datetime') col.numFmt = 'dd-mmm-yyyy hh:mm';
  });
  for (const row of report.rows) {
    ws.addRow(report.columns.map((c) => {
      const v = row[c.key];
      if (v == null) return null;
      if (c.type === 'date' || c.type === 'datetime') return new Date(v);
      if (c.type === 'money' || c.type === 'number') return Number(v);
      return safeText(String(v));
    }));
  }
  if (report.summary?.length) {
    ws.addRow([]);
    for (const s of report.summary) {
      const r = ws.addRow([s.label, s.type === 'money' || s.type === 'number' ? Number(s.value) : s.value]);
      r.getCell(1).font = { bold: true };
      if (s.type === 'money') r.getCell(2).numFmt = '"₹"#,##0.00';
    }
  }
  ws.views = [{ state: 'frozen', ySplit: 4 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPdf(report, meta) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30, info: { Title: report.title, Author: 'SRK Aryan FC' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);

    const cols = report.columns.filter((c) => c.pdf !== false);
    const W = doc.page.width - 60;
    const weights = cols.map((c) => (c.type === 'money' || c.type === 'number' ? 0.8 : c.type === 'date' ? 0.9 : c.wide ? 1.6 : 1.1));
    const total = weights.reduce((a, b) => a + b, 0);
    const widths = weights.map((w) => (w / total) * W);
    const left = 30;

    const header = () => {
      doc.rect(0, 0, doc.page.width, 8).fill('#B00020');
      doc.fillColor('#111').font('Helvetica-Bold').fontSize(15).text(report.title, left, 22);
      doc.font('Helvetica').fontSize(8).fillColor('#666').text(`SRK Aryan FC · ${meta.scope} · generated ${fmtDateTime(new Date())}`, left, 41);
      doc.y = 58;
    };
    const tableHead = () => {
      const y = doc.y;
      doc.rect(left, y, W, 18).fill('#B00020');
      let x = left;
      doc.fillColor('#fff').font('Helvetica-Bold').fontSize(7.5);
      cols.forEach((c, i) => { doc.text(c.label, x + 3, y + 5, { width: widths[i] - 6, lineBreak: false, ellipsis: true, align: c.type === 'money' || c.type === 'number' ? 'right' : 'left' }); x += widths[i]; });
      doc.y = y + 20;
    };
    header(); tableHead();
    report.rows.forEach((row, ri) => {
      if (doc.y > doc.page.height - 50) { doc.addPage(); header(); tableHead(); }
      const y = doc.y;
      if (ri % 2) doc.rect(left, y - 1, W, 16).fill('#F4F4F5');
      let x = left;
      doc.fillColor('#222').font('Helvetica').fontSize(7.5);
      cols.forEach((c, i) => { doc.text(displayValue(c, row[c.key], { pdf: true }), x + 3, y + 3, { width: widths[i] - 6, lineBreak: false, ellipsis: true, align: c.type === 'money' || c.type === 'number' ? 'right' : 'left' }); x += widths[i]; });
      doc.y = y + 16;
    });
    if (!report.rows.length) doc.fillColor('#666').fontSize(10).text('No records match the selected filters.', left, doc.y + 8);
    if (report.summary?.length) {
      if (doc.y > doc.page.height - 40 - report.summary.length * 14) { doc.addPage(); header(); }
      doc.moveDown(1).font('Helvetica-Bold').fontSize(9).fillColor('#111');
      for (const s of report.summary) doc.text(`${s.label}: ${displayValue({ type: s.type }, s.value, { pdf: true })}`, left, doc.y + 2);
    }
    doc.end();
  });
}
