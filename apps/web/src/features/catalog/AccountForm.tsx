/** Form thêm / sửa tài khoản kế toán. */
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { Field, Modal, useViewAgain, Alert, Button } from '@/components/ui';
import { AccountPicker } from '@/components/pickers';
import type { Flag, Account } from './accounts-common';

const TRACK: [Flag, string][] = [
  ['trackEmployee', 'Theo dõi theo nhân viên'],
  ['trackCashflow', 'Theo dõi theo mã lưu chuyển tiền tệ'],
  ['trackCostItem', 'Theo dõi chi tiết theo khoản mục (lý do)'],
  ['trackProduct', 'Theo dõi chi tiết theo sản phẩm'],
  ['trackPartner', 'Theo dõi chi tiết theo đối tượng công nợ'],
  ['trackContract', 'Theo dõi chi tiết theo hợp đồng'],
  ['trackDepartment', 'Theo dõi chi tiết theo bộ phận'],
  ['trackInternalDebt', 'Tài khoản công nợ nội bộ'],
];

const NATURE: [Flag, string][] = [
  ['isVat', 'Là tài khoản thuế giá trị gia tăng'],
  ['isDebt', 'Có ghi nhận công nợ'],
  ['alwaysIncrease', 'Tài khoản tài sản'],
  ['isLedger', 'Tài khoản sổ cái'],
  ['isCost', 'Tài khoản giá thành'],
];

const MORE: [Flag, string][] = [
  ['trackCase', 'Theo dõi theo vụ việc'],
  ['trackProject', 'Theo dõi theo dự án'],
  ['trackCapitalSource', 'Theo dõi theo nguồn vốn'],
  ['isLoan', 'Tài khoản vay'],
];

/**
 * Ô tích chỉ để phân loại (lưu, xuất Excel, lọc trên lưới; không đổi cách ghi sổ) hoặc chưa áp dụng — ghi chú
 * mờ cạnh ô để người dùng không tưởng tích vào là phần mềm làm khác đi.
 */
const NOTE: Partial<Record<Flag, string>> = {
  isDebt: 'bắt buộc chọn đối tượng',
  trackPartner: 'bắt buộc chọn đối tượng',
  isForeignCurrency: 'chưa áp dụng',
  trackCashflow: 'phân loại',
  trackProduct: 'phân loại',
  trackInternalDebt: 'phân loại',
  isVat: 'phân loại',
  alwaysIncrease: 'phân loại',
  isLedger: 'phân loại',
  isCost: 'phân loại',
  isLoan: 'phân loại',
};

const ALL_FLAGS: Flag[] = [...TRACK, ...NATURE, ...MORE].map(([k]) => k).concat('isForeignCurrency');

export function AccountForm({ value, onClose }: { value: Partial<Account> & { isNew?: boolean }; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState(value);
  const set = (p: Partial<Account>) => setV((x) => ({ ...x, ...p }));
  const box = (k: Flag, label: string) => (
    <label key={k} className="checkbox"><input type="checkbox" checked={Boolean(v[k])} onChange={(e) => set({ [k]: e.target.checked } as Partial<Account>)} /> <span>{label}{NOTE[k] && <span className="muted"> ({NOTE[k]})</span>}</span></label>
  );
  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { name: v.name, nameEn: v.nameEn || undefined, normalSide: v.normalSide };
      for (const k of ALL_FLAGS) body[k] = Boolean(v[k]);
      return value.isNew
        ? api.post('/api/v1/accounts', { ...body, code: v.code, parentCode: v.parentCode || undefined })
        : api.patch(`/api/v1/accounts/${value.code}`, { ...body, isActive: v.isActive });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['accounts'] }); if (value.isNew) onClose(); else viewAgain[1](); },
  });
  const both = v.normalSide === 'both';
  return (
    <Modal viewAgain={viewAgain} viewFirst={!value.isNew}
      title="Thông tin tài khoản"
      onClose={onClose}
      footer={<><Button variant="primary" disabled={save.isPending || !v.code || !v.name} onClick={() => save.mutate()}>Ghi</Button><Button onClick={onClose}>Đóng</Button></>}
    >
      <fieldset className="fgroup">
        <legend>Thông tin chung</legend>
        <Field label="Số tài khoản (*)"><input className="input" value={v.code ?? ''} disabled={!value.isNew} onChange={(e) => set({ code: e.target.value.trim() })} /></Field>
        <Field label="Tài khoản mẹ" hint={value.isNew ? 'Số tài khoản con bắt đầu bằng số tài khoản mẹ' : undefined}>
          {value.isNew ? <AccountPicker value={v.parentCode ?? ''} onChange={(parentCode) => set({ parentCode })} placeholder="Trống = tài khoản cấp 1" /> : <input className="input" value={v.parentCode ?? ''} disabled />}
        </Field>
        <Field label="Tên tài khoản (*)" full><input className="input" value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Tên tiếng anh" full><input className="input" value={v.nameEn ?? ''} onChange={(e) => set({ nameEn: e.target.value })} /></Field>
        <div className="checks">{box('isForeignCurrency', 'Có hạch toán ngoại tệ')}</div>
      </fieldset>
      <fieldset className="fgroup">
        <legend>Theo dõi chi tiết theo</legend>
        <div className="checks">{TRACK.map(([k, l]) => box(k, l))}</div>
      </fieldset>
      <fieldset className="fgroup">
        <legend>Tính chất tài khoản</legend>
        <div className="checks">
          {box('isVat', NATURE[0]![1])}
          {box('isDebt', NATURE[1]![1])}
          <label className="checkbox"><input type="checkbox" checked={both} onChange={(e) => set({ normalSide: e.target.checked ? 'both' : 'debit' })} /> Tài khoản lưỡng tính</label>
          {NATURE.slice(2).map(([k, l]) => box(k, l))}
        </div>
        {!both && (
          <Field label="Số dư thường ở bên">
            <select className="select input" value={v.normalSide ?? 'debit'} onChange={(e) => set({ normalSide: e.target.value })}>
              <option value="debit">Nợ</option><option value="credit">Có</option>
            </select>
          </Field>
        )}
      </fieldset>
      <fieldset className="fgroup">
        <legend>Theo dõi thêm</legend>
        <div className="checks">
          {MORE.map(([k, l]) => box(k, l))}
          {!value.isNew && <label className="checkbox"><input type="checkbox" checked={v.isActive === false} onChange={(e) => set({ isActive: !e.target.checked })} /> Ngừng sử dụng</label>}
        </div>
      </fieldset>
      {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
    </Modal>
  );
}
