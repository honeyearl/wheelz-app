// Report math + exports (Excel workbook and print-ready PDF) for the Reports tab.
// Excel files are formula-driven: the Summary sheet recalculates from the Bookings sheet.

export const STATUS_LABEL = { paid: 'Paid', cash_due: 'Cash due', refunded: 'Refunded', canceled: 'Canceled' };
export const METHOD_LABEL = { card: 'Card', cash: 'Cash' };
const r2 = (n) => Math.round(n * 100) / 100;
export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Money actually kept for a row (cash not yet collected = 0, refunds and money another operator still owes subtracted). */
const collected = (row) => (row.status === 'cash_due' ? 0 : r2(row.total - row.refunded - (row.owed || 0)));

const isLive = (row) => row.status === 'paid' || row.status === 'cash_due';

function groupBy(rows, keyFn) {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    const g = map.get(key) || { key, bookings: 0, guests: 0, sales: 0, collected: 0 };
    if (isLive(row)) {
      g.bookings += 1;
      g.guests += row.guests;
      g.sales = r2(g.sales + row.price);
    }
    g.collected = r2(g.collected + collected(row));
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.collected - a.collected);
}

/** The lines of one operator's split, as [label, amount, bold]. */
export const splitLines = (p) => [
  ['Sales', p.sales],
  ['Card fees', -p.cardFees],
  ...(p.feesSplit ? [['Fees', p.fees]] : []),
  ['Net', p.pool],
  [`${p.name} ${p.share}%`, p.theirs, true],
  [`Wheelz ${r2(100 - p.share)}%`, r2(p.pool - p.theirs)],
  ...(p.feesSplit || !p.fees ? [] : [['Fees, Wheelz', p.fees]])
];

