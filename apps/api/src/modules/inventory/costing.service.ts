/**
 * Tính giá vốn bình quân gia quyền theo tháng và ghi sổ giá vốn hàng xuất.
 *
 * Bước 1 — tính đơn giá (inventory_costs), cho từng nhóm tính giá (= đơn vị hạch toán của chi nhánh), mặt hàng:
 *
 *              GT tồn đầu + GT nhập mua − GT trả NCC + GT điều chỉnh tăng có giá + GT nhận từ nhóm khác
 *   Đơn giá = ─────────────────────────────────────────────────────────────────────────────────────────
 *              SL tồn đầu + SL nhập mua − SL trả NCC + SL điều chỉnh tăng có giá + SL nhận từ nhóm khác
 *
 *   - ĐƠN GIÁ NHẬP TỪ EXCEL (giai đoạn chạy song song, migration 0061): mã hàng có trong bảng giá vốn tháng nhập từ tệp
 *     (Mã hàng, Tên hàng, Giá vốn) dùng đúng đơn giá đó cho MỌI nhóm tính giá — mỗi mã một giá, hàng chính hay khuyến
 *     mãi như nhau; mã không có trong tệp tính như dưới. Giá đã nhập lưu ở inventory_costs (cost_source = 'import')
 *     và được giữ khi tính lại tháng đó; nhập tệp mới thì thay toàn bộ giá đã nhập của tháng.
 *   - Tồn đầu = tồn cuối tháng trước của chính bảng này; tồn đầu số lượng ≤ 0 thì coi như không có.
 *   - Hàng xuất THEO GIÁ BÁN (bán nội bộ cho chi nhánh khác — lý do có cờ costAtSalePrice) bị trừ khỏi cả tử
 *     (theo giá bán) và mẫu (số lượng) trước khi chia; giá vốn của nó đã ghi sổ cùng phiếu bán.
 *   - Hàng trả nhà cung cấp mang lý do có cờ returnAtOpeningCost (XTR1, XTR9) được định giá theo tồn đầu
 *     (đơn giá trả = tiền trả ÷ số lượng trả); lý do trả khác (XDC, XKK, XTT1, XTT2, XTR3, XTR4, XTRCN…) lấy
 *     thành tiền − thuế trên phiếu. Phiếu không ghi lý do dùng lý do mặc định của loại chứng từ:
 *       tiền trả 0 → 0;  đơn giá trả ≤ đơn giá tồn đầu → SL trả × đơn giá tồn đầu;
 *       tiền trả ≤ GT tồn đầu → tiền trả;  SL trả ≤ SL tồn đầu → GT tồn đầu;
 *       còn lại → GT tồn đầu + (SL trả − SL tồn đầu) × đơn giá trả.
 *     Tồn kho trên sổ vẫn giảm theo tiền trên phiếu trả.
 *   - Nhập điều chỉnh tăng mang lý do có cờ excludeFromCost (ví dụ ĐGTTK) không tính vào tử, mẫu.
 *   - Quà KM người tiêu dùng nhận kèm phiếu mua (inventory_movements.exclude_cost) không tính vào tử, mẫu mà vào PHẦN TỒN QUÀ
 *     giá 0 của mã (inventory_costs.gift_qty, mang sang tháng sau). Dòng bán hàng tặng khách lấy từ phần quà trước (giá vốn 0),
 *     hết mới lấy hàng thường theo đơn giá. Quà KM người bán (chia giá) vẫn tính (SL tăng, tiền 0 → đơn giá giảm).
 *   - So sánh đơn giá trả với đơn giá tồn đầu: dùng đơn giá tồn đầu chung của nhóm (cùng một đơn giá cho mọi kho).
 *   - Mẫu số ≤ 0 → đơn giá dương gần nhất của các tháng trước (không có thì 0).
 *   - Chuyển kho giữa hai chi nhánh cùng nhóm không làm đổi đơn giá. Hàng nhận từ nhóm khác chưa có giá
 *     được định giá theo đơn giá của nhóm gửi (tính nhóm gửi trước, rồi tính lại nhóm nhận).
 *   - Tồn cuối số lượng = tồn đầu + mọi lần vào / ra trong tháng; giá trị tồn cuối = số lượng × đơn giá.
 *   Tháng trước chưa tính mà có phát sinh từ trước → tính lần lượt các tháng còn thiếu.
 *
 * Bước 2 — PHIẾU GIÁ VỐN (chốt 22/10/2026, thay cách ghi đè dòng chờ trên từng phiếu của 20/10): phiếu bán, hoàn,
 * chuyển kho, điều chỉnh, xuất điều chỉnh KHÔNG mang dòng giá vốn nữa. Tính giá vốn (tự tính hay nhập Excel) sinh mỗi
 * (chi nhánh, tháng) MỘT chứng từ "Giá vốn hàng xuất" — liệt kê TỪNG MÃ HÀNG (mỗi mã × cặp tài khoản một dòng, số tiền =
 * |SL| × đơn giá) — tính lại thì đảo bút toán cũ, ghi bút toán mới. Dòng chờ giá vốn còn sót trên phiếu đã định khoản
 * trước đây (ledger_lines.cost_fill) được đưa về 0 (overwriteCostPairs) để không tính trùng.
 * docKey cogs:<chi nhánh>:<YYYY-MM>, ngày cuối tháng (khoá cũ cogs:<internal|tax>:… huỷ); luôn cả tháng. Định khoản:
 *   bán            : Nợ TK giá vốn (hoặc CP khuyến mãi, TK chi phí của lý do) / Có TK kho
 *   khách trả      : Nợ TK kho / Có TK giá vốn
 *   chuyển đi      : Nợ TK hàng đang chuyển (1579; khác đơn vị hạch toán: 13681) / Có TK kho
 *   chuyển đến     : Nợ TK kho / Có TK hàng đang chuyển — theo đơn giá của nhóm GỬI để TK trung gian về 0
 *   điều chỉnh giảm: Nợ TK đối ứng của lý do (1381…) / Có TK kho;  điều chỉnh tăng: ngược lại
 * Tính lại: bút toán cũ được ghi số âm rồi ghi bút toán mới. Không cần xoá, ghi lại bút toán bán hàng.
 * Lần hàng xuất mà hệ thống nguồn đã gửi kèm giá vốn thì đã ghi sổ cùng chứng từ gốc, ở đây bỏ qua.
 */
