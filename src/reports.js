// Revenue report: statement math + exports (Excel workbook and print-ready PDF) for the Reports tab.
// The server sends one row per booking whose money moved in the period (see shared/report.js).
// Excel files are formula-driven: the Summary sheet recalculates from the Bookings sheet.

export const STATUS_LABEL = { paid: 'Paid', cash_due: 'Cash due', refunded: 'Refunded', canceled: 'Canceled' };
export const METHOD_LABEL = { card: 'Card', cash: 'Cash' };
const r2 = (n) => Math.round(n * 100) / 100;
export const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(Number(n || 0)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const total = (rows, k) => r2(rows.reduce((s, r) => s + (Number(r[k]) || 0), 0));
const methodOf = (r) => METHOD_LABEL[r.method] || r.method;
const channelOf = (r) => r.partner || 'Direct';

function groupBy(rows, keyFn, field = 'netRevenue') {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    const g = map.get(key) || { key, bookings: 0, guests: 0, revenue: 0 };
    if (row.counted) {
      g.bookings += 1;
      g.guests += row.guests;
    }
    g.revenue = r2(g.revenue + row[field]);
    map.set(key, g);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue);
}

/** By payment method is money in, the statement's Card and Cash lines; the other breakdowns are net revenue. */
function byMethod(rows, lateCashOnCard) {
  const groups = groupBy(rows, methodOf, 'received');
  if (!lateCashOnCard) return groups;
  const of = (key) => groups.find((g) => g.key === key) || groups[groups.push({ key, bookings: 0, guests: 0, revenue: 0 }) - 1];
  of(METHOD_LABEL.card).revenue = r2(of(METHOD_LABEL.card).revenue - lateCashOnCard); // that late charge was handed over in cash
  of(METHOD_LABEL.cash).revenue = r2(of(METHOD_LABEL.cash).revenue + lateCashOnCard);
  return groups.sort((a, b) => b.revenue - a.revenue);
}

/** Day by day up to a month; month by month for longer periods. */
function byPeriod(days, from, to) {
  const monthly = Boolean(from && to) && (Date.parse(to) - Date.parse(from)) / 86400000 >= 31;
  const map = new Map();
  for (const d of days) {
    const key = monthly ? d.day.slice(0, 7) : d.day;
    const g = map.get(key) || { key, bookings: 0, guests: 0, revenue: 0 };
    g.bookings += d.bookings;
    g.guests += d.guests;
    g.revenue = r2(g.revenue + d.netRevenue);
    map.set(key, g);
  }
  return { monthly, groups: [...map.values()] };
}

/** The lines of one operator's split, as [label, amount, bold]. */
export const splitLines = (p) => [
  ['Sales', p.sales],
  ...(p.late ? [['Late charges', p.late]] : []),
  ['Card fees', -p.cardFees],
  ...(p.feesSplit ? [['Fees', p.fees]] : []),
  ['Net', p.pool],
  [`${p.name} ${p.share}%`, p.theirs, true],
  [`Wheelz ${r2(100 - p.share)}%`, r2(p.pool - p.theirs)],
  ...(p.feesSplit || !p.fees ? [] : [['Fees, Wheelz', p.fees]])
];

