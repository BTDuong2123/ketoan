/**
 * Form Phiếu thu / Phiếu chi / Phiếu báo có / Phiếu báo nợ, xếp như form phiếu thu chi quen thuộc của kế toán.
 *
 *   Thanh nút : Ghi, Ghi và thêm mới, In, Xuất, Xóa, Đóng.
 *   Đầu phiếu : cột 1 Số chứng từ, Ngày chứng từ, Tài khoản nợ (phiếu chi: Tài khoản có), Tiền tệ + tỷ giá, Số tiền,
 *               Ngân hàng (phiếu báo có / báo nợ), nút Tìm chứng từ;
 *               cột 2 Lý do, Nhân viên, Khách hàng, Điện thoại, Địa chỉ, Diễn giải;
 *               cột 3 Chi nhánh, Tên NV, Tên KH, Người nộp (phiếu chi: Người nhận).
 *   Chi tiết  : "Thêm chi tiết phiếu" / "Xóa chi tiết phiếu"; lưới Tài khoản, Nợ, Có, Đối tượng, Mã lưu chuyển tiền tệ,
 *               Diễn giải, Thuế, Nhân viên, Tiền thuế, thông tin hoá đơn, chứng từ thanh toán, Khoản mục, Bộ phận, Hợp đồng.
 *
 * Ghi sổ: tài khoản tiền ở đầu phiếu đối ứng với tài khoản từng dòng.
 *   Phiếu thu, báo có: dòng nhập ở cột Có  → Nợ TK tiền / Có TK dòng.
 *   Phiếu chi, báo nợ: dòng nhập ở cột Nợ  → Nợ TK dòng / Có TK tiền.
 *   Số tiền đầu phiếu phải bằng tổng tiền các dòng cộng tiền thuế.
 * "Tìm chứng từ": chọn chứng từ còn nợ của khách hàng / nhà cung cấp, mỗi chứng từ thành một dòng trả đúng số còn nợ;
 *   dòng mang chứng từ nào thì phiếu thanh toán cho khoản công nợ đó.
 */
import { Plus, X } from 'lucide-react';
import { money } from '@/lib/format';
import { VOUCHER_SCREEN, VOUCHER_TEMPLATES, signRolesOf, type PrintSheet } from './VoucherPrint';
import { PrintButton } from '@/components/print';
import { SignaturePanel } from './Signatures';
import { VoucherModal, readOnlyReason } from '@/components/voucher/VoucherModal';
import { type CashVoucherFormProps, blankRow } from './cash-voucher-common';
import { useCashVoucher } from './useCashVoucher';
import { CashVoucherHeader, CashVoucherLines, FindDocuments } from './CashVoucherParts';

export { parseAmount, showAmount, type CashVoucherFormProps } from './cash-voucher-common';
export { useDimension } from '@/components/voucher/lookups';
export { L, C } from '@/components/voucher/VoucherModal';

export function CashVoucherForm(props: CashVoucherFormProps) {
  const {
    meta, existing, dis, saving, doSave, type, signatures, banks, branches, exportRows, doDelete, onClose, error, h, set,
    moneySide, accountMap, moneyAccounts, isBank, setFinding, setProblem, reasonList, employees, pickPartner, branchCode,
    employeeName, partnerName, addRow, activeKey, removeRow, rows, setActiveKey, setRow, amountCell, text, pickTax, taxCodes,
    dimCell, costItems, departments, contracts, lineSide, total, taxTotal, cancelled, finding, setRows,
  } = useCashVoucher(props);

  return (
    <>
    <VoucherModal
      title={meta.title} existing={existing} readOnly={dis} saving={saving}
      onSave={() => doSave(false)} onSaveNew={() => doSave(true)} printSlot={<PrintButton bare screen={VOUCHER_SCREEN[type]} templates={VOUCHER_TEMPLATES[type]} disabled={!existing} getDocs={(): PrintSheet[] => (existing ? [{ type: type, docNo: existing.docNo, voucher: existing.payload, signatures, banks, branchName: branches?.find((b) => b.code === existing.payload.branchCode)?.name ?? existing.payload.branchCode }] : [])} />} onExport={exportRows} onDelete={doDelete} onClose={onClose}
      error={error} readOnlyText={readOnlyReason(existing, { external: false })}
    >
          {/* Đầu phiếu: lưới 6 cột (nhãn, ô) × 3; Địa chỉ, Diễn giải kéo dài từ cột 2 sang hết cột 3. */}
          <CashVoucherHeader h={h} dis={dis} existing={existing} set={set} moneySide={moneySide} accountMap={accountMap} moneyAccounts={moneyAccounts} isBank={isBank} banks={banks} setFinding={setFinding} setProblem={setProblem} reasonList={reasonList} employees={employees} pickPartner={pickPartner} branchCode={branchCode} employeeName={employeeName} partnerName={partnerName} />

          <div className="voucher-form-toolbar voucher-form-sub">
            <button disabled={dis} onClick={addRow}><Plus size={15} className="text-ok" /> Thêm chi tiết phiếu</button>
            <button disabled={dis || activeKey === null} onClick={() => removeRow(activeKey)}><X size={15} className="text-bad" /> Xóa chi tiết phiếu</button>
          </div>
          <CashVoucherLines rows={rows} activeKey={activeKey} setActiveKey={setActiveKey} dis={dis} addRow={addRow} removeRow={removeRow} setRow={setRow} amountCell={amountCell} existing={existing} text={text} pickTax={pickTax} taxCodes={taxCodes} dimCell={dimCell} employees={employees} costItems={costItems} departments={departments} contracts={contracts} lineSide={lineSide} total={total} taxTotal={taxTotal} />

          {existing && !cancelled && <div style={{ marginTop: 8 }}><SignaturePanel id={existing.id} roles={signRolesOf(type)} /></div>}
    </VoucherModal>
      {finding && (
        <FindDocuments
          partnerCode={h.partnerCode}
          side={moneySide === 'debit' ? 'debit' : 'credit'}
          taken={new Set(rows.map((r) => r.settleItemId).filter(Boolean))}
          onClose={() => setFinding(false)}
          onPick={(items) => {
            setRows((xs) => [...xs, ...items.map((i) => blankRow({
              account: i.accountCode, amount: money(i.remaining), partner: h.partnerCode, employee: h.employeeCode, description: h.description,
              settleItemId: i.id, settleDocNo: i.docNo, settleDocDate: i.docDate, settleTotal: i.amount, settleRemaining: i.remaining,
            }))]);
            setFinding(false);
          }}
        />
      )}
    </>
  );
}
