/** Kiến trúc: thẻ Bảng dữ liệu. */
import { useMemo, useState } from 'react';
import { Empty, Badge } from '@/components/ui';
import { type SchemaDto, T, type SchemaTable, type SchemaGroup } from './architecture-common';

// -----------------------------------------------------------------------------
// Cấu trúc dữ liệu

export function SchemaTab({ data, selected, onTable }: { data: SchemaDto; selected: string; onTable: (n: string) => void }) {
  const [filter, setFilter] = useState('');
  const f = filter.trim().toLowerCase();
  const visible = useMemo(
    () => data.tables.filter((t) => !f || t.name.includes(f) || t.label.toLowerCase().includes(f) || (t.term ?? '').toLowerCase().includes(f) || t.columns.some((c) => c.name.includes(f))),
    [data.tables, f],
  );
  const current = data.tables.find((t) => t.name === selected) ?? null;

  return (
    <div className="arch-schema">
      <div className="arch-side">
        <input className="input" placeholder="Tìm bảng, cột, thuật ngữ…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        {data.groups.map((g) => {
          const rows = visible.filter((t) => t.group === g.key);
          if (!rows.length) return null;
          return (
            <div key={g.key} className="arch-group">
              <div className="arch-group-title" title={g.summary}>{g.label}</div>
              {rows.map((t) => (
                <button key={t.name} className={`arch-item ${t.name === selected ? 'active' : ''}`} onClick={() => onTable(t.name)}>
                  <span className="mono">{t.name}</span>
                  <small>{t.label}</small>
                </button>
              ))}
            </div>
          );
        })}
        {!visible.length && <Empty text="Không có bảng nào khớp" />}
      </div>
      <div className="arch-detail">
        {current ? <TableDetail t={current} groups={data.groups} onTable={onTable} /> : <SchemaOverview data={data} onTable={onTable} />}
      </div>
    </div>
  );
}

