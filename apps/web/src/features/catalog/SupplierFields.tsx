/** Các ô riêng của nhà cung cấp. */
import { type ReactNode } from 'react';
import { Field, Button } from '@/components/ui';
import { ListPicker } from '@/components/pickers';
import type { Partner, Group } from './partners-common';
import { TaxCodeField } from './TaxCodeField';

/**
 * Form NHÀ CUNG CẤP (gọn — NCC là doanh nghiệp): một khối thông tin chính thức (tên, MST, địa chỉ đúng trên hoá đơn), liên hệ,
 * tài khoản ngân hàng. Không có các ô chỉ dành cho khách lẻ (ngày sinh, giới tính, khách tiềm năng, loại khách hàng, fax, alias)
 * và không khai hạn mức / hạn trả ở đây — khai ở Hồ sơ NCC → chính sách (một nơi, tránh lệch). Người tạo / ngày giờ tạo ở chân form.
 */
export function SupplierFields({ v, set, txt, choices, isNew, codeHint, noun, changeGroup, fetchCode, setCode, checkDuplicate }: {
  v: Partial<Partner>; set: (p: Partial<Partner>) => void; txt: (k: keyof Partner, label: string, full?: boolean, mono?: boolean, onBlur?: (val: string) => void) => ReactNode;
  choices: Group[]; isNew: boolean; codeHint: string; noun: string; changeGroup: (g: string | null) => void; fetchCode: () => void; setCode: (c: string) => void;
  checkDuplicate: (field: 'phone' | 'taxCode', val: string, label: string) => Promise<void>;
}) {
  return <>
    <fieldset className="fgroup full">
      <legend>Thông tin nhà cung cấp (đúng như trên hoá đơn)</legend>
      <Field label="Thuộc nhóm (*)"><ListPicker items={choices.map((g) => ({ code: g.code, name: g.name }))} value={v.groupCode ?? ''} onChange={(g) => changeGroup(g || null)} placeholder="Bấm để chọn" emptyText={`Chưa có nhóm cho ${noun}`} /></Field>
      <Field label={`Mã ${noun} (*)`} hint={isNew ? codeHint : undefined}>
        <div className="row" style={{ gap: 6 }}>
          <input className="input mono" style={{ flex: 1 }} value={v.code ?? ''} disabled={!isNew} onChange={(e) => setCode(e.target.value)} />
          {isNew && <Button type="button" size="sm" title="Lấy mã kế tiếp theo dãy mã của nhóm" onClick={fetchCode}>↻ Lấy mã mới</Button>}
        </div>
      </Field>
      <TaxCodeField value={v.taxCode ?? ''} onChange={(taxCode) => set({ taxCode })} autoWhenEmpty={isNew && !v.name} excludeCode={isNew ? undefined : v.code}
        onBlurCheck={(val) => void checkDuplicate('taxCode', val, 'Mã số thuế')}
        onFill={(f, overwrite) => set({
          taxCode: f.taxCode,
          ...(f.name && (overwrite || !v.name) ? { name: f.name } : {}),
          ...(f.address && (overwrite || !v.address) ? { address: f.address } : {}),
          ...(f.shortName && (overwrite || !v.shortName) ? { shortName: f.shortName } : {}),
          ...(f.representative && !v.contactName ? { contactName: f.representative, position: v.position || 'Người đại diện theo pháp luật' } : {}),
        })} />
      <Field label="Tên nhà cung cấp (tên công ty trên hoá đơn) (*)" full><input className="input" value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} autoFocus={!isNew} /></Field>
      {txt('shortName', 'Tên viết tắt')}
      {txt('address', 'Địa chỉ (theo đăng ký kinh doanh / hoá đơn)', true)}
      {txt('phone', 'Điện thoại', false, true, (val) => void checkDuplicate('phone', val, 'Số điện thoại'))}
      {txt('email', 'Email')}
      {txt('contactName', 'Người liên hệ / đại diện')}
      {txt('position', 'Chức vụ')}
      {txt('mobile', 'Di động người liên hệ', false, true)}
      {txt('website', 'Website')}
    </fieldset>
    <fieldset className="fgroup full">
      <legend>Tài khoản ngân hàng (trả tiền NCC)</legend>
      {txt('bankAccountNo', 'Số tài khoản', false, true)}
      {txt('bankAccountHolder', 'Chủ tài khoản')}
      {txt('bankName', 'Mở tại ngân hàng', true)}
    </fieldset>
    <Field label="Ghi chú" full><textarea className="input" rows={2} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} style={{ resize: 'vertical' }} /></Field>
    <div className="full muted" style={{ fontSize: 12 }}>Hạn mức công nợ, hạn thanh toán, chiết khấu, hợp đồng, tệp đính kèm: khai ở <b>Hồ sơ nhà cung cấp</b> (Mua hàng → Nhà cung cấp → bấm vào NCC) — một nơi cho mọi điều kiện mua.</div>
  </>;
}
