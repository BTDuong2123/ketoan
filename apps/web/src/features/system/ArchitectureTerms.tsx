/** Kiến trúc: thẻ Thuật ngữ và thẻ Tài liệu. */
import { useMemo } from 'react';
import { marked } from 'marked';
import { Empty } from '@/components/ui';
import { businessDocs } from '@/help/business-docs';
import { T } from './architecture-common';

// -----------------------------------------------------------------------------
// Thuật ngữ ↔ bảng

const TERMS: { term: string; plain: string; dev: string; tables: string[]; code: string }[] = [
  { term: 'Tài khoản', plain: 'Một "cái hộp" có mã số: 111 tiền mặt, 131 khách nợ, 156 hàng hoá, 511 doanh thu', dev: 'Một biến / ví có mã', tables: ['accounts'], code: 'modules/accounts' },
  { term: 'Nợ / Có', plain: 'Cột trái / cột phải khi ghi. Không có nghĩa là "nợ tiền"', dev: 'Quy ước dấu: hộp loại 1, 2, 6, 8 tăng bên Nợ; loại 3, 4, 5, 7 tăng bên Có', tables: ['ledger_lines'], code: 'cột debit, credit' },
  { term: 'Chứng từ', plain: 'Bằng chứng của nghiệp vụ: hoá đơn, phiếu thu, phiếu nhập…', dev: 'Input / request gửi vào', tables: ['accounting_events', 'accounting_event_versions'], code: 'modules/documents' },
  { term: 'Định khoản', plain: 'Quyết định ghi vào hộp nào, bên nào, bao nhiêu', dev: 'Hàm ánh xạ chứng từ → [(tài khoản, bên, số tiền)]', tables: ['posting_reasons', 'product_posting_groups', 'posting_defaults', 'tax_codes', 'payment_methods'], code: 'modules/posting' },
  { term: 'Bút toán', plain: 'Kết quả ghi: phiếu cha (ledger_entries) + ít nhất 2 dòng con (ledger_lines), tổng Nợ = tổng Có', dev: 'Một transaction / commit', tables: ['ledger_entries', 'ledger_lines'], code: 'modules/ledger' },
  { term: 'Hạch toán (ghi sổ)', plain: 'Hành động ghi bút toán vào sổ', dev: 'INSERT vào log (ledgerService.post)', tables: ['ledger_entries', 'ledger_lines'], code: 'ledger.service.ts' },
  { term: 'Tài khoản đối ứng', plain: 'Tài khoản ở phía bên kia của cùng một cặp Nợ / Có', dev: 'Hai dòng cùng pair_no', tables: ['ledger_lines'], code: 'cột pair_no' },
  { term: 'Sổ nhật ký chung', plain: 'Mọi bút toán xếp theo thời gian', dev: 'Log sắp theo posting_date', tables: ['ledger_lines'], code: 'reports/journals.ts' },
  { term: 'Sổ cái (một tài khoản)', plain: 'Mọi dòng của một hộp', dev: 'Log lọc theo account_code', tables: ['ledger_lines'], code: 'modules/reports' },
  { term: 'Phát sinh, số dư', plain: 'Trong kỳ tăng / giảm bao nhiêu; trong hộp đang có bao nhiêu', dev: 'SUM theo khoảng thời gian / SUM tới một ngày', tables: ['ledger_balances_daily'], code: 'report.repository.ts' },
  { term: 'Ghi số âm', plain: 'Sửa sai: ghi lại bút toán cũ với số âm, rồi ghi bút toán đúng', dev: 'git revert', tables: ['ledger_entries', 'ledger_links'], code: 'ledger.service.ts → reverse' },
  { term: 'Liên kết bút toán', plain: 'Bút toán đảo, bút toán trả hàng… trỏ về bút toán gốc để truy vết', dev: 'Bảng cạnh (edge table) chỉ thêm: entry_id → target_entry_id, kèm loại liên kết', tables: ['ledger_links'], code: 'ledger.repository.ts → addLink, linksOf' },
  { term: 'Kỳ kế toán, khoá sổ', plain: 'Một tháng; chốt xong thì không ai sửa', dev: 'Gắn tag release rồi khoá nhánh', tables: ['fiscal_periods', 'period_locks'], code: 'modules/periods' },
  { term: 'Kết chuyển', plain: 'Cuối kỳ đổ doanh thu, chi phí về 911 để ra lãi lỗ, lãi lỗ về 421', dev: 'Reset bộ đếm của kỳ, dồn tổng về một chỗ', tables: ['closing_rules'], code: 'modules/closing' },
  { term: 'Đối trừ công nợ', plain: 'Phiếu thu trừ vào phiếu bán nào; đổi trả: phiếu hoàn trừ vào đơn mua mới (cùng cửa hàng)', dev: 'Bảng ghép cặp khoản Nợ ↔ khoản Có, dựng lại được', tables: ['debt_items', 'debt_allocations'], code: 'modules/debts' },
  { term: 'Đối tượng công nợ', plain: 'Khách hàng, nhà cung cấp… mà mình theo dõi nợ từng người', dev: 'Khoá phụ partner_id trên dòng sổ', tables: ['partners'], code: 'modules/partners' },
  { term: 'Chờ định khoản / chờ định khoản lại', plain: 'Phiếu đã nhận nhưng chưa vào sổ / phiếu đã sửa, sổ còn giữ bản cũ', dev: 'Cờ trên dòng sự kiện: posted_version IS NULL / version > posted_version', tables: ['accounting_events'], code: 'modules/documents' },
  { term: 'Nhật ký định khoản', plain: 'Lịch sử nhận, định khoản, định khoản lại từng chứng từ', dev: 'Bảng chỉ ghi thêm, trigger chặn sửa / xoá', tables: ['posting_log'], code: 'logPosting()' },
  { term: 'Sổ hoá đơn, bảng kê thuế', plain: 'Danh sách hoá đơn tách theo thuế suất để kê khai', dev: 'Bảng phụ dựng từ chứng từ, không phải sổ kế toán', tables: ['tax_invoices', 'tax_invoice_lines'], code: 'modules/tax-invoices' },
  { term: 'Bổ sung thông tin thuế, kỳ kê khai', plain: 'Gắn hoá đơn về muộn, sửa ký hiệu / MST, chọn kỳ kê khai, đánh dấu không được khấu trừ', dev: 'Bản vá (patch) lưu riêng, áp lại mỗi lần chứng từ được ghi sổ lại; cột sinh period_date = kỳ xếp hoá đơn', tables: ['tax_info_patches', 'tax_invoices'], code: 'modules/tax-info' },
  { term: 'Khai bổ sung (01/KHBS)', plain: 'Tờ khai đã nộp mà số liệu đổi: lập lần bổ sung, kèm tiền chậm nộp 0,03%/ngày', dev: 'Phiên bản mới của tờ khai (revision), bản cũ giữ nguyên', tables: ['vat_returns'], code: 'statements/vat-return.service.ts → supplement' },
  { term: 'Giá vốn bình quân tháng', plain: 'Giá mua bình quân của hàng trong tháng, dùng để tính giá vốn hàng bán và giá trị tồn kho', dev: 'SUM(giá trị) / SUM(số lượng) theo mặt hàng, nhóm theo đơn vị hạch toán', tables: ['inventory_movements', 'inventory_costs'], code: 'modules/inventory' },
  { term: 'Hàng đang chuyển', plain: 'Hàng kho đã xuất mà cửa hàng nhận chưa xác nhận (tài khoản 1579)', dev: 'Trạng thái trung gian giữa hai bước của một giao dịch', tables: ['inventory_movements'], code: 'posting/rules/stock.rule.ts' },
  { term: 'Chiều phân tích', plain: 'Khoản mục chi phí, bộ phận, hợp đồng, nhân viên, vụ việc, dự án, nguồn vốn', dev: 'Tag JSON gắn vào dòng sổ (dims.costItem, department, contract, employee, case, project, capitalSource); danh sách chiều ở ANALYSIS_DIMS (packages/contracts)', tables: ['dimensions', 'ledger_lines'], code: 'cột dims' },
];

