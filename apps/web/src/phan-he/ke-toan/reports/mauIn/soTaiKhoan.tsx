/**
 * MẪU IN các sổ của một tài khoản (màn AccountLedgerPage, chọn mẫu theo preset.kind và mã màn):
 *   cash     Sổ quỹ tiền mặt S07-DN (ACC55, rdlcSoQuyTienMat.rdlc) / Sổ tiền gửi ngân hàng S08-DN (ACC56)
 *   ledger   Sổ cái S03b-DN (ACC88; mẫu phần mềm cũ nằm trong DLL nên dựng theo TT200)
 *   detail   Sổ chi tiết tài khoản S38-DN (ACC12); ACC76 sổ kế toán chi tiết quỹ tiền mặt S07a-DN; ACC86 sổ nguồn vốn CSH S51-DN
 *   partner  Sổ chi tiết thanh toán S31-DN (ACC40, ACC81); ACC62 BCCN nội bộ chi tiết; ACC87 sổ chi tiết tiền vay S15-DN
 */
import { date } from '@/lib/format';
import { BOOK_SIGNS, LedgerForm, m, mb, screenTemplate, type PrintTemplate, type Row } from '@/components/print';
import { type LedgerSheet, branchOf, bal, balRow, cNgayGs, cSoCt, cNgayCt, descOf, cDu, cNo, cCo, accText, partnerText, cDuNo, cDuCo, SIGNS_LAP_BIEU, type LedgerKind } from './soTaiKhoanChung';
import { soNguonVon, congNoNoiBo, soTienVay, soThanhToan, soCongNo } from './soCongNo';

export { type LedgerKind, type LedgerLine, type LedgerSheet } from './soTaiKhoanChung';

/** Tài khoản doanh thu, chi phí (loại 5–8) và 911: không in dòng số dư cuối kỳ (như màn). */
const isProfitLoss = (code: string) => /^[5-8]/.test(code) || code.startsWith('911');

/** Sổ quỹ tiền mặt S07-DN / sổ tiền gửi S08-DN: Thu / Chi / Tồn theo từng chứng từ. */
const cashBook = (bank: boolean): PrintTemplate<LedgerSheet> => ({
  id: bank ? 's08' : 's07', name: bank ? 'Sổ tiền gửi ngân hàng S08-DN' : 'Sổ quỹ tiền mặt S07-DN', paper: 'A4L', source: bank ? 'rdlcBCTienMatTienNganHang.rdlc' : 'rdlcSoQuyTienMat.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: bank ? 'SỔ TIỀN GỬI NGÂN HÀNG' : 'SỔ QUỸ TIỀN MẶT', form: bank ? 'Mẫu số S08-DN' : 'Mẫu số S07-DN', branchCode: branchOf(s), from: s.from, to: s.to,
      info: [['Tài khoản', `${s.account.code} — ${s.account.name}`]], bookNote: true, rows: s.rows,
      signs: bank ? BOOK_SIGNS : [{ title: 'Thủ quỹ' }, ...BOOK_SIGNS.slice(1)],
      before: [{ label: 'Số tồn đầu kỳ', strong: true, cells: { ton: m(bal(s.opening)) } }],
      total: 'Cộng số phát sinh trong kỳ',
      after: [{ label: 'Số tồn cuối kỳ', cells: { ton: m(bal(s.closing)) } }],
      cols: [
        { key: 'ngay', h: 'Ngày, tháng chứng từ', w: 66, center: true, v: (r) => date(r.postingDate) },
        { key: 'thu', h: 'Thu', group: 'Số hiệu chứng từ', w: 92, v: (r) => (r.debit ? r.docNo : '') },
        { key: 'chi', h: 'Chi', group: 'Số hiệu chứng từ', w: 92, v: (r) => (r.credit ? r.docNo : '') },
        { key: 'dg', h: 'Diễn giải', v: (r) => <>{r.description}{r.partnerName ? <i> — {r.partnerName}</i> : null}</> },
        { key: 'du', h: 'TK đối ứng', w: 66, center: true, v: (r) => r.counterAccounts },
        { key: 'tt', h: 'Thu', group: 'Số tiền', w: 96, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit },
        { key: 'tc', h: 'Chi', group: 'Số tiền', w: 96, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit },
        { key: 'ton', h: 'Tồn', group: 'Số tiền', w: 104, num: true, v: (r) => m(r.balanceDebit - r.balanceCredit) },
        { key: 'gc', h: 'Ghi chú', w: 70, v: (r) => (r.invoiceNo ? `HĐ ${r.invoiceNo}` : '') },
      ],
    }} />
  ),
});

