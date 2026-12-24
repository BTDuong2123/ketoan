/** Gợi ý đặt hàng, chuyển shop theo tồn tối đa. */
import { TAX_RATE, allocateTransfers, avgPerDay, buyOptions, familiesBy, orderNeed, orderProgress, priceFor, roundPack, skuInfo, suggestMax, suggestWarehouseMax, type FormulaConfig, type NeedInput, type TransferMode, giftItemsOf } from '@ketoan/contracts/purchasing';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { listSupplierProducts, unitsForOrders, unitsOf } from './purchase-prices.js';
import { listDocs, listPolicies } from './store.js';
import { treeOf, defaultWh, type BranchNode } from './hierarchy.js';
import { type SkuSetting, getFormula, listSkuSettings, stockRows, salesRows, inTransitRows, listLevels, lastMonthSales, packOf } from './max-stock-data.js';
import { today, r3, json } from './max-stock-common.js';

/* ------------------------------------------------------------------ dữ liệu chung của một chi nhánh cha */

interface Snapshot {
  tree: Awaited<ReturnType<typeof treeOf>>;
  cfg: FormulaConfig;
  asOf: string;
  /** Kho của chi nhánh cha tính tồn / lấy max; kho chuẩn của từng shop. */
  stockWhs: Set<string>; maxWhs: Set<string>; shopWh: Map<string, string>;
  stock: Map<string, number>; // key `${branchCode}|${wh}|${sku}`
  sales: Map<string, number[]>; // key `${branchCode}|${sku}` → theo ngày lùi
  transit: Map<string, number>; // key `${branchCode}|${sku}` (hàng đang về chi nhánh đó)
  levels: Map<string, { max: number; min: number }>; // key `${branchCode}|${wh}|${sku}`
  settings: Map<string, SkuSetting>;
  window: number;
}

async function snapshot(trx: Db, tenantId: string, parentCode: string, asOf = today(), opts: { skus?: string[] } = {}): Promise<Snapshot> {
  const tree = await treeOf(trx, tenantId, parentCode);
  const { config: cfg } = await getFormula(trx, tenantId, parentCode);
  const ids = tree.all.map((b) => b.id);
  const idToCode = new Map(tree.all.map((b) => [b.id, b.code]));
  const settingsList = await listSkuSettings(trx, tenantId, opts.skus);
  const settings = new Map(settingsList.map((s) => [s.sku, s]));
  const salesDays = Math.max(...cfg.terms.filter((t) => t.key === 'shopSales').map((t) => t.days ?? 7), 1);
  const window = Math.max(cfg.windowDays, salesDays, ...settingsList.map((s) => s.windowDays ?? 0));
  const [stock, sales, transit, levels] = await Promise.all([
    stockRows(trx, tenantId, ids, opts.skus), salesRows(trx, tenantId, ids, window, asOf), inTransitRows(trx, tenantId, ids, asOf), listLevels(trx, tenantId, { branchCodes: tree.all.map((b) => b.code), skus: opts.skus }),
  ]);
  const active = tree.parent.warehouses.filter((w) => w.isActive).map((w) => w.code);
  const stockWhs = new Set(cfg.stockWarehouses.length ? cfg.stockWarehouses : active);
  const maxWhs = new Set(cfg.maxWarehouses.length ? cfg.maxWarehouses : [defaultWh(tree.parent)]);
  const shopWh = new Map(tree.shops.map((s) => [s.code, cfg.shopWarehouses[s.code] || defaultWh(s)]));
  // Dòng không ghi kho, hoặc ghi mã kho không thuộc chi nhánh đó (phiếu chuyển chép mã kho đầu đi), tính vào kho mặc định.
  const whOf = (branchId: string, wh: string) => { const b = tree.all.find((x) => x.id === branchId)!; return wh && b.warehouses.some((w) => w.code === wh) ? wh : defaultWh(b); };
  const sm = new Map<string, number>();
  for (const r of stock) { const k = `${idToCode.get(r.branchId)}|${whOf(r.branchId, r.warehouse)}|${r.sku}`; sm.set(k, (sm.get(k) ?? 0) + r.qty); }
  const sl = new Map<string, number[]>();
  for (const r of sales) { const k = `${idToCode.get(r.branchId)}|${r.sku}`; const a = sl.get(k) ?? Array(window).fill(0); if (r.day >= 0 && r.day < window) a[r.day] += r.qty; sl.set(k, a); }
  const tm = new Map<string, number>();
  for (const r of transit) { const k = `${idToCode.get(r.branchId)}|${r.sku}`; tm.set(k, (tm.get(k) ?? 0) + r.qty); }
  const lm = new Map(levels.map((l) => [`${l.branchCode}|${l.warehouseCode}|${l.sku}`, { max: l.max, min: l.min }]));
  return { tree, cfg, asOf, stockWhs, maxWhs, shopWh, stock: sm, sales: sl, transit: tm, levels: lm, settings, window };
}