export function summarize(rows) {
  const paid = rows.filter((r) => r.status === 'paid' || r.status === 'canceled'); // canceled rows only carry money that was kept
  const due = rows.filter((r) => r.status === 'cash_due');
  const sum = (list, k) => r2(list.reduce((s, r) => s + (typeof k === 'function' ? k(r) : r[k]), 0));
  return {
    bookings: rows.filter(isLive).length,
    guests: rows.filter(isLive).reduce((s, r) => s + r.guests, 0),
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

export async function downloadExcel({ rows, split = [], from, to, generatedBy, isAdmin }) {
  const { buildXlsx, S, colName } = await import('./xlsx.js');

  // --- Bookings (data) ---
  const cols = [
    ['Booking ID', 13], ['Tour date', 11], ['Time', 10], ['Experience', 38], ['Guest', 22], ['Email', 28], ['Phone', 16],
    ['Guests', 8], ['Payment', 9], ['Status', 10], ['Experience price', 15], ['State IVU (10.5%)', 15], ['Municipal IVU (1%)', 16],
    ['Fees & deposits', 14], ['Total charged', 14], ['Refunded', 11], ['Net collected', 14], ['Partner', 12]
  ];
  if (isAdmin) cols.push(['Partner commission', 17]);
  cols.push(['Discount (already in price)', 16], ['Promo code', 14], ['Operator', 14], ['Deposit returned', 15], ['QR code', 14]);
  if (isAdmin) cols.push(['Transfer from', 16], ['Paid to operator', 15], ['Owed by operator', 15]);
  const lastCol = colName(cols.length - 1);
  const owes = isAdmin ? `-${lastCol}` : ''; // money another operator still owes is not collected yet
  const usd = (v) => ({ v: Number(v) || 0, s: S.usd });
  const dataRows = [{ cells: cols.map(([h]) => h), s: S.header, height: 30 }];
  rows.forEach((row, i) => {
    const n = i + 2;
    const cells = [
      row.id, row.date, row.time, row.experience, row.guest, row.email, row.phone, Number(row.guests) || 0,
      METHOD_LABEL[row.method] || row.method, STATUS_LABEL[row.status] || row.status,
      usd(row.price), usd(row.stateIvu), usd(row.municipalIvu), usd(row.fees), usd(row.total), usd(row.refunded),
      { f: `IF(J${n}="Cash due",0,O${n}-P${n}${owes && owes + n})`, v: collected(row), s: S.usd }, row.partner || 'Direct'
    ];
    if (isAdmin) cells.push(usd(row.commission));
    cells.push(usd(row.discount), row.promo || '', row.operator || '', usd(row.depositReturned), row.source || '');
    if (isAdmin) cells.push(row.transfer || '', usd(row.paidElsewhere), usd(row.owed));
    dataRows.push({ cells });
  });
  const last = rows.length + 1;

  // --- Summary (formulas over the Bookings sheet) ---
  const R = (col) => `Bookings!$${col}$2:$${col}$${Math.max(last, 2)}`;
  const s = summarize(rows);
  const sm = [
    { cells: [{ v: 'Wheelz booking report', s: S.title }], height: 24 },
    { cells: [{ v: `Tour dates ${from} to ${to}`, s: S.muted }] },
    { cells: [{ v: `Generated ${new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' })} by ${generatedBy}`, s: S.small }] },
    { cells: [] }
  ];
  const section = (title) => sm.push({ cells: [title, '', '', ''], s: S.section });
  const metric = (label, f, v, int, note) => sm.push({ cells: [label, { f, v, s: int ? S.boldInt : S.boldUsd }, note ? { v: note, s: S.small } : ''] });

  const kept = (col) => `SUMIFS(${R(col)},${R('J')},"Paid")+SUMIFS(${R(col)},${R('J')},"Canceled")`;

  section('At a glance');
  metric('Bookings (active)', `COUNTIFS(${R('J')},"<>Refunded",${R('J')},"<>Canceled")`, s.bookings, true);
  metric('Guests', `SUMIFS(${R('H')},${R('J')},"<>Refunded",${R('J')},"<>Canceled")`, s.guests, true);
  metric('Money collected', `SUM(${R('Q')})`, s.collected, false, 'card + cash, after refunds');
  metric('   by card', `SUMIFS(${R('Q')},${R('I')},"Card")`, s.cardCollected);
  metric('   in cash', `SUMIFS(${R('Q')},${R('I')},"Cash")`, s.cashCollected);
  metric('Cash still due', `SUMIFS(${R('O')},${R('J')},"Cash due")`, s.cashDue, false, 'booked, not yet paid');
  metric('Refunded', `SUM(${R('P')})`, s.refunded);
  sm.push({ cells: [] });
  section('Taxes & breakdown (paid, plus amounts kept on canceled)');
  metric('Experience sales', kept('K'), s.sales);
  metric('PR State IVU (10.5%)', kept('L'), s.stateIvu);
  metric('Municipal IVU (1%)', kept('M'), s.municipalIvu);
  metric('Fees & deposits', kept('N'), s.fees);
  if (isAdmin) metric('Partner commission earned', kept('S'), s.commission);
  sm.push({ cells: [] });
  for (const p of split) {
    section(`${p.name} split`);
    const at = sm.length + 1; // sheet row of the first line
    metric('Sales before tax, after refunds', '', p.sales);
    metric('Card fees', '', p.cardFees);
    metric('Fees in the split', '', p.feesSplit ? p.fees : 0);
    metric('Share %', '', p.share, true);
    metric('Net', `B${at}-B${at + 1}+B${at + 2}`, p.pool);
    metric(p.name, `ROUND(B${at + 4}*B${at + 3}/100,2)`, p.theirs);
    metric('Wheelz', `B${at + 4}-B${at + 5}`, r2(p.pool - p.theirs));
    metric('Fees kept by Wheelz', '', p.feesSplit ? 0 : p.fees);
    sm.push({ cells: [] });
  }

  const breakdown = (title, groups, col) => {
    section(title);
    sm.push({ cells: ['', 'Bookings', 'Guests', 'Collected'].map((v) => ({ v, s: S.bold })) });
    for (const g of groups) {
      const key = String(g.key).replace(/"/g, '""');
      sm.push({ cells: [
        String(g.key),
        { f: `COUNTIFS(${R(col)},"${key}",${R('J')},"<>Refunded",${R('J')},"<>Canceled")`, v: g.bookings },
        { f: `SUMIFS(${R('H')},${R(col)},"${key}",${R('J')},"<>Refunded",${R('J')},"<>Canceled")`, v: g.guests },
        { f: `SUMIFS(${R('Q')},${R(col)},"${key}")`, v: g.collected, s: S.usd }
      ] });
    }
    sm.push({ cells: [] });
  };
  breakdown('By experience', s.byExperience, 'D');
  breakdown('By payment method', s.byMethod, 'I');
  breakdown('By channel (partner code or direct)', s.byChannel, 'R');

  const blob = buildXlsx([
    { name: 'Summary', widths: [34, 14, 12, 18], rows: sm, hideGrid: true, tabColor: TEAL },
    { name: 'Bookings', widths: cols.map(([, w]) => w), rows: dataRows, freezeHeader: true, autoFilter: `A1:${lastCol}${Math.max(last, 1)}` }
  ]);
  saveBlob(blob, `Wheelz-report-${from}-to-${to}.xlsx`);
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

export function printReport({ rows, split = [], from, to, generatedBy, isAdmin }) {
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
    ${split.map((p) => `<h2>${esc(p.name)} split</h2><table><tbody>${splitLines(p).map(([k, v, bold]) => `<tr><td>${bold ? '<b>' : ''}${esc(k)}${bold ? '</b>' : ''}</td><td class="n">${bold ? '<b>' : ''}${money(v)}${bold ? '</b>' : ''}</td></tr>`).join('')}</tbody></table>`).join('')}
    <h2>Bookings (${rows.length})</h2>
    <table class="small"><thead><tr><th>Date</th><th>Booking</th><th>Guest</th><th>Experience</th><th class="n">Guests</th><th>Payment</th><th class="n">Total</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.id)}</td><td>${esc(r.guest)}</td><td>${esc(r.experience)}</td><td class="n">${r.guests}</td><td>${esc(METHOD_LABEL[r.method] || r.method)} • ${esc(STATUS_LABEL[r.status] || r.status)}</td><td class="n">${money(r.total)}</td></tr>`).join('')}
    </tbody></table>
    <footer>IVU and sales figures include paid bookings and any amount kept on canceled ones. Cash-due bookings are counted once the cash is collected.</footer>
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