/** Sổ cái S03b-DN (hình thức Nhật ký chung): không có cột số dư, dòng dư đầu / cuối kỳ đặt ở cột Nợ / Có. */
const soCai: PrintTemplate<LedgerSheet> = {
  id: 's03b', name: 'Sổ cái S03b-DN', paper: 'A4L',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ CÁI', form: 'Mẫu số S03b-DN', branchCode: branchOf(s), from: s.from, to: s.to, bookNote: true, rows: s.rows,
      info: [['Tên tài khoản', s.account.name], ['Số hiệu', s.account.code]],
      before: [balRow('Số dư đầu kỳ', s.opening, 'n', 'c'), { label: <i>Số phát sinh trong kỳ</i> }],
      total: 'Cộng số phát sinh trong kỳ',
      after: [balRow('Số dư cuối kỳ', s.closing, 'n', 'c')],
      cols: [
        cNgayGs, cSoCt, cNgayCt,
        { key: 'dg', h: 'Diễn giải', v: (r) => descOf(r) },
        { key: 'trang', h: 'Trang sổ', group: 'Nhật ký chung', w: 40, center: true, v: () => '' },
        { key: 'stt', h: 'STT dòng', group: 'Nhật ký chung', w: 40, center: true, v: (_, i) => i + 1 },
        cDu, cNo('Số tiền'), cCo('Số tiền'),
      ],
    }} />
  ),
};

/** Sổ chi tiết tài khoản S38-DN, A4 ngang: phát sinh + số dư luỹ kế từng dòng. */
const soChiTiet: PrintTemplate<LedgerSheet> = {
  id: 's38', name: 'Sổ chi tiết tài khoản S38-DN', paper: 'A4L', source: 'rdlcSoChiTietTaiKhoan.rdlc, rdlcACC12.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ CHI TIẾT CÁC TÀI KHOẢN', form: 'Mẫu số S38-DN', branchCode: branchOf(s), from: s.from, to: s.to, bookNote: true, rows: s.rows,
      info: [['Tài khoản', accText(s)], ['Đối tượng', partnerText(s)], ['Loại tiền', 'VNĐ']],
      before: [balRow('Số dư đầu kỳ', s.opening, 'dn', 'dc')],
      total: 'Cộng số phát sinh trong kỳ',
      after: isProfitLoss(s.account.code) ? [] : [balRow('Số dư cuối kỳ', s.closing, 'dn', 'dc')],
      cols: [cNgayGs, cSoCt, cNgayCt, { key: 'dg', h: 'Diễn giải', v: (r) => descOf(r) }, cDu, cNo('Số phát sinh'), cCo('Số phát sinh'), cDuNo, cDuCo],
    }} />
  ),
};

/** Sổ chi tiết tài khoản S38-DN, A4 dọc gọn (SoChiTietTKS38.rdlc): Ngày ghi sổ | Ngày | Số | Diễn giải | Nợ PS | Có PS | Nợ tồn | Có tồn. */
const soChiTietDoc: PrintTemplate<LedgerSheet> = {
  id: 's38-doc', name: 'Sổ chi tiết tài khoản S38-DN (A4 dọc)', paper: 'A4', source: 'SoChiTietTKS38.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ CHI TIẾT TÀI KHOẢN', form: 'Mẫu số S38-DN', branchCode: branchOf(s), from: s.from, to: s.to, rows: s.rows, signs: SIGNS_LAP_BIEU,
      info: [['Tài khoản', accText(s)], ...(s.partnerCode ? [['Đối tượng', partnerText(s)] as Row] : [])],
      before: [balRow('Số dư đầu kỳ', s.opening, 'dn', 'dc')],
      total: 'Cộng phát sinh',
      after: isProfitLoss(s.account.code) ? [] : [balRow('Số dư cuối kỳ', s.closing, 'dn', 'dc')],
      cols: [
        { key: 'ngs', h: 'Ngày ghi sổ', w: 58, center: true, v: (r) => date(r.postingDate) },
        { key: 'nct', h: 'Ngày', w: 58, center: true, v: (r) => date(r.postingDate) },
        { key: 'so', h: 'Số', w: 80, v: (r) => r.docNo },
        { key: 'dg', h: 'Diễn giải', v: (r) => <>{descOf(r)}{r.counterAccounts ? <span> ({r.counterAccounts})</span> : null}</> },
        { key: 'n', h: 'Nợ PS', w: 80, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit },
        { key: 'c', h: 'Có PS', w: 80, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit },
        { key: 'dn', h: 'Nợ tồn', w: 84, num: true, v: (r) => mb(r.balanceDebit) },
        { key: 'dc', h: 'Có tồn', w: 84, num: true, v: (r) => mb(r.balanceCredit) },
      ],
    }} />
  ),
};