/** Phần còn lại chưa về của các đơn đặt đang mở (mọi NCC) trong cây, theo mã (ĐVT nhỏ nhất). */
async function pendingOrders(trx: Db, tenantId: string, branchCodes: string[]) {
  const docs = (await listDocs(trx, tenantId, { kind: 'order,receipt' })).filter((d) => d.status !== 'cancelled');
  const set = new Set(branchCodes);
  const orders = docs.filter((d) => d.kind === 'order' && set.has(d.branchCode) && ['draft', 'pending_approval', 'approved'].includes(d.status));
  const units = await unitsForOrders(trx, tenantId, orders);
  const out = new Map<string, number>();
  const byOrder = new Map<string, { docNo: string; partnerCode: string; date: string; remaining: number; sku: string }[]>();
  for (const o of orders) for (const l of orderProgress(o, docs, undefined, units).lines) {
    if (l.remainingBase <= 0) continue;
    out.set(l.sku, (out.get(l.sku) ?? 0) + l.remainingBase);
    (byOrder.get(l.sku) ?? byOrder.set(l.sku, []).get(l.sku)!).push({ docNo: o.docNo, partnerCode: o.partnerCode, date: o.docDate, remaining: l.remainingBase, sku: l.sku });
  }
  return { qty: out, detail: byOrder, docs };
}

const sumWhs = (m: Map<string, number>, branch: string, whs: Set<string>, sku: string) => [...whs].reduce((s, w) => s + (m.get(`${branch}|${w}|${sku}`) ?? 0), 0);

/* ------------------------------------------------------------------ phân tích đặt hàng */

export interface AnalysisRow {
  sku: string; name: string; barcode: string; brandCode: string; brandName: string; partnerCode: string; partnerName: string; taxCode: string;
  baseUnit: string; pack?: number; packUnit?: string; price: number | null; priceIncludesVat: boolean; promo: string;
  need: number; parts: { key: string; label: string; signed: number }[]; options: number[]; suggest: number;
  maxWarehouse: number; minWarehouse: number; warehouseStock: number; warehouseInTransit: number; shopInTransit: number; maxShop: number; shopStock: number; shopSales: number; prevMonthSales: number; onOrder: number;
  /** NCC chọn theo: lan_nhap = lần nhập gần nhất · bang_gia = NCC có bảng giá đang hiệu lực mới nhất · '' = chưa rõ; nccCount = số NCC khai bán mã. */
  partnerSource: 'last_receipt' | 'price_list' | ''; supplierCount: number;
  shopsBelowMax: number; shopsWithMax: number; supplierNote: string; supplierSku: string; supplierName: string; orders: { docNo: string; partnerCode: string; date: string; remaining: number; sku: string }[];
  /** Họ mã (mã cha + mã con đuôi Z / Q / K / M / T / B…): số của dòng đã cộng dồn cả họ; đây là chi tiết từng mã. Trống = mã đơn lẻ. */
  members: FamilyMember[];
}

export interface FamilyMember { sku: string; name: string; kind: string; warehouseStock: number; shopStock: number; inTransit: number; onOrder: number; shopSales: number; prevMonthSales: number; maxWarehouse: number; maxShop: number }

