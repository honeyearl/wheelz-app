// Report math + exports (Excel workbook and print-ready PDF) for the Reports tab.
// Excel files are formula-driven: the Summary sheet recalculates from the Bookings sheet.

export const STATUS_LABEL = { paid: 'Paid', cash_due: 'Cash due', refunded: 'Refunded' };
export const METHOD_LABEL = { card: 'Card', cash: 'Cash' };
const r2 = (n) => Math.round(n * 100) / 100;
export const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Money actually kept for a row (cash not yet collected = 0, refunds subtracted). */
const collected = (row) => (row.status === 'cash_due' ? 0 : r2(row.total - row.refunded));

function groupBy(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    const g = map.get(key) || { key, bookings: 0, guests: 0, sales: 0, collected: 0 };
    if (row.status !== 'refunded') {
      g.bookings += 1;
      g.guests += row.guests;
      g.sales = r2(g.sales + row.price);
    }
    g.collected = r2(g.collected + collected(row));
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.collected - a.collected);
}

export function summarize(rows) {
  const paid = rows.filter((r) => r.status === 'paid');
  const due = rows.filter((r) => r.status === 'cash_due');
  const sum = (list, k) => r2(list.reduce((s, r) => s + (typeof k === 'function' ? k(r) : r[k]), 0));
  return {
    bookings: rows.filter((r) => r.status !== 'refunded').length,
    guests: rows.filter((r) => r.status !== 'refunded').reduce((s, r) => s + r.guests, 0),
    collected: sum(rows, collected),
    cardCollected: sum(rows.filter((r) => r.method === 'card'), collected),
    cashCollected: sum(rows.filter((r) => r.method === 'cash'), collected),
    cashDue: sum(due, 'total'),
    cashDueCount: due.length,
    sales: sum(paid, 'price'),
    stateIvu: sum(paid, 'stateIvu'),
    municipalIvu: sum(paid, 'municipalIvu'),
    fees: sum(paid, 'fees'),
    refunded: sum(rows, 'refunded'),
    commission: rows.some((r) => r.commission != null) ? sum(paid, (r) => r.commission || 0) : null,
    byExperience: groupBy(rows, (r) => r.experience),
    byMethod: groupBy(rows, (r) => METHOD_LABEL[r.method] || r.method),
    byChannel: groupBy(rows, (r) => r.partner || 'Direct')
  };
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------
const TEAL = 'FF0F3D3E';
const USD = '"$"#,##0.00';

export async function downloadExcel({ rows, from, to, generatedBy, isAdmin }) {
  const { default: ExcelJS } = await import('exceljs'); // loaded only when someone exports
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Wheelz';
  wb.created = new Date();

  const sm = wb.addWorksheet('Summary', { properties: { tabColor: { argb: TEAL } }, views: [{ showGridLines: false }] });
  const ws = wb.addWorksheet('Bookings', { views: [{ state: 'frozen', ySplit: 1 }] });

  // --- Bookings (data) ---
  const cols = [
    ['Booking ID', 'id', 13], ['Tour date', 'date', 11], ['Time', 'time', 10], ['Experience', 'experience', 38],
    ['Guest', 'guest', 22], ['Email', 'email', 28], ['Phone', 'phone', 16], ['Guests', 'guests', 8],
    ['Payment', 'method', 9], ['Status', 'status', 10], ['Experience price', 'price', 15], ['State IVU (10.5%)', 'stateIvu', 15],
    ['Municipal IVU (1%)', 'municipalIvu', 16], ['Fees & deposits', 'fees', 14], ['Total charged', 'total', 14], ['Refunded', 'refunded', 11],
    ['Net collected', null, 14], ['Partner', 'partner', 12]
  ];
  if (isAdmin) cols.push(['Partner commission', 'commission', 17]);
  ws.columns = cols.map(([header, key, width]) => ({ header, key: key || 'net', width }));

  rows.forEach((row, i) => {
    const n = i + 2;
    ws.addRow({
      ...row,
      date: row.date,
      method: METHOD_LABEL[row.method] || row.method,
      status: STATUS_LABEL[row.status] || row.status,
      partner: row.partner || 'Direct',
      net: { formula: `IF(J${n}="Cash due",0,O${n}-P${n})`, result: collected(row) }
    });
  });
  const last = rows.length + 1;
  ['K', 'L', 'M', 'N', 'O', 'P', 'Q', 'S'].forEach((c) => (ws.getColumn(c).numFmt = USD));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
  head.alignment = { vertical: 'middle', wrapText: true };
  head.height = 30;
  ws.autoFilter = { from: 'A1', to: `${isAdmin ? 'S' : 'R'}1` };

  // --- Summary (formulas over the Bookings sheet) ---
  sm.columns = [{ width: 34 }, { width: 14 }, { width: 12 }, { width: 18 }, { width: 18 }];
  const R = (col) => `Bookings!$${col}$2:$${col}$${Math.max(last, 2)}`;
  const s = summarize(rows);

  sm.addRow(['Wheelz booking report']).font = { bold: true, size: 16, color: { argb: TEAL } };
  sm.addRow([`Tour dates ${from} to ${to}`]).font = { color: { argb: 'FF5C564E' } };
  sm.addRow([`Generated ${new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' })} by ${generatedBy}`]).font = { size: 9, color: { argb: 'FF6E675F' } };
  sm.addRow([]);

  const metric = (label, formula, result, fmt, note) => {
    const row = sm.addRow([label, { formula, result }, note || '']);
    row.getCell(2).numFmt = fmt || USD;
    row.getCell(2).font = { bold: true };
    row.getCell(3).font = { size: 9, color: { argb: 'FF6E675F' } };
    return row;
  };
  const section = (title) => {
    const row = sm.addRow([title]);
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TEAL } };
  };

  section('At a glance');
  metric('Bookings (not refunded)', `COUNTIFS(${R('J')},"<>Refunded")`, s.bookings, '0');
  metric('Guests', `SUMIFS(${R('H')},${R('J')},"<>Refunded")`, s.guests, '0');
  metric('Money collected', `SUM(${R('Q')})`, s.collected, USD, 'card + cash, after refunds');
  metric('   by card', `SUMIFS(${R('Q')},${R('I')},"Card")`, s.cardCollected);
  metric('   in cash', `SUMIFS(${R('Q')},${R('I')},"Cash")`, s.cashCollected);
  metric('Cash still due', `SUMIFS(${R('O')},${R('J')},"Cash due")`, s.cashDue, USD, 'booked, not yet paid');
  metric('Refunded', `SUM(${R('P')})`, s.refunded);
  sm.addRow([]);
  section('Taxes & breakdown (paid bookings)');
  metric('Experience sales', `SUMIFS(${R('K')},${R('J')},"Paid")`, s.sales);
  metric('PR State IVU (10.5%)', `SUMIFS(${R('L')},${R('J')},"Paid")`, s.stateIvu);
  metric('Municipal IVU (1%)', `SUMIFS(${R('M')},${R('J')},"Paid")`, s.municipalIvu);
  metric('Fees & deposits', `SUMIFS(${R('N')},${R('J')},"Paid")`, s.fees);
  if (isAdmin) metric('Partner commission earned', `SUMIFS(${R('S')},${R('J')},"Paid")`, s.commission);
  sm.addRow([]);

  const breakdown = (title, groups, col) => {
    section(title);
    const h = sm.addRow(['', 'Bookings', 'Guests', 'Collected']);
    h.font = { bold: true };
    for (const g of groups) {
      const key = String(g.key).replace(/"/g, '""');
      const row = sm.addRow([
        g.key,
        { formula: `COUNTIFS(${R(col)},"${key}",${R('J')},"<>Refunded")`, result: g.bookings },
        { formula: `SUMIFS(${R('H')},${R(col)},"${key}",${R('J')},"<>Refunded")`, result: g.guests },
        { formula: `SUMIFS(${R('Q')},${R(col)},"${key}")`, result: g.collected }
      ]);
      row.getCell(4).numFmt = USD;
    }
    sm.addRow([]);
  };
  breakdown('By experience', s.byExperience, 'D');
  breakdown('By payment method', s.byMethod, 'I');
  breakdown('By channel (partner code or direct)', s.byChannel, 'R');

  const buf = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Wheelz-report-${from}-to-${to}.xlsx`);
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// PDF (browser print → "Save as PDF")
// ---------------------------------------------------------------------------
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function printReport({ rows, from, to, generatedBy, isAdmin }) {
  const s = summarize(rows);
  const kpi = (label, value, sub = '') => `<div class="kpi"><div class="l">${label}</div><div class="v">${value}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div>`;
  const table = (title, groups) => `
    <h2>${title}</h2>
    <table><thead><tr><th></th><th class="n">Bookings</th><th class="n">Guests</th><th class="n">Collected</th></tr></thead><tbody>
    ${groups.map((g) => `<tr><td>${esc(g.key)}</td><td class="n">${g.bookings}</td><td class="n">${g.guests}</td><td class="n">${money(g.collected)}</td></tr>`).join('')}
    </tbody></table>`;

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Wheelz report ${from} to ${to}</title><style>
    @page { size: letter; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #142324; font-size: 11px; margin: 0; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #0F3D3E; padding-bottom: 8px; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0; color: #0F3D3E; } .meta { color: #6E675F; font-size: 10px; text-align: right; }
    h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #D95D39; margin: 18px 0 6px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .kpi { border: 1px solid #E7E2D8; border-radius: 8px; padding: 8px 10px; background: #FAF8F5; break-inside: avoid; }
    .kpi .l { font-size: 9px; text-transform: uppercase; color: #6E675F; font-weight: 700; } .kpi .v { font-size: 16px; font-weight: 700; color: #0F3D3E; } .kpi .s { font-size: 9px; color: #6E675F; }
    table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 9px; text-transform: uppercase; color: #6E675F; border-bottom: 1px solid #D8D1C5; padding: 4px; }
    td { padding: 4px; font-size: 11px; border-bottom: 1px solid #F1EDE6; } .n { text-align: right; font-variant-numeric: tabular-nums; } tr { break-inside: avoid; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; } .small td { font-size: 9.5px; }
    footer { margin-top: 16px; color: #6E675F; font-size: 9px; }
  </style></head><body>
    <header><div><h1>Wheelz booking report</h1><div>Tour dates ${esc(from)} to ${esc(to)}</div></div>
      <div class="meta">Generated ${esc(new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' }))}<br>by ${esc(generatedBy)}</div></header>
    <div class="kpis">
      ${kpi('Money collected', money(s.collected), 'after refunds')}
      ${kpi('Bookings', s.bookings, `${s.guests} guests`)}
      ${kpi('Cash still due', money(s.cashDue), `${s.cashDueCount} ${s.cashDueCount === 1 ? 'booking' : 'bookings'}`)}
      ${kpi('Refunded', money(s.refunded))}
      ${kpi('Experience sales', money(s.sales), 'paid bookings')}
      ${kpi('PR State IVU', money(s.stateIvu), '10.5%')}
      ${kpi('Municipal IVU', money(s.municipalIvu), '1%')}
      ${isAdmin ? kpi('Partner commission', money(s.commission)) : kpi('Fees & deposits', money(s.fees))}
    </div>
    ${table('By experience', s.byExperience)}
    <div class="cols"><div>${table('By payment method', s.byMethod)}</div><div>${table('By channel', s.byChannel)}</div></div>
    <h2>Bookings (${rows.length})</h2>
    <table class="small"><thead><tr><th>Date</th><th>Booking</th><th>Guest</th><th>Experience</th><th class="n">Guests</th><th>Payment</th><th class="n">Total</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.id)}</td><td>${esc(r.guest)}</td><td>${esc(r.experience)}</td><td class="n">${r.guests}</td><td>${esc(METHOD_LABEL[r.method] || r.method)} • ${esc(STATUS_LABEL[r.status] || r.status)}</td><td class="n">${money(r.total)}</td></tr>`).join('')}
    </tbody></table>
    <footer>IVU and sales figures include paid bookings only. Cash-due bookings are counted once the cash is collected.</footer>
  </body></html>`;

  // Print from a hidden frame (no pop-up blockers). Choose "Save as PDF" in the print dialog.
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  frame.contentDocument.open();
  frame.contentDocument.write(html);
  frame.contentDocument.close();
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }, 250);
}
