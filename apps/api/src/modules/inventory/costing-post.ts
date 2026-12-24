/** Ghi bút toán giá vốn theo chi nhánh. */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { type Db } from '../../db/client.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import { documentRepository } from '../documents/document.repository.js';
import { ledgerRepository } from '../ledger/ledger.repository.js';
import { ledgerService } from '../ledger/ledger.service.js';
import { partnerRepository } from '../partners/partner.repository.js';
import { postingConfigRepository } from '../posting-config/posting-config.repository.js';
import { AccountResolver } from '../posting/account-resolver.js';
import { EntryBuilder } from '../posting/entry-builder.js';
import { type Period, type CostingResult, label, firstDay, lastDay, key } from './costing-common.js';
import type { CogsMovement } from './costing-compute.js';

export async function postBranch(
  trx: Db,
  auth: AuthContext,
  a: { period: Period; from: string; to: string; branchId: string; branchCode: string; units: Map<string, number>; giftCovered: Map<string, number>; movements: CogsMovement[] },
): Promise<CostingResult['branches'][number]> {
  // Khoá cũ là cogs:<internal|tax>:<chi nhánh>:<kỳ>; nay một sổ kế toán: cogs:<chi nhánh>:<kỳ>.
  const docKey = `cogs:${a.branchCode}:${label(a.period)}`;
  const existing = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, docKey);
  const cfg = await postingConfigRepository.loadPostingConfig(trx, auth.tenantId, [...new Set(a.movements.map((m) => m.sku))]);
  if (existing) {
    for (const e of await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, existing.id)) {
      await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, cfg.accounts, 'Tính lại giá vốn');
    }
  }
  // Chứng từ giá vốn khoá cũ còn hiệu lực: đảo bút toán và huỷ, để không ghi trùng với chứng từ khoá mới.
  for (const legacyKey of ['internal', 'tax'].map((x) => `cogs:${x}:${a.branchCode}:${label(a.period)}`)) {
    const legacy = await documentRepository.findByKeyForUpdate(trx, auth.tenantId, legacyKey);
    if (!legacy || legacy.status === 'cancelled') continue;
    for (const e of await ledgerRepository.findActiveEntriesBySource(trx, auth.tenantId, legacy.id)) {
      await ledgerService.reverse(trx, auth.tenantId, auth.actor, e.id, cfg.accounts, 'Tính lại giá vốn');
    }
    await documentRepository.update(trx, legacy.id, { status: 'cancelled', error_message: 'Thay bằng chứng từ giá vốn khoá mới' });
  }

  // Dòng chờ giá vốn còn sót trên phiếu định khoản trước 22/10/2026 (bút toán còn hiệu lực, có số tiền): đưa về 0 —
  // giá vốn nay nằm hết trong phiếu giá vốn tháng, để nguyên là tính trùng.
  const slotRows = await sql<{ entry_id: string; pair_no: number }>`
    SELECT l.entry_id::text, l.pair_no
      FROM ledger_lines l JOIN ledger_entries e ON e.id = l.entry_id
     WHERE l.tenant_id = ${auth.tenantId} AND l.branch_id = ${a.branchId} AND l.cost_fill = 'debit' AND l.debit <> 0
       AND l.posting_date BETWEEN ${firstDay(a.period)}::date AND ${lastDay(a.period)}::date
       AND e.status = 'posted' AND NOT e.is_reversal`.execute(trx);

  const resolver = new AccountResolver(cfg);
  const b = new EntryBuilder();
  const partnerCache = new Map<string, string>();
  const branchPartner = async (code: string, name: string) => {
    if (!partnerCache.has(code)) partnerCache.set(code, await partnerRepository.upsert(trx, auth.tenantId, { code: `CN-${code}`, name: name || `Chi nhánh ${code}` }, 'internal'));
    return partnerCache.get(code)!;
  };
  const reasonFor = (code: string | null, fallbackKey: string) => (code && cfg.reasons.has(code) ? cfg.reasons.get(code)! : resolver.reason(undefined, fallbackKey));
  const own = await branchPartner(a.branchCode, '');

  for (const m of a.movements) {
    // Chuyển đến: định giá theo nhóm GỬI để tài khoản hàng đang chuyển của hai bên triệt tiêu nhau.
    const unitGroup = m.kind === 'transfer_in' && m.counterGroup !== null ? m.counterGroup : m.group;
    const unit = a.units.get(key(unitGroup, m.sku)) ?? 0;
    // Hàng tặng khách lấy từ phần quà KM người tiêu dùng: giá vốn 0 cho phần đó.
    const fromGift = m.kind === 'sale' && m.isGift && m.qty < 0 ? Math.min(Math.abs(m.qty), a.giftCovered.get(`${m.eventId}|${m.sku}`) ?? 0) : 0;
    const amount = Math.round((Math.abs(m.qty) - fromGift) * unit);
    if (!amount) continue;
    // Mỗi dòng mang mã hàng → phiếu giá vốn liệt kê từng mã (EntryBuilder gộp theo mã × cặp tài khoản).
    const productSku = m.sku;
    const group = resolver.groupForSku(m.sku);
    const inventory = group.inventory_account;
    const out = m.qty < 0;
    switch (m.kind) {
      case 'sale':
      case 'sale_return': {
        const reason = reasonFor(m.reasonCode, m.kind);
        const cogs = resolver.cogsAccount(reason, group, m.isGift);
        if (out) b.add({ part: 'cogs', productSku, debitAccount: cogs, creditAccount: inventory, amount, description: m.isGift ? 'Giá vốn hàng khuyến mãi' : 'Giá vốn hàng bán' });
        else b.add({ part: 'cogs', productSku, debitAccount: inventory, creditAccount: cogs, amount, description: 'Nhập lại kho hàng khách trả' });
        break;
      }
      case 'transfer_out':
      case 'transfer_in': {
        const reason = reasonFor(m.reasonCode, 'transfer');
        const same = m.counterGroup === null || m.counterGroup === m.group;
        const transit = same
          ? resolver.counterOr(reason, 'goods_in_transit', 'tài khoản hàng đang chuyển giữa các chi nhánh')
          : resolver.counterOr(reason, 'internal_receivable_goods', 'tài khoản phải thu nội bộ hàng', 'internal_receivable');
        const other = m.counterCode ? await branchPartner(m.counterCode, m.counterName ?? '') : own;
        if (m.kind === 'transfer_out') b.add({ part: 'goods', productSku, debitAccount: transit, creditAccount: inventory, amount, debitPartnerId: other, description: 'Xuất chuyển kho (theo giá vốn)' });
        else b.add({ part: 'goods', productSku, debitAccount: inventory, creditAccount: transit, amount, creditPartnerId: other, description: 'Nhập chuyển kho (theo giá vốn)' });
        break;
      }
      case 'adjust_out':
      case 'adjust_in': {
        const increase = m.kind === 'adjust_in';
        const reason = reasonFor(m.reasonCode, `stock_adjustment:${increase ? 'increase' : 'decrease'}`);
        const counter = increase ? resolver.counterOr(reason, 'stock_surplus', 'tài khoản hàng thừa chờ xử lý') : resolver.counterOr(reason, 'stock_shortage', 'tài khoản hàng thiếu chờ xử lý');
        if (increase) b.add({ part: 'goods', productSku, debitAccount: inventory, creditAccount: counter, amount, creditPartnerId: own, description: 'Điều chỉnh tăng kho (theo giá vốn)' });
        else b.add({ part: 'goods', productSku, debitAccount: counter, creditAccount: inventory, amount, debitPartnerId: own, description: 'Điều chỉnh giảm kho (theo giá vốn)' });
        break;
      }
    }
  }
  resolver.assertComplete();

  // Dòng chờ cũ về 0 (giá vốn đã nằm trong phiếu giá vốn tháng).
  const overwrite = slotRows.rows.map((r) => ({ entryId: r.entry_id, pairNo: Number(r.pair_no), amount: 0 }));
  const filled = overwrite.length ? await ledgerService.overwriteCostPairs(trx, auth.tenantId, overwrite, cfg.accounts) : 0;
  const filledTotal = 0;
  if (filled) await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'costing.clear_slots', objectType: 'branch', objectId: `${a.branchCode}:${label(a.period)}`, after: { pairs: filled } });

  const lines = b.toLines();
  // Đối tượng chỉ giữ ở phía tài khoản theo dõi đối tượng.
  for (const l of lines) {
    const acc = cfg.accounts.get(l.accountCode);
    if (!acc || !(acc.track_partner || acc.is_debt || acc.normal_side === 'both')) l.partnerId = null;
  }

  const p = a.period;
  if (!lines.length) {
    if (existing) await documentRepository.update(trx, existing.id, { status: 'cancelled', error_message: 'Tính lại giá vốn: không còn hàng xuất cần định giá' });
    return { branchCode: a.branchCode, status: 'empty', total: 0, filled, filledTotal };
  }
  const total = fromCents(lines.reduce((s, l) => s + toCents(l.debit), 0));
  const docNo = `GV ${String(p.month).padStart(2, '0')}/${p.year} ${a.branchCode}`;
  const version = (existing?.version ?? 0) + 1;
  const description = `Giá vốn hàng xuất tháng ${String(p.month).padStart(2, '0')}/${p.year}`;
  const fields = { version, branch_id: a.branchId, doc_date: lastDay(p), total, payload: JSON.stringify({ period: label(p), branchCode: a.branchCode, description, method: 'monthly-average' }) };
  let docId: string;
  if (existing) {
    docId = existing.id;
    await documentRepository.archiveVersion(trx, existing.id, existing.version, existing.payload, existing.received_at);
    await documentRepository.update(trx, existing.id, { ...fields, received_at: new Date() });
  } else {
    docId = (await documentRepository.insert(trx, { tenant_id: auth.tenantId, source_system: 'manual', doc_key: docKey, doc_type: 'cogs', doc_no: docNo, partner_id: null, invoice_no: null, ...fields })).id;
  }
  await ledgerService.post(trx, auth.tenantId, auth.actor, { branchId: a.branchId, docType: 'cogs', docNo, docDate: lastDay(p), postingDate: lastDay(p), description, sourceDocumentId: docId, sourceVersion: version, lines }, cfg.accounts);
  await documentRepository.update(trx, docId, { status: 'posted', posted_at: new Date(), error_message: null });
  await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'costing.run', objectType: 'source_document', objectId: docKey, after: { version, total } });
  return { branchCode: a.branchCode, status: 'posted', docNo, total, filled, filledTotal };
}