/** Everything the screen and the exports show. `report` is the server reply; rows may be empty. */
export function summarize(report, isAdmin) {
  const rows = report.rows || [];
  const split = report.split || [];
  const counted = rows.filter((r) => r.counted);
  const of = (method) => rows.filter((r) => r.method === method);
  const netRevenue = total(rows, 'netRevenue');
  const unearned = total(rows, 'unearned');
  const stripeFees = total(rows, 'stripeFee');
  const commission = total(rows, 'commission');
  const operatorShares = total(split, 'theirs');
  const period = byPeriod(report.days || [], report.from, report.to);
  const lateCashOnCard = total(of('card'), 'lateCash'); // a card booking whose late charge was paid in cash
  return {
    receipts: total(rows, 'received'),
    cardReceipts: r2(total(of('card'), 'received') - lateCashOnCard),
    cashReceipts: r2(total(of('cash'), 'received') + lateCashOnCard),
    depositCollected: total(rows, 'depositCharged'),
    refunded: total(rows, 'refunded'),
    depositKept: total(rows, 'depositKept'),
    netReceipts: total(rows, 'netReceipts'),
    stateIvu: total(rows, 'stateIvu'),
    municipalIvu: total(rows, 'municipalIvu'),
    netRevenue,
    earned: r2(netRevenue - unearned),
    unearned,
    stripeFees, commission, operatorShares,
    netToWheelz: isAdmin ? r2(netRevenue - stripeFees - commission - operatorShares) : null,
    depositReturned: total(rows, 'depositReturned'),
    depositReleased: total(rows, 'depositReleased'),
    depositStillHeld: total(rows, 'depositStillHeld'),
    depositOnHold: total(rows, 'depositOnHold'),
    bookings: counted.length,
    guests: counted.reduce((s, r) => s + r.guests, 0),
    average: counted.length ? r2((total(counted, 'sales') + total(counted, 'fees')) / counted.length) : 0,
    discounts: total(rows, 'discount'),
    jumpSeat: total(rows, 'jumpSeat'),
    lateCharges: total(rows, 'lateCharge'),
    cashDue: report.cashDue?.total || 0,
    cashDueCount: report.cashDue?.count || 0,
    unearnedBalance: report.unearnedBalance || 0,
    asOf: report.asOf || '',
    pending: report.pending || 0,
    byExperience: groupBy(rows, (r) => r.experience),
    byMethod: byMethod(rows, lateCashOnCard),
    byChannel: groupBy(rows, channelOf),
    byPeriod: period.groups,
    monthly: period.monthly
  };
}

/** The statement, top to bottom: [label, amount, kind]. kind: '' a line, 'sub' a detail of the line above, 'total' a subtotal. */
export const statementLines = (s, isAdmin) => [
  ['Gross receipts', s.receipts, ''],
  ['Card', s.cardReceipts, 'sub'],
  ['Cash', s.cashReceipts, 'sub'],
  ['Security deposits collected', -s.depositCollected, ''],
  ['Refunds', -s.refunded, ''],
  ['Security deposits kept', s.depositKept, ''],
  ['Net receipts', s.netReceipts, 'total'],
  ['State IVU (10.5%)', -s.stateIvu, ''],
  ['Municipal IVU (1%)', -s.municipalIvu, ''],
  ['Net revenue', s.netRevenue, 'total'],
  ['Earned', s.earned, 'sub'],
  ['Unearned', s.unearned, 'sub'],
  ...(isAdmin ? [
    ['Stripe fees', -s.stripeFees, ''],
    ['Partner commissions', -s.commission, ''],
    ['Operator shares', -s.operatorShares, ''],
    ['Net to Wheelz', s.netToWheelz, 'total']
  ] : [])
];

export const depositLines = (s) => [
  ['Collected', s.depositCollected],
  ['Returned', s.depositReturned],
  ['Released from card holds', s.depositReleased],
  ['Kept', s.depositKept],
  ['Still held', s.depositStillHeld],
  ['On card hold', s.depositOnHold]
];

/** [label, value, isCount, detail] */
export const activityLines = (s) => [
  ['Bookings', s.bookings, true],
  ['Guests', s.guests, true],
  ['Average booking', s.average],
  ['Discounts', s.discounts],
  ['Jump seat sales', s.jumpSeat],
  ['Late charges', s.lateCharges],
  ['Cash still due', s.cashDue, false, `${s.cashDueCount} ${s.cashDueCount === 1 ? 'booking' : 'bookings'}`],
  ['Unearned balance', s.unearnedBalance, false, s.asOf]
];

const basis = (asOf) => `Basis: money date, Puerto Rico time. Receipts count on the day paid, refunds on the day refunded. Unearned revenue is for rides after ${asOf}.`;
const fileName = (from, to, ext) => `Wheelz-revenue-${from}-to-${to}.${ext}`;
const stamp = (generatedBy) => `Generated ${new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' })} by ${generatedBy}`;

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------
const TEAL = 'FF0F3D3E';