export function TermsTab({ onTable }: { onTable: (n: string) => void }) {
  return (
    <div className="card-body">
      <p className="arch-lead">
        Ba chữ dễ lẫn nhất: <b>định khoản</b> là <i>quyết định</i> ghi vào đâu (như viết hàm); <b>bút toán</b> là <i>kết quả</i> được ghi ra (như một commit);
        <b> hạch toán</b> là <i>hành động</i> ghi (như lệnh INSERT).
      </p>
      <table className="grid">
        <thead><tr><th>Thuật ngữ kế toán</th><th>Nghĩa đơn giản</th><th>Giống trong lập trình</th><th>Bảng</th><th>Code</th></tr></thead>
        <tbody>
          {TERMS.map((x) => (
            <tr key={x.term}>
              <td><b>{x.term}</b></td>
              <td>{x.plain}</td>
              <td>{x.dev}</td>
              <td>{x.tables.map((n, i) => <span key={n}>{i > 0 && ', '}<T name={n} onTable={onTable} /></span>)}</td>
              <td className="mono arch-muted">{x.code}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Tài liệu

export function DocsTab({ current, onDoc }: { current: string; onDoc: (k: string) => void }) {
  const doc = businessDocs.find((d) => d.key === current) ?? businessDocs[0];
  const html = useMemo(() => (doc ? (marked.parse(doc.content, { async: false }) as string) : ''), [doc]);
  if (!doc) return <Empty text="Chưa có tài liệu trong docs/business" />;
  return (
    <div className="arch-schema">
      <div className="arch-side">
        {businessDocs.map((d) => (
          <button key={d.key} className={`arch-item ${d.key === doc.key ? 'active' : ''}`} onClick={() => onDoc(d.key)}>{d.title}</button>
        ))}
      </div>
      <div className="arch-detail doc" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