export async function orderAnalysis(trx: Db, tenantId: string, parentCode: string, f: { asOf?: string; sku?: string } = {}) {
  const asOf = f.asOf ?? today();
  const snap = await snapshot(trx, tenantId, parentCode, asOf, f.sku ? { skus: [f.sku] } : {});
  const { tree, cfg } = snap;
  const codes = tree.all.map((b) => b.code);
  const pend = await pendingOrders(trx, tenantId, codes);
  // Shop tính vào công thức: shop con trừ shop bỏ ra ở MH18 (shop nghỉ / tạm dừng — vẫn ở cây phân cấp).
  const fShops = tree.shops.filter((s) => !cfg.excludeShops.includes(s.code));
  const lastMonth = await lastMonthSales(trx, tenantId, fShops.map((s) => s.id), asOf);
  // Mã cần xét: có max, có tồn, có bán, có đơn đang về, có đi đường trong cây.
  const skus = new Set<string>();
  for (const k of snap.levels.keys()) skus.add(k.split('|')[2]!);
  for (const [k, v] of snap.stock) if (v !== 0) skus.add(k.split('|')[2]!);
  for (const k of snap.sales.keys()) skus.add(k.split('|')[1]!);
  for (const k of snap.transit.keys()) skus.add(k.split('|')[1]!);
  for (const k of pend.qty.keys()) skus.add(k);
  // HỌ MÃ (1 cấp, products.parent_sku — quét theo mã hoặc chỉ định tay ở mặt hàng): phân tích theo mã CHA, cộng dồn số của mọi mã con
  // (tồn, max, bán, đi đường, đơn đang đặt) — hàng tặng / kẹp quà còn nhiều thì không nhập thêm mã cha.
  const parentMap = new Map((await trx.selectFrom('products').select(['sku', 'parent_sku']).where('tenant_id', '=', tenantId).where('parent_sku', 'is not', null).execute()).map((r) => [r.sku, r.parent_sku!]));
  const parentOf = (s: string) => parentMap.get(s) ?? s;
  const families = familiesBy([...skus].filter(Boolean), parentOf);
  let parents = [...families.keys()];
  if (f.sku) { const want = parentOf(f.sku); parents = [want]; if (!families.has(want)) families.set(want, [want]); }
  if (!parents.length) return { rows: [] as AnalysisRow[], formula: cfg, parent: { code: tree.parent.code, name: tree.parent.name }, shops: fShops.length, asOf };
  const list = [...new Set(parents.flatMap((p) => families.get(p)!))];
  const [prods, units, sps, partners, policies] = await Promise.all([
    trx.selectFrom('products').select(['sku', 'name', 'barcode', 'brand_code', 'tax_in_code']).where('tenant_id', '=', tenantId).where('sku', 'in', list).execute(),
    unitsOf(trx, tenantId, list),
    listSupplierProducts(trx, tenantId, { skus: list }),
    trx.selectFrom('partners').select(['code', 'name', 'company_name']).where('tenant_id', '=', tenantId).execute(),
    listPolicies(trx, tenantId),
  ]);
  const brands = new Map((await trx.selectFrom('item_classes').select(['code', 'name']).where('tenant_id', '=', tenantId).execute()).map((r) => [r.code, r.name]));
  const pname = new Map(partners.map((p) => [p.code, p.company_name || p.name]));
  const prodOf = new Map(prods.map((p) => [p.sku, p]));
  // NCC của mã: lần nhập gần nhất (phiếu nhập đã duyệt / chờ duyệt); chưa nhập lần nào thì NCC có bảng giá đang hiệu lực, mới nhất
  // (hiệu lực từ muộn nhất). Họ mã: lần nhập gần nhất của bất kỳ mã nào trong họ.
  const lastBuy = new Map<string, { partner: string; date: string }>();
  for (const d of pend.docs.filter((x) => x.kind === 'receipt' && x.status !== 'draft').sort((a, b) => a.docDate.localeCompare(b.docDate))) for (const l of d.lines) if (l.sku) lastBuy.set(parentOf(l.sku), { partner: d.partnerCode, date: d.docDate });
  /** Số liệu một mã (theo ĐVT nhỏ nhất). */
  const inputOf = (sku: string): NeedInput => {
    const shopSalesByDay = Array(snap.window).fill(0) as number[];
    for (const s of fShops) { const a = snap.sales.get(`${s.code}|${sku}`); if (a) a.forEach((q, i) => { shopSalesByDay[i]! += q; }); }
    return {
      maxWarehouse: [...snap.maxWhs].reduce((s, w) => s + (snap.levels.get(`${tree.parent.code}|${w}|${sku}`)?.max ?? 0), 0),
      minWarehouse: [...snap.maxWhs].reduce((s, w) => s + (snap.levels.get(`${tree.parent.code}|${w}|${sku}`)?.min ?? 0), 0),
      warehouseStock: sumWhs(snap.stock, tree.parent.code, snap.stockWhs, sku),
      warehouseInTransit: snap.transit.get(`${tree.parent.code}|${sku}`) ?? 0,
      shopInTransit: fShops.reduce((s, x) => s + (snap.transit.get(`${x.code}|${sku}`) ?? 0), 0),
      shopSalesByDay, prevMonthSales: lastMonth.get(sku) ?? 0, onOrder: pend.qty.get(sku) ?? 0,
      shops: fShops.map((s) => { const wh = snap.shopWh.get(s.code)!; return { code: s.code, max: snap.levels.get(`${s.code}|${wh}|${sku}`)?.max ?? 0, onHand: snap.stock.get(`${s.code}|${wh}|${sku}`) ?? 0 }; }),
    };
  };
  const rows: AnalysisRow[] = [];
  for (const sku of parents) {
    const memberSkus = families.get(sku)!;
    const per = memberSkus.map((m) => ({ sku: m, input: inputOf(m) }));
    // Cộng dồn cả họ (cùng ĐVT nhỏ nhất).
    const input: NeedInput = per.slice(1).reduce((acc, x) => ({
      maxWarehouse: acc.maxWarehouse + x.input.maxWarehouse, minWarehouse: acc.minWarehouse + x.input.minWarehouse, warehouseStock: acc.warehouseStock + x.input.warehouseStock, warehouseInTransit: acc.warehouseInTransit + x.input.warehouseInTransit,
      shopInTransit: acc.shopInTransit + x.input.shopInTransit, shopSalesByDay: acc.shopSalesByDay.map((q, i) => q + (x.input.shopSalesByDay[i] ?? 0)), prevMonthSales: acc.prevMonthSales + x.input.prevMonthSales,
      onOrder: acc.onOrder + x.input.onOrder, shops: acc.shops.map((s, i) => ({ code: s.code, max: s.max + (x.input.shops[i]?.max ?? 0), onHand: s.onHand + (x.input.shops[i]?.onHand ?? 0) })),
    }), per[0]!.input);
    const shopsIn = input.shops;
    const p = prodOf.get(sku);
    const us = units[sku];
    const pk = packOf(us);
    const res = orderNeed(input, cfg);
    const spRows = sps.filter((x) => x.sku === sku && x.partnerCode);
    const live = spRows.filter((x) => x.isActive && (!x.validTo || x.validTo >= asOf) && (!x.validFrom || x.validFrom <= asOf))
      .sort((a, b) => Number(b.price !== null && b.price !== undefined) - Number(a.price !== null && a.price !== undefined) || (b.validFrom ?? '').localeCompare(a.validFrom ?? ''));
    const partnerCode = lastBuy.get(sku)?.partner ?? live[0]?.partnerCode ?? spRows[0]?.partnerCode ?? '';
    const partnerSource: AnalysisRow['partnerSource'] = lastBuy.has(sku) ? 'last_receipt' : partnerCode ? 'price_list' : '';
    const supplierCount = new Set(spRows.map((x) => x.partnerCode)).size;
    const spOf = spRows.find((x) => x.partnerCode === partnerCode);
    const fixed = priceFor(sps, { date: asOf, partnerCode, sku, unit: pk.baseUnit }, us ?? []);
    // Đơn giá chưa VAT theo ĐVT nhỏ nhất (giá gồm VAT thì bỏ thuế).
    const rate = TAX_RATE[p?.tax_in_code ?? 'V08'] ?? 0;
    const unitPrice = fixed ? fixed.price / (fixed.row.priceIncludesVat ? 1 + rate / 100 : 1) : null; // priceFor đã quy về ĐVT nhỏ nhất
    const promo = policies.filter((x) => x.isActive && ['promo_gift', 'item_discount', 'qty_tier'].includes(x.kind) && (x.scope.sku === sku || (x.kind === 'promo_gift' && giftItemsOf(x).some((i) => i.sku === sku)) || (!x.scope.sku && p?.brand_code && x.scope.brandCode === p.brand_code)) && (!x.validTo || x.validTo >= asOf) && (!x.validFrom || x.validFrom <= asOf))
      .map((x) => x.name).slice(0, 3).join('; ');
    const options = buyOptions(res.need, pk.pack);
    const suggest = res.need > 0 ? (cfg.roundBuy === 'none' ? Math.ceil(res.need) : roundPack(res.need, pk.pack, cfg.roundBuy === 'nearest' ? 'nearest' : 'up')) : 0;
    const salesDays = Math.max(1, cfg.terms.find((t) => t.key === 'shopSales')?.days ?? 7);
    // Chi tiết từng mã trong họ (mã cha + mã con) — hiện dưới dòng mã cha, ghi vào đơn đặt.
    const members = memberSkus.length > 1 ? per.map((x) => ({
      sku: x.sku, name: prodOf.get(x.sku)?.name ?? x.sku, kind: x.sku === sku ? 'Mã chính' : (skuInfo(x.sku).label || `đuôi ${skuInfo(x.sku).suffix ?? ''}`),
      warehouseStock: r3(x.input.warehouseStock), shopStock: r3(x.input.shops.reduce((t, s) => t + s.onHand, 0)), inTransit: r3(x.input.warehouseInTransit + x.input.shopInTransit), onOrder: r3(x.input.onOrder),
      shopSales: r3(x.input.shopSalesByDay.slice(0, salesDays).reduce((t, q) => t + q, 0)), prevMonthSales: r3(x.input.prevMonthSales), maxWarehouse: x.input.maxWarehouse, maxShop: x.input.shops.reduce((t, s) => t + s.max, 0),
    })) : [];
    rows.push({
      sku, name: p?.name ?? sku, barcode: p?.barcode ?? '', brandCode: p?.brand_code ?? '', brandName: brands.get(p?.brand_code ?? '') ?? (p?.brand_code ?? ''),
      partnerCode, partnerName: pname.get(partnerCode) ?? '', partnerSource, supplierCount, taxCode: p?.tax_in_code ?? 'V08', baseUnit: pk.baseUnit, pack: pk.pack, packUnit: pk.packUnit,
      price: unitPrice === null ? null : Math.round(unitPrice * 100) / 100, priceIncludesVat: false, promo,
      need: res.need, parts: res.parts.map((x) => ({ key: x.key, label: x.label, signed: x.signed })), options, suggest,
      maxWarehouse: input.maxWarehouse, minWarehouse: input.minWarehouse, warehouseStock: r3(input.warehouseStock), warehouseInTransit: r3(input.warehouseInTransit), shopInTransit: r3(input.shopInTransit),
      maxShop: shopsIn.reduce((t, x) => t + x.max, 0), shopStock: r3(shopsIn.reduce((t, x) => t + x.onHand, 0)), shopSales: r3(input.shopSalesByDay.slice(0, salesDays).reduce((t, x) => t + x, 0)),
      prevMonthSales: r3(input.prevMonthSales), onOrder: r3(input.onOrder), shopsBelowMax: shopsIn.filter((x) => x.max > 0 && x.onHand < x.max).length, shopsWithMax: shopsIn.filter((x) => x.max > 0).length,
      supplierNote: spOf?.note ?? '', supplierSku: spOf?.supplierSku ?? '', supplierName: spOf?.supplierName ?? '', orders: memberSkus.flatMap((m) => pend.detail.get(m) ?? []), members,
    });
  }
  rows.sort((a, b) => (a.brandName || '~').localeCompare(b.brandName || '~', 'vi') || (a.partnerCode || '~').localeCompare(b.partnerCode || '~') || a.sku.localeCompare(b.sku));
  return { rows, formula: cfg, parent: { code: tree.parent.code, name: tree.parent.name }, shops: fShops.length, asOf };
}

