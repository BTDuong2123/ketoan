/** Cơ sở dữ liệu mua hàng: tóm tắt, ví dụ, tổng quan, sơ đồ bảng. */
import { Kpi, Button } from '@/components/ui';
import '../purchasing.css';
import './db-schema.css';
import { type Schema, type Tab, T, Panel, LAYER_CLS } from './database-common';

/* ------------------------------------------------------------------ ① Tóm tắt 1 phút (mở đầu thuyết trình) */

const IDEAS: { n: string; title: string; text: string; tables: string[]; cls: string }[] = [
  { n: '1', title: 'Khai báo một nơi', text: 'NCC, mặt hàng, ĐVT, giá mua — mỗi thứ khai đúng một chỗ, chỗ khác chỉ chọn. Không khai trùng, không lệch số.', tables: ['partners', 'products', 'product_units', 'unit_names', 'supplier_products'], cls: 'block-blue' },
  { n: '2', title: 'Mọi phiếu mua — một bảng', text: '10 loại phiếu (đơn đặt, nhập, trả, quà, chi phí, thưởng, ứng trước, trả tiền…) chung một bảng: cột để lọc, JSON cho dòng hàng.', tables: ['purchase_documents'], cls: 'block-green' },
  { n: '3', title: 'Chính sách là dữ liệu', text: '15 loại điều kiện mua (CK đơn, CK theo bảng nhiều mã, KM, thưởng, hạn mức, hạn trả…) chung một bảng. Một chính sách chứa được cả nghìn mã (nhập Excel). Thêm loại mới không cần thêm bảng.', tables: ['purchase_policies'], cls: 'block-purple' },
  { n: '5', title: 'Hoá đơn NCC giữ nguyên cách NCC ghi', text: 'Hoá đơn NCC lưu riêng, dòng đúng như NCC ghi (mã / tên / ĐVT của họ). Phần mềm nhận diện mã bên mình và HỌC mỗi lần người dùng chọn mã. Phiếu nhập cùng số hoá đơn được đối soát từng dòng.', tables: ['supplier_invoices', 'supplier_invoice_lines', 'supplier_item_aliases'], cls: 'block-blue' },
  { n: '4', title: 'Duyệt = ghi sổ lõi', text: 'Không có sổ riêng cho mua hàng. Duyệt phiếu là ghi bút toán, công nợ, kho của sổ kế toán chung — báo cáo tự có số.', tables: ['accounting_events', 'ledger_lines', 'debt_items', 'inventory_movements'], cls: 'block-orange' },
];