/** The workbook as sheets for src/xlsx.js. Every Summary figure that can be is a formula over the Bookings sheet. */
export function reportSheets({ report, from, to, generatedBy, isAdmin }, { S, colName }) {
  const rows = report.rows || [];
  const split = (report.split || []).filter((p) => p.bookings || p.late);
  const s = summarize(report, isAdmin);

  // --- Bookings (data): [header, width, value, kind]; kind '' text, 'usd', 'int', or a formula of the row number ---
  const cols = [
    ['Booking ID', 13, (r) => r.id], ['Paid on', 11, (r) => r.paidOn], ['Ride date', 11, (r) => r.date], ['Ride ends', 11, (r) => r.ends],
    ['Experience', 36, (r) => r.experience], ['Guest', 22, (r) => r.guest], ['Email', 28, (r) => r.email], ['Phone', 16, (r) => r.phone],
    ['Guests', 8, (r) => r.guests, 'int'], ['Payment', 9, methodOf], ['Status', 10, (r) => STATUS_LABEL[r.status] || r.status],
    ['New booking', 9, (r) => (r.counted ? 1 : 0), 'int'],
    ['Received', 12, (r) => r.received, 'usd'], ['Deposit collected', 12, (r) => r.depositCharged, 'usd'], ['Refunds', 11, (r) => r.refunded, 'usd'],
    ['Deposit kept', 11, (r) => r.depositKept, 'usd'],
    ['Net receipts', 12, (r) => r.netReceipts, (n, L) => `${L.Received}${n}-${L['Deposit collected']}${n}-${L.Refunds}${n}+${L['Deposit kept']}${n}`],
    ['State IVU (10.5%)', 12, (r) => r.stateIvu, 'usd'], ['Municipal IVU (1%)', 12, (r) => r.municipalIvu, 'usd'],
    ['Net revenue', 12, (r) => r.netRevenue, (n, L) => `${L['Net receipts']}${n}-${L['State IVU (10.5%)']}${n}-${L['Municipal IVU (1%)']}${n}`],
    ['Unearned', 11, (r) => r.unearned, 'usd'], ['Ride price', 11, (r) => r.sales, 'usd'], ['Fees', 10, (r) => r.fees, 'usd'],
    ['Late charge', 11, (r) => r.lateCharge, 'usd'], ['Late charge cash', 11, (r) => r.lateCash, 'usd'],
    ...(isAdmin ? [['Stripe fee', 10, (r) => r.stripeFee, 'usd'], ['Partner commission', 12, (r) => r.commission, 'usd']] : []),
    ['Deposit returned', 12, (r) => r.depositReturned, 'usd'], ['Deposit released', 12, (r) => r.depositReleased, 'usd'],
    ['Deposit still held', 12, (r) => r.depositStillHeld, 'usd'], ['Deposit on card hold', 12, (r) => r.depositOnHold, 'usd'],
    ['Discount', 10, (r) => r.discount, 'usd'], ['Jump seat', 10, (r) => r.jumpSeat, 'usd'], ['Total charged', 12, (r) => r.total, 'usd'],
    ['Channel', 12, channelOf], ['Promo code', 14, (r) => r.promo], ['QR code', 14, (r) => r.source], ['Operator', 14, (r) => r.operator],
    ['Transfer', 16, (r) => r.transfer], ['Paid to operator', 12, (r) => r.paidElsewhere, 'usd']
  ];
  const L = Object.fromEntries(cols.map(([h], i) => [h, colName(i)]));
  const dataRows = [{ cells: cols.map(([h]) => h), s: S.header, height: 30 }];
  rows.forEach((row, i) => {
    dataRows.push({ cells: cols.map(([, , get, kind]) => {
      const v = get(row);
      if (typeof kind === 'function') return { f: kind(i + 2, L), v: Number(v) || 0, s: S.usd };
      if (kind === 'usd') return { v: Number(v) || 0, s: S.usd };
      if (kind === 'int') return { v: Number(v) || 0, s: S.int };
      return v || '';
    }) });
  });
  const last = Math.max(rows.length + 1, 2);
  const R = (h) => `Bookings!$${L[h]}$2:$${L[h]}$${last}`;

  // --- Summary ---
  const sm = [
    { cells: [{ v: 'Wheelz revenue report', s: S.title }], height: 24 },
    { cells: [{ v: `${from} to ${to}`, s: S.muted }] },
    { cells: [{ v: stamp(generatedBy), s: S.small }] },
    { cells: [{ v: basis(s.asOf), s: S.small }] },
    { cells: [] }
  ];
  const section = (title) => sm.push({ cells: [title, '', '', ''], s: S.section });
  /** Adds a line; returns its sheet row. */
  const put = (label, f, v, kind = '') => {
    const style = kind === 'total' ? S.totalUsd : kind === 'int' ? S.boldInt : kind === 'sub' ? S.usd : S.boldUsd;
    const cell = { v, s: style };
    if (f) cell.f = f;
    sm.push({ cells: [kind === 'total' ? { v: label, s: S.total } : kind === 'sub' ? `      ${label}` : label, cell] });
    return sm.length;
  };
  const B = (n) => `B${n}`;

  section('Statement');
  const gross = put('Gross receipts', `SUM(${R('Received')})`, s.receipts);
  put('Card', `SUMIFS(${R('Received')},${R('Payment')},"Card")-SUMIFS(${R('Late charge cash')},${R('Payment')},"Card")`, s.cardReceipts, 'sub');
  put('Cash', `SUMIFS(${R('Received')},${R('Payment')},"Cash")+SUMIFS(${R('Late charge cash')},${R('Payment')},"Card")`, s.cashReceipts, 'sub');
  const dep = put('Security deposits collected', `-SUM(${R('Deposit collected')})`, -s.depositCollected);
  const ref = put('Refunds', `-SUM(${R('Refunds')})`, -s.refunded);
  const kept = put('Security deposits kept', `SUM(${R('Deposit kept')})`, s.depositKept);
  const receipts = put('Net receipts', `${B(gross)}+${B(dep)}+${B(ref)}+${B(kept)}`, s.netReceipts, 'total');
  const ivu1 = put('State IVU (10.5%)', `-SUM(${R('State IVU (10.5%)')})`, -s.stateIvu);
  const ivu2 = put('Municipal IVU (1%)', `-SUM(${R('Municipal IVU (1%)')})`, -s.municipalIvu);
  const revenue = put('Net revenue', `${B(receipts)}+${B(ivu1)}+${B(ivu2)}`, s.netRevenue, 'total');
  put('Earned', `${B(revenue)}-${B(revenue + 2)}`, s.earned, 'sub');
  put('Unearned', `SUM(${R('Unearned')})`, s.unearned, 'sub');
  let shares = null;
  if (isAdmin) {
    const fee = put('Stripe fees', `-SUM(${R('Stripe fee')})`, -s.stripeFees);
    const com = put('Partner commissions', `-SUM(${R('Partner commission')})`, -s.commission);
    const op = put('Operator shares', '', -s.operatorShares);
    shares = sm[op - 1].cells[1]; // its formula points at the split sections further down
    put('Net to Wheelz', `${B(revenue)}+${B(fee)}+${B(com)}+${B(op)}`, s.netToWheelz, 'total');
  }
  sm.push({ cells: [] });

  section('Security deposits');
  put('Collected', `SUM(${R('Deposit collected')})`, s.depositCollected);
  put('Returned', `SUM(${R('Deposit returned')})`, s.depositReturned);
  put('Released from card holds', `SUM(${R('Deposit released')})`, s.depositReleased);
  put('Kept', `SUM(${R('Deposit kept')})`, s.depositKept);
  put('Still held', `SUM(${R('Deposit still held')})`, s.depositStillHeld);
  put('On card hold', `SUM(${R('Deposit on card hold')})`, s.depositOnHold);
  sm.push({ cells: [] });

  section('Activity');
  const count = put('Bookings', `SUM(${R('New booking')})`, s.bookings, 'int');
  put('Guests', `SUMIFS(${R('Guests')},${R('New booking')},1)`, s.guests, 'int');
  put('Average booking', `IF(${B(count)}=0,0,ROUND((SUMIFS(${R('Ride price')},${R('New booking')},1)+SUMIFS(${R('Fees')},${R('New booking')},1))/${B(count)},2))`, s.average);
  put('Discounts', `SUM(${R('Discount')})`, s.discounts);
  put('Jump seat sales', `SUM(${R('Jump seat')})`, s.jumpSeat);
  put('Late charges', `SUM(${R('Late charge')})`, s.lateCharges);
  put(`Cash still due (${s.cashDueCount})`, '', s.cashDue);
  put(`Unearned balance on ${s.asOf}`, '', s.unearnedBalance);
  sm.push({ cells: [] });

  const theirs = [];
  for (const p of split) {
    section(`${p.name} split`);
    const at = sm.length + 1; // sheet row of the first line
    put('Sales before tax, after refunds', '', p.sales);
    put('Late charges before tax', '', p.late || 0);
    put('Card fees', '', p.cardFees);
    put('Fees in the split', '', p.feesSplit ? p.fees : 0);
    put('Share %', '', p.share, 'int');
    put('Net', `B${at}+B${at + 1}-B${at + 2}+B${at + 3}`, p.pool);
    theirs.push(put(p.name, `ROUND(B${at + 5}*B${at + 4}/100,2)`, p.theirs));
    put('Wheelz', `B${at + 5}-B${at + 6}`, r2(p.pool - p.theirs));
    put('Fees kept by Wheelz', '', p.feesSplit ? 0 : p.fees);
    sm.push({ cells: [] });
  }
  if (shares && theirs.length) shares.f = `-(${theirs.map(B).join('+')})`;

  const received = { // the same formulas as the statement's Card and Cash lines
    Card: `SUMIFS(${R('Received')},${R('Payment')},"Card")-SUMIFS(${R('Late charge cash')},${R('Payment')},"Card")`,
    Cash: `SUMIFS(${R('Received')},${R('Payment')},"Cash")+SUMIFS(${R('Late charge cash')},${R('Payment')},"Card")`
  };
  const breakdown = (title, groups, header, measure = 'Net revenue') => {
    section(title);
    sm.push({ cells: ['', 'Bookings', 'Guests', measure].map((v) => ({ v, s: S.bold })) });
    for (const g of groups) {
      const key = String(g.key).replace(/"/g, '""');
      sm.push({ cells: [
        String(g.key),
        { f: `COUNTIFS(${R(header)},"${key}",${R('New booking')},1)`, v: g.bookings, s: S.int },
        { f: `SUMIFS(${R('Guests')},${R(header)},"${key}",${R('New booking')},1)`, v: g.guests, s: S.int },
        { f: measure === 'Net revenue' ? `SUMIFS(${R('Net revenue')},${R(header)},"${key}")` : received[g.key] || `SUMIFS(${R('Received')},${R(header)},"${key}")`, v: g.revenue, s: S.usd }
      ] });
    }
    sm.push({ cells: [] });
  };
  breakdown('By experience', s.byExperience, 'Experience');
  breakdown('By payment method', s.byMethod, 'Payment', 'Gross receipts');
  breakdown('By channel (partner code or direct)', s.byChannel, 'Channel');

  // --- Days ---
  const days = report.days || [];
  const dayRows = [{ cells: ['Day', 'Bookings', 'Guests', 'Received', 'Net receipts', 'Net revenue'], s: S.header, height: 30 }];
  for (const d of days) dayRows.push({ cells: [d.day, { v: d.bookings, s: S.int }, { v: d.guests, s: S.int }, { v: d.received, s: S.usd }, { v: d.netReceipts, s: S.usd }, { v: d.netRevenue, s: S.usd }] });
  const lastDay = Math.max(days.length + 1, 2);
  const sumOf = (col, v, style) => ({ f: `SUM(${col}2:${col}${lastDay})`, v, s: style });
  dayRows.push({ cells: [
    { v: 'Total', s: S.total },
    sumOf('B', total(days, 'bookings'), S.total), sumOf('C', total(days, 'guests'), S.total),
    sumOf('D', total(days, 'received'), S.totalUsd), sumOf('E', total(days, 'netReceipts'), S.totalUsd), sumOf('F', total(days, 'netRevenue'), S.totalUsd)
  ] });

  return [
    { name: 'Summary', widths: [38, 16, 12, 16], rows: sm, hideGrid: true, tabColor: TEAL },
    { name: 'Bookings', widths: cols.map(([, w]) => w), rows: dataRows, freezeHeader: true, autoFilter: `A1:${colName(cols.length - 1)}${Math.max(rows.length + 1, 1)}` },
    { name: 'Days', widths: [12, 10, 10, 14, 14, 14], rows: dayRows, freezeHeader: true }
  ];
}

export async function downloadExcel(args) {
  const x = await import('./xlsx.js');
  saveBlob(x.buildXlsx(reportSheets(args, x)), fileName(args.from, args.to, 'xlsx'));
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

export function reportHtml({ report, from, to, generatedBy, isAdmin }) {
  const rows = report.rows || [];
  const split = (report.split || []).filter((p) => p.bookings || p.late);
  const s = summarize(report, isAdmin);
  const pair = (label, value, cls = '') => `<tr class="${cls}"><td>${esc(label)}</td><td class="n">${value}</td></tr>`;
  const table = (title, groups, measure = 'Net revenue') => `
    <h2>${title}</h2>
    <table><thead><tr><th></th><th class="n">Bookings</th><th class="n">Guests</th><th class="n">${measure}</th></tr></thead><tbody>
    ${groups.map((g) => `<tr><td>${esc(g.key)}</td><td class="n">${g.bookings}</td><td class="n">${g.guests}</td><td class="n">${money(g.revenue)}</td></tr>`).join('')}
    </tbody></table>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(fileName(from, to, 'pdf').replace('.pdf', ''))}</title><style>
    @page { size: letter; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #142324; font-size: 11px; margin: 0; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #0F3D3E; padding-bottom: 8px; margin-bottom: 14px; }
    h1 { font-size: 20px; margin: 0; color: #0F3D3E; } .meta { color: #6E675F; font-size: 10px; text-align: right; }
    h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: #D95D39; margin: 18px 0 6px; break-after: avoid; }
    table { width: 100%; border-collapse: collapse; } th { text-align: left; font-size: 9px; text-transform: uppercase; color: #6E675F; border-bottom: 1px solid #D8D1C5; padding: 4px; }
    td { padding: 4px; font-size: 11px; border-bottom: 1px solid #F1EDE6; } .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; } tr { break-inside: avoid; }
    tr.sub td { color: #6E675F; font-size: 10px; border-bottom: 0; padding-top: 1px; padding-bottom: 1px; } tr.sub td:first-child { padding-left: 16px; }
    tr.total td { font-weight: 700; border-top: 2px solid #0F3D3E; border-bottom: 0; color: #0F3D3E; padding-bottom: 8px; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; } .small td { font-size: 9px; padding: 3px; } .small th { padding: 3px; }
    footer { margin-top: 16px; color: #6E675F; font-size: 9px; }
  </style></head><body>
    <header><div><h1>Wheelz revenue report</h1><div>${esc(from)} to ${esc(to)}</div></div>
      <div class="meta">${esc(stamp(generatedBy))}</div></header>
    <div class="cols">
      <div><h2>Statement</h2><table><tbody>${statementLines(s, isAdmin).map(([k, v, kind]) => pair(k, money(v), kind)).join('')}</tbody></table>
        ${s.pending ? `<div class="meta" style="text-align:left;margin-top:4px">${s.pending} card ${s.pending === 1 ? 'fee' : 'fees'} pending</div>` : ''}</div>
      <div><h2>Security deposits</h2><table><tbody>${depositLines(s).map(([k, v]) => pair(k, money(v))).join('')}</tbody></table>
        <h2>Activity</h2><table><tbody>${activityLines(s).map(([k, v, isCount, detail]) => pair(detail ? `${k} (${detail})` : k, isCount ? v : money(v))).join('')}</tbody></table></div>
    </div>
    ${table('By experience', s.byExperience)}
    <div class="cols"><div>${table('By payment method', s.byMethod, 'Gross receipts')}</div><div>${table('By channel', s.byChannel)}</div></div>
    ${table(s.monthly ? 'By month' : 'By day', s.byPeriod)}
    ${split.map((p) => `<h2>${esc(p.name)} split</h2><table><tbody>${splitLines(p).map(([k, v, bold]) => `<tr><td>${bold ? '<b>' : ''}${esc(k)}${bold ? '</b>' : ''}</td><td class="n">${bold ? '<b>' : ''}${money(v)}${bold ? '</b>' : ''}</td></tr>`).join('')}</tbody></table>`).join('')}
    <h2>Bookings (${rows.length})</h2>
    <table class="small"><thead><tr><th>Paid on</th><th>Ride</th><th>Booking</th><th>Guest</th><th>Experience</th><th>Payment</th><th class="n">Received</th><th class="n">Deposit</th><th class="n">Refunds</th><th class="n">IVU</th><th class="n">Net revenue</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.paidOn)}</td><td>${esc(r.date)}</td><td>${esc(r.id)}</td><td>${esc(r.guest)}</td><td>${esc(r.experience)}</td><td>${esc(methodOf(r))} • ${esc(STATUS_LABEL[r.status] || r.status)}</td><td class="n">${money(r.received)}</td><td class="n">${money(r.depositKept - r.depositCharged)}</td><td class="n">${money(-r.refunded)}</td><td class="n">${money(-(r.stateIvu + r.municipalIvu))}</td><td class="n">${money(r.netRevenue)}</td></tr>`).join('')}
    </tbody></table>
    <footer>${esc(basis(s.asOf))}</footer>
  </body></html>`;
}

export function printReport(args) {
  // Print from a hidden frame (no pop-up blockers). Choose "Save as PDF" in the print dialog.
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(frame);
  frame.contentDocument.open();
  frame.contentDocument.write(reportHtml(args));
  frame.contentDocument.close();
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }, 250);
}
