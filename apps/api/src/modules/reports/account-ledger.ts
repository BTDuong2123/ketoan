/** Sổ cái, sổ chi tiết tài khoản; nhật ký chung. */
import { fromCents, toCents } from '@ketoan/contracts';
import { db, toNumber } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import type { AuthContext } from '../../core/auth.js';
import { accountRepository } from '../accounts/account.repository.js';
import { reportRepository } from './report.repository.js';
import { resolveScope, tracksPartner, split, NO_PARTNER } from './report-common.js';

/**
 * Cột của sổ quỹ chi tiết thu chi, theo tài khoản đối ứng của dòng tiền:
 *   thu: từ ngân hàng 112 | bán hàng 511 | công nợ 131, 331 | chi nhánh khác 136, 336 | khác
 *   chi: nộp ngân hàng 112 | mua hàng 15x | công nợ 131, 331 | chi nhánh khác 136, 336, 113 | khác
 */
export function cashColumnOf(direction: 'in' | 'out', counterAccounts: string): string {
  const acc = counterAccounts.split(',')[0]?.trim() ?? '';
  const starts = (...p: string[]) => p.some((x) => acc.startsWith(x));
  if (starts('112')) return direction === 'in' ? 'in_bank' : 'out_bank';
  if (direction === 'in') {
    if (starts('511')) return 'in_sales';
    if (starts('131', '331')) return 'in_debt';
    if (starts('136', '336')) return 'in_internal';
    return 'in_other';
  }
  if (starts('15')) return 'out_purchase';
  if (starts('131', '331')) return 'out_debt';
  if (starts('136', '336', '113')) return 'out_internal';
  return 'out_other';
}