const TERMS: [string, string, string][] = [
  ['Nhà cung cấp, nhóm NCC', 'partners, partner_groups', 'MH01 Nhà cung cấp · DM08 Nhóm NCC'],
  ['Mặt hàng + cây Ngành → Nhãn → Nhóm (nhãn khai MỘT chỗ ở đây)', 'products (industry_code, brand_code, group_code), item_classes', 'DM10 Danh mục mặt hàng · DM11 Nhãn / ngành / nhóm'],
  ['Mã hàng: ngành 2 + nhãn 3 + nhóm 1 + số 3 (quà: Q + 3 + 1 + 4), đuôi K / M / Q / T / Z', 'products.sku · item_classes.sku_code (đoạn mã của nhóm)', 'DM10 → chọn nhóm hàng là tự sinh mã, tự điền ngành / nhãn'],
  ['Nhãn của từng dòng phiếu · nhãn chính của phiếu (tự suy, không nhập)', 'purchase_documents.data.lines[].brandCode · brand_code', 'Máy chủ ghi theo danh mục mặt hàng khi lưu phiếu'],
  ['Tên ĐVT (Hộp, Lốc_4, Thùng…)', 'unit_names', 'DM15 Danh mục đơn vị tính'],
  ['ĐVT của mặt hàng + tỉ lệ quy đổi', 'product_units', 'DM10 → thẻ Đơn vị tính'],
  ['Giá mua riêng của sản phẩm', 'supplier_products (NCC trống)', 'DM10 → thẻ Mua hàng'],
  ['Giá mua theo từng NCC, mã bên NCC', 'supplier_products', 'Hồ sơ NCC → Mặt hàng & giá mua'],
  ['Chính sách: CK, KM, thưởng, hạn mức, hạn trả', 'purchase_policies', 'MH04 Chính sách · Hồ sơ NCC'],
  ['Phân cấp chi nhánh cha (kho tổng) → shop, 2 cấp', 'branches.level, branches.parent_id · warehouses', 'MH15 Phân cấp chi nhánh – shop'],
  ['Tồn max / min theo chi nhánh – kho – mã', 'stock_levels', 'MH16 Tồn max · DM10 → thẻ Mua hàng'],
  ['Số ngày đo bán, số ngày đủ hàng, cách chuyển (riêng mã)', 'stock_sku_settings', 'MH16 → nút ⚙ / cột Chuyển xuống shop'],
  ['Phiếu đăng ký tồn max (mã có sẵn / hàng mới × shop)', 'stock_max_requests', 'MH17 Phiếu đăng ký tồn max · API cho POS'],
  ['Công thức đặt hàng của chi nhánh cha', 'order_formulas', 'MH18 Công thức đặt hàng'],
  ['Đề nghị chuyển hàng kho → shop', 'transfer_requests', 'MH19 Chuyển hàng xuống shop · API cho kho / POS'],
  ['Nhập dữ liệu khởi đầu từ Excel: giá mua NCC, cân tồn (phiếu điều chỉnh kho +/−), tồn max', 'supplier_products · accounting_events + inventory_movements (stock_adjustment) · stock_levels', 'MH20 Nhập dữ liệu khởi đầu'],
  ['Mã + tên hàng bên NCC, ghi chú mặt hàng NCC', 'supplier_products.supplier_sku, supplier_name, note', 'Hồ sơ NCC → Mặt hàng & giá mua'],
  ['Chiết khấu riêng từng mã (bảng nghìn mã, nhập Excel)', 'purchase_policies (kind item_discount)', 'Hồ sơ NCC → Chiết khấu & khuyến mại'],
  ['Đơn đặt, phiếu nhập, trả hàng, trả tiền…', 'purchase_documents', 'MH11 Tổng hợp mua hàng (chứng từ mua hàng)'],
  ['Hoá đơn đầu vào của NCC (đầu hoá đơn: mẫu số, ký hiệu, số, ngày, MST, tổng tiền)', 'supplier_invoices', 'MH22 Hoá đơn NCC · Hồ sơ NCC → thẻ Hoá đơn NCC'],
  ['Dòng hoá đơn theo cách NCC ghi + mã / ĐVT bên mình đã nhận diện', 'supplier_invoice_lines', 'MH22 → mở hoá đơn → thẻ Hàng hoá'],
  ['Nhận diện mã hàng NCC (dữ liệu học: NCC ghi gì → mã nào bên mình)', 'supplier_item_aliases', 'MH22 → Bảng nhận diện mã'],
  ['Hợp đồng, CO, CQ, báo giá, ảnh / PDF / XML hoá đơn (tệp)', 'purchase_attachments', 'Hồ sơ NCC / phiếu / hoá đơn NCC → Tệp đính kèm'],
  ['Bút toán Nợ / Có', 'accounting_events, ledger_lines', 'Sổ cái, báo cáo kế toán'],
  ['Công nợ phải trả NCC, hạn trả', 'debt_items, debt_allocations', 'MH05 Hạn mức & công nợ'],
  ['Kho (theo ĐVT nhỏ nhất), lô, hạn dùng', 'inventory_movements', 'Nhập xuất tồn, MH08 Lô & hạn'],
  ['Giá vốn bình quân tháng', 'inventory_costs', 'Tính giá vốn · thẻ Mua hàng của mặt hàng'],
  ['Nhật ký ai làm gì, đổi gì', 'tệp JSONL (ngoài CSDL)', 'MH10 Nhật ký mua hàng'],
];

