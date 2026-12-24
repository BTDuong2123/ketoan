/** Cơ sở dữ liệu mua hàng: quy trình, đơn vị tính, tình huống, mở rộng. */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Loading } from '@/components/ui';
import { P } from '../data';
import '../purchasing.css';
import './db-schema.css';
import { Panel, T, type Scenario, type Schema } from './database-common';

/* ------------------------------------------------------------------ Quy trình từng bước */

const STEPS: { title: string; screen: string; reads: string[]; writes: string[]; auto: string[]; rules: string[] }[] = [
  { title: '1. Khai báo danh mục', screen: 'DM13 / form NCC · DM08 Nhóm NCC · DM10 Mặt hàng (thẻ ĐVT) · DM15 Danh mục ĐVT', reads: ['unit_names'], writes: ['partners', 'partner_groups', 'products', 'product_units', 'unit_names'],
    auto: ['Chọn nhóm sản phẩm (cây ngành → nhãn → nhóm) → tự sinh mã hàng (ngành 2 + nhãn 3 + nhóm 1 + số 3; quà Q + 3 + 1 + 4; đuôi K/M/Q/T/Z…) và tự điền ngành, nhãn; đoạn mã của nhóm chưa khai thì suy từ mã đang có', 'Đối tượng chọn vai trò Nhà cung cấp / Khách hàng (tích một hoặc cả hai — also_kinds); NCC dùng một bộ tên / MST / địa chỉ chính thức như trên hoá đơn', 'Tên ĐVT mới khai ở mặt hàng → CSDL tự thêm vào unit_names (trigger, mọi đường ghi)', 'Gõ "hộp" → lưu thành "Hộp" theo đúng danh mục', 'ĐVT tỉ lệ 1 tự thành ĐVT của mặt hàng (products.unit)'],
    rules: ['Mỗi mặt hàng đúng một ĐVT tỉ lệ 1, không trùng tên (kể cả khác hoa thường), tỉ lệ > 0', 'Tối đa một ĐVT bán chính, một ĐVT mua mặc định', 'Tên ĐVT đang dùng không đổi tên / không xoá (phiếu cũ ghi theo tên)'] },
  { title: '2. Giá mua: riêng của sản phẩm + theo từng NCC', screen: 'Mặt hàng → thẻ "Mua hàng" (giá mua riêng của sản phẩm = dòng NCC trống) · Hồ sơ NCC → thẻ "Mặt hàng & giá mua" (giá từng NCC)', reads: ['product_units', 'purchase_documents'], writes: ['supplier_products'],
    auto: ['"Khai N mã đã mua" lấy mã từ lịch sử đơn / phiếu của NCC', 'Nhập Excel: hướng dẫn cột → xem trước (mã / ĐVT sai báo đỏ) → đưa vào bảng'],
    rules: ['ĐVT phải có ở product_units của mã', 'Một dòng / NCC × mã × ĐVT × ngày hiệu lực (chỉ mục duy nhất); trùng trong một lần lưu báo ngay', 'Đến ngày ≥ Từ ngày; "Đặt theo ĐVT này" chỉ dòng có NCC', 'Đổi giá theo đợt = thêm dòng hiệu lực mới'] },
  { title: '3. Chính sách của NCC', screen: 'Hồ sơ NCC → Hợp đồng & điều khoản · Chiết khấu & KM · Thưởng', reads: ['partners'], writes: ['purchase_policies'],
    auto: ['Báo cáo chi tiết chính sách (MH14) trải mỗi chính sách ra từng dòng ưu đãi (từng mã, bậc, giai đoạn, chi nhánh) để xuất Excel', 'Mẫu nhanh điền sẵn quy tắc, mã tự đặt <mã NCC>-<loại>', 'Câu "Phần mềm sẽ hiểu là…" đọc lại quy tắc bằng chữ', 'Chiết khấu theo mã: một chính sách chứa cả bảng nghìn mã — thêm từ danh mục (bấm dòng là thêm), dán, nhập / xuất Excel có file mẫu'],
    rules: ['rule kiểm khuôn theo loại (zod) — sai khuôn 400', 'Mã chính sách duy nhất', 'Đã áp vào phiếu thì không xoá được, chỉ tắt (tra lại cách tính phiếu cũ)'] },
  { title: '4a. Phân cấp + tồn max (gốc của chia hàng và đặt mua)', screen: 'MH15 Phân cấp · MH16 Tồn max · MH17 Phiếu đăng ký tồn max (2 lần / tháng, POS gửi qua API) · MH18 Công thức', reads: ['branches', 'warehouses', 'inventory_movements', 'stock_sku_settings', 'order_formulas'], writes: ['branches', 'stock_levels', 'stock_sku_settings', 'stock_max_requests', 'order_formulas'],
    auto: ['Tự xếp phân cấp theo mã (xx000 = chi nhánh cha, cùng 2 số đầu = shop)', 'Gợi ý max shop = bán / ngày (đo N ngày, mặc định 7) × số ngày đủ hàng; max kho = tổng max shop + % dự phòng', 'Phiếu đăng ký: điền sẵn mọi mã của shop + gợi ý; lệch nhỏ thì duyệt tự động; duyệt = ghi stock_levels', 'Hàng mới chưa có mã: bảng mặt hàng × shop, gắn mã sau thì ghi max'],
    rules: ['Chỉ 2 cấp: chi nhánh cha không có cha, shop phải có cha là chi nhánh cha', 'Max theo (chi nhánh, kho, mã); kho trống = kho mặc định', 'Mã phải có trong danh mục mới ghi max; min ≤ max'] },
  { title: '4b. Chuyển hàng xuống shop', screen: 'MH19 Chuyển hàng xuống shop', reads: ['stock_levels', 'inventory_movements', 'accounting_events', 'stock_sku_settings', 'transfer_requests'], writes: ['transfer_requests'],
    auto: ['Thiếu = max shop − tồn shop − đi đường đến shop − đề nghị đã chốt chưa làm', 'Làm tròn thùng: tự động (≥ nửa thùng lên thùng) / nguyên thùng / lẻ', 'Kho không đủ → ưu tiên shop thiếu nhiều nhất so với max', 'Chốt → mỗi shop một đề nghị DNC…; kho / POS quét qua API'],
    rules: ['Đi đường = xuất − đã nhận theo cặp phiếu chuyển (đầu đi trừ tồn ngay khi xuất)', 'Không chia quá tồn của kho xuất'] },
  { title: '4c. Phân tích đặt hàng → đơn đặt gửi NCC', screen: 'MH02 Phân tích đặt hàng · Chứng từ → Đơn đặt hàng (mẫu Excel NCC)', reads: ['order_formulas', 'stock_levels', 'inventory_movements', 'purchase_documents', 'supplier_products', 'product_units', 'purchase_policies'], writes: ['purchase_documents'],
    auto: ['SL cần nhập theo công thức của chi nhánh cha (thành phần bật / tắt, dấu, hệ số, số ngày)', 'Nhóm theo nhãn + NCC; gợi ý mua làm tròn thùng (xuống / lên)', 'Lập đơn: mỗi NCC một đơn, dòng mang quy cách, ghi chú NCC, số liệu tồn', 'Xuất Excel đúng mẫu NCC (ô cam / vàng); dòng hàng mới chưa có mã → gắn mã ở phiếu nhập, ghi ngược vào đơn'],
    rules: ['"Chưa nhập kho" = phần còn lại của mọi đơn đặt đang mở, mọi NCC (không đặt trùng)', 'Đơn đặt chưa phát sinh công nợ: không có hạn trả / CKTT / hạch toán — tính khi nhập hàng', 'Phiếu nhập còn dòng chưa có mã thì chặn duyệt'] },
  { title: '5. Nhập kho (từ đơn hoặc độc lập)', screen: 'Chứng từ → Phiếu nhập kho / Lập phiếu nhập từ đơn / Nhập Excel', reads: ['purchase_documents', 'product_units'], writes: ['purchase_documents'],
    auto: ['Chép phần CÒN LẠI của đơn (giao nhiều lần), hàng tặng theo tỷ lệ', 'Giao một phần là bình thường (thông tin), nhận thừa / lệch giá thì cảnh báo — so theo ĐVT nhỏ nhất', 'Đổi mã K/M/Q/T so với đơn → phải duyệt'],
    rules: ['ref_ids nối phiếu với đơn; số hoá đơn + ký hiệu + MST duy nhất (chỉ mục)'] },
  { title: '5b. Hoá đơn NCC → nhận diện mã → đối soát phiếu nhập', screen: 'MH22 Hoá đơn đầu vào của NCC (Nhập Excel · Quét ảnh / PDF qua AI · Thêm tay) · Hồ sơ NCC → thẻ Hoá đơn NCC · Phiếu nhập → khung Kiểm tra', reads: ['supplier_item_aliases', 'supplier_products', 'products', 'product_units', 'purchase_documents', 'purchase_policies'], writes: ['supplier_invoices', 'supplier_invoice_lines', 'supplier_item_aliases', 'purchase_attachments'],
    auto: ['Đọc hoá đơn (Excel gom theo ký hiệu + số; AI trả khuôn chung) → chuẩn hoá: giá gồm thuế quy về chưa thuế, dòng giá 0 = hàng tặng, tự cộng tổng nếu thiếu', 'Nhận diện mã theo thứ tự tin cậy: đã học (supplier_item_aliases, theo mã NCC rồi theo tên) → khai mặt hàng NCC (supplier_products.supplier_sku / supplier_name) → NCC ghi đúng mã mình → chỉ GỢI Ý (giống tên, cùng quy cách 400g / 800g, mặt hàng NCC có bán được cộng điểm)', 'Người dùng chọn mã cho dòng chưa nhận diện → lưu là HỌC (ghi / cộng số lần gặp ở supplier_item_aliases)', 'ĐVT bên mình = ĐVT đã khai trùng tên ĐVT NCC ghi, không có thì ĐVT mua mặc định', 'Phiếu nhập có số hoá đơn trùng hoá đơn đã lưu → đối soát từng mã: SL quy ĐVT nhỏ nhất, giá chưa thuế sau CK, thuế suất, tổng thanh toán (cộng mọi phiếu cùng hoá đơn)', '"Lập phiếu nhập từ hoá đơn" → phiếu nhập điền sẵn dòng, giá, thuế, số / ngày hoá đơn'],
    rules: ['Một hoá đơn còn hiệu lực / NCC × ký hiệu × số (bỏ số 0 đầu) — chỉ mục duy nhất', 'Mã / ĐVT bên mình phải có trong danh mục; dòng chưa nhận diện vẫn lưu được (chọn sau)', 'Hoá đơn chỉ huỷ (bắt buộc lý do), không xoá; huỷ xong số được dùng lại', 'Lệch hoá đơn là cảnh báo (inv_diff), không chặn duyệt phiếu nhập', 'Xoá một cách ghi đã học: nhật ký JSONL ghi đủ nội dung'] },
  { title: '6. Phân tích mỗi lần sửa phiếu', screen: 'Bảng "Trợ lý mua hàng" cạnh form', reads: ['purchase_policies', 'supplier_products', 'product_units', 'debt_items', 'purchase_documents'], writes: [],
    auto: ['Khuyến mại tự áp khi bảng hàng đổi: quà mua X tặng Y tự thêm / chỉnh / bỏ dòng (giftPlan, syncGifts); bảng khuyến mại báo đã áp · cần xem (thiếu / thừa quà) · mua thêm để được', 'Mọi giá gợi ý / so sánh quy về đúng loại giá của phiếu (gồm hoặc chưa VAT) và ĐVT của dòng; lệch quá mức chung ở Cài đặt (mặc định 2%) thì cảnh báo', 'Tự áp CK đơn, CK theo bảng mã, bậc SL, KM, CKTT, hạn trả (ngày làm việc, trừ lễ), lịch nhiều đợt', 'Nhãn theo mặt hàng từng dòng (không chọn tay); hạn mức / thưởng theo nhãn tính theo phần nhãn trong phiếu', 'Khuyến mại tự áp khi bảng hàng đổi: tự thêm / chỉnh / bỏ quà; bảng khuyến mại báo đã áp · cần xem · mua thêm để được', 'Giá lệch giá cố định (quy đổi ĐVT) / lần gần nhất', 'Hạn mức NCC / nhãn / chi nhánh (nợ theo sổ + đơn đang mở)', 'Lô, hạn dùng, cận date; xem trước bút toán'],
    rules: ['Chỉ đọc chứng từ liên quan (cùng NCC / nhãn / phiếu gắn) — không quét cả bảng'] },
  { title: '7. Duyệt = ghi sổ', screen: 'Nút "Duyệt (ghi sổ)" / "Duyệt ngoại lệ"', reads: ['purchase_documents', 'product_units'], writes: ['accounting_events', 'ledger_entries', 'ledger_lines', 'debt_items', 'inventory_movements', 'document_sequences', 'purchase_documents'],
    auto: ['Bút toán Nợ 1561 / 1331, Có 331 (tài khoản theo cấu hình)', 'Công nợ với hạn trả, lịch nhiều đợt', 'Kho: SL × tỉ lệ → ĐVT nhỏ nhất, kèm lô / hạn dùng; quà vào kho quà', 'purchase_documents.links giữ chứng từ kế toán đã sinh; revision tăng mỗi lần duyệt lại'],
    rules: ['Còn cảnh báo chặn (vượt hạn mức, trùng hoá đơn…) thì 409; duyệt ngoại lệ cần quyền + lý do (nhật ký)', 'Sổ cái chỉ thêm; sai thì bỏ duyệt = ghi số âm rồi ghi lại'] },
  { title: '8. Trả tiền NCC', screen: 'Chứng từ → Trả tiền (gợi ý khoản đến hạn)', reads: ['debt_items'], writes: ['accounting_events', 'ledger_lines', 'debt_allocations'],
    auto: ['Đối trừ FIFO theo hạn; trả đúng hạn tự tính CKTT (Nợ 331 / Có 515); ứng trước tự đối trừ khi nhập hàng'], rules: ['Trả quá hạn không được CKTT'] },
  { title: '9. Cuối kỳ', screen: 'MH06 Tính thưởng · MH07 Phân bổ & giá vốn thực tế', reads: ['purchase_documents', 'purchase_policies', 'inventory_movements'], writes: ['purchase_documents', 'accounting_events', 'ledger_lines', 'inventory_movements'],
    auto: ['Thưởng doanh số / chỉ tiêu / giai đoạn → phiếu thưởng, phân bổ theo mã', 'Chi phí mua (vận chuyển…) phân bổ theo giá trị / SL → dòng kho SL 0 chỉ tiền (cost_adjust) để giá vốn bình quân tự nhận'], rules: ['Không tính trùng một kỳ thưởng'] },
];

