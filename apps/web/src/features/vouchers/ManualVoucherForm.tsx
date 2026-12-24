/**
 * Form Phiếu kế toán (ACC16), xếp như form phiếu kế toán quen thuộc của kế toán.
 *
 *   Thanh nút : Ghi, Ghi và tạo mới, In, Xuất, Xóa, Đóng.
 *   Đầu phiếu : Số chứng từ, Ngày chứng từ, Diễn giải | Lý do, Nhân viên | Tiền tệ + tỷ giá, Tên NV, Chi nhánh.
 *   Lưới trên : các dòng phiếu — Tài khoản, PS Có, PS Nợ (mỗi dòng chỉ nhập một bên), Đối tượng, thuế, hoá đơn,
 *               Tk đối ứng (tóm tắt), Nhân viên, Diễn giải, Bộ phận, Hợp đồng, Khoản mục.
 *   Lưới dưới : tài khoản đối ứng của dòng đang chọn — bên ngược lại, cộng lại phải bằng số tiền của dòng CỘNG tiền
 *               thuế của dòng (phiếu phải cân: Nợ 24218 15tr + thuế V08 1,2tr ⇒ Có 33111 16,2tr), lệch thì không cho ghi.
 *               "Thêm chi tiết phiếu" ở lưới dưới điền sẵn số tiền còn thiếu và thông tin của dòng.
 *
 * Ghi sổ: mỗi tài khoản đối ứng thành một cặp Nợ / Có với tài khoản của dòng (dòng ghi Nợ → đối ứng ghi Có và ngược lại).
 * Các cặp nhớ `group` + `mainSide` để mở lại phiếu hiện đúng như lúc nhập.
 */
import { Plus, Trash2, X } from 'lucide-react';
import { money } from '@/lib/format';
import { BranchPicker } from '@/components/filters';
import { AccountPicker, ListPicker, PartnerPicker } from '@/components/pickers';
import { VOUCHER_SCREEN, VOUCHER_TEMPLATES, signRolesOf, type PrintSheet } from './VoucherPrint';
import { PrintButton } from '@/components/print';
import { SignaturePanel } from './Signatures';
import { parseAmount, showAmount } from './CashVoucherForm';
import { C, L, VoucherModal, readOnlyReason } from '@/components/voucher/VoucherModal';
import { type ManualVoucherFormProps, amountOf, sideOf, needOf } from './manual-voucher-common';
import { useManualVoucher } from './useManualVoucher';
import { ManualVoucherLines } from './ManualVoucherLines';

export { type ManualVoucherFormProps } from './manual-voucher-common';