export function SchemaSummary({ schema, onOpen, go }: { schema?: Schema; onOpen: (n: string) => void; go: (t: Tab) => void }) {
  const rows = (n: string) => schema?.tables.find((t) => t.name === n)?.rows;
  return (
    <>
      <div className="db-ideas">
        {IDEAS.map((x) => (
          <section key={x.n} className={`block ${x.cls}`}>
            <header><div><b>{x.n}. {x.title}</b></div></header>
            <div className="block-body"><p style={{ margin: '0 0 8px' }}>{x.text}</p>{x.tables.map((t) => <T key={t} n={t} onOpen={onOpen} />)}</div>
          </section>
        ))}
      </div>
      <section className="block block-blue" style={{ marginTop: 12 }}>
        <header><div><b>Một câu: ĐVT là trung gian, tồn kho là ĐVT nhỏ nhất</b><span>Đơn / phiếu ghi đúng ĐVT NCC bán (Lốc, Thùng); ghi kho, so tiến độ, so giá đều quy về ĐVT tỉ lệ 1.</span></div>
          <Button size="sm" onClick={() => go('units')}>Xem ⑤ ĐVT & tồn kho →</Button></header>
        <div className="block-body"><div className="db-flow">
          <div><b>Phiếu nhập</b><span>2 Thùng × 258.711</span><small>giữ ĐVT NCC bán</small></div>
          <div><b>product_units</b><span>Thùng = 48 Hộp</span><small>tỉ lệ khai ở mặt hàng</small></div>
          <div><b>inventory_movements</b><span>+96 Hộp</span><small>tồn kho chỉ một đơn vị</small></div>
        </div></div>
      </section>
      <section className="block block-green" style={{ marginTop: 12 }}>
        <header><div><b>Thuật ngữ ↔ bảng ↔ màn hình</b><span>Nói với người dùng bằng cột trái, với dev bằng cột giữa.</span></div></header>
        <div className="block-body">
          <table className="purchase-mini">
            <thead><tr><th>Nghiệp vụ</th><th>Bảng</th><th>Màn hình</th><th className="num">Số dòng (đơn vị này)</th></tr></thead>
            <tbody>{TERMS.map(([a, b, c]) => { const first = b.split(/[ ,(]/)[0]!; return <tr key={a}><td><b>{a}</b></td><td>{b.split(', ').map((x) => { const n = x.split(' ')[0]!; return schema?.tables.some((t) => t.name === n) ? <T key={x} n={n} onOpen={onOpen} /> : <span key={x} className="mono">{x} </span>; })}{b.includes('(') && <span className="muted"> {b.slice(b.indexOf('('))}</span>}</td><td>{c}</td><td className="num">{rows(first)?.toLocaleString('vi-VN') ?? ''}</td></tr>; })}</tbody>
          </table>
        </div>
      </section>
      <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Thứ tự thuyết trình gợi ý: ① Tóm tắt → ② Sơ đồ → ③ Ví dụ một phiếu → ⑧ 25 tình huống. Dev mới đọc thêm ④ ⑤ ⑥ ⑨.</div>
    </>
  );
}

/* ------------------------------------------------------------------ ③ Ví dụ một phiếu */

const STORY: { step: string; who: string; rows: { table: string; text: string }[] }[] = [
  { step: '1. Khai báo (một lần)', who: 'Kế toán / mua hàng', rows: [
    { table: 'product_units', text: 'Sữa tươi TH 110ml (130181002): Hộp ×1 · Lốc ×4 · Thùng ×48 — Thùng là ĐVT mua mặc định' },
    { table: 'supplier_products', text: 'Cát Tường (NC100227) bán 130181002 theo Thùng, 258.711đ chưa thuế, mã bên NCC TH-ST110-D' },
    { table: 'purchase_policies', text: 'NC100227-HANMUC: hạn mức 600 triệu · NC100227-HANTT: 10 ngày làm việc từ ngày nhận đủ hàng & hồ sơ · NC100227-CKMA: bảng chiết khấu theo mã (tháng 11)' },
    { table: 'products', text: 'Nhãn khai ở mặt hàng: 130181002 thuộc nhãn TH (cây Ngành → Nhãn → Nhóm). Phiếu mua tự lấy nhãn theo từng dòng; NCC không khai nhãn riêng' },
    { table: 'purchase_policies', text: 'NC100227-KM: mua 10 tặng 1 (nhãn TH) → lập phiếu là phần mềm tự thêm dòng quà, đổi số lượng là quà tự chạy theo' },
  ] },
  { step: '2. Lập đơn đặt 10 Thùng', who: 'Phân tích đặt hàng MH02 (theo tồn max + công thức) hoặc gõ tay', rows: [
    { table: 'purchase_documents', text: 'kind = order, doc_no DH…, partner_code NC100227 · data.lines: [{ sku 130181002, unit "Thùng", qty 10, price 258.711 }]' },
  ] },
  { step: '3. Nhận hàng lần 1: 5 Thùng', who: 'Mở đơn → "Lập phiếu nhập từ đơn" (chép phần còn lại)', rows: [
    { table: 'purchase_documents', text: 'kind = receipt, ref_ids = [id đơn] · data.lines: 5 Thùng, lô, hạn dùng · data.checks: "Giao một phần — còn 5 Thùng (240 Hộp)"' },
  ] },
  { step: '4. Duyệt phiếu nhập (ghi sổ)', who: 'Nút "Duyệt (ghi sổ)"', rows: [
    { table: 'accounting_events', text: '1 chứng từ kế toán (bản duyệt) — purchase_documents.links giữ đường nối' },
    { table: 'ledger_lines', text: 'Nợ 1561 1.293.555 · Nợ 1331 103.484 · Có 331 1.397.039 (cân Nợ = Có, trigger kiểm)' },
    { table: 'debt_items', text: 'Nợ NCC NC100227: 1.397.039, hạn trả = 10 ngày làm việc (trừ T7, CN, lễ)' },
    { table: 'inventory_movements', text: '+240 Hộp (5 Thùng × 48), 1.293.555đ, lô + hạn dùng — ĐVT nhỏ nhất' },
  ] },
  { step: '5. Trả tiền NCC', who: 'Chứng từ → Trả tiền (gợi ý khoản đến hạn)', rows: [
    { table: 'purchase_documents', text: 'kind = payment, số tiền 1.397.039' },
    { table: 'ledger_lines', text: 'Nợ 331 / Có 1121 (trả đúng hạn có CKTT thì thêm Có 515)' },
    { table: 'debt_allocations', text: 'Đối trừ khoản nợ của phiếu nhập — hết nợ' },
  ] },
  { step: '6. Cuối tháng', who: 'Tính giá vốn', rows: [
    { table: 'inventory_costs', text: 'Giá vốn bình quân tháng của 130181002 (theo Hộp) — so với giá mua riêng của sản phẩm ở thẻ Mua hàng' },
  ] },
];

export function Examples({ onOpen }: { onOpen: (n: string) => void }) {
  return (
    <section className="block block-green" style={{ marginTop: 10 }}>
      <header><div><b>Ví dụ: Cát Tường giao Sữa tươi TH 110ml</b><span>Mỗi bước phần mềm ghi dòng nào vào bảng nào (số liệu minh hoạ đúng cách tính của phần mềm).</span></div></header>
      <div className="block-body">
        <table className="purchase-mini db-story">
          <thead><tr><th>Bước</th><th>Ai / ở đâu</th><th>Bảng</th><th>Ghi gì</th></tr></thead>
          <tbody>
            {STORY.flatMap((s) => s.rows.map((r, i) => (
              <tr key={s.step + r.table + i} className={i === 0 ? 'db-story-first' : ''}>
                {i === 0 && <td rowSpan={s.rows.length}><b>{s.step}</b></td>}
                {i === 0 && <td rowSpan={s.rows.length} className="muted">{s.who}</td>}
                <td><T n={r.table} onOpen={onOpen} /></td>
                <td style={{ whiteSpace: 'normal' }}>{r.text}</td>
              </tr>
            )))}
          </tbody>
        </table>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Bỏ duyệt: không xoá dòng sổ nào — phần mềm ghi bút toán số âm để đảo, phiếu về nháp, lịch sử còn nguyên. Mọi thao tác ghi thêm một dòng vào nhật ký JSONL (ai, lúc nào, đổi gì).</div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ Tổng quan & sơ đồ */

export function SchemaOverview({ schema, onOpen }: { schema?: Schema; onOpen: (n: string) => void }) {
  const rows = (n: string) => schema?.tables.find((t) => t.name === n)?.rows;
  return (
    <>
      <div className="db-kpis">
        <Kpi label="Bảng riêng của phân hệ" value={schema?.layers.find((l) => l.layer === 'module')?.tables.length ?? '…'} hint="chứng từ · chính sách · giá mua · hoá đơn NCC + nhận diện mã · tệp · tồn max, công thức, chuyển hàng" />
        <Kpi label="Danh mục dùng chung" value="8" hint="NCC, nhóm NCC, mặt hàng, ĐVT, danh mục ĐVT, chi nhánh, kho, thuế" />
        <Kpi label="Sổ lõi được ghi khi duyệt" value="8" hint="không có sổ riêng cho mua hàng — báo cáo kế toán tự có số" />
        <Kpi label="Chứng từ mua hàng (đơn vị này)" value={rows('purchase_documents')?.toLocaleString('vi-VN') ?? '…'} hint={<>{rows('purchase_policies') ?? '…'} chính sách · {rows('supplier_products') ?? '…'} dòng giá mua</>} />
      </div>
      <Panel title="Sơ đồ quan hệ — bấm tên bảng để xem cột">
        <Diagram onOpen={onOpen} />
        <div className="db-legend"><span className="db-l-catalog">Danh mục dùng chung</span><span className="db-l-module">Bảng riêng Mua hàng</span><span className="db-l-core">Sổ lõi kế toán</span><span className="db-l-file">Tệp ngoài CSDL</span></div>
      </Panel>
      <Panel title="Năm nguyên tắc thiết kế">
        <ol className="db-list">
          <li><b>Dùng lại lõi, không làm sổ riêng.</b> Duyệt phiếu = đưa chứng từ vào <T n="accounting_events" onOpen={onOpen} /> → bút toán <T n="ledger_lines" onOpen={onOpen} />, công nợ <T n="debt_items" onOpen={onOpen} />, kho <T n="inventory_movements" onOpen={onOpen} />. Sổ cái, công nợ, nhập xuất tồn, bảng kê thuế tự có số liệu mua hàng.</li>
          <li><b>Cột cho thứ cần lọc / tổng hợp, JSON cho thứ hay đổi.</b> <T n="purchase_documents" onOpen={onOpen} /> có cột loại, trạng thái, ngày, NCC, nhãn, chi nhánh, hoá đơn, hạn, tổng tiền; dòng hàng, điều khoản, lịch trả, kết quả kiểm tra nằm trong <code>data jsonb</code> (tra được bằng chỉ mục GIN).</li>
          <li><b>Một bộ máy chính sách thay cho nhiều bảng cấu hình.</b> 15 loại (CK đơn, CK theo bảng nhiều mã, bậc SL, KM, CKTT, thưởng ×3, hạn mức, điều khoản, chỉ tiêu, lô, ngân sách quà, hợp đồng, min–max) cùng nằm ở <T n="purchase_policies" onOpen={onOpen} />: phạm vi + hiệu lực + <code>rule jsonb</code> kiểm khuôn theo loại. Thêm loại = thêm khuôn, không thêm bảng.</li>
          <li><b>Mỗi thứ khai một nơi.</b> NCC ở <T n="partners" onOpen={onOpen} />; tên ĐVT ở <T n="unit_names" onOpen={onOpen} />; tỉ lệ ĐVT ở <T n="product_units" onOpen={onOpen} />; NCC bán mã nào / giá bao nhiêu ở <T n="supplier_products" onOpen={onOpen} />. Chỗ khác chỉ chọn.</li>
          <li><b>ĐVT là trung gian — cuối cùng quy về ĐVT nhỏ nhất.</b> Phiếu ghi ĐVT người dùng chọn (Thùng); so tiến độ đơn, so giá, ghi kho đều quy về ĐVT tỉ lệ 1 (Hộp). Tồn kho chỉ có một đơn vị.</li>
        </ol>
        <div className="muted" style={{ fontSize: 12 }}>Nhật ký (ai làm gì, đổi gì từ gì sang gì) ghi tệp JSONL theo tháng trên ổ dữ liệu ERP — chỉ thêm, đọc theo thời gian, không phình CSDL. Tệp đính kèm cũng nằm trên ổ, CSDL chỉ giữ đường dẫn.</div>
      </Panel>
    </>
  );
}

/** Sơ đồ quan hệ vẽ tay (SVG, theo màu giao diện sáng / tối). */
function Diagram({ onOpen }: { onOpen: (n: string) => void }) {
  type B = { n: string; x: number; y: number; w?: number; l: string; sub: string; file?: boolean };
  const boxes: B[] = [
    { n: 'partners', x: 20, y: 30, l: 'catalog', sub: 'NCC (+ nhóm partner_groups)' },
    { n: 'unit_names', x: 20, y: 150, l: 'catalog', sub: 'Tên ĐVT: Hộp, Lốc_4, Thùng' },
    { n: 'products', x: 20, y: 270, l: 'catalog', sub: 'Mặt hàng (ĐVT nhỏ nhất)' },
    { n: 'product_units', x: 20, y: 390, l: 'catalog', sub: 'ĐVT × tỉ lệ (Thùng = 48)' },
    { n: 'supplier_products', x: 330, y: 30, w: 220, l: 'module', sub: 'NCC × mã × ĐVT → giá' },
    { n: 'purchase_policies', x: 580, y: 30, w: 220, l: 'module', sub: '15 loại (rule jsonb)' },
    { n: 'purchase_documents', x: 400, y: 200, l: 'module', sub: '10 loại phiếu (data jsonb)' },
    { n: 'purchase_attachments', x: 400, y: 340, l: 'module', sub: 'Hợp đồng, CO, CQ… (đường dẫn)' },
    { n: 'JSONL nhật ký', x: 400, y: 470, l: 'file', sub: 'ổ dữ liệu ERP, theo tháng', file: true },
    { n: 'accounting_events', x: 900, y: 30, l: 'core', sub: 'Chứng từ kế toán (bản duyệt)' },
    { n: 'ledger_lines', x: 900, y: 150, l: 'core', sub: 'Bút toán Nợ / Có (chỉ thêm)' },
    { n: 'debt_items', x: 900, y: 270, l: 'core', sub: 'Công nợ NCC, hạn, lịch trả' },
    { n: 'inventory_movements', x: 900, y: 390, l: 'core', sub: 'Kho theo ĐVT nhỏ nhất, lô, hạn' },
    { n: 'supplier_item_aliases', x: 20, y: 540, l: 'module', sub: 'NCC ghi (mã / tên / ĐVT) → mã mình' },
    { n: 'supplier_invoices', x: 400, y: 590, l: 'module', sub: 'Hoá đơn NCC (+ supplier_invoice_lines)' },
  ];
  const H = 62;
  // [đường vẽ, nhãn, x nhãn, y nhãn, căn nhãn]
  const edges: [string, string, number, number, 'start' | 'middle' | 'end'][] = [
    ['M145,212 L145,270', 'trigger: tên ĐVT mới tự vào danh mục', 155, 246, 'start'],
    ['M145,332 L145,390', 'sku', 155, 366, 'start'],
    ['M270,61 L330,61', 'partner_code', 300, 52, 'middle'],
    ['M260,30 C300,4 560,4 600,30', 'scope.partnerCode', 430, 12, 'middle'],
    ['M270,405 C320,405 330,200 380,92', 'ĐVT phải có ở mặt hàng', 282, 185, 'start'],
    ['M270,425 C340,425 340,240 400,240', 'SL × tỉ lệ → ĐVT nhỏ nhất', 282, 330, 'start'],
    ['M440,92 L440,200', 'giá gợi ý / cảnh báo lệch', 448, 150, 'start'],
    ['M690,92 C690,150 620,150 620,200', 'tự áp CK, KM, hạn trả', 650, 170, 'start'],
    ['M650,212 C780,212 780,61 900,61', 'duyệt → chứng từ kế toán (links)', 800, 128, 'middle'],
    ['M650,224 C790,224 790,181 900,181', 'Nợ 1561 / 1331 · Có 331', 892, 172, 'end'],
    ['M650,238 C790,238 790,301 900,301', 'công nợ, hạn trả, lịch trả', 892, 292, 'end'],
    ['M650,252 C790,252 790,421 900,421', 'SL × tỉ lệ, lô, hạn dùng', 892, 412, 'end'],
    ['M525,262 L525,340', 'owner_id', 535, 305, 'start'],
    ['M525,402 L525,470', 'mọi thay đổi ghi nhật ký', 535, 440, 'start'],
    ['M145,452 L145,540', 'mã + ĐVT bên mình', 155, 500, 'start'],
    ['M270,571 C330,571 340,621 400,621', 'nhận diện / học mã', 280, 612, 'start'],
    ['M650,612 C840,612 840,262 650,250', 'đối soát: NCC + số hoá đơn', 770, 575, 'start'],
  ];
  return (
    <div style={{ overflowX: 'auto' }}>
      <svg viewBox="0 0 1170 670" className="db-diagram" role="img" aria-label="Sơ đồ quan hệ các bảng mua hàng">
        <defs><marker id="db-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" className="db-arrow" /></marker></defs>
        {edges.map(([d]) => <path key={d} d={d} className="db-edge" markerEnd="url(#db-arrow)" />)}
        {boxes.map((b) => (
          <g key={b.n} className={`db-box ${LAYER_CLS[b.l] ?? 'db-l-file'}`} onClick={() => !b.file && onOpen(b.n)} style={{ cursor: b.file ? 'default' : 'pointer' }}>
            <rect x={b.x} y={b.y} width={b.w ?? 250} height={H} rx={8} />
            <text x={b.x + 12} y={b.y + 24} className="db-box-title">{b.n}</text>
            <text x={b.x + 12} y={b.y + 45} className="db-box-sub">{b.sub}</text>
          </g>
        ))}
        {edges.map(([d, label, x, y, anchor]) => <text key={`t${d}`} x={x} y={y} className="db-edge-label" textAnchor={anchor}>{label}</text>)}
      </svg>
    </div>
  );
}