/** Sổ kế toán chi tiết quỹ tiền mặt S07a-DN (A4 ngang): số hiệu chứng từ Thu / Chi, phát sinh Thu / Chi, Số tồn, Ghi chú người nộp / nhận. */
const soChiTietQuy: PrintTemplate<LedgerSheet> = {
  id: 's07a', name: 'Sổ kế toán chi tiết quỹ tiền mặt S07a-DN', paper: 'A4L', source: 'rdlcSoKeToanChiTietQuyTienMat.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ KẾ TOÁN CHI TIẾT QUỸ TIỀN MẶT', form: 'Mẫu số S07a-DN', branchCode: branchOf(s), from: s.from, to: s.to, bookNote: true, rows: s.rows,
      info: [['Tài khoản', accText(s)], ['Loại quỹ', 'VNĐ']],
      before: [{ label: 'Số tồn đầu kỳ', strong: true, cells: { ton: m(bal(s.opening)) } }],
      total: 'Cộng số phát sinh trong kỳ',
      after: [{ label: 'Số tồn cuối kỳ', cells: { ton: m(bal(s.closing)) } }],
      cols: [
        cNgayGs,
        { key: 'nct', h: 'Ngày, tháng chứng từ', w: 64, center: true, v: (r) => date(r.postingDate) },
        { key: 'thu', h: 'Thu', group: 'Số hiệu chứng từ', w: 88, v: (r) => (r.debit ? r.docNo : '') },
        { key: 'chi', h: 'Chi', group: 'Số hiệu chứng từ', w: 88, v: (r) => (r.credit ? r.docNo : '') },
        { key: 'dg', h: 'Diễn giải', v: (r) => descOf(r, false) },
        cDu,
        { key: 'tt', h: 'Thu', group: 'Số phát sinh', w: 92, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit },
        { key: 'tc', h: 'Chi', group: 'Số phát sinh', w: 92, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit },
        { key: 'ton', h: 'Số tồn', w: 100, num: true, v: (r) => m(r.balanceDebit - r.balanceCredit) },
        { key: 'gc', h: 'Ghi chú (người nhận / người nộp)', w: 120, v: (r) => r.partnerName ?? '' },
      ],
    }} />
  ),
};

/** Sổ kế toán chi tiết quỹ tiền mặt S07-DN, A4 dọc gọn (SoChiTietTKS07.rdlc). */
const soChiTietQuyDoc: PrintTemplate<LedgerSheet> = {
  id: 's07-doc', name: 'Sổ kế toán chi tiết quỹ tiền mặt (A4 dọc)', paper: 'A4', source: 'SoChiTietTKS07.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ KẾ TOÁN CHI TIẾT QUỸ TIỀN MẶT', form: 'Mẫu số S07-DN', branchCode: branchOf(s), from: s.from, to: s.to, rows: s.rows, signs: SIGNS_LAP_BIEU,
      info: [['Tài khoản', accText(s)]],
      before: [{ label: 'Số tồn đầu kỳ', strong: true, cells: { ton: m(bal(s.opening)) } }],
      total: 'Cộng phát sinh',
      after: [{ label: 'Số tồn cuối kỳ', cells: { ton: m(bal(s.closing)) } }],
      cols: [
        { key: 'ngs', h: 'Ngày ghi sổ', w: 58, center: true, v: (r) => date(r.postingDate) },
        { key: 'nct', h: 'Ngày CT', w: 58, center: true, v: (r) => date(r.postingDate) },
        { key: 'thu', h: 'Thu', group: 'Số chứng từ', w: 76, v: (r) => (r.debit ? r.docNo : '') },
        { key: 'chi', h: 'Chi', group: 'Số chứng từ', w: 76, v: (r) => (r.credit ? r.docNo : '') },
        { key: 'dg', h: 'Diễn giải', v: (r) => descOf(r) },
        { key: 'tt', h: 'Nợ', w: 80, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit },
        { key: 'tc', h: 'Có', w: 80, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit },
        { key: 'ton', h: 'Số tồn', w: 86, num: true, v: (r) => m(r.balanceDebit - r.balanceCredit) },
      ],
    }} />
  ),
};

/** Mẫu theo loại sổ và mã màn; luôn kèm "In bảng đang xem" ở cuối. */
export function ledgerTemplates(kind: LedgerKind, code: string): PrintTemplate<LedgerSheet>[] {
  const own: PrintTemplate<LedgerSheet>[] =
    kind === 'cash' ? [cashBook(code === 'ACC56')]
    : kind === 'ledger' ? [soCai]
    : code === 'ACC76' ? [soChiTietQuy, soChiTietQuyDoc, soChiTiet]
    : code === 'ACC86' ? [soNguonVon, soChiTiet]
    : code === 'ACC62' ? [congNoNoiBo, soChiTiet]
    : code === 'ACC87' ? [soTienVay, soChiTiet]
    : kind === 'partner' ? [soThanhToan, soCongNo, soChiTiet]
    : [soChiTiet, soChiTietDoc];
  return [...own, screenTemplate<LedgerSheet>()];
}
