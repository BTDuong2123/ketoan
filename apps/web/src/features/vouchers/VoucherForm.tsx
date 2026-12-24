/**
 * Hộp lập / sửa phiếu nhập tay.
 *  - Phiếu thu, chi, báo có, báo nợ: chọn MỘT tài khoản tiền cho cả phiếu, mỗi dòng nhập tài khoản đối ứng + số tiền.
 *  - Phiếu kế toán: mỗi dòng nhập đủ tài khoản Nợ, tài khoản Có, số tiền.
 *  - Hai ô đánh dấu phía trên bảng mở thêm phần nhập cho từng dòng:
 *      "Khoản mục, bộ phận, hợp đồng"  — chiều phân tích chi phí
 *      "Thuế GTGT, hoá đơn"            — loại thuế, tiền thuế, số / ký hiệu / ngày hoá đơn, đơn vị trên hoá đơn
 *    Phần này tự mở khi phiếu đang sửa đã có số liệu, hoặc khi tài khoản vừa chọn yêu cầu.
 * Bấm Ghi là ghi sổ ngay. Sửa phiếu đã ghi: bút toán cũ được đảo bằng ghi số âm, ghi bút toán mới.
 * Phiếu thu / chi có đối tượng: ô "Thanh toán cho khoản công nợ" mở bảng các khoản còn mở của đối tượng để chọn
 *   phiếu này trả cho khoản nào (settle); phần không chọn nằm lại là khoản trả trước, đối trừ sau ở màn CN01.
 * Chế độ mẫu (prop `template`): soạn bút toán mẫu — không có ngày, số tiền được để 0, Ghi lưu vào danh mục mẫu.
 * `initial`: điền sẵn phiếu mới từ một bút toán mẫu ({ky}, {thang}, {nam} trong diễn giải thay theo ngày phiếu khi ghi).
 */
import { errorText } from '@/lib/api';
import { date as showDate, money } from '@/lib/format';
import { BranchPicker } from '@/components/filters';
import { Field, Modal, Alert, Button } from '@/components/ui';
import { VOUCHER_SCREEN, VOUCHER_TEMPLATES, signRolesOf, type PrintSheet } from './VoucherPrint';
import { PrintButton } from '@/components/print';
import { SignaturePanel } from './Signatures';
import { PartnerPicker } from '@/components/pickers';
import { type VoucherFormProps, showAmount } from './voucher-form-common';
import { useVoucherForm } from './useVoucherForm';
import { VoucherLinesTable } from './VoucherLinesTable';

export { VOUCHER_META, CASHFLOW_CODES, type ExistingVoucher, type TemplateDraft, type VoucherFormProps } from './voucher-form-common';