/* ------------------------------------------------------------------ bảng tồn max (theo shop / theo mã) */

export interface MaxBoardRow {
  branchCode: string; branchName: string; warehouseCode: string; sku: string; name: string; baseUnit: string; pack?: number; packUnit?: string;
  onHand: number; avgPerDay: number; windowDays: number; coverDays: number; suggested: number; max: number; min: number; hasLevel: boolean; transferMode: TransferMode;
  /** Kho: tổng max các shop con. */
  shopMaxSum?: number;
}

/** Bảng tồn max của một chi nhánh / shop (mode branch: mỗi mã một dòng) hoặc của một mã ở mọi chi nhánh trong cây (mode sku). */
export async function maxBoard(trx: Db, tenantId: string, parentCode: string, f: { branchCode?: string; warehouseCode?: string; sku?: string; asOf?: string }) {
  const snap = await snapshot(trx, tenantId, parentCode, f.asOf ?? today(), f.sku ? { skus: [f.sku] } : {});
  const { tree, cfg } = snap;
  const targets = f.sku ? tree.all : tree.all.filter((b) => b.code === (f.branchCode || tree.parent.code));
  if (!targets.length) throw Errors.validation(`${f.branchCode} không thuộc chi nhánh ${parentCode}`);
  const isParent = (code: string) => code === tree.parent.code;
  // Kho xem: chọn ở màn (chi nhánh cha nhiều kho, shop cũng chọn được kho của nó); không chọn thì kho tính max / kho chuẩn của shop.
  // Kho chính = kho lấy max của chi nhánh cha (mặc định) / kho chuẩn của shop: chỉ kho này có gợi ý max. Kho khác (khuyến mại…)
  // khai tay — gợi ý ở mọi kho sẽ nhân đôi tồn max (cùng tổng max shop cho nhiều kho).
  const mainWh = (b: BranchNode) => (isParent(b.code) ? [...snap.maxWhs][0] || defaultWh(b) : snap.shopWh.get(b.code) ?? defaultWh(b));
  const whFor = (b: BranchNode) => {
    if (f.warehouseCode && !f.sku && (isParent(b.code) || b.warehouses.some((w) => w.code === f.warehouseCode))) return f.warehouseCode;
    return mainWh(b);
  };
  let skus: string[];
  if (f.sku) skus = [f.sku];
  else {
    const b = targets[0]!, wh = whFor(b), set = new Set<string>();
    for (const k of snap.levels.keys()) { const [bc, w, s] = k.split('|'); if (bc === b.code && w === wh) set.add(s!); }
    for (const [k, v] of snap.stock) { const [bc, w, s] = k.split('|'); if (bc === b.code && w === wh && v !== 0) set.add(s!); }
    // Mã có max shop / có bán chỉ kéo vào kho chính (để gợi ý); kho phụ chỉ hiện mã đã có max / tồn ở kho đó.
    if (wh === mainWh(b)) {
      if (isParent(b.code)) { for (const k of snap.levels.keys()) { const [bc, , s] = k.split('|'); if (tree.shops.some((x) => x.code === bc)) set.add(s!); } }
      else for (const k of snap.sales.keys()) { const [bc, s] = k.split('|'); if (bc === b.code) set.add(s!); }
    }
    skus = [...set].filter(Boolean);
  }
  const [prods, units] = await Promise.all([
    skus.length ? trx.selectFrom('products').select(['sku', 'name']).where('tenant_id', '=', tenantId).where('sku', 'in', skus).execute() : [],
    unitsOf(trx, tenantId, skus),
  ]);
  const nameOf = new Map(prods.map((p) => [p.sku, p.name]));
  const rows: MaxBoardRow[] = [];
  for (const b of targets) {
    const wh = whFor(b), main = wh === mainWh(b);
    for (const sku of skus) {
      const st = snap.settings.get(sku);
      const win = st?.windowDays ?? cfg.windowDays, cover = st?.coverDays ?? cfg.coverDays;
      const pk = packOf(units[sku]);
      const lv = snap.levels.get(`${b.code}|${wh}|${sku}`);
      let avg = 0, suggested = 0, shopMaxSum: number | undefined;
      if (isParent(b.code)) {
        if (main) {
          shopMaxSum = tree.shops.reduce((s, x) => s + (snap.levels.get(`${x.code}|${snap.shopWh.get(x.code)}|${sku}`)?.max ?? 0), 0);
          suggested = suggestWarehouseMax(shopMaxSum, cfg.warehouseBufferPct);
        }
      } else if (main) {
        avg = avgPerDay(snap.sales.get(`${b.code}|${sku}`) ?? [], win);
        suggested = suggestMax(avg, cover, pk.pack, false);
      }
      rows.push({ branchCode: b.code, branchName: b.name, warehouseCode: wh, sku, name: nameOf.get(sku) ?? sku, baseUnit: pk.baseUnit, pack: pk.pack, packUnit: pk.packUnit,
        onHand: r3(snap.stock.get(`${b.code}|${wh}|${sku}`) ?? 0), avgPerDay: avg, windowDays: win, coverDays: cover, suggested, max: lv?.max ?? 0, min: lv?.min ?? 0, hasLevel: Boolean(lv), transferMode: st?.transferMode ?? 'auto', shopMaxSum });
    }
  }
  return { rows, parent: { code: tree.parent.code, name: tree.parent.name }, shops: tree.shops.map((s) => ({ code: s.code, name: s.name, warehouse: snap.shopWh.get(s.code) })), warehouses: tree.parent.warehouses, formula: cfg, asOf: snap.asOf,
    /** Kho đang xem (mode chi nhánh / shop); mainWarehouse = false: kho phụ, không gợi ý max (khai tay). */
    warehouseCode: f.sku ? '' : whFor(targets[0]!), mainWarehouse: f.sku ? true : whFor(targets[0]!) === mainWh(targets[0]!) };
}