/** Sổ cái, sổ chi tiết tài khoản. */
export const accountLedgerReport = {
  /**
   * Sổ của một tài khoản. Một hàm cho bốn loại sổ, khác nhau ở vài chi tiết:
   *   detail   Sổ chi tiết tài khoản: dư luỹ kế từng dòng, hiện khoản mục / bộ phận / hợp đồng.
   *   ledger   Sổ cái (mẫu S03b): không có dư luỹ kế; lọc được theo tài khoản đối ứng.
   *   partner  Sổ chi tiết công nợ: dư đầu, dư cuối tách theo từng đối tượng rồi cộng (hiện cả hai bên).
   *   cash     Sổ quỹ / tiền gửi: dư đầu là một con số; trong ngày dòng thu trước, dòng chi sau;
   *            mỗi dòng xếp vào một cột thu / chi theo tài khoản đối ứng.
   * Kiểu báo cáo (groupMode): 1 = từng dòng; 2 = gom theo chứng từ + tài khoản đối ứng; 3 = gom theo chứng từ.
   */
  async accountLedger(auth: AuthContext, q: { account: string; from: string; to: string; branchCodes?: string[]; partnerCode?: string; showCorrections?: boolean; kind?: 'detail' | 'ledger' | 'partner' | 'cash'; groupMode?: 1 | 2 | 3; counterAccount?: string; docType?: string; sku?: string }) {
    const kind = q.kind ?? 'detail';
    const sku = q.sku?.trim() || undefined;
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    const acc = await accountRepository.findByCode(db, auth.tenantId, q.account);
    if (!acc) throw Errors.notFound(`tài khoản ${q.account}`);
    let partnerId: string | undefined;
    if (q.partnerCode) {
      const p = await db.selectFrom('partners').select('id').where('tenant_id', '=', auth.tenantId).where('code', '=', q.partnerCode).executeTakeFirst();
      if (!p) throw Errors.notFound(`đối tượng ${q.partnerCode}`);
      partnerId = p.id;
    }
    const scope = { tenantId: auth.tenantId, accountPrefix: q.account, branchIds, partnerId };
    const [openingRows, lines] = await Promise.all([
      // Lọc một mã hàng (vd 156 chi tiết theo mã): số dư đầu kỳ cũng chỉ của mã đó.
      sku ? reportRepository.openingBySku(db, { ...scope, from: q.from, sku }) : reportRepository.openingByPartner(db, { ...scope, from: q.from }),
      reportRepository.accountLines(db, {
        ...scope, from: q.from, to: q.to, showCorrections: q.showCorrections,
        counterPrefix: q.counterAccount?.trim() || undefined, docType: q.docType || undefined, cashOrder: kind === 'cash', sku,
      }),
    ]);

    // Dư đầu: sổ quỹ bù trừ thành một số; sổ khác theo đối tượng thì tách Nợ/Có từng đối tượng rồi cộng.
    let od = 0;
    let oc = 0;
    if (kind !== 'cash' && tracksPartner(acc)) {
      for (const r of openingRows) {
        const [d, c] = split(toCents(toNumber(r.net)));
        od += d; oc += c;
      }
    } else {
      [od, oc] = split(openingRows.reduce((s, r) => s + toCents(toNumber(r.net)), 0));
    }

    // Gom dòng theo kiểu báo cáo.
    type Row = (typeof lines)[number] & { d: number; c: number };
    const mode = q.groupMode ?? 1;
    const grouped: Row[] = [];
    const index = new Map<string, Row>();
    for (const l of lines) {
      const d = toCents(toNumber(l.debit));
      const c = toCents(toNumber(l.credit));
      if (mode === 1) { grouped.push({ ...l, d, c }); continue; }
      const key = mode === 2 ? `${l.entry_id}|${l.counter_accounts ?? ''}|${d ? 'N' : 'C'}` : l.entry_id;
      const cur = index.get(key);
      if (!cur) {
        const row: Row = { ...l, d, c, description: l.entry_description || l.description };
        index.set(key, row);
        grouped.push(row);
      } else {
        cur.d += d; cur.c += c;
        if (mode === 3) cur.counter_accounts = [...new Set([...(cur.counter_accounts ?? '').split(', '), ...(l.counter_accounts ?? '').split(', ')].filter(Boolean))].join(', ');
      }
    }

    let running = od - oc;
    let sumD = 0;
    let sumC = 0;
    const rows = grouped
      .filter((l) => l.d || l.c)
      .map((l) => {
        sumD += l.d; sumC += l.c;
        running += l.d - l.c;
        const [bd, bc] = split(running);
        const counter = l.counter_accounts ?? '';
        return {
          postingDate: l.posting_date,
          entryId: l.entry_id,
          entryNo: l.entry_no,
          docNo: l.doc_no,
          docType: l.doc_type,
          invoiceNo: l.invoice_no,
          sourceDocumentId: l.event_id,
          // Sổ quỹ, sổ công nợ: ưu tiên ghi chú của dòng đối ứng, trống thì diễn giải chứng từ.
          description: kind === 'cash' || kind === 'partner' ? (mode === 1 ? l.counter_note || l.entry_description || l.description : l.description) : l.description,
          accountCode: l.account_code,
          counterAccounts: counter,
          partnerCode: l.partner_code,
          partnerName: l.partner_name,
          productSku: l.product_sku ?? '',
          productName: l.product_name ?? '',
          branchCode: l.branch_code,
          reasonCode: l.reason_code,
          costItem: l.dims?.costItem ?? '',
          department: l.dims?.department ?? '',
          contract: l.dims?.contract ?? '',
          employee: l.dims?.employee ?? '',
          case: l.dims?.case ?? '',
          project: l.dims?.project ?? '',
          capitalSource: l.dims?.capitalSource ?? '',
          cashColumn: kind === 'cash' ? cashColumnOf(l.d > 0 ? 'in' : 'out', counter) : '',
          debit: fromCents(l.d),
          credit: fromCents(l.c),
          balanceDebit: fromCents(bd),
          balanceCredit: fromCents(bc),
        };
      });

    // Dư cuối: theo đối tượng thì tính từng đối tượng (dư đầu + phát sinh của đối tượng đó).
    let cd: number;
    let cc: number;
    if (kind !== 'cash' && tracksPartner(acc)) {
      const net = new Map<string, number>();
      for (const r of openingRows) { const pid = r.partner_id ?? NO_PARTNER; net.set(pid, (net.get(pid) ?? 0) + toCents(toNumber(r.net))); }
      for (const l of lines) {
        const pid = l.partner_id ?? NO_PARTNER;
        net.set(pid, (net.get(pid) ?? 0) + toCents(toNumber(l.debit)) - toCents(toNumber(l.credit)));
      }
      cd = 0; cc = 0;
      for (const v of net.values()) { const [x, y] = split(v); cd += x; cc += y; }
    } else {
      [cd, cc] = split(od - oc + sumD - sumC);
    }
    return {
      account: { code: acc.code, name: acc.name },
      kind,
      groupMode: mode,
      opening: { debit: fromCents(od), credit: fromCents(oc) },
      rows,
      totals: { debit: fromCents(sumD), credit: fromCents(sumC) },
      closing: { debit: fromCents(cd), credit: fromCents(cc) },
      truncated: false,
    };
  },
};