export function VoucherForm(props: VoucherFormProps) {
  const {
    viewAgain, existing, readOnly, template, meta, cancelled, initial, onClose, cancel, type, signatures, branches, canSave,
    save, tpl, setTpl, h, branchCode, set, needsPartner, partnerName, dueDate, setDueDate, cash, moneyAccounts, banks,
    dimsVisible, showDims, setShowDims, showTax, setShowTax, showSettle, setShowSettle, lines, counterSide, setLine, accName,
    setLines, cols, dimInput, costItems, need, departments, contracts, employees, cases, projects, capitalSources, pickTax,
    taxCodes, subtotal, taxTotal, total, openItemsQ, openItems, settle, setSettle, settleTotal,
  } = useVoucherForm(props);

  return (
    <Modal viewAgain={viewAgain} viewFirst={Boolean((existing && !readOnly) || (template && !template.isNew))}
      wide
      title={template ? (template.isNew ? `Thêm bút toán mẫu — ${meta.title.toLowerCase()}` : `Bút toán mẫu ${template.code}`) : existing ? `${meta.title} ${existing.docNo}${cancelled ? ' (đã huỷ)' : ''}` : `Lập ${meta.title.toLowerCase()}${initial ? ' từ mẫu' : ''}`}
      onClose={onClose}
      footer={
        <>
          {existing && !readOnly && (
            <Button data-view-ok variant="danger" style={{ marginRight: 'auto' }} disabled={cancel.isPending} onClick={() => { const r = window.prompt('Lý do huỷ phiếu (bút toán sẽ được ghi số âm để đảo):'); if (r) cancel.mutate(r); }}>Huỷ phiếu</Button>
          )}
          {existing && <span data-view-ok><PrintButton screen={VOUCHER_SCREEN[type]} templates={VOUCHER_TEMPLATES[type]} label="In phiếu" title="In phiếu theo nội dung đã ghi sổ"
            getDocs={(): PrintSheet[] => [{ type, docNo: existing.docNo, voucher: existing.payload, signatures, branchName: branches?.find((b) => b.code === existing.payload.branchCode)?.name ?? existing.payload.branchCode }]} /></span>}
          <Button onClick={onClose}>Đóng</Button>
          {!readOnly && <Button variant="primary" disabled={!canSave || save.isPending} onClick={() => save.mutate()}>{template ? 'Ghi mẫu' : existing ? 'Ghi lại' : 'Ghi sổ'}</Button>}
        </>
      }
    >
      {template && (
        <>
          <Field label="Mã mẫu"><input className="input mono" value={tpl.code} disabled={!template.isNew} onChange={(e) => setTpl((x) => ({ ...x, code: e.target.value.trim() }))} /></Field>
          <Field label="Tên mẫu"><input className="input" value={tpl.name} onChange={(e) => setTpl((x) => ({ ...x, name: e.target.value }))} placeholder="Ví dụ: Chi tiền thuê nhà HN01" /></Field>
          <Field label="Trạng thái"><label className="checkbox" style={{ height: 34 }}><input type="checkbox" checked={tpl.isActive} onChange={(e) => setTpl((x) => ({ ...x, isActive: e.target.checked }))} /> Đang dùng</label></Field>
          <Alert style={{ gridColumn: 'span 1', margin: 0 }}>Diễn giải dùng được <b>{'{ky}'}</b>, <b>{'{thang}'}</b>, <b>{'{nam}'}</b>; số tiền để trống thì nhập khi lập phiếu.</Alert>
        </>
      )}
      <Field label="Chi nhánh">
        <BranchPicker activeOnly value={template ? h.branchCode : branchCode} disabled={readOnly} onChange={(c) => set({ branchCode: c })} placeholder={template ? '(Chọn khi lập phiếu)' : 'Gõ mã hoặc tên chi nhánh'} />
      </Field>
      {!template && <Field label="Ngày phiếu"><input type="date" className="input" value={h.docDate} disabled={readOnly} onChange={(e) => set({ docDate: e.target.value })} /></Field>}
      <Field label={meta.party}><input className="input" value={h.counterparty} disabled={readOnly} onChange={(e) => set({ counterparty: e.target.value })} /></Field>
      <Field label="Chứng từ kèm theo"><input className="input" value={h.reference} disabled={readOnly} onChange={(e) => set({ reference: e.target.value })} placeholder="Số hoá đơn, giấy báo…" /></Field>

      <Field label="Diễn giải" style={{ gridColumn: 'span 2' }}>
                  <input className="input" value={h.description} disabled={readOnly} onChange={(e) => set({ description: e.target.value })} placeholder="Nội dung thu / chi / hạch toán" />
                </Field>
      <Field label={`Đối tượng công nợ${needsPartner ? ' (bắt buộc)' : ''}`} hint={partnerName ?? (h.partnerCode ? 'Gõ mã hoặc tên rồi chọn trong danh sách' : undefined)}>
        <PartnerPicker activeOnly={!existing} value={h.partnerCode} disabled={readOnly} onChange={(partnerCode) => set({ partnerCode })} placeholder="Gõ mã, tên hoặc mã số thuế" />
      </Field>
      {!template && (needsPartner || dueDate) && <Field label="Hạn thanh toán" hint="Trống = ngày phiếu + hạn của đối tượng"><input type="date" className="input" value={dueDate} disabled={readOnly} onChange={(e) => setDueDate(e.target.value)} /></Field>}

      {cash && (
        <Field label={meta.moneyLabel} style={{ gridColumn: 'span 2' }}>
                        <select className="select input" value={h.moneyAccount} disabled={readOnly} onChange={(e) => set({ moneyAccount: e.target.value })}>
                          <option value="">— Chọn tài khoản tiền —</option>
                          {moneyAccounts.map((a) => { const b = banks.find((x) => x.accountCode === a.code && x.isActive); return <option key={a.code} value={a.code}>{a.code} — {b ? `${b.bankName} ${b.accountNo}${b.holder ? ` (${b.holder})` : ''}` : a.name}</option>; })}
                        </select>
                      </Field>
      )}
      <Field label="Nhập thêm cho từng dòng" style={{ gridColumn: cash ? 'span 2' : '1 / -1' }}>
                  <div className="row" style={{ height: 34, gap: 18 }}>
                    <label className="checkbox"><input type="checkbox" checked={dimsVisible} disabled={dimsVisible && !showDims} onChange={(e) => setShowDims(e.target.checked)} /> Khoản mục, bộ phận, hợp đồng</label>
                    <label className="checkbox"><input type="checkbox" checked={showTax} onChange={(e) => setShowTax(e.target.checked)} /> Thuế GTGT, hoá đơn</label>
                    {cash && !template && <label className="checkbox" title="Chọn phiếu này trả cho khoản công nợ nào của đối tượng"><input type="checkbox" checked={showSettle} disabled={readOnly || !h.partnerCode} onChange={(e) => setShowSettle(e.target.checked)} /> Thanh toán cho khoản công nợ</label>}
                  </div>
                </Field>

      <div className="full">
        <VoucherLinesTable cash={cash} meta={meta} showTax={showTax} lines={lines} counterSide={counterSide} readOnly={readOnly} setLine={setLine} accName={accName} setLines={setLines} dimsVisible={dimsVisible} cols={cols} dimInput={dimInput} costItems={costItems} need={need} departments={departments} contracts={contracts} employees={employees} cases={cases} projects={projects} capitalSources={capitalSources} pickTax={pickTax} taxCodes={taxCodes} h={h} subtotal={subtotal} taxTotal={taxTotal} total={total} />
      </div>
      {cash && !template && showSettle && (
        <div className="full">
          <h3 style={{ fontSize: 14, margin: '4px 0 6px' }}>Khoản công nợ còn mở của {partnerName ?? h.partnerCode} — phiếu này thanh toán cho khoản nào</h3>
          {!partnerName ? <div className="muted">Chọn đối tượng công nợ trước.</div> : openItemsQ.isLoading ? <div className="muted">Đang tải…</div> : !openItems.length ? <div className="muted">Đối tượng không còn khoản nào để thanh toán; số tiền của phiếu sẽ nằm lại là khoản trả trước.</div> : (
            <div style={{ maxHeight: '26vh', overflow: 'auto' }}>
              <table className="grid">
                <thead><tr><th>Hạn TT</th><th>Ngày CT</th><th>Số chứng từ</th><th>TK</th><th className="num">Còn lại</th><th className="num" style={{ width: 170 }}>Trả lần này</th></tr></thead>
                <tbody>
                  {openItems.map((i) => (
                    <tr key={i.id}>
                      <td className={i.overdueDays ? 'text-bad' : undefined}>{showDate(i.dueDate)}</td><td>{showDate(i.docDate)}</td><td className="mono">{i.docNo}</td><td className="mono">{i.accountCode}</td><td className="num">{money(i.remaining, { blankZero: false })}</td>
                      <td><input className="input num" inputMode="numeric" disabled={readOnly} value={settle[i.id] ?? ''} placeholder="0" onChange={(e) => setSettle((s) => ({ ...s, [i.id]: e.target.value }))} onBlur={() => setSettle((s) => ({ ...s, [i.id]: showAmount(s[i.id] ?? '') }))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {settleTotal > 0 && <div className="muted" style={{ marginTop: 6 }}>Thanh toán cho các khoản đã chọn: <b>{money(settleTotal)}</b>{total > settleTotal ? <> · phần còn lại <b>{money(total - settleTotal)}</b> là khoản trả trước, đối trừ sau ở màn Khoản công nợ và đối trừ</> : null}</div>}
          <div className="muted" style={{ fontSize: 12 }}>Dòng phiếu phải ghi vào đúng tài khoản công nợ (cột TK) của khoản được chọn.</div>
        </div>
      )}
      {existing && !cancelled && <SignaturePanel id={existing.id} roles={signRolesOf(type)} />}
      {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
      {cancel.error && <Alert tone="bad" className="full">{errorText(cancel.error)}</Alert>}
      {existing && !cancelled && existing.canModify === false && (
        <Alert tone="warn" className="full">{existing.modifyBlockedReason ?? `Phiếu do ${existing.createdByName ?? 'người khác'} lập. Bạn chỉ xem được; sửa / huỷ cần kế toán trưởng.`}</Alert>
      )}
      {existing && !readOnly && <Alert className="full">Phiếu đã ghi sổ (phiên bản {existing.version}). Bấm "Ghi lại" sẽ đảo bút toán cũ bằng ghi số âm và ghi bút toán mới.</Alert>}
    </Modal>
  );
}
