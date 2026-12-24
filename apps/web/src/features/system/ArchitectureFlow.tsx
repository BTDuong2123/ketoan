/** Kiến trúc: thẻ Luồng dữ liệu và thẻ Ví dụ. */
import { type ReactNode } from 'react';
import { T } from './architecture-common';

// -----------------------------------------------------------------------------
// Luồng dữ liệu

export function FlowTab({ onTable }: { onTable: (n: string) => void }) {
  const t = (n: string) => <T name={n} onTable={onTable} />;
  return (
    <div className="card-body">
      <p className="arch-lead">
        Kế toán là <b>một cuốn log chỉ được thêm</b> các lần giá trị chuyển giữa các tài khoản, với một luật bảo toàn: mỗi bút toán <b>tổng Nợ = tổng Có</b>.
        Phần mềm làm đúng ba việc: <b>nhận chứng từ</b> từ hệ thống bán hàng → <b>định khoản</b> thành dòng Nợ / Có, ghi vào log → <b>cộng log lại</b> thành sổ, báo cáo.
        Phiếu mua, bán, hoàn, chuyển kho, thu chi lập ở hệ thống bán hàng; ERP không lập lại các phiếu đó.
      </p>

      <div className="arch-flow">
        <FlowStep n="0" title="Nguồn chứng từ · cấu hình kết nối ở ACC14">
          Hệ thống bán hàng nhiều cửa hàng, web bán hàng (WooCommerce)… Mỗi nguồn là một <b>kết nối</b> (địa chỉ, khoá, chi nhánh mặc định, bảng đổi hình thức thanh toán)
          lưu trong cấu hình của đơn vị ({t('tenants')}, mục <span className="mono">settings.connections</span>) — không có bảng riêng.
          ACC14 <b>kéo</b> các phiếu đang chờ gửi; nguồn cũng có thể tự <b>đẩy</b> vào <span className="mono">POST /api/v1/documents</span>.
          Mỗi phiếu có khoá <span className="mono">doc_key</span> (ví dụ <span className="mono">banhang:3:sale:321</span> = site 3, phiếu bán số 321) và <span className="mono">version</span>.
          Phần nhập tay trong ERP chỉ còn: số dư đầu kỳ, bút toán kế toán.
        </FlowStep>
        <FlowArrow label="nhận vào, CHƯA ghi sổ" />
        <FlowStep n="①" title="Sự kiện kế toán = một dòng mỗi phiếu nguồn" tone="in">
          {t('accounting_events')} giữ nguyên JSON phiếu (cột <span className="mono">payload</span>: dòng hàng, khách, hoá đơn, phiếu nguồn để bấm mở lại).
          Phiếu đổi nội dung → <span className="mono">version</span> tăng, bản trước cất ở {t('accounting_event_versions')}. Gửi lại y nguyên thì không ghi gì thêm.
          Mọi lần nhận / định khoản / lỗi / huỷ ghi một dòng {t('posting_log')}.
          <div className="arch-note">Phiếu bán và phiếu thu tiền là <b>hai sự kiện riêng</b>: phiếu thu (Thanh toán khách hàng) trỏ về phiếu bán qua <span className="mono">invoiceDocKey</span>.</div>
        </FlowStep>
        <FlowArrow label="kế toán bấm dòng → xem trước → Định khoản (ACC14)" />
        <FlowStep n="②" title="Xem trước và định khoản" tone="rule">
          Xem trước chạy thử định khoản rồi bỏ đi, không ghi gì. Định khoản thật: tra tài khoản theo thứ tự lý do {t('posting_reasons')} → nhóm hàng {t('product_posting_groups')} →
          loại thuế {t('tax_codes')} → hình thức thanh toán {t('payment_methods')} → mặc định {t('posting_defaults')}; danh mục {t('accounts')}. Thiếu cấu hình thì báo lỗi, không ghi nửa chừng.
          <div className="arch-note">Code: <span className="mono">apps/api/src/modules/documents</span> (nhận, xem trước), <span className="mono">modules/posting</span> (luật)</div>
        </FlowStep>
        <FlowArrow label="ghi trong MỘT giao dịch: được hết hoặc không gì cả" />
        <FlowStep n="③" title="Sổ nhật ký chung — chỉ thêm, không sửa" tone="ledger">
          {t('ledger_entries')} = <b>phiếu cha</b> (một bút toán: số, ngày, chi nhánh, loại chứng từ, số phiếu, trỏ về sự kiện).
          {t('ledger_lines')} = <b>dòng con</b> (tài khoản, Nợ hoặc Có, đối tượng, mã hàng, bộ phận; <span className="mono">pair_no</span> nối cặp đối ứng).
          Số bút toán cấp từ {t('ledger_entry_sequences')}, kỳ ở {t('fiscal_periods')}. Sửa = ghi số âm bút toán cũ + ghi bút toán mới, nối nhau ở {t('ledger_links')}.
          <div className="arch-note">Code: <span className="mono">apps/api/src/modules/ledger/ledger.service.ts</span></div>
        </FlowStep>
        <FlowArrow label="cùng giao dịch đó, các bảng phụ dựng theo bút toán" />
        <div className="arch-fan">
          <FlowStep n="④" title="Công nợ từng phiếu" tone="out">
            {t('debt_items')}: mỗi phiếu một khoản khách nợ / mình nợ. {t('debt_allocations')}: phiếu thu trừ vào phiếu bán nào, phiếu hoàn đối trừ đơn nào.
          </FlowStep>
          <FlowStep n="⑤" title="Kho (số lượng)" tone="out">
            {t('inventory_movements')}: mỗi lần hàng vào (+) / ra (−) một cửa hàng = thẻ kho. Cuối tháng ra {t('inventory_costs')} (giá vốn bình quân).
          </FlowStep>
          <FlowStep n="⑥" title="Hoá đơn" tone="out">
            {t('tax_invoices')}, {t('tax_invoice_lines')} → bảng kê, tờ khai GTGT. Bổ sung hoá đơn về muộn ở {t('tax_info_patches')}.
          </FlowStep>
          <FlowStep n="⑦" title="Số phát sinh theo ngày" tone="out">
            {t('ledger_balances_daily')} → cân đối phát sinh, sổ cái, báo cáo tài chính, không phải quét cả triệu dòng.
          </FlowStep>
        </div>
        <FlowArrow label="cuối tháng" />
        <FlowStep n="⑧" title="Giá vốn, kết chuyển, khoá sổ" tone="rule">
          Tính giá vốn bình quân, ghi "Giá vốn hàng xuất" từng chi nhánh; kết chuyển theo {t('closing_rules')} (doanh thu, chi phí → 911 → 421); khoá kỳ ở {t('period_locks')}.
        </FlowStep>
      </div>

      <h3 className="arch-h">Cờ của một chứng từ: nhìn cột nào để biết mới / đổi / xong</h3>
      <p className="arch-muted">Không có bảng hàng đợi riêng — trạng thái nằm ngay trên dòng {t('accounting_events')}.</p>
      <table className="grid">
        <thead><tr><th>Tình trạng</th><th>Điều kiện trên cột</th><th>Nghĩa</th><th>ACC14 hiện</th></tr></thead>
        <tbody>
          <tr><td><b>Mới, chưa định khoản</b></td><td className="mono">status = 'pending' AND posted_version IS NULL</td><td>Vừa kéo / nhận về, sổ chưa có gì.</td><td>Chờ định khoản</td></tr>
          <tr><td><b>Đã đổi, chờ định khoản lại</b></td><td className="mono">status = 'pending' AND version &gt; posted_version</td><td>Bên bán hàng sửa phiếu (thêm hàng, đổi giá, đổi khách…). Bút toán cũ vẫn đứng trong sổ tới khi định khoản lại.</td><td>Chờ định khoản lại</td></tr>
          <tr><td><b>Đã vào sổ</b></td><td className="mono">status = 'posted' AND version = posted_version</td><td>Sổ khớp đúng phiên bản mới nhất.</td><td>Đã định khoản</td></tr>
          <tr><td><b>Lỗi</b></td><td className="mono">status = 'error'</td><td>Thiếu cấu hình (tài khoản, chi nhánh, mã hàng…). Xem lý do ở {t('posting_log')}.</td><td>Lỗi</td></tr>
          <tr><td><b>Huỷ</b></td><td className="mono">status = 'cancelled'</td><td>Bên bán hàng huỷ phiếu. Bút toán cũ đã được ghi số âm.</td><td>Đã huỷ</td></tr>
        </tbody>
      </table>
      <p className="arch-muted">
        Phía hệ thống bán hàng: mỗi phiếu đã gửi lưu một dấu vân tay (băm nội dung) ở nhật ký gửi của nó; phiếu sửa thì dấu đổi → lần kéo sau gửi lại với version mới.
        ERP nhận xong thì báo lại (đã nhận / từ chối / huỷ) để bên kia đánh dấu.
      </p>

      <h3 className="arch-h">Muốn xem gì thì đọc bảng nào</h3>
      <table className="grid">
        <thead><tr><th>Câu hỏi</th><th>Đọc ở</th><th>Ghi chú</th></tr></thead>
        <tbody>
          <tr><td>Phiếu gốc bên bán hàng gửi sang trông thế nào, đã sửa mấy lần?</td><td>{t('accounting_events')} · {t('accounting_event_versions')}</td><td>Cột <span className="mono">payload</span> là nguyên phiếu.</td></tr>
          <tr><td>Phiếu này định khoản lúc nào, ai làm, có lỗi gì?</td><td>{t('posting_log')}</td><td>Chỉ ghi thêm.</td></tr>
          <tr><td>Sổ nhật ký chung, sổ cái một tài khoản</td><td>{t('ledger_entries')} + {t('ledger_lines')}</td><td>Cộng <span className="mono">debit</span> / <span className="mono">credit</span> theo tài khoản, ngày, chi nhánh.</td></tr>
          <tr><td>Doanh thu, thuế đầu ra, tiền mặt, ngân hàng</td><td>{t('ledger_lines')} (TK 511, 33311, 111, 112…)</td><td>Báo cáo tổng hợp đọc {t('ledger_balances_daily')} cho nhanh.</td></tr>
          <tr><td>Khách / nhà cung cấp còn nợ phiếu nào, đã trả bằng phiếu nào?</td><td>{t('debt_items')} + {t('debt_allocations')}</td><td>Còn nợ = <span className="mono">amount − settled_amount</span>.</td></tr>
          <tr><td>Tồn kho, thẻ kho, lịch sử nhập xuất một mã hàng (bán, hoàn, chuyển, điều chỉnh)</td><td>{t('inventory_movements')}</td><td>Chỉ có <b>số lượng</b>; tiền của hàng nằm ở sổ (TK 156, 632).</td></tr>
          <tr><td>Dòng hàng bán, tiền thu theo hình thức thanh toán</td><td>bảng ảo <span className="mono">sales_lines</span>, <span className="mono">sales_payments</span></td><td>Đọc thẳng từ JSON phiếu đã định khoản (không lưu trùng).</td></tr>
          <tr><td>Hoá đơn bán ra / mua vào để kê khai</td><td>{t('tax_invoices')} + {t('tax_invoice_lines')}</td><td>Không phải sổ kế toán, là danh sách kê khai.</td></tr>
        </tbody>
      </table>

      <h3 className="arch-h">Sáu luật không đổi và chỗ phần mềm giữ luật</h3>
      <table className="grid arch-rules">
        <thead><tr><th>Luật kế toán</th><th>Ý nghĩa với lập trình viên</th><th>Giữ ở đâu</th></tr></thead>
        <tbody>
          <Rule law="Không chứng từ thì không ghi sổ" dev="Mọi bút toán có event_id trỏ về sự kiện đã nhận." where={<>{t('ledger_entries')} · cột <span className="mono">event_id</span>; số dư đầu kỳ, bút toán nhập tay cũng tạo sự kiện (<span className="mono">source_system = 'manual'</span>)</>} />
          <Rule law="Nợ = Có ở từng bút toán" dev="Invariant của transaction. Lệch một đồng là huỷ cả giao dịch." where={<>trigger <span className="mono">ledger_lines_balanced</span> (kiểm lúc COMMIT); CHECK mỗi dòng đúng một bên Nợ hoặc Có</>} />
          <Rule law="Sổ không tẩy xoá" dev="Append-only log. Sửa = ghi số âm (như git revert) rồi ghi lại." where={<>trigger <span className="mono">ledger_lines_no_update</span>, <span className="mono">*_no_truncate</span>; liên kết bút toán gốc ở {t('ledger_links')} (mỗi bút toán chỉ bị đảo một lần)</>} />
          <Rule law="Số âm chỉ dùng để chữa sổ" dev="Dòng số âm chỉ hợp lệ trong bút toán ghi số âm." where={<>trigger <span className="mono">ledger_lines_negative_guard</span></>} />
          <Rule law="Kỳ đã khoá thì không ghi, không sửa" dev="Như khoá nhánh sau khi gắn tag release." where={<>{t('period_locks')}; kiểm trong <span className="mono">ledger.service.ts</span> trước khi ghi</>} />
          <Rule law="Đánh số liên tục, không trùng, không nhảy" dev="Cấp số bằng bộ đếm khoá dòng, trong cùng giao dịch ghi sổ." where={<>{t('ledger_entry_sequences')}, {t('document_sequences')}</>} />
        </tbody>
      </table>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Ví dụ từng bước: một lần đổi trả đi qua các bảng

const money = (n: number) => (n === 0 ? '' : n.toLocaleString('vi-VN'));

function ExRows({ head, rows }: { head: string[]; rows: (string | number | ReactNode)[][] }) {
  return (
    <table className="grid">
      <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className={typeof c === 'number' ? 'num' : undefined}>{typeof c === 'number' ? money(c) : c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

export function ExampleTab({ onTable }: { onTable: (n: string) => void }) {
  const t = (n: string) => <T name={n} onTable={onTable} />;
  return (
    <div className="card-body">
      <p className="arch-lead">
        Tình huống: cửa hàng <b>CNTES</b>, ngày 10/10. Khách <b>0912 345 678</b> mang trả <b>1 hộp sữa</b> (432.000đ, gồm thuế 8%), rồi mua <b>2 hộp</b> khác (864.000đ).
        Tiền hàng trả lại được trừ vào đơn mới (đối trừ 432.000đ), khách <b>chuyển khoản thêm 432.000đ</b>. Đổi trả luôn cùng một cửa hàng.
      </p>

      <h3 className="arch-h">Bước 1 · Hệ thống bán hàng có 3 phiếu → ACC14 kéo về 3 sự kiện</h3>
      <p>Mỗi phiếu nguồn một dòng {t('accounting_events')}, trạng thái <b>Chờ định khoản</b>. Chưa có dòng nào trong sổ.</p>
      <ExRows
        head={['doc_key', 'Loại', 'Số phiếu', 'Nội dung chính trong payload', 'version', 'posted_version', 'status']}
        rows={[
          [<span className="mono">banhang:3:return:320</span>, 'Hàng bán trả lại', 'CNTESAA00320', '1 hộp, 400.000 + thuế 32.000', '1', '—', 'pending'],
          [<span className="mono">banhang:3:sale:321</span>, 'Hoá đơn bán lẻ', 'CNTESAA00321', <>2 hộp, 800.000 + thuế 64.000; <span className="mono">offsets</span>: [phiếu hoàn 320, 432.000]</>, '1', '—', 'pending'],
          [<span className="mono">banhang:3:receipt:77</span>, 'Thanh toán khách hàng', 'CNTESTT00077', <>chuyển khoản 432.000, <span className="mono">invoiceDocKey</span> = phiếu bán 321</>, '1', '—', 'pending'],
        ]}
      />
      <p className="arch-muted">Phần đối trừ không phải tiền thật nên không có phiếu thu; nó nằm trong phiếu bán (<span className="mono">offsets</span>) và trỏ tới phiếu hoàn.</p>

      <h3 className="arch-h">Bước 2 · Kế toán bấm từng dòng, xem trước, định khoản → 3 bút toán (phiếu cha)</h3>
      <ExRows
        head={['ledger_entries · số', 'Loại chứng từ', 'Số phiếu', 'Chi nhánh', 'Tổng', 'Trỏ về sự kiện']}
        rows={[
          ['BT26-0000101', 'Hàng bán trả lại', 'CNTESAA00320', 'CNTES', 432000, 'return:320'],
          ['BT26-0000102', 'Hoá đơn bán lẻ', 'CNTESAA00321', 'CNTES', 864000, 'sale:321'],
          ['BT26-0000103', 'Thanh toán khách hàng', 'CNTESTT00077', 'CNTES', 432000, 'receipt:77'],
        ]}
      />

      <h3 className="arch-h">… và các dòng con trong {t('ledger_lines')}</h3>
      <ExRows
        head={['Bút toán', 'Tài khoản', 'Nợ', 'Có', 'Đối tượng', 'Mã hàng', 'Diễn giải']}
        rows={[
          ['000101', '5213 Hàng bán bị trả lại', 400000, 0, '', 'SUA01', 'Giảm doanh thu'],
          ['000101', '33311 Thuế GTGT đầu ra', 32000, 0, '', 'SUA01', 'Giảm thuế'],
          ['000101', '131 Phải thu khách', 0, 432000, '0912345678', '', 'Khách được trả lại'],
          ['000102', '131 Phải thu khách', 864000, 0, '0912345678', '', 'Khách nợ tiền hàng'],
          ['000102', '5111 Doanh thu bán hàng', 0, 800000, '', 'SUA02', 'Doanh thu'],
          ['000102', '33311 Thuế GTGT đầu ra', 0, 64000, '', 'SUA02', 'Thuế đầu ra'],
          ['000103', '1121 Tiền gửi ngân hàng', 432000, 0, '', '', 'Thu chuyển khoản'],
          ['000103', '131 Phải thu khách', 0, 432000, '0912345678', '', 'Khách trả tiền'],
        ]}
      />
      <p className="arch-muted">
        Mỗi bút toán Nợ = Có (cơ sở dữ liệu tự kiểm). Mọi dòng mang bộ phận của cửa hàng CNTES. Giá vốn (632 / 156) ghi cuối tháng bằng chứng từ "Giá vốn hàng xuất".
        Tài khoản 131 của khách: Nợ 864.000 − Có 432.000 − Có 432.000 = <b>0</b> → khách hết nợ.
      </p>

      <h3 className="arch-h">Bước 3 · Cùng giao dịch đó, các bảng phụ</h3>
      <p><b>Công nợ</b> — {t('debt_items')} (mỗi phiếu một khoản) và {t('debt_allocations')} (ghép khoản nào trả cho khoản nào):</p>
      <ExRows
        head={['Khoản công nợ', 'Bên', 'Số tiền', 'Đã ghép', 'Còn lại']}
        rows={[
          ['Phiếu bán CNTESAA00321', 'Nợ 131', 864000, 864000, '0'],
          ['Phiếu hoàn CNTESAA00320', 'Có 131', 432000, 432000, '0'],
          ['Phiếu thu CNTESTT00077', 'Có 131', 432000, 432000, '0'],
        ]}
      />
      <ExRows
        head={['debt_allocations · ghép', 'Số tiền', 'Vì sao']}
        rows={[
          ['Phiếu bán 321 ↔ phiếu hoàn 320', 432000, 'offsets của phiếu bán (đối trừ hàng bán trả lại)'],
          ['Phiếu bán 321 ↔ phiếu thu 77', 432000, 'invoiceDocKey của phiếu thu'],
        ]}
      />
      <p className="arch-muted">Phiếu thu về trước phiếu bán cũng được: khi phiếu bán định khoản, phần ghép tự chạy lại.</p>

      <p><b>Kho</b> — {t('inventory_movements')} (chỉ số lượng):</p>
      <ExRows
        head={['Ngày', 'Chi nhánh', 'Mã hàng', 'Số lượng', 'Loại', 'Phiếu']}
        rows={[
          ['10/10', 'CNTES', 'SUA01', '+1', 'Khách trả', 'CNTESAA00320'],
          ['10/10', 'CNTES', 'SUA02', '−2', 'Bán', 'CNTESAA00321'],
        ]}
      />
      <p className="arch-muted">Tồn của một mã hàng = cộng cột số lượng. Thẻ kho = các dòng xếp theo ngày.</p>

      <p><b>Báo cáo bán hàng</b> — bảng ảo <span className="mono">sales_payments</span> của phiếu 321 ra 2 dòng: <span className="mono">DOITRU 432.000</span> (đối trừ) và <span className="mono">CK 432.000</span> (từ phiếu thu). Mở phiếu bán ở ACC14 thấy "Đã thanh toán 864.000".</p>
      <p><b>Nhật ký</b> — {t('posting_log')}: mỗi phiếu 2 dòng (nhận, định khoản), có người làm và giờ.</p>

      <h3 className="arch-h">Bước 4 · Hôm sau cửa hàng sửa phiếu thu: chuyển khoản → tiền mặt</h3>
      <ol>
        <li>Bên bán hàng thấy phiếu thu 77 đổi nội dung (dấu vân tay khác) → lần kéo sau gửi <b>version 2</b>.</li>
        <li>{t('accounting_events')}: <span className="mono">version = 2</span>, <span className="mono">posted_version = 1</span>, <span className="mono">status = 'pending'</span> → ACC14 hiện <b>Chờ định khoản lại</b>. Bản version 1 cất ở {t('accounting_event_versions')}. Sổ vẫn giữ bút toán cũ.</li>
        <li>Kế toán xem trước: "sẽ đảo 1 bút toán, ghi 1 bút toán mới". Bấm định khoản lại.</li>
        <li>Sổ thêm: <b>BT26-0000104</b> = ghi số âm của BT26-0000103 (Nợ 1121 −432.000 / Có 131 −432.000), nối về bút toán gốc ở {t('ledger_links')}; <b>BT26-0000105</b> = Nợ 1111 432.000 / Có 131 432.000.</li>
        <li>Phiếu bán và phiếu hoàn không đổi → bút toán của chúng giữ nguyên (so dấu vân tay <span className="mono">content_hash</span>), không đảo lung tung.</li>
      </ol>
      <p className="arch-muted">
        Sổ không xoá dòng nào: nhìn sổ vẫn thấy lịch sử "đã ghi chuyển khoản, rồi chữa thành tiền mặt". Số dư cuối cùng vẫn đúng: 1121 = 0, 1111 = 432.000, 131 = 0.
        Nếu cửa hàng huỷ phiếu thu: <span className="mono">status = 'cancelled'</span>, ghi số âm bút toán của nó, khoản ghép với phiếu bán được gỡ → khách lại còn nợ 432.000.
      </p>
    </div>
  );
}

function FlowStep({ n, title, tone, children }: { n: string; title: string; tone?: 'in' | 'rule' | 'ledger' | 'out'; children: ReactNode }) {
  return (
    <div className={`arch-step ${tone ? `arch-${tone}` : ''}`}>
      <div className="arch-step-head"><span className="arch-num">{n}</span>{title}</div>
      <div className="arch-step-body">{children}</div>
    </div>
  );
}

function FlowArrow({ label }: { label?: string }) {
  return <div className="arch-arrow">↓{label && <span>{label}</span>}</div>;
}

function Rule({ law, dev, where }: { law: string; dev: string; where: ReactNode }) {
  return <tr><td><b>{law}</b></td><td>{dev}</td><td>{where}</td></tr>;
}