/** Sổ nhật ký chung. */
export const journalReport = {
  /** Sổ nhật ký chung: từng dòng Nợ / Có theo trình tự thời gian (phân trang); tổng tính trên toàn bộ kết quả lọc. */
  /**
   * Sổ nhật ký chung (S03a). Kiểu báo cáo (groupMode):
   *   1 = theo chi tiết chứng từ: từng dòng sổ cái (mỗi mặt hàng một dòng tiền hàng, thuế, giá vốn);
   *   2 = theo chứng từ + tài khoản đối ứng: cộng các dòng cùng chứng từ, tài khoản, TK đối ứng, bên Nợ/Có;
   *   3 = theo chứng từ: cộng các dòng cùng chứng từ, tài khoản, bên Nợ/Có (TK đối ứng nối lại).
   * Kiểu 2, 3 gom trên toàn kỳ rồi mới chia trang.
   */
  async journal(auth: AuthContext, q: { from: string; to: string; branchCodes?: string[]; docType?: string; search?: string; showCorrections?: boolean; corrections?: 'hide' | 'all' | 'only'; account?: string; counterAccount?: string; sku?: string; groupMode?: 1 | 2 | 3; page: number; pageSize: number }) {
    const { branchIds } = await resolveScope(auth, q.branchCodes);
    const mode = q.groupMode ?? 1;
    const { rows, totals } = await reportRepository.journal(db, {
      tenantId: auth.tenantId, from: q.from, to: q.to, branchIds, docType: q.docType, search: q.search?.trim() || undefined,
      showCorrections: q.showCorrections, corrections: q.corrections, accountPrefix: q.account?.trim() || undefined, counterPrefix: q.counterAccount?.trim() || undefined, sku: q.sku?.trim() || undefined,
      limit: mode === 1 ? q.pageSize : 1_000_000, offset: mode === 1 ? (q.page - 1) * q.pageSize : 0,
    });
    const mapped = rows.map((r) => ({
      id: r.id,
      entryId: r.entry_id,
      postingDate: r.posting_date,
      docDate: r.doc_date,
      entryNo: r.entry_no,
      docNo: r.doc_no,
      docType: r.doc_type,
      invoiceNo: r.invoice_no,
      reasonCode: r.reason_code,
      sourceType: r.source_type,
      description: r.description,
      accountCode: r.account_code,
      counterAccounts: r.counter_accounts ?? '',
      debit: toNumber(r.debit),
      credit: toNumber(r.credit),
      partnerCode: r.partner_code,
      partnerName: r.partner_name,
      productSku: r.product_sku,
      productName: r.product_name,
      branchCode: r.branch_code,
      isReversal: r.is_reversal,
      entryStatus: r.entry_status,
      entryDescription: r.entry_description,
    }));
    type JRow = (typeof mapped)[number];
    let out: JRow[] = mapped;
    let total = Number(totals.n);
    if (mode !== 1) {
      const index = new Map<string, JRow & { d: number; c: number }>();
      const grouped: (JRow & { d: number; c: number })[] = [];
      for (const r of mapped) {
        const side = r.debit !== 0 ? 'N' : 'C';
        const key = mode === 2 ? `${r.entryId}|${r.accountCode}|${r.counterAccounts}|${side}` : `${r.entryId}|${r.accountCode}|${side}`;
        const cur = index.get(key);
        if (!cur) {
          const g = { ...r, description: r.entryDescription || r.description, d: toCents(r.debit), c: toCents(r.credit) };
          index.set(key, g);
          grouped.push(g);
          continue;
        }
        cur.d += toCents(r.debit);
        cur.c += toCents(r.credit);
        if (cur.productSku !== r.productSku) { cur.productSku = null; cur.productName = null; }
        if (cur.partnerCode !== r.partnerCode) { cur.partnerCode = null; cur.partnerName = null; }
        if (mode === 3 && r.counterAccounts) {
          cur.counterAccounts = [...new Set([...cur.counterAccounts.split(', '), ...r.counterAccounts.split(', ')].filter(Boolean))].join(', ');
        }
      }
      const all = grouped.filter((g) => g.d || g.c).map(({ d, c, ...g }) => ({ ...g, debit: fromCents(d), credit: fromCents(c) }));
      total = all.length;
      out = all.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
    }
    return {
      groupMode: mode,
      rows: out.map(({ entryDescription: _e, ...r }) => r),
      totals: { lines: Number(totals.n), entries: Number(totals.entries), debit: toNumber(totals.debit), credit: toNumber(totals.credit) },
      total,
    };
  },
};
