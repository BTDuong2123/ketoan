/** Cơ sở dữ liệu mua hàng: chi tiết bảng, mẫu JSON. */
import { useState } from 'react';
import { Card } from '@/components/ui';
import '../purchasing.css';
import './db-schema.css';
import { type Schema, LAYER_CLS, Panel } from './database-common';

/* ------------------------------------------------------------------ Bảng & cột */

export function TablesTab({ schema, table, setTable }: { schema: Schema; table: string; setTable: (n: string) => void }) {
  const [find, setFind] = useState('');
  // Chế độ thuyết trình: chỉ tên cột + ý nghĩa (ẩn kiểu, bắt buộc, mặc định, chỉ mục, trigger).
  const [present, setPresent] = useState(true);
  const t = schema.tables.find((x) => x.name === table) ?? schema.tables[0]!;
  const cols = t.columns.filter((c) => !find || `${c.name} ${c.comment ?? ''}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <div className="db-split">
      <Card className="db-side">
                  {schema.layers.map((l) => (
                    <div key={l.layer}>
                      <div className={`db-side-h ${LAYER_CLS[l.layer]}`}>{l.label}</div>
                      {schema.tables.filter((x) => x.layer === l.layer).map((x) => <button key={x.name} className={`db-side-i ${x.name === t.name ? 'on' : ''}`} onClick={() => setTable(x.name)}><span className="mono">{x.name}</span><span className="muted">{x.rows.toLocaleString('vi-VN')}</span></button>)}
                    </div>
                  ))}
                  <div className="muted" style={{ fontSize: 11, padding: 8 }}>Migration của phân hệ: {schema.migrations.filter((m) => /mua_hang|gia_mua|dvt/.test(m)).join(' · ') || '—'}</div>
                </Card>
      <Card className="db-main">
                  <h3 className="mono" style={{ margin: 0 }}>{t.name} <span className="muted" style={{ fontFamily: 'inherit', fontSize: 13 }}>— {t.label}</span></h3>
                  <p style={{ margin: '4px 0 8px' }}>{t.comment || t.purpose}</p>
                  {t.comment && t.purpose && t.purpose !== t.comment && <p className="muted" style={{ margin: '0 0 8px', fontSize: 12 }}>{t.purpose}</p>}
                  <div className="row" style={{ gap: 8, marginBottom: 6 }}><input className="input" style={{ width: 260 }} placeholder="Tìm cột / chú thích" value={find} onChange={(e) => setFind(e.target.value)} /><label className="checkbox" style={{ fontSize: 12 }}><input type="checkbox" checked={present} onChange={(e) => setPresent(e.target.checked)} /> Chế độ thuyết trình (chỉ ý nghĩa)</label><span className="muted" style={{ fontSize: 12 }}>{t.columns.length} cột · {t.indexes.length} chỉ mục · {t.triggers.length} trigger · {t.rows.toLocaleString('vi-VN')} dòng (đơn vị này)</span></div>
                  <table className="purchase-mini">
                    <thead><tr><th>#</th><th>Cột</th>{!present && <><th>Kiểu</th><th>Bắt buộc</th><th>Mặc định</th></>}<th>Ý nghĩa</th></tr></thead>
                    <tbody>{cols.filter((c) => !present || !['id', 'tenant_id'].includes(c.name)).map((c, i) => <tr key={c.name}><td>{i + 1}</td><td className="mono"><b>{c.name}</b></td>{!present && <><td className="mono">{c.type}</td><td>{c.nullable ? '' : '✓'}</td><td className="mono" style={{ fontSize: 11 }}>{c.default?.replace(/::[\w ]+/g, '') ?? ''}</td></>}<td style={{ whiteSpace: 'normal' }}>{c.comment ?? <span className="muted">—</span>}</td></tr>)}</tbody>
                  </table>
                  {!present && t.indexes.length > 0 && <><h4 className="purchase-heading" style={{ marginTop: 12 }}>Chỉ mục</h4><table className="purchase-mini"><thead><tr><th>Tên</th><th>Định nghĩa</th></tr></thead><tbody>{t.indexes.map((i) => <tr key={i.name}><td className="mono">{i.name}</td><td className="mono" style={{ fontSize: 11, whiteSpace: 'normal' }}>{i.def.replace(/^CREATE (UNIQUE )?INDEX \S+ ON public\.\S+ USING /, (_m, u) => (u ? 'DUY NHẤT · ' : ''))}</td></tr>)}</tbody></table></>}
                  {t.triggers.length > 0 && (!present || t.triggers.some((x) => x.note)) && <><h4 className="purchase-heading" style={{ marginTop: 12 }}>Trigger (luật ở tầng CSDL)</h4><table className="purchase-mini"><thead><tr><th>Trigger</th><th>Khi</th><th>Hàm</th><th>Làm gì</th></tr></thead><tbody>{t.triggers.map((x) => <tr key={x.name}><td className="mono">{x.name}</td><td>{x.timing} {x.events}</td><td className="mono">{x.fn}</td><td style={{ whiteSpace: 'normal' }}>{x.note || <span className="muted">—</span>}</td></tr>)}</tbody></table></>}
                </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ JSON mẫu */

const JSON_DOC = `{
  "priceIncludesVat": false,
  "orderDiscount": { "pct": 7 },
  "term": { "basis": "receipt_date", "payDays": 10, "dayType": "working" },
  "receivedDate": "2026-10-22",
  "schedule": [ { "seq": 1, "dueDate": "2026-11-05", "amount": 180000000 } ],
  "lines": [
    { "lineKey": "a1", "sku": "130181002", "name": "Sữa tươi TH 110ml", "unit": "Thùng", "qty": 2, "price": 258711,
      "taxCode": "V08", "lineType": "buy", "lotNo": "TH2610", "expDate": "2027-04-30" },
    { "lineKey": "g1", "sku": "130181002", "unit": "Hộp", "qty": 4, "price": 0, "lineType": "gift_seller", "program": "NC100227-KM" }
  ],
  "checks": [ { "level": "warn", "code": "price_fixed", "text": "Lệch giá cố định 3,2%" } ],
  "policyTrace": [ { "policy": "NC100227-CK", "kind": "trade_discount", "text": "Tự áp CK 7%" } ]
}`;

const JSON_POL: [string, string][] = [
  ['trade_discount', '{ "pct": 7 }'],
  ['item_discount', '{ "items": [ { "sku": "130181002", "pct": 2 }, { "sku": "130181002", "pct": 3, "unit": "Thùng", "minQty": 10 }, { "sku": "140181001", "amount": 300, "unit": "Hộp" } ] }'], ['qty_tier', '{ "tiers": [ { "from": 100, "pct": 3 }, { "from": 150, "pct": 5 } ] }'],
  ['promo_gift', '{ "splitIntoCost": true, "items": [{ "sku": "140181006", "buyQty": 1, "buyUnit": "Thùng", "giftSku": "", "getQty": 2, "getUnit": "Hộp", "repeat": true }] }'], ['credit_limit', '{ "limit": 600000000, "warnPct": 90, "branches": { "CN-NA": 300000000 } }'],
  ['payment_term', '{ "basis": "receipt_date", "payDays": 10, "dayType": "working" }'], ['period_rebate', '{ "period": "month", "tiers": [ { "from": 300000000, "pct": 3 } ] }'],
  ['stage_rebate', '{ "mode": "stage", "stages": [ { "from": 1, "to": 10, "min": 100000000, "pct": 1 } ] }'],
];

export function SampleJson() {
  return (
    <>
      <Panel title="purchase_documents.data — phần hay đổi của chứng từ">
        <pre className="db-code">{JSON_DOC}</pre>
        <div className="muted" style={{ fontSize: 12 }}>Truy vấn dòng hàng: <code>{"data->'lines' @> '[{\"sku\":\"130181002\"}]'"}</code> (chỉ mục GIN <code>purchase_documents_lines_gin</code>). Báo cáo theo dòng dùng <code>{"jsonb_array_elements(data->'lines')"}</code>.</div>
      </Panel>
      <Panel title="purchase_policies.rule — mỗi loại một khuôn (máy chủ kiểm bằng zod)">
        <table className="purchase-mini"><thead><tr><th>kind</th><th>rule</th></tr></thead><tbody>{JSON_POL.map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td className="mono" style={{ whiteSpace: 'normal' }}>{v}</td></tr>)}</tbody></table>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>scope = <code>{'{ partnerCode?, brandCode?, sku?, branchCode? }'}</code> — phạm vi hẹp nhất thắng; trùng phạm vi thì <code>priority</code> lớn hơn thắng.</div>
      </Panel>
      <Panel title="Khuôn hoá đơn đọc được (Excel / AI / API) → POST /purchase/invoices/prepare · /scan">
        <pre className="db-code">{JSON_INVOICE}</pre>
        <div className="muted" style={{ fontSize: 12 }}>Đơn giá <b>chưa thuế</b> (trừ khi <code>priceIncludesVat: true</code>); <code>taxRate: null</code> = không chịu thuế; dòng giá 0 = hàng tặng. Dịch vụ AI (<code>INVOICE_AI_URL</code>) trả <code>{'{ invoices: [ … ] }'}</code> đúng khuôn này. Lõi tính: <code>packages/contracts/src/purchasing/invoices.ts</code>.</div>
      </Panel>
      <Panel title="Nhật ký JSONL (mỗi dòng một sự kiện)">
        <pre className="db-code">{`{"ts":"2026-10-26T09:12:18Z","event":"supplier_products","user":"Quản trị","docNo":"","data":{"partnerCode":"NC100227","added":1,"updated":0,"rows":["130181002 Thùng 258.711đ"]}}
{"ts":"2026-10-26T09:20:02Z","event":"policy_changed","user":"Kế toán","docNo":"NC100227-HANMUC","data":{"before":{"rule":{"limit":600000000}},"rule":{"limit":700000000}}}
{"ts":"2026-10-28T08:05:11Z","event":"invoice_created","user":"Kế toán","docNo":"C26TAB-101","data":{"partnerCode":"NC100227","source":"excel","total":20736000,"lines":1,"unmatched":0}}
{"ts":"2026-10-28T08:05:11Z","event":"alias_learned","user":"Kế toán","docNo":"C26TAB-101","data":{"partnerCode":"NC100227","count":1,"lines":[{"nccSku":"AB-G800","nccName":"SUA BOT ABBOTT GROW VANI 800G","nccUnit":"THUNG","sku":"110154035","unit":"Thùng"}]}}`}</pre>
      </Panel>
    </>
  );
}

const JSON_INVOICE = `{
  "form": "1", "series": "C26TAB", "no": "0000101", "date": "2026-10-20",
  "sellerTaxCode": "0101234567", "sellerName": "Công ty …", "buyerTaxCode": "…",
  "totalBeforeTax": 19200000, "totalTax": 1536000, "total": 20736000,
  "lines": [
    { "nccSku": "AB-G800", "nccName": "SUA BOT ABBOTT GROW VANI 800G", "nccUnit": "THUNG",
      "qty": 2, "price": 9600000, "discountAmount": 0, "amount": 19200000,
      "taxRate": 8, "taxAmount": 1536000, "isGift": false }
  ]
}`;
