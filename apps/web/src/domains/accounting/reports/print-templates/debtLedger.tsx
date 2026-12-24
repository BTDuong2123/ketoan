/** Mẫu in sổ công nợ, thanh toán, nguồn vốn, tiền vay. */
import { DOC_TYPE_LABELS, type DocType } from '@ketoan/contracts';
import { date } from '@/lib/format';
import { Dots, LedgerForm, m, mb, type PrintTemplate, type Row } from '@/components/print';
import { type LedgerLine, type Col, type LedgerSheet, branchOf, accText, bal, descOf, partnerText, balRow, postingDateCol, docNoCol, docDateCol, balanceCol, debitCol, creditCol, debitBalanceCol, creditBalanceCol, PREPARER_SIGNS } from './accountLedgerCommon';

/** Chia số phát sinh TK 411 theo tài khoản chi tiết: 4111 vốn góp, 4112 thặng dư vốn, còn lại vốn khác. */
const equityKind = (r: LedgerLine) => (r.accountCode.startsWith('4111') ? 'contributed' : r.accountCode.startsWith('4112') ? 'premium' : 'other');

const equityCols = (side: 'debit' | 'credit', group: string): Col[] => ([['contributed', 'Vốn góp'], ['premium', 'Thặng dư vốn'], ['other', 'Vốn khác']] as const).map(([k, h]) => {
  const val = (r: LedgerLine) => (equityKind(r) === k ? (side === 'debit' ? r.debit : r.credit) : 0);
  return { key: `${side}${k}`, h, group, w: 84, num: true, v: (r) => mb(val(r)), sum: val };
});

/** Sổ theo dõi chi tiết nguồn vốn chủ sở hữu S51-DN (phần mềm cũ in A3; ở đây A4 ngang, số dư gộp một cột). */
export const equityLedger: PrintTemplate<LedgerSheet> = {
  id: 's51', name: 'Sổ theo dõi chi tiết nguồn vốn CSH S51-DN', paper: 'A4L', source: 'rdlcSoChiTietNguonVonCSH.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: `SỔ THEO DÕI CHI TIẾT NGUỒN VỐN CHỦ SỞ HỮU (TK ${s.account.code})`, form: 'Mẫu số S51-DN', branchCode: branchOf(s), from: s.from, to: s.to, bookNote: true, rows: s.rows,
      info: [['Tài khoản', accText(s)]],
      before: [{ label: 'Số dư đầu kỳ', strong: true, cells: { balance: m(-bal(s.opening)) } }],
      total: 'Cộng số phát sinh trong kỳ',
      after: [{ label: 'Số dư cuối kỳ', cells: { balance: m(-bal(s.closing)) } }],
      cols: [
        { key: 'docNo', h: 'Số hiệu', group: 'Chứng từ', w: 84, v: (r) => r.docNo },
        { key: 'docDate', h: 'Ngày tháng', group: 'Chứng từ', w: 60, center: true, v: (r) => date(r.postingDate) },
        { key: 'desc', h: 'Diễn giải', v: (r) => descOf(r) },
        { key: 'contra', h: 'Tài khoản đối ứng', w: 60, center: true, v: (r) => r.counterAccounts },
        ...equityCols('debit', 'Số phát sinh Nợ (giảm)'),
        ...equityCols('credit', 'Số phát sinh Có (tăng)'),
        { key: 'balance', h: 'Số dư', w: 96, num: true, v: (r) => m(r.balanceCredit - r.balanceDebit) },
      ],
    }} />
  ),
};