export function ProcessFlow({ onOpen }: { onOpen: (n: string) => void }) {
  return (
    <>
      {STEPS.map((s) => (
        <Panel key={s.title} title={s.title}>
          <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>Màn: {s.screen}</div>
          <div className="db-step">
            <div><h4>Đọc</h4>{s.reads.length ? s.reads.map((n) => <T key={n} n={n} onOpen={onOpen} />) : <span className="muted">—</span>}</div>
            <div><h4>Ghi</h4>{s.writes.length ? s.writes.map((n) => <T key={n} n={n} onOpen={onOpen} />) : <span className="muted">không ghi (chỉ tính)</span>}</div>
            <div><h4>Phần mềm tự làm</h4><ul>{s.auto.map((x) => <li key={x}>{x}</li>)}</ul></div>
            <div><h4>Luật / kiểm tra</h4><ul>{s.rules.map((x) => <li key={x}>{x}</li>)}</ul></div>
          </div>
        </Panel>
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ ĐVT & tồn kho */

export function UnitsTab({ onOpen }: { onOpen: (n: string) => void }) {
  return (
    <>
      <Panel title="ĐVT là trung gian — tồn kho chỉ có ĐVT nhỏ nhất">
        <div className="db-flow">
          <div><b>unit_names</b><span>Tên: Hộp · Lốc · Lốc_4 · Thùng</span><small>chỉ là tên, không có tỉ lệ</small></div>
          <div><b>product_units</b><span>Sữa TH 110ml: Hộp 1 · Lốc 4 · Thùng 48</span><small>tỉ lệ theo từng mặt hàng, đúng 1 dòng tỉ lệ 1</small></div>
          <div><b>supplier_products</b><span>Cát Tường bán theo Thùng, 258.711đ / Thùng</span><small>đặt theo ĐVT Thùng</small></div>
          <div><b>purchase_documents</b><span>Phiếu nhập: 2 Thùng × 258.711</span><small>giữ ĐVT người dùng chọn</small></div>
          <div><b>inventory_movements</b><span>+96 Hộp, 517.422đ</span><small>2 × 48 = 96 — ĐVT nhỏ nhất</small></div>
        </div>
      </Panel>
      <Panel title="Chỗ nào quy đổi">
        <table className="purchase-mini">
          <thead><tr><th>Việc</th><th>Cách quy</th><th>Ví dụ</th></tr></thead>
          <tbody>
            <tr><td>Ghi kho khi duyệt</td><td>SL × tỉ lệ ĐVT dòng → ĐVT nhỏ nhất; đơn giá ÷ tỉ lệ</td><td>2 Thùng → 96 Hộp</td></tr>
            <tr><td>Tiến độ đơn ↔ phiếu nhập</td><td>Cộng mọi phiếu nhập theo ĐVT nhỏ nhất, hiện lại theo ĐVT của dòng đơn</td><td>Đặt 10 Thùng, nhận 240 Hộp + 2 Thùng → còn 3 Thùng (144 Hộp)</td></tr>
            <tr><td>Giá cố định</td><td>Giá khai theo ĐVT A, phiếu ĐVT B: giá ÷ tỉ lệ A × tỉ lệ B (chỉ khi cả hai ĐVT có ở mặt hàng)</td><td>258.711 / Thùng → 5.389,81 / Hộp</td></tr>
            <tr><td>Đối chiếu giá đơn ↔ hoá đơn</td><td>Đơn giá hoá đơn quy về ĐVT của dòng đơn</td><td>5.200 / Hộp = 249.600 / Thùng</td></tr>
            <tr><td>Phân tích đặt hàng</td><td>Tồn, max, đi đường, đang đặt theo ĐVT nhỏ nhất; số đặt ÷ tỉ lệ ĐVT mua, làm tròn thùng</td><td>Cần 14.976 Hộp → 312 Thùng</td></tr>
            <tr><td>Đổi ĐVT trên dòng phiếu</td><td>Đơn giá quy theo tỉ lệ</td><td>Thùng 258.711 → Hộp 5.390</td></tr>
          </tbody>
        </table>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Hàm dùng chung (máy chủ + giao diện): <code>ratioOf</code>, <code>priceFor</code>, <code>defaultUnitFor</code> (packages/contracts/src/purchasing/purchase-prices.ts), <code>orderProgress</code> / <code>ratioIn</code> (ordering.ts), <code>toBase</code> (apps/api/src/domains/purchasing/posting.ts). Bảng: <T n="unit_names" onOpen={onOpen} /> <T n="product_units" onOpen={onOpen} /> <T n="inventory_movements" onOpen={onOpen} /></div>
      </Panel>
      <Panel title="ĐVT mặc định khi lập phiếu (thứ tự ưu tiên)">
        <ol className="db-list">
          <li>Dòng của đúng NCC tích "Đặt theo ĐVT này" (<code>supplier_products.is_default_unit</code>)</li>
          <li>NCC chỉ khai một ĐVT cho mã → ĐVT đó</li>
          <li>ĐVT "Mua mặc định" của mặt hàng (<code>product_units.is_purchase_default</code>)</li>
          <li>ĐVT bán chính (<code>product_units.is_default</code>) → ĐVT nhỏ nhất</li>
        </ol>
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ 25 tình huống */

const DB_OF: Record<number, string[]> = {
  1: ['purchase_policies', 'purchase_documents', 'ledger_lines', 'debt_items', 'supplier_invoices'], 2: ['purchase_documents', 'inventory_movements', 'ledger_lines'], 3: ['purchase_policies', 'debt_items'], 4: ['purchase_policies', 'debt_allocations', 'ledger_lines'],
  5: ['purchase_documents', 'debt_allocations', 'supplier_invoices'], 6: ['purchase_policies'], 7: ['purchase_policies'], 8: ['purchase_policies', 'purchase_documents', 'inventory_movements'], 9: ['purchase_policies', 'purchase_documents'],
  10: ['purchase_documents'], 11: ['purchase_documents', 'debt_items'], 12: ['purchase_policies', 'debt_items'], 13: ['purchase_policies', 'debt_items', 'purchase_documents'], 14: ['purchase_policies', 'inventory_movements'],
  15: ['purchase_policies', 'purchase_documents'], 16: ['purchase_policies', 'purchase_documents'], 17: ['purchase_policies'], 18: ['purchase_policies', 'debt_items'], 19: ['purchase_policies', 'inventory_movements'],
  20: ['purchase_documents', 'purchase_policies', 'inventory_movements'], 21: ['purchase_documents', 'inventory_movements'], 22: ['purchase_documents', 'inventory_movements'], 23: ['purchase_documents', 'inventory_movements', 'ledger_lines'],
  24: ['inventory_movements', 'products'], 25: ['purchase_documents', 'supplier_products', 'inventory_movements'],
};

export function Scenarios({ onOpen }: { onOpen: (n: string) => void }) {
  const q = useQuery({ queryKey: ['purchasing', 'scenarios'], queryFn: () => api.get<Scenario[]>(`${P}/scenarios`) });
  const list = useMemo(() => q.data ?? [], [q.data]);
  return (
    <Panel title="25 tình huống của tài liệu yêu cầu — giải quyết ở bảng nào">
      {q.isLoading ? <Loading /> : (
        <table className="purchase-mini">
          <thead><tr><th>TH</th><th>Tình huống</th><th>Phần mềm làm gì</th><th>Bảng</th><th>Số tài liệu / số phần mềm</th></tr></thead>
          <tbody>{list.map((s) => (
            <tr key={s.th}><td><b>{s.th}</b></td><td style={{ whiteSpace: 'normal', minWidth: 200 }}>{s.title}</td><td style={{ whiteSpace: 'normal', minWidth: 260 }}>{s.how}</td>
              <td>{(DB_OF[s.th] ?? []).map((n) => <T key={n} n={n} onOpen={onOpen} />)}</td>
              <td style={{ whiteSpace: 'normal' }}>{s.expected ? <>{s.expected} → {s.result} {s.ok === true ? <span className="purchase-ok">✓ khớp</span> : s.ok === false ? <span className="purchase-bad">✗</span> : null}</> : <span className="muted">báo cáo có sẵn</span>}</td></tr>
          ))}</tbody>
        </table>
      )}
      <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Phép thử tự động <code>apps/api/test/purchasing-25-scenarios.test.ts</code> chạy từng tình huống trên sổ thật (ghi phiếu, duyệt, kiểm bút toán / công nợ / kho).</div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ Mở rộng & tối ưu */

export function Extensions({ schema }: { schema?: Schema }) {
  return (
    <>
      <Panel title="Thêm tính năng — làm ở đâu">
        <table className="purchase-mini">
          <thead><tr><th>Muốn thêm</th><th>Làm</th><th>Không cần</th></tr></thead>
          <tbody>
            <tr><td>Loại chính sách mới</td><td>Khuôn zod (store.ts) + câu tóm tắt + ô nhập (policyRules.tsx) + nhánh tính (engine.ts)</td><td>bảng mới</td></tr>
            <tr><td>Loại chứng từ mới</td><td>Thêm vào CHECK <code>kind</code> + cách hạch toán (posting.ts)</td><td>bảng mới</td></tr>
            <tr><td>Trường mới trên phiếu</td><td>Thêm khoá vào <code>data</code> (DATA_KEYS) — cần lọc / tổng hợp mới thành cột + chỉ mục</td><td>migration (nếu chỉ hiển thị)</td></tr>
            <tr><td>Tên ĐVT mới</td><td>Khai ở mặt hàng — CSDL tự thêm vào danh mục</td><td>vào DM15</td></tr>
            <tr><td>Nguồn đọc hoá đơn mới (AI khác, cổng hoá đơn điện tử)</td><td>Dịch vụ ngoài trả khuôn <code>ParsedInvoice</code> (tab ⑦) — đặt <code>INVOICE_AI_URL</code>, hoặc gọi thẳng <code>/purchase/invoices/prepare</code> + <code>/import</code></td><td>sửa lõi, bảng mới</td></tr>
            <tr><td>Phân hệ khác (bán hàng…)</td><td>Dùng lại bộ máy chính sách + cùng cách ghi sổ lõi</td><td>sổ riêng</td></tr>
            <tr><td>Bảng mới thật sự</td><td>File <code>db/migrations/00NN_*.sql</code> (COMMENT cho mọi cột) + db/types.ts + schema-catalog.ts — trang này tự hiện</td><td>sửa trang này</td></tr>
          </tbody>
        </table>
      </Panel>
      <Panel title="Tối ưu đang có">
        <ul className="db-list">
          <li>Phân tích / lưu / duyệt một phiếu chỉ đọc chứng từ liên quan (cùng NCC, cùng nhãn, phiếu gắn, phiếu phụ thuộc) — đo ~35 ms với 20 nghìn phiếu.</li>
          <li>Lịch sử giá một mã, phiếu gắn: chỉ mục GIN trên <code>data-&gt;'lines'</code> và <code>ref_ids</code>.</li>
          <li>Danh sách chứng từ lọc trong SQL; chính sách nhân theo mã (min–max) không tải khi phân tích phiếu.</li>
          <li>Hoá đơn NCC: chặn trùng NCC × ký hiệu × số bằng chỉ mục duy nhất (bỏ số 0 đầu); nhận diện mã tra bảng đã học trước, chỉ so tên khi chưa học.</li>
          <li>Chặn trùng ở tầng CSDL: số hoá đơn (duy nhất), dòng giá mua (duy nhất), tên ĐVT (duy nhất không phân biệt hoa thường).</li>
          <li>Nhật ký và tệp đính kèm nằm ngoài CSDL — sao lưu nhanh, CSDL nhẹ.</li>
        </ul>
      </Panel>
      <Panel title="Khi dữ liệu lớn (việc tiếp theo)">
        <ul className="db-list">
          <li>Danh sách chứng từ trên giao diện đang tải hết phiếu của đơn vị → tải theo kỳ + phân trang khi vượt khoảng 20–30 nghìn phiếu.</li>
          <li>Báo cáo theo dòng hàng: bảng tổng hợp theo tháng nếu <code>jsonb_array_elements</code> chậm.</li>
        </ul>
        {schema && <div className="muted" style={{ fontSize: 12 }}>Hiện tại: {schema.tables.filter((t) => t.layer === 'module').map((t) => `${t.name} ${t.rows.toLocaleString('vi-VN')} dòng`).join(' · ')}</div>}
      </Panel>
    </>
  );
}
