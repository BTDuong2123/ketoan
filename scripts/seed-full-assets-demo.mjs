/** Run with node --env-file=.env.mau-daydu scripts/seed-full-assets-demo.mjs.
 * Only for its own dedicated database. All business writes use application APIs.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import pg from 'pg';

const database = new URL(process.env.DATABASE_URL).pathname.slice(1);
if (database !== 'ketoan_mau_daydu_20261015') throw new Error('Dedicated sample database required.');
process.env.LOG_LEVEL = 'fatal';
const progressFile = `.local/${database}-progress.json`;
const progress = fs.existsSync(progressFile) ? JSON.parse(fs.readFileSync(progressFile, 'utf8')) : {};
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const { runMigrations } = await import('../apps/api/dist/db/migrate.js');
const { seed } = await import('../apps/api/dist/db/seed.js');
const { buildApp } = await import('../apps/api/dist/app.js');
const { closeDb } = await import('../apps/api/dist/db/client.js');
let app;
let token;
async function call(method, url, payload) {
  const r = await app.inject({ method, url, ...(payload ? { payload } : {}), headers: token ? { authorization: `Bearer ${token}` } : {} });
  const body = r.json();
  if (r.statusCode >= 400 || !body.ok) throw new Error(`${method} ${url}: ${JSON.stringify(body.error || body)}`);
  return body.data;
}
async function step(key, fn) {
  if (Object.hasOwn(progress, key)) return progress[key];
  const data = await fn();
  progress[key] = data ?? true;
  fs.writeFileSync(progressFile, JSON.stringify(progress, null, 2));
  console.log('Completed:', key);
  return data;
}
const books = ['internal', 'tax'];
const bank = '11210001';
const supplier = 'MAU-NCC';
const range = 'from=2026-10-01&to=2026-10-31';
const common = { branchCode: 'CN01', unit: 'Chiếc', quantity: 1, books, status: 'in_use', departmentCode: 'IT', note: 'DỮ LIỆU GIẢ ĐỊNH để học nghiệp vụ tháng 10/2026. VAT 10% là giả định minh họa.' };
const fa = { ...common, kind: 'fixed_asset', categoryCode: 'TS-QL', assetAccount: '2114', depreciationAccount: '2141', expenseAccount: '6424' };
const cc = { ...common, kind: 'tool', categoryCode: 'CCDC-DH', depreciationAccount: '24228', expenseAccount: '64231' };
const opening = { openingAsOf: '2026-09-30' };
const assets = [
  { ...fa, code: 'MAU-TS01', name: '[Mẫu] Máy chủ Dell — mua mới, nghiệm thu 05/10', acquiredDate: '2026-10-01', startDate: '2026-10-05', originalCost: 60000000, usefulLifeMonths: 60 },
  { ...fa, ...opening, code: 'MAU-TS02', name: '[Mẫu] Máy photocopy — khấu hao 500.000/tháng', startDate: '2026-01-01', originalCost: 30000000, usefulLifeMonths: 60, openingAccumulated: 4500000, openingRemainingMonths: 51 },
  { ...fa, ...opening, code: 'MAU-TS03', name: '[Mẫu] Máy chủ cũ — khấu hao hết, vẫn sử dụng', startDate: '2021-10-01', originalCost: 60000000, usefulLifeMonths: 60, openingAccumulated: 60000000, openingRemainingMonths: 0 },
  { ...fa, ...opening, code: 'MAU-TS04', name: '[Mẫu] Máy chủ nâng cấp — có đủ phiếu 20 triệu', startDate: '2025-10-01', originalCost: 60000000, usefulLifeMonths: 60, openingAccumulated: 12000000, openingRemainingMonths: 48 },
  { ...fa, ...opening, code: 'MAU-TS05', name: '[Mẫu] Máy chủ thanh lý 16/10 — có phiếu ghi giảm, thu tiền', startDate: '2022-10-01', originalCost: 60000000, usefulLifeMonths: 60, openingAccumulated: 48000000, openingRemainingMonths: 12, status: 'disposed', disposedDate: '2026-10-16' },
  { ...cc, code: 'MAU-CC01', name: '[Mẫu] Laptop Dell — nhập kho, xuất dùng 10/10', acquiredDate: '2026-10-02', startDate: '2026-10-10', originalCost: 18000000, usefulLifeMonths: 24 },
  { ...cc, ...opening, code: 'MAU-CC02', name: '[Mẫu] Bàn ghế — điều chuyển chi nhánh 15/10', startDate: '2026-01-01', originalCost: 6000000, usefulLifeMonths: 24, openingAccumulated: 2250000, openingRemainingMonths: 15, unit: 'Bộ' },
  { ...cc, ...opening, code: 'MAU-CC03', name: '[Mẫu] Laptop cũ — phân bổ hết, vẫn sử dụng', startDate: '2024-10-01', originalCost: 18000000, usefulLifeMonths: 24, openingAccumulated: 18000000, openingRemainingMonths: 0 },
  { ...cc, ...opening, code: 'MAU-CC04', name: '[Mẫu] Laptop hỏng 09/10 — xử lý hết giá trị còn lại', startDate: '2026-02-01', originalCost: 18000000, usefulLifeMonths: 24, openingAccumulated: 6000000, openingRemainingMonths: 16, status: 'disposed', disposedDate: '2026-10-09' },
  { ...cc, ...opening, code: 'MAU-CC05', name: '[Mẫu] Máy in — tạm ngừng phân bổ', startDate: '2025-10-01', originalCost: 5000000, usefulLifeMonths: 24, openingAccumulated: 2500000, openingRemainingMonths: 12, status: 'stopped' },
  { ...cc, code: 'MAU-CC06', name: '[Mẫu] Chuột máy tính — phân bổ một lần', categoryCode: 'CCDC', depreciationAccount: '24218', startDate: '2026-10-01', originalCost: 150000, usefulLifeMonths: 1 },
  { ...cc, ...opening, code: 'MAU-CC07', name: '[Mẫu] Bộ thiết bị — phân bổ 60% IT, 40% kinh doanh', startDate: '2026-01-01', originalCost: 24000000, usefulLifeMonths: 24, openingAccumulated: 9000000, openingRemainingMonths: 15, unit: 'Bộ', allocations: [
    { percent: 60, branchCode: 'CN01', expenseAccount: '64231', departmentCode: 'IT' },
    { percent: 40, branchCode: 'CN02', expenseAccount: '64131', departmentCode: 'KD' },
  ] },
];

const line = (debitAccount, creditAccount, amount, more = {}) => ({ debitAccount, creditAccount, amount, department: 'IT', ...more });
async function voucher(key, date, description, lines, more = {}) {
  return step(key, () => call('POST', '/api/v1/vouchers', { docType: 'manual', branchCode: 'CN01', docDate: date, docNo: key, description: `[Mẫu] ${description}`, reference: key, books, lines, ...more }));
}
const taxLine = (debit, credit, amount, code, no, date, extra = {}) => line(debit, credit, amount, { taxCode: code, taxAmount: amount / 10, invoiceNo: no, invoiceSerial: 'MAU26', invoiceDate: date, invoicePartnerName: 'Đối tác giả định - không phải hóa đơn thật', ...extra });
async function linked(key, code, kind, date, description, lines, more = {}) {
  return step(key, () => call('POST', `/api/v1/assets/${code}/postings`, { kind, docDate: date, description: `[Mẫu] ${description}`, books, lines, ...more }));
}
try {
  await runMigrations();
  await seed();
  app = await buildApp();
  const login = await call('POST', '/api/v1/auth/login', { tenantCode: 'demo', email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD });
  token = login.token;
  const tenant = (await client.query("SELECT id FROM tenants WHERE code='demo'")).rows[0].id;
  await step('catalogs', async () => {
    for (const [code, name, kind] of [[supplier, '[Mẫu] Nhà cung cấp thiết bị', 'supplier'], ['MAU-KH', '[Mẫu] Khách mua máy thanh lý', 'customer'], ['MAU-CSH', '[Mẫu] Chủ sở hữu góp vốn', 'other']]) {
      await call('PUT', `/api/v1/partners/${code}`, { name, kind, note: 'Đối tượng giả định, không dùng giao dịch thật.' });
    }
    await call('POST', '/api/v1/branches', { code: 'CN02', name: '[Mẫu] Chi nhánh kinh doanh' });
    for (const [code, name] of [['IT', 'Công nghệ thông tin'], ['KD', 'Kinh doanh']]) await call('PUT', `/api/v1/dimensions/department/${code}`, { name: `[Mẫu] ${name}` });
    await call('POST', '/api/v1/tax-codes', { code: 'V10TS', name: '[Mẫu] VAT TSCĐ 10% - giả định', rate: 10, direction: 'input', accountCode: '1332', reportGroup: '10' });
  });
  await step('opening', () => call('POST', '/api/v1/opening-balances', {
    branchCode: 'CN01', docDate: '2026-09-30', docNo: 'MAU-SD-0930', description: '[Mẫu] Số dư chuyển sổ, khớp toàn bộ thẻ tài sản cũ', books,
    lines: [
      { accountCode: '1111', debit: 20000000 }, { accountCode: bank, debit: 500000000 },
      { accountCode: '2114', debit: 210000000 }, { accountCode: '2141', credit: 124500000 },
      { accountCode: '24228', debit: 33250000 }, { accountCode: '1531', debit: 5000000 },
      { accountCode: '41111', credit: 643750000, partnerCode: 'MAU-CSH' },
    ],
  }));
  await step('asset-cards', () => call('POST', '/api/v1/assets/import', { assets }));
  await voucher('MAU-MUA-TS01', '2026-10-01', 'Mua máy chủ Dell 60 triệu, VAT giả định 10%, chưa trả NCC', [taxLine('2411', '33111', 60000000, 'V10TS', 'MAU-HD001', '2026-10-01')], { partnerCode: supplier });
  await linked('MAU-GT-TS01', 'MAU-TS01', 'increase', '2026-10-05', 'Nghiệm thu máy chủ Dell, chuyển 2411 sang 2114', [line('2114', '2411', 60000000)]);
  await voucher('MAU-TT-TS01', '2026-10-06', 'Thanh toán hóa đơn máy chủ Dell 66 triệu', [line('33111', bank, 66000000, { cashflowCode: '21' })], { docType: 'bank_payment', partnerCode: supplier });

  await voucher('MAU-MUA-CC01', '2026-10-02', 'Mua laptop 18 triệu nhập kho, VAT giả định 10%', [taxLine('1531', '33111', 18000000, 'V10', 'MAU-HD002', '2026-10-02')], { partnerCode: supplier });
  await linked('MAU-XUAT-CC01', 'MAU-CC01', 'increase', '2026-10-10', 'Xuất laptop từ kho vào sử dụng, phân bổ 24 tháng', [line('24228', '1531', 18000000)]);
  await voucher('MAU-TT-CC01', '2026-10-12', 'Trả trước một phần 10 triệu cho hóa đơn laptop; còn nợ 9,8 triệu', [line('33111', bank, 10000000, { cashflowCode: '02' })], { docType: 'bank_payment', partnerCode: supplier });

  await voucher('MAU-NC-TS04', '2026-10-01', 'MAU-TS04: tập hợp chi phí nâng cấp 20 triệu, VAT giả định 10%', [taxLine('2414', '33111', 20000000, 'V10TS', 'MAU-HD003', '2026-10-01')], { partnerCode: supplier });
  await voucher('MAU-NT-TS04', '2026-10-01', 'MAU-TS04: nghiệm thu nâng cấp, ghi tăng nguyên giá 20 triệu', [line('2114', '2414', 20000000)]);
  await step('upgrade-card', () => call('POST', '/api/v1/assets/MAU-TS04/events', { kind: 'revaluation', date: '2026-10-01', docNo: 'MAU-NT-TS04', costDelta: 20000000, depreciableDelta: 20000000, accumulatedDelta: 0, remainingMonths: 48, note: 'Có phiếu MAU-NC-TS04, MAU-NT-TS04 và MAU-TT-TS04. Nguyên giá 80 triệu, còn 68 triệu/48 tháng.' }));
  await voucher('MAU-TT-TS04', '2026-10-03', 'MAU-TS04: thanh toán toàn bộ nâng cấp 22 triệu gồm VAT', [line('33111', bank, 22000000, { cashflowCode: '21' })], { docType: 'bank_payment', partnerCode: supplier });
  await voucher('MAU-SUACHUA', '2026-10-07', 'Sửa chữa thông thường máy photocopy, không tăng nguyên giá', [line('64278', bank, 2000000, { cashflowCode: '02' })], { docType: 'bank_payment' });
  await linked('MAU-MUA-CC06', 'MAU-CC06', 'increase', '2026-10-01', 'Mua chuột máy tính 150.000 đồng, phân bổ một lần trong tháng', [line('24218', '1111', 150000)]);
  await step('transfer-card', () => call('POST', '/api/v1/assets/MAU-CC02/events', { kind: 'transfer', date: '2026-10-15', docNo: 'MAU-DC-CC02', toBranchCode: 'CN02', note: 'Bàn giao nội bộ; không đổi tổng giá trị CCDC. Chi phí tháng được chia theo ngày.' }));
  for (const [code, result, note] of [['MAU-TS03', 'ok', 'Đã khấu hao hết nhưng vẫn dùng bình thường'], ['MAU-CC04', 'damaged', 'Hỏng hoàn toàn; giả định phê duyệt ghi hết giá trị còn lại vào chi phí, không bồi thường'], ['MAU-CC05', 'unused', 'Mẫu trạng thái tạm ngừng để thử chức năng; không phải quy tắc tự động dừng phân bổ khi không sử dụng']]) {
    await step(`audit-${code}`, () => call('POST', `/api/v1/assets/${code}/events`, { kind: 'audit', date: '2026-10-08', docNo: `MAU-KK-${code}`, result, actualQuantity: 1, note }));
  }
  await step('monthly-depreciation', () => call('POST', '/api/v1/assets/depreciation', { period: '2026-10', books, catchUp: false }));
  const internalCards = await call('GET', '/api/v1/assets?book=internal');
  const disposedAsset = internalCards.find(a => a.code === 'MAU-TS05');
  const brokenTool = internalCards.find(a => a.code === 'MAU-CC04');
  await linked('MAU-GG-TS05', 'MAU-TS05', 'decrease', '2026-10-16', 'Thanh lý máy chủ: xóa nguyên giá, hao mòn và giá trị còn lại', [line('2141', '2114', disposedAsset.accumulated), line('8111', '2114', disposedAsset.remaining)], { salePrice: 15000000, disposalCost: 500000 });
  await voucher('MAU-BAN-TS05', '2026-10-16', 'Thu tiền bán thanh lý máy chủ 15 triệu, VAT giả định 10%', [taxLine(bank, '7111', 15000000, 'R10', 'MAU-HD004', '2026-10-16', { cashflowCode: '22' })], { docType: 'bank_receipt', partnerCode: 'MAU-KH' });
  await voucher('MAU-CP-TS05', '2026-10-16', 'Chi phí tháo dỡ, thanh lý máy chủ 500.000 đồng', [line('8111', '1111', 500000)] , { docType: 'payment' });
  await linked('MAU-GG-CC04', 'MAU-CC04', 'decrease', '2026-10-09', 'Báo hỏng laptop: ghi hết phần chưa phân bổ vào chi phí theo giả định được phê duyệt', [line('64231', '24228', brokenTool.remaining)]);
  for (const [payment, invoice, amount, date] of [
    ['MAU-TT-TS01', 'MAU-MUA-TS01', 66000000, '2026-10-06'],
    ['MAU-TT-CC01', 'MAU-MUA-CC01', 10000000, '2026-10-12'],
    ['MAU-TT-TS04', 'MAU-NC-TS04', 22000000, '2026-10-03'],
  ]) {
    await step(`settle-${payment}`, async () => {
      const items = (await client.query('SELECT id,doc_no FROM debt_items WHERE tenant_id=$1 AND account_code=$2 AND doc_no=ANY($3)', [tenant, '33111', [payment, invoice]])).rows;
      return call('POST', '/api/v1/debt-allocations', { pairs: [{ debitItemId: items.find(i => i.doc_no === payment).id, creditItemId: items.find(i => i.doc_no === invoice).id, amount }], date, note: '[Mẫu] Ghép đúng phiếu thanh toán với hóa đơn tương ứng.' });
    });
  }

  const checks = [];
  const check = (name, actual, expected) => { assert.equal(Math.round(actual * 100), Math.round(expected * 100), `${name}: ${actual} != ${expected}`); checks.push({ name, actual, expected, ok: true }); };
  const allReports = {};
  for (const book of books) {
    const report = await call('GET', `/api/v1/assets/register?book=${book}&${range}`);
    const trial = await call('GET', `/api/v1/reports/trial-balance?book=${book}&${range}&postingOnly=true`);
    const row = code => trial.rows.find(r => r.code === code) ?? { closingDebit: 0, closingCredit: 0 };
    const balance = code => row(code).closingDebit - row(code).closingCredit;
    const retained = report.rows.filter(a => a.status !== 'disposed');
    check(`${book}: 12 asset cards`, report.rows.length, 12);
    check(`${book}: original cost retained vs 2114`, balance('2114'), retained.filter(a => a.kind === 'fixed_asset').reduce((s, a) => s + a.originalCost, 0));
    check(`${book}: accumulated retained vs 2141`, -balance('2141'), retained.filter(a => a.kind === 'fixed_asset').reduce((s, a) => s + a.closing, 0));
    check(`${book}: unallocated tools vs 24228+24218`, balance('24228') + balance('24218'), retained.filter(a => a.kind === 'tool').reduce((s, a) => s + a.remaining, 0));
    check(`${book}: 2411 fully capitalized`, balance('2411'), 0);
    check(`${book}: 2414 fully capitalized`, balance('2414'), 0);
    check(`${book}: tools remaining in warehouse`, balance('1531'), 5000000);
    check(`${book}: outstanding supplier debt`, -balance('33111'), 9800000);
    check(`${book}: TSCĐ VAT input`, balance('1332'), 8000000);
    check(`${book}: CCDC VAT input`, balance('1331'), 1800000);
    check(`${book}: VAT output disposal`, -balance('33311'), 1500000);
    check(`${book}: total opening debit=credit`, trial.totals.openingDebit, trial.totals.openingCredit);
    check(`${book}: total movements debit=credit`, trial.totals.debit, trial.totals.credit);
    check(`${book}: total closing debit=credit`, trial.totals.closingDebit, trial.totals.closingCredit);
    check(`${book}: October depreciation`, report.totals.charge, 5397312);
    allReports[book] = { assets: report, trialBalance: trial };
  }
  const unbalanced = await client.query('SELECT entry_id FROM ledger_lines GROUP BY entry_id HAVING sum(debit)<>sum(credit)');
  check('Every journal entry is balanced', unbalanced.rowCount, 0);
  const invoices = (await client.query('SELECT direction,count(*)::int AS count,sum(total_tax) AS tax FROM tax_invoices GROUP BY direction')).rows;
  const unsettled = (await client.query("SELECT doc_no,amount-settled_amount AS remaining FROM debt_items WHERE tenant_id=$1 AND account_code='33111' AND amount>settled_amount", [tenant])).rows;
  check('Only one supplier invoice remains unpaid', unsettled.length, 1);
  assert.equal(unsettled[0].doc_no, 'MAU-MUA-CC01');
  check('Unpaid laptop invoice', Number(unsettled[0].remaining), 9800000);
  check('Three input invoices recorded', invoices.find(i => i.direction === 'input').count, 3);
  check('One output disposal invoice recorded', invoices.find(i => i.direction === 'output').count, 1);
  const summary = { database, tenant: 'demo', period: '2026-10', assets: assets.length, checks, invoices, reports: allReports, steps: progress };
  fs.writeFileSync(`.local/${database}-verification.json`, JSON.stringify(summary, null, 2));
  console.log(`PASS: ${checks.length} reconciliation checks. Database: ${database}`);
} finally {
  if (app) await app.close();
  await closeDb();
  await client.end();
}