import { fromCents, toCents } from '@ketoan/contracts';
import { sql } from 'kysely';
import { db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import { writeAudit } from '../../core/audit.js';
import type { AuthContext } from '../../core/auth.js';
import { type CostingResult, parsePeriod, firstDay, lastDay, label, round4 } from './costing-common.js';
import { missingMonthsBefore, type CostRow, computeMonth, importedUnits, unvaluedMovements, type CogsMovement } from './costing-compute.js';
import { postBranch } from './costing-post.js';

export { parsePeriod, type CostingResult } from './costing-common.js';
export { returnValue } from './costing-compute.js';

/** Một dòng bảng giá vốn nhập từ Excel. */
export interface CostImportRow { sku: string; unitCost: number; name?: string }

export const costingService = {
  /**
   * Tính giá vốn một tháng và ghi sổ giá vốn hàng xuất.
   * `imported`: bảng giá vốn tháng nhập từ Excel (thay toàn bộ giá đã nhập của tháng; mã trùng lấy giá khác 0 xuất hiện nhiều nhất).
   * `clearImport`: bỏ giá đã nhập, quay về tính bình quân cho mọi mã.
   */
  async run(auth: AuthContext, input: { period: string; imported?: CostImportRow[]; clearImport?: boolean; from?: string; to?: string }): Promise<CostingResult> {
    const p = parsePeriod(input.period);
    // Khoảng ngày chứng từ được cập nhật giá vốn: trong tháng đang tính (giá vốn là giá của tháng), mặc định cả tháng.
    const from = input.from ?? firstDay(p);
    const to = input.to ?? lastDay(p);
    if (from < firstDay(p) || to > lastDay(p) || from > to) throw Errors.validation(`Khoảng ngày cập nhật phải nằm trong tháng ${label(p)} (từ ${firstDay(p)} đến ${lastDay(p)})`);
    let imports: Map<string, number> | undefined;
    if (input.clearImport) imports = new Map();
    else if (input.imported?.length) {
      // Một mã lặp nhiều dòng (tệp xuất từ thẻ kho: mỗi lần nhập / xuất một dòng): lấy giá khác 0 xuất hiện NHIỀU NHẤT
      // (bằng nhau thì giá gặp sau); mã chỉ có giá 0 thì giá 0.
      const votes = new Map<string, Map<number, number>>();
      for (const r of input.imported) {
        const sku = r.sku.trim();
        if (!sku || !Number.isFinite(r.unitCost) || r.unitCost < 0) continue;
        const v = votes.get(sku) ?? new Map<number, number>();
        const k = round4(r.unitCost) || -1; // -1: giá 0
        const n = (v.get(k) ?? 0) + 1;
        v.delete(k); // đưa xuống cuối: bằng số lần thì giá gặp sau thắng
        v.set(k, n);
        votes.set(sku, v);
      }
      imports = new Map();
      for (const [sku, v] of votes) {
        let best = 0;
        let bestN = 0;
        for (const [unit, n] of v) if (unit > 0 && n >= bestN) { best = unit; bestN = n; }
        imports.set(sku, best);
      }
      if (!imports.size) throw Errors.validation('Tệp không có dòng nào có Mã hàng và Giá vốn hợp lệ');
    }
    // Bước 1: đơn giá (một giao dịch, gồm các tháng trước còn thiếu).
    const { units, giftCovered, months, items, imported } = await db.transaction().execute(async (trx) => {
      const months = [...(await missingMonthsBefore(trx, auth.tenantId, p)), p];
      let rows = new Map<string, CostRow>();
      let giftCovered = new Map<string, number>();
      for (const m of months) ({ rows, giftCovered } = await computeMonth(trx, auth.tenantId, m, m === p ? imports : undefined));
      const fixed = imports ?? (await importedUnits(trx, auth.tenantId, p));
      let imported: CostingResult['imported'] = null;
      if (fixed.size) {
        const missing = [...new Set([...rows.values()].filter((r) => r.outQty > 0 && !fixed.has(r.sku)).map((r) => r.sku))].sort();
        imported = { count: fixed.size, missing: missing.slice(0, 50), missingCount: missing.length };
      }
      if (imports) await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: input.clearImport ? 'costing.import.clear' : 'costing.import', objectType: 'period', objectId: label(p), after: { skus: imports.size } });
      return { units: new Map([...rows].map(([k, r]) => [k, r.unitCost])), giftCovered, months: months.map(label), items: rows.size, imported };
    });

    // Bước 2: ghi sổ giá vốn từng chi nhánh, mỗi chi nhánh một giao dịch.
    const movements = await unvaluedMovements(db, auth.tenantId, p);
    const byBranch = new Map<string, CogsMovement[]>();
    for (const m of movements) byBranch.set(m.branchId, [...(byBranch.get(m.branchId) ?? []), m]);
    // Chi nhánh đã có chứng từ giá vốn tháng này mà nay không còn gì để ghi: vẫn chạy để đảo bút toán cũ.
    // Mẫu khớp cả khoá mới (cogs:<chi nhánh>:<kỳ>) lẫn khoá cũ (cogs:<internal|tax>:<chi nhánh>:<kỳ>).
    const prior = await db.selectFrom('accounting_events as d').innerJoin('branches as b', 'b.id', 'd.branch_id')
      .select(['d.branch_id', 'b.code', 'b.name']).where('d.tenant_id', '=', auth.tenantId).where('d.doc_type', '=', 'cogs')
      .where('d.doc_key', 'like', `cogs:%:${label(p)}`).where('d.status', '=', 'posted').execute();
    for (const r of prior) if (!byBranch.has(r.branch_id)) byBranch.set(r.branch_id, []);
    // Chi nhánh có dòng chờ giá vốn đã có số tiền mà nay không còn hàng cần định giá: vẫn chạy để đưa về 0.
    const slotBranches = await sql<{ branch_id: string; code: string; name: string }>`
      SELECT DISTINCT l.branch_id::text, b.code, b.name FROM ledger_lines l JOIN branches b ON b.id = l.branch_id
       WHERE l.tenant_id = ${auth.tenantId} AND l.cost_fill IS NOT NULL AND (l.debit <> 0 OR l.credit <> 0)
         AND l.posting_date BETWEEN ${firstDay(p)}::date AND ${lastDay(p)}::date`.execute(db);
    for (const r of slotBranches.rows) if (!byBranch.has(r.branch_id)) byBranch.set(r.branch_id, []);
    const branchInfo = new Map([...prior, ...slotBranches.rows].map((r) => [r.branch_id, { code: r.code, name: r.name }]));
    for (const m of movements) branchInfo.set(m.branchId, { code: m.branchCode, name: m.branchName });

    const branches: CostingResult['branches'] = [];
    for (const [branchId, list] of byBranch) {
      const info = branchInfo.get(branchId)!;
      branches.push(await db.transaction().execute((trx) => postBranch(trx, auth, { period: p, from, to, branchId, branchCode: info.code, units, giftCovered, movements: list })));
    }
    branches.sort((a, b) => a.branchCode.localeCompare(b.branchCode));
    return { period: label(p), monthsComputed: months, items, branches, total: fromCents(branches.reduce((s, b) => s + toCents(b.total) + toCents(b.filledTotal), 0)), imported };
  },

  /** Bảng đơn giá vốn của một tháng. */
  async list(auth: AuthContext, q: { period: string; search?: string }) {
    const p = parsePeriod(q.period);
    const rows = await sql<{ cost_group: string; unit_code: string | null; unit_name: string | null; sku: string; name: string | null; opening_qty: string; opening_value: string; in_qty: string; in_value: string; unit_cost: string; out_qty: string; closing_qty: string; closing_value: string; gift_qty: string; cost_source: string }>`
      SELECT c.cost_group::text, u.code AS unit_code, u.name AS unit_name, c.sku,
             (SELECT m.name FROM inventory_movements m WHERE m.tenant_id = c.tenant_id AND m.sku = c.sku AND m.name <> '' LIMIT 1) AS name,
             c.opening_qty, c.opening_value, c.in_qty, c.in_value, c.unit_cost, c.out_qty, c.closing_qty, c.closing_value, c.gift_qty, c.cost_source
        FROM inventory_costs c
        LEFT JOIN accounting_units u ON u.id = c.cost_group
       WHERE c.tenant_id = ${auth.tenantId} AND c.year = ${p.year} AND c.month = ${p.month}
         ${q.search ? sql`AND c.sku ILIKE ${'%' + q.search + '%'}` : sql``}
       ORDER BY c.cost_group, c.sku`.execute(db);
    return rows.rows.map((r) => ({
      costGroup: r.unit_code ?? '(chưa gán đơn vị)',
      costGroupName: r.unit_name ?? '',
      sku: r.sku,
      name: r.name ?? '',
      openingQty: Number(r.opening_qty),
      openingValue: Number(r.opening_value),
      inQty: Number(r.in_qty),
      inValue: Number(r.in_value),
      unitCost: Number(r.unit_cost),
      outQty: Number(r.out_qty),
      closingQty: Number(r.closing_qty),
      closingValue: Number(r.closing_value),
      /** Tồn quà KM người tiêu dùng (giá 0) nằm trong tồn cuối. */
      giftQty: Number(r.gift_qty),
      costSource: r.cost_source as 'computed' | 'import',
    }));
  },
};
