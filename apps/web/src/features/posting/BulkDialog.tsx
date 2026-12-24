/** Hộp thoại gán tài khoản hàng loạt. */
import { useState } from 'react';
import { Modal, Field, Button } from '@/components/ui';
import { type TaxCode, type EditKey, EDIT_COLS } from './product-accounts-common';

export function BulkDialog({ count, taxes, onClose, onApply }: { count: number; taxes: TaxCode[]; onClose: () => void; onApply: (k: EditKey, v: string) => void }) {
  const [k, setK] = useState<EditKey>('inventoryAccount');
  const [v, setV] = useState('');
  const col = EDIT_COLS.find((c) => c.key === k)!;
  return (
    <Modal title="Gán cùng giá trị" onClose={onClose}
      footer={<><Button variant="primary" onClick={() => onApply(k, v.trim())}>Gán cho {count.toLocaleString('vi-VN')} dòng</Button><Button onClick={onClose}>Đóng</Button></>}>
      <Field label="Cột"><select className="select input" value={k} onChange={(e) => { setK(e.target.value as EditKey); setV(''); }}>{EDIT_COLS.map((c) => <option key={c.key} value={c.key}>{c.header}</option>)}</select></Field>
      <Field label="Giá trị" hint="Để trống = xoá giá trị của cột">
        {col.kind === 'taxOut' || col.kind === 'taxIn'
          ? <select className="select input" value={v} onChange={(e) => setV(e.target.value)}><option value="">(trống)</option>{taxes.filter((t) => t.direction === (col.kind === 'taxOut' ? 'output' : 'input')).map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}</select>
          : <input className="input" list={col.kind === 'account' ? 'acc17-accounts' : undefined} value={v} onChange={(e) => setV(e.target.value)} />}
      </Field>
      <div className="muted full">Áp dụng cho các dòng đang hiện trên lưới (sau khi lọc). Kiểm tra rồi bấm Ghi để lưu.</div>
    </Modal>
  );
}