function SchemaOverview({ data, onTable }: { data: SchemaDto; onTable: (n: string) => void }) {
  return (
    <div>
      <p className="arch-lead">
        Đọc trực tiếp từ cơ sở dữ liệu đang chạy ({data.tables.length} bảng). Quy ước: tên tiếng Anh số nhiều, chữ thường, cách bằng gạch dưới;
        khoá chính <span className="mono">id</span> số tự tăng; khoá ngoại <span className="mono">&lt;bảng số ít&gt;_id</span>; nhóm sổ cái chung tiền tố <span className="mono">ledger_</span>;
        mã của hệ thống khác nằm ở cột đối chiếu (<span className="mono">doc_key</span>, <span className="mono">code</span>, <span className="mono">sku</span>, <span className="mono">external_ref</span>); tiền <span className="mono">numeric(18,2)</span>.
      </p>
      {data.groups.map((g) => {
        const rows = data.tables.filter((t) => t.group === g.key);
        if (!rows.length) return null;
        return (
          <div key={g.key} className="arch-ov-group">
            <h3 className="arch-h">{g.label}</h3>
            <p className="arch-muted">{g.summary}</p>
            <table className="grid">
              <tbody>
                {rows.map((t) => (
                  <tr key={t.name}>
                    <td style={{ width: 230 }}><T name={t.name} onTable={onTable} /></td>
                    <td style={{ width: 220 }}><b>{t.label}</b>{t.term && <div className="arch-muted">{t.term}</div>}</td>
                    <td>{t.purpose ?? t.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

function TableDetail({ t, groups, onTable }: { t: SchemaTable; groups: SchemaGroup[]; onTable: (n: string) => void }) {
  const group = groups.find((g) => g.key === t.group);
  return (
    <div>
      <div className="arch-title">
        <h2>{t.label} <span className="mono arch-name">{t.name}</span></h2>
        <div className="row" style={{ flexWrap: 'wrap', gap: 6 }}>
          {group && <Badge tone="info">{group.label}</Badge>}
          {t.term && <Badge>Thuật ngữ: {t.term}</Badge>}
          <Badge>≈ {t.rowEstimate.toLocaleString('vi-VN')} dòng</Badge>
          {t.module && <Badge className="mono">modules/{t.module}</Badge>}
        </div>
      </div>
      {t.purpose && <p className="arch-lead">{t.purpose}</p>}
      {t.comment && t.comment !== t.purpose && <blockquote className="arch-comment">{t.comment}</blockquote>}

      <h3 className="arch-h">Cột ({t.columns.length})</h3>
      <table className="grid arch-cols">
        <thead><tr><th>Cột</th><th>Kiểu</th><th>Bắt buộc</th><th>Mặc định</th><th>Ý nghĩa</th></tr></thead>
        <tbody>
          {t.columns.map((c) => (
            <tr key={c.name}>
              <td className="mono">
                {t.primaryKey.includes(c.name) && <span className="arch-pk" title="Khoá chính">PK</span>}
                {c.name}
              </td>
              <td className="mono arch-muted">{c.type}</td>
              <td>{c.nullable ? '' : '✓'}</td>
              <td className="mono arch-muted arch-def">{c.identity ? 'tự tăng' : c.default ?? ''}</td>
              <td>
                {c.comment ?? <span className="arch-muted">{c.hint}</span>}
                {c.references && <div className="arch-ref">→ <T name={c.references.table} onTable={onTable} />.<span className="mono">{c.references.column}</span></div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="arch-two">
        <div>
          <h3 className="arch-h">Trỏ tới</h3>
          {t.foreignKeys.length ? (
            <ul className="arch-list">
              {t.foreignKeys.map((k) => (
                <li key={k.name}><span className="mono">({k.columns.join(', ')})</span> → <T name={k.refTable} onTable={onTable} /> <span className="mono arch-muted">({k.refColumns.join(', ')})</span></li>
              ))}
            </ul>
          ) : <p className="arch-muted">Không có khoá ngoại.</p>}
        </div>
        <div>
          <h3 className="arch-h">Được trỏ bởi</h3>
          {t.referencedBy.length ? (
            <ul className="arch-list">
              {t.referencedBy.map((k) => (
                <li key={k.name}><T name={k.table} onTable={onTable} /> <span className="mono arch-muted">({k.columns.join(', ')})</span></li>
              ))}
            </ul>
          ) : <p className="arch-muted">Không bảng nào trỏ tới.</p>}
        </div>
      </div>

      {t.triggers.length > 0 && (
        <>
          <h3 className="arch-h">Luật bảo vệ (trigger)</h3>
          <table className="grid">
            <tbody>
              {t.triggers.map((g) => (
                <tr key={g.name}>
                  <td style={{ width: 260 }} className="mono">{g.name}</td>
                  <td>{g.note}<details><summary className="arch-muted">Định nghĩa</summary><pre className="arch-pre">{g.def}</pre></details></td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {t.constraints.length > 0 && (
        <>
          <h3 className="arch-h">Ràng buộc</h3>
          <table className="grid">
            <tbody>
              {t.constraints.map((c) => (
                <tr key={c.name}><td style={{ width: 260 }} className="mono">{c.name}</td><td>{c.kind === 'unique' ? 'Duy nhất' : 'Kiểm tra'}</td><td className="mono arch-def">{c.def}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {t.indexes.length > 0 && (
        <>
          <h3 className="arch-h">Chỉ mục</h3>
          <table className="grid">
            <tbody>
              {t.indexes.map((i) => (
                <tr key={i.name}><td style={{ width: 260 }} className="mono">{i.name}</td><td className="mono arch-def">{i.def.replace(/^CREATE (UNIQUE )?INDEX \S+ ON (public\.)?/, i.unique ? 'DUY NHẤT · ' : '')}</td></tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h3 className="arch-h">Xem dữ liệu (DBeaver / psql)</h3>
      <pre className="arch-pre">{`SELECT * FROM ${t.name}${t.columns.some((c) => c.name === 'tenant_id') ? '\n WHERE tenant_id = 1' : ''}\n ORDER BY ${t.primaryKey[0] ?? t.columns[0]?.name ?? '1'} DESC\n LIMIT 50;`}</pre>
    </div>
  );
}
