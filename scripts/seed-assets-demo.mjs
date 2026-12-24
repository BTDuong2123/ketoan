// Run from the project root: node --env-file=.env scripts/seed-assets-demo.mjs
// Explicit demo-only seed; uses the application's validation and posting APIs.
import pg from 'pg';

const tenantCode = 'demo';
const period = '2026-10';
const prefix = 'MAU-';
const base = `http://127.0.0.1:${process.env.WEB_PORT || 8088}`;
let token;
async function api(method, path, body) {
  const response = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(`${method} ${path}: ${JSON.stringify(result.error || result)}`);
  return result.data;
}

const common = { branchCode: 'CN01', unit: 'Chiếc', quantity: 1, books: ['internal', 'tax'], status: 'in_use', openingAccumulated: 0,
  note: 'DỮ LIỆU MẪU để xem thử báo cáo tháng 10/2026. Số tiền và thời gian là giả định minh họa.' };
const fixed = { ...common, kind: 'fixed_asset', categoryCode: 'TS-QL', assetAccount: '2114', depreciationAccount: '2141', expenseAccount: '6424' };
const tool = { ...common, kind: 'tool', categoryCode: 'CCDC-DH', depreciationAccount: '24228', expenseAccount: '64231' };
const assets = [
  { ...fixed, code: 'MAU-TS01', name: '[Mẫu] Máy chủ Dell — mới đưa vào sử dụng', acquiredDate: '2026-10-01', startDate: '2026-10-05', originalCost: 60000000, usefulLifeMonths: 60 },
  { ...fixed, code: 'MAU-TS02', name: '[Mẫu] Máy photocopy — khấu hao đều', acquiredDate: '2026-01-01', startDate: '2026-01-01', originalCost: 30000000, usefulLifeMonths: 60, openingAccumulated: 4500000, openingAsOf: '2026-09-30', openingRemainingMonths: 51 },
  { ...fixed, code: 'MAU-TS03', name: '[Mẫu] Máy chủ cũ — khấu hao hết, vẫn sử dụng', acquiredDate: '2021-10-01', startDate: '2021-10-01', originalCost: 60000000, usefulLifeMonths: 60, openingAccumulated: 60000000, openingAsOf: '2026-09-30', openingRemainingMonths: 0 },
  { ...fixed, code: 'MAU-TS04', name: '[Mẫu] Máy chủ nâng cấp — tăng nguyên giá 20 triệu', acquiredDate: '2025-10-01', startDate: '2025-10-01', originalCost: 60000000, usefulLifeMonths: 60, openingAccumulated: 12000000, openingAsOf: '2026-09-30', openingRemainingMonths: 48 },
  { ...fixed, code: 'MAU-TS05', name: '[Mẫu] Máy chủ thanh lý ngày 16/10', acquiredDate: '2022-10-01', startDate: '2022-10-01', originalCost: 60000000, usefulLifeMonths: 60, openingAccumulated: 48000000, openingAsOf: '2026-09-30', openingRemainingMonths: 12, status: 'disposed', disposedDate: '2026-10-16' },
  { ...tool, code: 'MAU-CC01', name: '[Mẫu] Laptop Dell 18 triệu — xuất dùng ngày 10/10', acquiredDate: '2026-10-01', startDate: '2026-10-10', originalCost: 18000000, usefulLifeMonths: 24 },
  { ...tool, code: 'MAU-CC02', name: '[Mẫu] Bộ bàn ghế văn phòng — phân bổ 250.000/tháng', acquiredDate: '2026-01-01', startDate: '2026-01-01', originalCost: 6000000, usefulLifeMonths: 24, openingAccumulated: 2250000, openingAsOf: '2026-09-30', openingRemainingMonths: 15, unit: 'Bộ' },
  { ...tool, code: 'MAU-CC03', name: '[Mẫu] Laptop cũ — phân bổ hết, vẫn sử dụng', acquiredDate: '2024-10-01', startDate: '2024-10-01', originalCost: 18000000, usefulLifeMonths: 24, openingAccumulated: 18000000, openingAsOf: '2026-09-30', openingRemainingMonths: 0 },
  { ...tool, code: 'MAU-CC04', name: '[Mẫu] Laptop hỏng — ghi giảm ngày 09/10', acquiredDate: '2026-02-01', startDate: '2026-02-01', originalCost: 18000000, usefulLifeMonths: 24, openingAccumulated: 6000000, openingAsOf: '2026-09-30', openingRemainingMonths: 16, status: 'disposed', disposedDate: '2026-10-09' },
  { ...tool, code: 'MAU-CC05', name: '[Mẫu] Máy in — tạm ngừng phân bổ', acquiredDate: '2025-10-01', startDate: '2025-10-01', originalCost: 5000000, usefulLifeMonths: 24, openingAccumulated: 2500000, openingAsOf: '2026-09-30', openingRemainingMonths: 12, status: 'stopped' },
];

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
await client.connect();
try {
  const tenant = (await client.query('SELECT id FROM tenants WHERE code=$1', [tenantCode])).rows[0];
  if (!tenant) throw new Error('Demo tenant does not exist.');
  const foreign = await client.query("SELECT code FROM assets WHERE tenant_id=$1 AND code NOT LIKE 'MAU-%'", [tenant.id]);
  if (foreign.rowCount) throw new Error('This tenant has non-sample assets. Seed stopped to avoid recalculating their depreciation.');
  const expectedCodes = new Set(assets.map(a => a.code));
  const current = await client.query('SELECT code,name FROM assets WHERE tenant_id=$1', [tenant.id]);
  if (current.rows.some(a => !expectedCodes.has(a.code) || !a.name.startsWith('[Mẫu]'))) throw new Error('Existing asset code conflicts with sample data.');
  const login = await api('POST', '/api/v1/auth/login', { tenantCode, email: process.env.SEED_ADMIN_EMAIL || 'admin@ketoan.local', password: process.env.SEED_ADMIN_PASSWORD });
  token = login.token;
  const existingCodes = new Set(current.rows.map(a => a.code));
  const missing = assets.filter(a => !existingCodes.has(a.code));
  if (missing.length) {
    await api('POST', '/api/v1/assets/import', { assets: missing, dryRun: true });
    const imported = await api('POST', '/api/v1/assets/import', { assets: missing });
    console.log('Imported:', JSON.stringify(imported));
  }
  const events = await api('GET', '/api/v1/asset-events?assetCode=MAU-TS04');
  if (!events.some(e => e.docNo === 'MAU-NANGCAP-202610')) {
    await api('POST', '/api/v1/assets/MAU-TS04/events', { kind: 'revaluation', date: '2026-10-01', docNo: 'MAU-NANGCAP-202610', costDelta: 20000000, depreciableDelta: 20000000, accumulatedDelta: 0, remainingMonths: 48, note: 'Mẫu nâng cấp: giá trị còn khấu hao 68 triệu, chia 48 tháng. Thay đổi thẻ, chưa lập phiếu ghi tăng nguyên giá vào sổ cái.' });
  }
  // Both books are posted by the application; avoid creating reversing entries on reruns.
  for (const book of ['internal', 'tax']) {
    const posted = await client.query("SELECT count(*)::int AS count FROM asset_depreciations d JOIN books b ON b.id=d.book_id WHERE d.tenant_id=$1 AND b.code=$2 AND d.year=2026 AND d.month=10", [tenant.id, book]);
    if (!posted.rows[0].count) {
      const run = await api('POST', '/api/v1/assets/depreciation', { period, books: [book], catchUp: false });
      console.log('Posted sample depreciation:', book, run.books[0].total);
    }
  }
  const report = await api('GET', '/api/v1/assets/register?book=internal&from=2026-10-01&to=2026-10-31');
  const samples = report.rows.filter(r => r.code.startsWith(prefix));
  if (samples.length !== assets.length) throw new Error(`Expected ${assets.length} sample report rows, got ${samples.length}`);
  console.table(samples.map(r => ({ code: r.code, kind: r.kind, cost: r.originalCost, opening: r.opening, charge: r.charge, closing: r.closing, remaining: r.remaining, status: r.status })));
  console.log('Report totals:', report.totals);
} finally { await client.end(); }