/** Sổ chi tiết thanh toán với người mua (người bán) S31-DN: thêm cột Thời hạn được chiết khấu (để trống). */
export const settlementLedger: PrintTemplate<LedgerSheet> = {
  id: 's31', name: 'Sổ chi tiết thanh toán với người mua / người bán S31-DN', paper: 'A4L', source: 'rdlcBCSoChiTietThanhToan.rdlc, rdlcSochiTietThanhToanMuaBan.rdlc',
  render: (s, ctx) => {
    const ai = s.account.code.startsWith('131') ? 'NGƯỜI MUA' : s.account.code.startsWith('331') ? 'NGƯỜI BÁN' : 'NGƯỜI MUA (NGƯỜI BÁN)';
    return (
      <LedgerForm ctx={ctx} d={{
        title: `SỔ CHI TIẾT THANH TOÁN VỚI ${ai}`, form: 'Mẫu số S31-DN', branchCode: branchOf(s), from: s.from, to: s.to, bookNote: true, rows: s.rows,
        info: [['Tài khoản', accText(s)], ['Đối tượng', partnerText(s) || 'Tất cả'], ['Loại tiền', 'VNĐ']],
        before: [balRow('Số dư đầu kỳ', s.opening, 'debitBalance', 'creditBalance'), { label: <i>Số phát sinh trong kỳ</i> }],
        total: 'Cộng số phát sinh',
        after: [balRow('Số dư cuối kỳ', s.closing, 'debitBalance', 'creditBalance')],
        cols: [
          postingDateCol, docNoCol, docDateCol, { key: 'desc', h: 'Diễn giải', v: (r) => descOf(r, !s.partnerCode) }, balanceCol,
          { key: 'dueDate', h: 'Thời hạn được chiết khấu', w: 64, center: true, v: () => '' },
          debitCol('Số phát sinh'), creditCol('Số phát sinh'), debitBalanceCol, creditBalanceCol,
        ],
      }} />
    );
  },
};

/** Sổ chi tiết công nợ (rdlcBCSoChiTietCongNo.rdlc): Ngày CT | Số CT | KH | Diễn giải | TK đối ứng | PS Nợ | PS Có | Nợ / Có cuối kỳ. */
export const debtLedger: PrintTemplate<LedgerSheet> = {
  id: 'debt-ledger', name: 'Sổ chi tiết công nợ', paper: 'A4L', source: 'rdlcBCSoChiTietCongNo.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ CHI TIẾT CÔNG NỢ', branchCode: branchOf(s), from: s.from, to: s.to, rows: s.rows, signs: [{ title: 'Người lập biểu' }, { title: 'Kế toán trưởng' }],
      info: [['Tài khoản', accText(s)], ['ĐVKH', partnerText(s) || 'Tất cả']],
      before: [balRow('Số dư đầu kỳ', s.opening, 'debitBalance', 'creditBalance')],
      total: 'Cộng phát sinh',
      after: [balRow('Số dư cuối kỳ', s.closing, 'debitBalance', 'creditBalance')],
      note: 'Chứng từ gốc kèm theo: Hóa đơn GTGT',
      cols: [
        { key: 'docDate', h: 'Ngày CT', w: 62, center: true, v: (r) => date(r.postingDate) },
        { key: 'docNo', h: 'Số CT', w: 90, v: (r) => r.docNo },
        { key: 'partner', h: 'KH', w: 150, v: (r) => [r.partnerCode, r.partnerName].filter(Boolean).join(' — ') },
        { key: 'desc', h: 'Diễn giải', v: (r) => r.description },
        balanceCol,
        { key: 'debit', h: 'PS Nợ', w: 92, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit },
        { key: 'credit', h: 'PS Có', w: 92, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit },
        { key: 'debitBalance', h: 'Nợ cuối kỳ', w: 96, num: true, v: (r) => mb(r.balanceDebit) },
        { key: 'creditBalance', h: 'Có cuối kỳ', w: 96, num: true, v: (r) => mb(r.balanceCredit) },
      ],
    }} />
  ),
};