/* ------------------------------------------------------------------ đề xuất chuyển hàng xuống shop */

export async function transferSuggest(trx: Db, tenantId: string, parentCode: string, f: { fromWarehouse?: string; shopCodes?: string[]; asOf?: string } = {}) {
  const snap = await snapshot(trx, tenantId, parentCode, f.asOf ?? today());
  const { tree, cfg } = snap;
  const fromWh = f.fromWarehouse || defaultWh(tree.parent);
  if (!tree.parent.warehouses.some((w) => w.code === fromWh)) throw Errors.validation(`Chi nhánh ${parentCode} không có kho ${fromWh}`);
  const shops = tree.shops.filter((s) => !f.shopCodes?.length || f.shopCodes.includes(s.code));
  // Đề nghị đã chốt chưa làm (open): coi như hàng sắp đi — trừ vào chỗ thiếu của shop và vào tồn kho có thể chia.
  const open = await trx.selectFrom('transfer_requests').select(['to_branch', 'from_branch', 'from_warehouse', 'data']).where('tenant_id', '=', tenantId).where('status', '=', 'open').where('from_branch', '=', parentCode).execute();
  const reserved = new Map<string, number>(); // `${shop}|${sku}`
  const reservedStock = new Map<string, number>();
  for (const r of open) for (const l of json<{ lines?: { sku: string; qty: number }[] }>(r.data).lines ?? []) {
    reserved.set(`${r.to_branch}|${l.sku}`, (reserved.get(`${r.to_branch}|${l.sku}`) ?? 0) + l.qty);
    if ((r.from_warehouse || fromWh) === fromWh) reservedStock.set(l.sku, (reservedStock.get(l.sku) ?? 0) + l.qty);
  }
  const skus = new Set<string>();
  for (const k of snap.levels.keys()) { const [bc, , s] = k.split('|'); if (shops.some((x) => x.code === bc)) skus.add(s!); }
  const list = [...skus];
  const [units, prods] = await Promise.all([unitsOf(trx, tenantId, list), list.length ? trx.selectFrom('products').select(['sku', 'name']).where('tenant_id', '=', tenantId).where('sku', 'in', list).execute() : []]);
  const nameOf = new Map(prods.map((p) => [p.sku, p.name]));
  const lines: (ReturnType<typeof allocateTransfers>[number] & { name: string; baseUnit: string; packUnit?: string; reserved: number; warehouseOnHand: number })[] = [];
  for (const sku of list) {
    const pk = packOf(units[sku]);
    const mode = snap.settings.get(sku)?.transferMode ?? 'auto';
    const warehouseOnHand = (snap.stock.get(`${parentCode}|${fromWh}|${sku}`) ?? 0) - (reservedStock.get(sku) ?? 0);
    const needs = shops.map((s) => {
      const wh = snap.shopWh.get(s.code)!;
      return { shopCode: s.code, sku, max: snap.levels.get(`${s.code}|${wh}|${sku}`)?.max ?? 0, onHand: snap.stock.get(`${s.code}|${wh}|${sku}`) ?? 0, inTransit: (snap.transit.get(`${s.code}|${sku}`) ?? 0) + (reserved.get(`${s.code}|${sku}`) ?? 0), pack: pk.pack, mode };
    }).filter((x) => x.max > 0);
    for (const l of allocateTransfers(needs, warehouseOnHand, cfg.packThreshold)) {
      if (l.want <= 0) continue;
      lines.push({ ...l, name: nameOf.get(sku) ?? sku, baseUnit: pk.baseUnit, packUnit: pk.packUnit, reserved: reserved.get(`${l.shopCode}|${sku}`) ?? 0, warehouseOnHand: r3(warehouseOnHand) });
    }
  }
  const shopName = new Map(tree.shops.map((s) => [s.code, s.name]));
  return { lines: lines.map((l) => ({ ...l, shopName: shopName.get(l.shopCode) ?? l.shopCode, toWarehouse: snap.shopWh.get(l.shopCode) ?? '' })), fromWarehouse: fromWh, parent: { code: tree.parent.code, name: tree.parent.name }, warehouses: tree.parent.warehouses, asOf: snap.asOf, threshold: cfg.packThreshold };
}
