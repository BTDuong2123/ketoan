/** Tra cứu cần cho định khoản: chi nhánh, đối tượng, thuế, hàng, giá vốn. */
import { isTradeDocument, moneyEquals, sumMoney, type IngestDocument, isCashDocument } from '@ketoan/contracts';
import { type Db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { type AuthContext } from '../../core/auth.js';
import { ledgerRepository } from '../ledger/ledger.repository.js';
import { partnerRepository } from '../partners/partner.repository.js';
import { postingConfigRepository } from '../posting-config/posting-config.repository.js';
import { isStockDocument, needsBranchContext } from '../posting/posting.service.js';
import type { StockContext } from '../posting/rules/sale.rule.js';

export const RETAIL_PARTNER = { code: 'KHACH-LE', name: 'Khách lẻ' };
export const RETAIL_SUPPLIER = { code: 'NCC-LE', name: 'Nhà cung cấp lẻ' };

/** Kiểm tổng tiền của chứng từ khớp tổng các dòng (tới xu). */
export function assertTotals(doc: IngestDocument): void {
  if (doc.docType === 'cash_transfer') return; // một số tiền, đã kiểm dương ở khuôn
  if (doc.docType === 'customer_payment' || doc.docType === 'supplier_payment') {
    const allocated = sumMoney(doc.lines.map((l) => l.amount));
    if (allocated > doc.totals.total + 0.004) throw Errors.validation('Tổng tiền chứng từ không khớp', [`Tổng phân bổ ${allocated} lớn hơn tổng phiếu ${doc.totals.total}`]);
    return;
  }
  if (!isTradeDocument(doc)) {
    const sum = sumMoney(doc.lines.map((l) => Math.abs(l.amount)));
    if (!moneyEquals(sum, Math.abs(doc.totals.total))) throw Errors.validation('Tổng tiền chứng từ không khớp', [`Tổng giá trị ${doc.totals.total} ≠ tổng các dòng ${sum}`]);
    return;
  }
  const before = sumMoney(doc.lines.map((l) => l.amountBeforeTax));
  const tax = sumMoney(doc.lines.map((l) => l.taxAmount));
  const problems: string[] = [];
  if (!moneyEquals(before, doc.totals.beforeTax)) problems.push(`Tổng tiền trước thuế ${doc.totals.beforeTax} ≠ tổng các dòng ${before}`);
  if (!moneyEquals(tax, doc.totals.tax)) problems.push(`Tổng thuế ${doc.totals.tax} ≠ tổng các dòng ${tax}`);
  if (!moneyEquals(sumMoney([doc.totals.beforeTax, doc.totals.tax]), doc.totals.total)) problems.push('Tổng thanh toán ≠ tiền trước thuế + thuế');
  if (problems.length) throw Errors.validation('Tổng tiền chứng từ không khớp', problems);
}

/**
 * Chi nhánh theo mã hệ thống nguồn gửi sang (mã shop):
 *   1. đúng mã chi nhánh;
 *   2. đúng "Mã tham chiếu ở hệ thống nguồn" (branches.external_ref, khai ở danh mục Chi nhánh DM02);
 *   3. đúng MỘT chi nhánh có mã = mã gửi sang + đuôi chữ (08016 → 08016Plus, 00003 → 00003_OFF — mã của danh mục cũ).
 * Không tìm được, hoặc nhiều chi nhánh cùng khớp đuôi, thì báo rõ để kế toán khai mã tham chiếu.
 */
export async function findBranch(trx: Db, tenantId: string, code: string) {
  const cols = ['id', 'code', 'name', 'accounting_unit_id'] as const;
  const exact = await trx.selectFrom('branches').select(cols).where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (exact) return exact;
  const byRef = await trx.selectFrom('branches').select(cols).where('tenant_id', '=', tenantId).where('external_ref', '=', code).execute();
  if (byRef.length === 1) return byRef[0]!;
  const like = code.replace(/[\\%_]/g, (c) => `\\${c}`);
  const suffixed = (await trx.selectFrom('branches').select(cols).where('tenant_id', '=', tenantId).where('code', 'like', `${like}%`).execute())
    .filter((b) => /^[A-Za-z_]/.test(b.code.slice(code.length)));
  if (byRef.length === 0 && suffixed.length === 1) return suffixed[0]!;
  const many = [...byRef, ...suffixed].map((b) => b.code);
  throw Errors.validation(many.length
    ? `Chi nhánh ${code} khớp nhiều chi nhánh (${[...new Set(many)].join(', ')}): ghi ${code} vào ô "Mã tham chiếu ở hệ thống nguồn" của đúng chi nhánh (DM02)`
    : `Chi nhánh ${code} chưa khai báo trong danh mục (thêm chi nhánh, hoặc ghi ${code} vào ô "Mã tham chiếu ở hệ thống nguồn" của chi nhánh tương ứng ở DM02)`);
}

export async function findBranchId(trx: Db, tenantId: string, code: string): Promise<string> {
  return (await findBranch(trx, tenantId, code)).id;
}

/** Đối tượng đại diện cho một chi nhánh (dùng trên tài khoản nội bộ, tài khoản chờ xử lý theo dõi đối tượng). */
function branchPartnerId(trx: Db, tenantId: string, b: { code: string; name: string }): Promise<string> {
  return partnerRepository.upsert(trx, tenantId, { code: `CN-${b.code}`, name: b.name || `Chi nhánh ${b.code}` }, 'internal');
}

/** Đối tượng của chứng từ: khách (bán), nhà cung cấp (mua); phiếu kho chỉ có khi chứng từ ghi. */
export async function documentPartnerId(trx: Db, tenantId: string, doc: IngestDocument): Promise<string | null> {
  if (doc.docType === 'purchase' || doc.docType === 'purchase_return' || doc.docType === 'supplier_payment') {
    return partnerRepository.upsert(trx, tenantId, doc.partner?.code ? doc.partner : RETAIL_SUPPLIER, 'supplier');
  }
  if (isStockDocument(doc) || doc.docType === 'cash_transfer') return doc.partner?.code ? partnerRepository.upsert(trx, tenantId, doc.partner) : null;
  return partnerRepository.upsert(trx, tenantId, doc.partner?.code ? doc.partner : RETAIL_PARTNER);
}

/**
 * Ngữ cảnh chi nhánh của chứng từ liên quan nhiều chi nhánh: chi nhánh nhận (chuyển kho, chuyển tiền),
 * các chi nhánh được thu hộ / trả hộ, đối tượng đại diện từng chi nhánh, có cùng đơn vị hạch toán không.
 */
export async function stockContext(trx: Db, tenantId: string, doc: IngestDocument, branch: { id: string; code: string; name: string; accounting_unit_id: string | null }): Promise<StockContext | undefined> {
  if (!needsBranchContext(doc)) return undefined;
  const ctx: StockContext = { branchId: branch.id, branchCode: branch.code, branchPartnerId: await branchPartnerId(trx, tenantId, branch) };
  if (doc.docType === 'customer_payment' || doc.docType === 'supplier_payment') {
    ctx.refs = new Map();
    for (const code of new Set(doc.lines.map((l) => l.branchCode).filter((c): c is string => Boolean(c) && c !== branch.code))) {
      const b = await findBranch(trx, tenantId, code);
      ctx.refs.set(code, { id: b.id, code: b.code, partnerId: await branchPartnerId(trx, tenantId, b) });
    }
  }
  if (doc.docType === 'transfer' || doc.docType === 'cash_transfer') {
    // Phiếu một đầu (leg): chi nhánh bên kia chỉ để mô tả, không biết thì coi như cùng đơn vị hạch toán.
    const leg = doc.docType === 'transfer' ? doc.leg : undefined;
    const other = leg === 'in' && doc.docType === 'transfer' ? doc.fromBranchCode : doc.toBranchCode;
    if (!other && !leg) throw Errors.validation('Thiếu chi nhánh nhận (toBranchCode)');
    // Cùng chi nhánh (toBranchCode = branchCode): chuyển giữa hai kho nếu dòng ghi warehouseCode ≠ toWarehouseCode. KHÔNG chặn ở
    // cổng nhận khi thiếu / trùng kho — hệ thống bán hàng vẫn gửi phiếu cùng chi nhánh không ghi kho (xuất rồi nhận lại cùng kho
    // mặc định, tồn không đổi); màn nhập tay (KHO01) tự bắt chọn hai kho khác nhau.
    // Phiếu một đầu: mã chi nhánh bên kia chưa có trong danh mục thì bỏ qua (chỉ để mô tả), không chặn cả phiếu.
    const to = other ? (leg ? await findBranch(trx, tenantId, other).catch(() => null) : await findBranch(trx, tenantId, other)) : null;
    if (to) {
      ctx.toBranchId = to.id;
      ctx.toBranchPartnerId = await branchPartnerId(trx, tenantId, to);
      ctx.sameAccountingUnit = (branch.accounting_unit_id ?? null) === (to.accounting_unit_id ?? null);
    } else ctx.sameAccountingUnit = true;
  }
  return ctx;
}

/** Phiếu bán có lý do ghi giá vốn theo giá bán (bán nội bộ cho chi nhánh khác)? */
export async function costAtSalePrice(trx: Db, tenantId: string, doc: IngestDocument): Promise<boolean> {
  if (doc.docType !== 'sale' || !doc.reasonCode) return false;
  const r = await trx.selectFrom('posting_reasons').select('flags').where('tenant_id', '=', tenantId).where('code', '=', doc.reasonCode).executeTakeFirst();
  return Boolean((r?.flags as Record<string, unknown> | undefined)?.costAtSalePrice);
}

export async function loadTaxCodes(trx: Db, tenantId: string) {
  return (await postingConfigRepository.loadPostingConfig(trx, tenantId)).taxCodes;
}

/** Thêm nhân viên vào danh mục nếu chưa có; đã có thì chỉ cập nhật tên khi tên gửi lên khác rỗng. */
export async function ensureEmployee(trx: Db, tenantId: string, code: string, name: string): Promise<void> {
  await trx
    .insertInto('dimensions')
    .values({ tenant_id: tenantId, kind: 'employee', code, name: name || code })
    .onConflict((oc) => oc.columns(['tenant_id', 'kind', 'code']).doUpdateSet(name ? { name } : { code }))
    .execute();
}

/** Mã hàng mới trên chứng từ thì thêm vào danh mục mặt hàng (chỉ thêm, không ghi đè mặt hàng đã có). */
export async function ensureProducts(trx: Db, tenantId: string, doc: IngestDocument): Promise<void> {
  if (isCashDocument(doc)) return;
  const seen = new Map<string, { name: string; unit: string }>();
  for (const l of doc.lines as { sku?: string; name?: string; unit?: string }[]) {
    if (l.sku && !seen.has(l.sku)) seen.set(l.sku, { name: l.name ?? '', unit: l.unit ?? '' });
  }
  if (!seen.size) return;
  await trx
    .insertInto('products')
    .values([...seen].map(([sku, v]) => ({ tenant_id: tenantId, sku, name: v.name, unit: v.unit, source_system: 'document' })))
    .onConflict((oc) => oc.columns(['tenant_id', 'sku']).doNothing())
    .execute();
}

/**
 * Hàng bán trả lại / trả hàng nhà cung cấp: ghi liên kết "return" từ bút toán trả hàng tới bút toán đang có hiệu lực
 * của chứng từ gốc (originalDocKey). Chứng từ gốc chưa nhận thì bỏ qua (trả hàng vẫn ghi sổ bình thường).
 */
export async function linkReturnToOriginal(trx: Db, auth: AuthContext, doc: IngestDocument, entryIds: string[]): Promise<void> {
  if (!entryIds.length || (doc.docType !== 'sale_return' && doc.docType !== 'purchase_return') || !doc.originalDocKey) return;
  const original = await trx.selectFrom('accounting_events').select('id').where('tenant_id', '=', auth.tenantId).where('doc_key', '=', doc.originalDocKey).executeTakeFirst();
  if (!original) return;
  const targets = await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, original.id);
  for (const id of entryIds) {
    for (const t of targets) {
      await ledgerRepository.addLink(trx, { tenantId: auth.tenantId, entryId: id, targetEntryId: t.id, type: 'return', reason: `Trả lại hàng của ${t.doc_no}`, actor: auth.actor });
    }
  }
}