/** Báo cáo chi tiết công nợ nội bộ kế toán (ACC62; rdlcBCSoChiTietCongNoNBKeToan.rdlc). */
export const internalDebtLedger: PrintTemplate<LedgerSheet> = {
  id: 'internal-debt', name: 'Báo cáo chi tiết công nợ nội bộ', paper: 'A4L', source: 'rdlcBCSoChiTietCongNoNBKeToan.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'BÁO CÁO CHI TIẾT CÔNG NỢ NỘI BỘ KẾ TOÁN', branchCode: branchOf(s), from: s.from, to: s.to, rows: s.rows, signs: PREPARER_SIGNS,
      info: [['Tài khoản', accText(s)], ...(s.partnerCode ? [['Đối tượng', partnerText(s)] as Row] : [])],
      before: [balRow('Số dư đầu kỳ', s.opening, 'debitBalance', 'creditBalance')],
      total: 'Cộng phát sinh',
      after: [balRow('Số dư cuối kỳ', s.closing, 'debitBalance', 'creditBalance')],
      cols: [
        { key: 'account', h: 'TK', w: 46, center: true, v: (r) => r.accountCode },
        { key: 'docNo', h: 'Số CT', w: 86, v: (r) => r.docNo },
        { key: 'code', h: 'Mã CT', w: 80, v: (r) => (r.docType ? DOC_TYPE_LABELS[r.docType as DocType] ?? r.docType : '') },
        { key: 'postingDate', h: 'Ngày, tháng ghi sổ', w: 60, center: true, v: (r) => date(r.postingDate) },
        { key: 'desc', h: 'Diễn giải', v: (r) => r.description },
        { key: 'partner', h: 'Khách hàng', w: 130, v: (r) => [r.partnerCode, r.partnerName].filter(Boolean).join(' — ') },
        { key: 'branch', h: 'CN', w: 44, center: true, v: (r) => r.branchCode },
        { key: 'debit', h: 'PS Nợ', w: 86, num: true, v: (r) => mb(r.debit), sum: (r) => r.debit },
        { key: 'credit', h: 'PS Có', w: 86, num: true, v: (r) => mb(r.credit), sum: (r) => r.credit },
        { key: 'debitBalance', h: 'Dư Nợ CK', w: 90, num: true, v: (r) => mb(r.balanceDebit) },
        { key: 'creditBalance', h: 'Dư Có CK', w: 90, num: true, v: (r) => mb(r.balanceCredit) },
      ],
    }} />
  ),
};

/** Sổ chi tiết tiền vay S15-DN (ACC87; rdlcSoChiTietTienVay.rdlc): khế ước vay ghi tay, cột Ngày đến hạn thanh toán để trống. */
export const loanLedger: PrintTemplate<LedgerSheet> = {
  id: 's15', name: 'Sổ chi tiết tiền vay S15-DN', paper: 'A4L', source: 'rdlcSoChiTietTienVay.rdlc',
  render: (s, ctx) => (
    <LedgerForm ctx={ctx} d={{
      title: 'SỔ CHI TIẾT TIỀN VAY', form: 'Mẫu số S15-DN', branchCode: branchOf(s), from: s.from, to: s.to, bookNote: true, rows: s.rows,
      signs: [{ title: 'Người lập biểu' }, { title: 'Kế toán trưởng' }, { title: 'Người đại diện theo pháp luật', note: '(Ký, họ tên, đóng dấu)' }],
      info: [['Tài khoản', accText(s)], ['Đối tượng cho vay', partnerText(s) || <Dots w="50%" />], ['Khế ước vay', <>Số <Dots w={90} /> ngày <Dots w={90} /> (Tỷ lệ lãi vay <Dots w={60} />)</>]],
      before: [balRow('Số dư đầu kỳ', s.opening, 'debit', 'credit'), { label: <i>Số phát sinh trong kỳ</i> }],
      total: 'Cộng số phát sinh',
      after: [balRow('Số dư cuối kỳ', s.closing, 'debit', 'credit')],
      cols: [
        postingDateCol, docNoCol, docDateCol, { key: 'desc', h: 'Diễn giải', v: (r) => descOf(r, !s.partnerCode) }, balanceCol,
        { key: 'dueDate', h: 'Ngày đến hạn thanh toán', w: 70, center: true, v: () => '' },
        debitCol('Số tiền'), creditCol('Số tiền'),
      ],
    }} />
  ),
};