export function ManualVoucherForm(props: ManualVoucherFormProps) {
  const {
    existing, dis, saving, doSave, signatures, branches, exportRows, doDelete, onClose, error, h, set, reasonList, employees,
    employeeName, branchCode, addRow, activeKey, removeRow, rows, setActiveKey, setRow, money2, taxCodes, text, dim,
    departments, contracts, costItems, totalCredit, totalDebit, active, addCounter, activeCounter, removeCounter,
    counterSide, setActiveCounter, setCounter, cancelled,
  } = useManualVoucher(props);

  return (
    <>
    <VoucherModal
      title="Phiếu kế toán khác" existing={existing} readOnly={dis} saving={saving}
      onSave={() => doSave(false)} onSaveNew={() => doSave(true)} printSlot={<PrintButton bare screen={VOUCHER_SCREEN['manual']} templates={VOUCHER_TEMPLATES['manual']} disabled={!existing} getDocs={(): PrintSheet[] => (existing ? [{ type: 'manual', docNo: existing.docNo, voucher: existing.payload, signatures, branchName: branches?.find((b) => b.code === existing.payload.branchCode)?.name ?? existing.payload.branchCode }] : [])} />} onExport={exportRows} onDelete={doDelete} onClose={onClose}
      error={error} readOnlyText={readOnlyReason(existing, { external: false })}
    >
          <div className="voucher-form-head-grid voucher-form-head-grid-3">
            <L c={1} r={1} req>Số chứng từ</L>
            <C c={1} r={1}><input className="input mono" value={h.docNo} disabled={dis || Boolean(existing)} placeholder="Tự cấp khi ghi" onChange={(e) => set({ docNo: e.target.value })} /></C>
            <L c={1} r={2} req>Ngày chứng từ</L>
            <C c={1} r={2}><input type="date" className="input" style={{ fontWeight: 700 }} value={h.docDate} disabled={dis} onChange={(e) => set({ docDate: e.target.value })} /></C>
            <L c={1} r={3}>Diễn giải</L>
            <div className="voucher-form-cell" style={{ gridColumn: '2 / 5', gridRow: 3 }}><input className="input" value={h.description} disabled={dis} onChange={(e) => set({ description: e.target.value })} /></div>

            <L c={2} r={1}>Lý do</L>
            <C c={2} r={1}><ListPicker items={reasonList.map((r) => ({ code: r.code, name: r.name }))} value={h.reasonCode} disabled={dis} onChange={(v) => set({ reasonCode: v })} /></C>
            <L c={2} r={2}>Nhân viên</L>
            <C c={2} r={2}><ListPicker items={employees.filter((e) => e.isActive || e.code === h.employeeCode)} value={h.employeeCode} disabled={dis} hideName onChange={(v) => set({ employeeCode: v })} /></C>

            <L c={3} r={1}>Tiền tệ</L>
            <C c={3} r={1} pair>
              <select className="select input" value="VND" disabled><option value="VND">VND</option></select>
              <input className="input num" value="1,0000" disabled />
            </C>
            <L c={3} r={2}>Tên NV</L>
            <C c={3} r={2}><input className="input" value={employeeName} disabled /></C>
            <L c={3} r={3}>Chi nhánh</L>
            <C c={3} r={3}><BranchPicker activeOnly value={branchCode} disabled={dis || Boolean(existing)} onChange={(c) => set({ branchCode: c })} /></C>
          </div>

          <div className="voucher-form-toolbar voucher-form-sub">
            <button disabled={dis} onClick={addRow}><Plus size={15} className="text-ok" /> Thêm chi tiết phiếu</button>
            <button disabled={dis || activeKey === null} onClick={() => removeRow(activeKey)}><X size={15} className="text-bad" /> Xóa chi tiết phiếu</button>
          </div>
          <ManualVoucherLines rows={rows} activeKey={activeKey} setActiveKey={setActiveKey} dis={dis} removeRow={removeRow} setRow={setRow} addRow={addRow} money2={money2} existing={existing} taxCodes={taxCodes} text={text} dim={dim} employees={employees} departments={departments} contracts={contracts} costItems={costItems} totalCredit={totalCredit} totalDebit={totalDebit} />

          <div className="voucher-form-toolbar voucher-form-sub">
            <button disabled={dis || !active} onClick={addCounter}><Plus size={15} className="text-ok" /> Thêm chi tiết phiếu</button>
            <button disabled={dis || activeCounter === null} onClick={() => removeCounter(activeCounter)}><X size={15} className="text-bad" /> Xóa chi tiết phiếu</button>
            <span className="muted" style={{ marginLeft: 'auto', fontSize: 12 }}>
              {active ? <>Tài khoản đối ứng của dòng <b className="mono">{active.account || '…'}</b> {amountOf(active) ? <>({sideOf(active) === 'debit' ? 'PS Nợ' : 'PS Có'} {money(amountOf(active))}{parseAmount(active.taxAmount) ? <> + thuế {money(parseAmount(active.taxAmount))} = {money(needOf(active))}</> : null})</> : null}</> : 'Chọn một dòng ở lưới trên'}
            </span>
          </div>
          <div className="voucher-form-grid-wrap" style={{ maxHeight: '26vh', minHeight: 100 }}>
            <table className="voucher-form-grid">
              <thead>
                <tr>
                  <th className="voucher-form-act" /><th style={{ minWidth: 90 }}>Tài khoản</th><th className="voucher-form-act" />
                  <th style={{ minWidth: 110 }}>{counterSide === 'credit' ? 'PS Có' : 'PS Nợ'}</th><th style={{ minWidth: 110 }}>Đối tượng</th>
                  <th style={{ minWidth: 100 }}>Nhân viên</th><th style={{ minWidth: 260 }}>Diễn giải</th><th style={{ minWidth: 100 }}>Bộ phận</th>
                  <th style={{ minWidth: 100 }}>Hợp đồng</th><th style={{ minWidth: 100 }}>Khoản mục</th>
                </tr>
              </thead>
              <tbody>
                {active?.counters.map((c) => (
                  <tr key={c.key} className={activeCounter === c.key ? 'active' : undefined} onFocus={() => setActiveCounter(c.key)} onClick={() => setActiveCounter(c.key)}>
                    <td className="voucher-form-act"><button disabled={dis} title="Xóa" onClick={() => removeCounter(c.key)}><Trash2 size={14} className="text-bad" /></button></td>
                    <td><AccountPicker postingOnly hideName className="input mono" value={c.account} disabled={dis} onChange={(v) => setCounter(active.key, c.key, { account: v })} /></td>
                    <td className="voucher-form-act"><button disabled={dis} title="Thêm" onClick={addCounter}><Plus size={14} className="text-ok" /></button></td>
                    <td><input className="input num" inputMode="numeric" value={c.amount} disabled={dis} onChange={(e) => setCounter(active.key, c.key, { amount: e.target.value })} onBlur={() => setCounter(active.key, c.key, { amount: showAmount(c.amount) })} /></td>
                    <td><PartnerPicker activeOnly={!existing} hideName value={c.partner} disabled={dis} onChange={(v) => setCounter(active.key, c.key, { partner: v })} /></td>
                    <td>{dim(c.employee, employees, (v) => setCounter(active.key, c.key, { employee: v }))}</td>
                    <td><input className="input" value={c.description} disabled={dis} onChange={(e) => setCounter(active.key, c.key, { description: e.target.value })} /></td>
                    <td>{dim(c.department, departments, (v) => setCounter(active.key, c.key, { department: v }))}</td>
                    <td>{dim(c.contract, contracts, (v) => setCounter(active.key, c.key, { contract: v }))}</td>
                    <td>{dim(c.costItem, costItems, (v) => setCounter(active.key, c.key, { costItem: v }))}</td>
                  </tr>
                ))}
              </tbody>
              {active && (
                <tfoot>
                  <tr>
                    <td className="voucher-form-act" /><td className="num">{active.counters.length}</td><td className="voucher-form-act" />
                    <td className="num">{money(active.counters.reduce((s, c) => s + parseAmount(c.amount), 0), { blankZero: false })}</td>
                    <td colSpan={6} />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {existing && !cancelled && <div style={{ marginTop: 8 }}><SignaturePanel id={existing.id} roles={signRolesOf('manual')} /></div>}
    </VoucherModal>
    </>
  );
}
