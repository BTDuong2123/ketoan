/** Đầu phiếu bán / trả. */
import { date } from '@/lib/format';
import { Field, FormGrid, GroupBox } from '@/components/FormBlocks';
import { type FormDocType, type Reason, type Named, REASON_LABEL } from './sale-form-common';

/** Đầu phiếu bán / trả: thông tin chung và tuỳ chọn. */
export function SaleHeader({ docType, reasonCode, reason, p, branch, isTrade, docNo, methodsText, docDate, inv, isReturn, payments }: {
  docType: FormDocType;
  reasonCode: any;
  reason: Reason | undefined;
  p: any;
  branch: Named | null;
  isTrade: boolean;
  docNo: string;
  methodsText: string;
  docDate: string;
  inv: any;
  isReturn: boolean;
  payments: { methodCode: string; amount: number; reference?: string; }[];
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) minmax(0, 2.4fr)', gap: 8, paddingTop: 4 }}>
      <div style={{ display: 'grid', gap: 4, alignContent: 'start', paddingTop: 8 }}>
        <Field label={REASON_LABEL[docType]}>{reasonCode ? `${reasonCode}${reason ? ` — ${reason.name}` : ''}` : ''}</Field>
        {docType === 'transfer' ? (
          <>
            <Field label="Kho xuất">{p.leg === 'in' ? (p.fromBranchCode ?? '') : branch ? `${branch.code} — ${branch.name}` : ''}</Field>
            <Field label="Kho nhập">{p.leg === 'in' ? (branch ? `${branch.code} — ${branch.name}` : '') : (p.toBranchCode ?? '')}</Field>
          </>
        ) : <Field label="Kho (F6)">{branch ? `${branch.code} — ${branch.name}` : ''}</Field>}
      </div>
      <GroupBox title="Tùy chọn">
        <FormGrid cols={2}>
          {isTrade ? (
            <>
              <Field label={docType === 'purchase' ? 'Số phiếu nhập' : 'Số phiếu xuất'}><span className="mono">{docNo}</span></Field>
              <Field label="Hình thức TT">{methodsText}</Field>
              <Field label={docType === 'purchase' ? 'Ngày nhập' : 'Ngày xuất'}>{date(docDate)}</Field>
              <Field label="Hạn TT">{p.dueDate ? date(p.dueDate) : ''}</Field>
              <Field label="Số hoá đơn"><span className="mono">{inv?.no ?? ''}</span></Field>
              <Field label="Ký hiệu">{inv?.serial ?? ''}</Field>
              <Field label="Loại tiền">VND</Field>
              <Field label="Ngày hoá đơn">{inv?.date ? date(inv.date) : ''}</Field>
            </>
          ) : docType === 'transfer' ? (
            <>
              <Field label="Số phiếu"><span className="mono">{docNo}</span></Field>
              <Field label="Trạng thái">{p.status === 'shipped' ? 'Đang chuyển' : 'Đã nhận'}</Field>
              <Field label="Ngày">{date(docDate)}</Field>
              <Field label="Loại phiếu">{p.leg === 'out' ? 'Xuất nội bộ' : p.leg === 'in' ? 'Nhận nội bộ' : 'Xuất và nhận'}</Field>
              <Field label="Loại tiền">VND</Field>
            </>
          ) : docType === 'stock_adjustment' ? (
            <>
              <Field label="Số phiếu"><span className="mono">{docNo}</span></Field>
              <Field label="Kiểu điều chỉnh">{p.direction === 'increase' ? 'Tăng' : p.direction === 'decrease' ? 'Giảm' : 'Tăng / giảm theo từng dòng'}</Field>
              <Field label="Ngày">{date(docDate)}</Field>
              <Field label="Loại tiền">VND</Field>
            </>
          ) : isReturn ? (
            <>
              <Field label="Số phiếu"><span className="mono">{docNo}</span></Field>
              <Field label="Hình thức TT">{methodsText}</Field>
              <Field label="Ngày trả">{date(docDate)}</Field>
              <Field label="Hạn TT">{p.dueDate ? date(p.dueDate) : ''}</Field>
              <Field label="Số phiếu xuất"><span className="mono">{p.originalDocNo ?? ''}</span></Field>
              <Field label="Ca làm việc">{p.extra?.shift ?? ''}</Field>
              <Field label="Loại tiền">VND</Field>
              <Field label="Tại ngân hàng">{payments.find((x) => x.reference)?.reference ?? ''}</Field>
            </>
          ) : (
            <>
              <Field label="Số phiếu xuất"><span className="mono">{docNo}</span></Field>
              <Field label="Hình thức TT">{methodsText}</Field>
              <Field label="Ngày xuất">{date(docDate)}</Field>
              <Field label="Hình thức GH">{p.extra?.delivery ?? ''}</Field>
              <Field label="Ca làm việc">{p.extra?.shift ?? ''}</Field>
              <Field label="Hạn TT">{p.dueDate ? date(p.dueDate) : ''}</Field>
              <Field label="Loại tiền">VND</Field>
              <Field label="Số hợp đồng">{p.contractNo ?? p.extra?.contractNo ?? ''}</Field>
            </>
          )}
        </FormGrid>
      </GroupBox>
    </div>
  );
}
