/** Phần mã hàng trong form mặt hàng: giải thích mã, chọn đuôi mã, mã hàng cha. */
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Field, Modal, Button, Badge } from '@/components/ui';
import { ItemPicker } from '@/components/pickers';
import { SKU_SUFFIXES, skuInfo, variantName } from '@ketoan/contracts/purchasing';
import type { SkuPreview } from './product-form-common';

/**
 * Giải thích mã hàng ngay dưới ô mã (để người dùng / người kiểm thử đọc được mã đúng quy tắc chưa):
 *   [Ngành 17] [Nhãn 167] [Nhóm 6] [Số 005] [Đuôi K — chia giá] · nguồn mã SKU nhóm · mã gõ tay / khác tiền tố của nhóm.
 */
export function SkuExplanation({ sku, hint, auto, isNew }: { sku: string; hint: SkuPreview | null; auto: boolean; isNew: boolean }) {
  if (!sku) return null;
  const info = skuInfo(sku);
  const src = (lv: number) => { const x = hint?.segments[lv]; return x ? `${x.name}${x.source === 'new' ? ' · mã mới cấp' : x.source === 'inferred' ? ' · theo mã đang có' : ''}` : ''; };
  const chip = (label: string, val: string | undefined, title = '') => val ? <span className="sku-chip" title={title}><small>{label}</small><b className="mono">{val}</b></span> : null;
  const diff = hint && isNew && info.base && !info.base.startsWith(hint.prefix);
  return (
    <div className="sku-explain">
      {info.kind === 'other'
        ? <span className="purchase-warn">Mã không theo quy tắc mã hàng (9 ký tự: ngành 2 + nhãn 3 + nhóm 1 + số 3) — vẫn lưu được nếu là mã đặc biệt</span>
        : <>
          {chip(info.kind === 'gift' ? 'Quà' : 'Ngành', info.industry, src(0))}{chip('Nhãn', info.brand, src(1))}{chip('Nhóm', info.group, src(2))}{chip('Số', info.seq, 'Số tự sinh: số lớn nhất đang có của cùng tiền tố + 1')}
          {info.suffix && chip('Đuôi', `${info.suffix} · ${info.label}`, info.hint)}
          {info.kind === 'combo' && <Badge tone="warn" title={info.hint}>Combo (nhóm 8)</Badge>}
        </>}
      {isNew && <span className="muted">{auto ? '· tự sinh theo nhóm' : '· gõ tay'}</span>}
      {diff && <span className="purchase-warn"> · khác tiền tố của nhóm đã chọn ({hint!.prefix})</span>}
    </div>
  );
}

/**
 * Chọn đuôi cho mã biến thể (mặt hàng đã có → nút "Tạo mã biến thể…"): bấm thẻ đuôi (chuẩn K / M / Q / T, đuôi riêng đang
 * dùng Z / B / D / C, hoặc gõ đuôi khác 1–3 chữ) → xem trước mã mới + tên theo mẫu; mã đã có thì báo ngay, không cho tạo trùng.
 * Enter = tạo, Esc = thoát.
 */
export function SkuSuffixPicker({ base, name, onPick, onClose }: { base: string; name: string; onPick: (sf: string) => void; onClose: () => void }) {
  const [pick, setPick] = useState('');
  const [other, setOther] = useState('');
  // Các mã đang có cùng gốc (base, baseK, baseZ…) để đánh dấu "đã có".
  const have = useQuery({ queryKey: ['catalog', 'variants', base], queryFn: async () => (await api.getPage<{ sku: string; name: string }[]>('/api/v1/products', { search: base, status: 'all', pageSize: 50 })).data.filter((p) => p.sku.toUpperCase().startsWith(base.toUpperCase())) });
  const exists = (sf: string) => have.data?.find((p) => p.sku.toUpperCase() === (base + sf).toUpperCase());
  const sf = (pick === '*' ? other : pick).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
  const dup = sf ? exists(sf) : undefined;
  const ok = Boolean(sf) && !dup;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Enter' && ok) { e.preventDefault(); onPick(sf); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ok, sf, onPick]);
  const card = (x: { suffix: string; label: string }) => {
    const d = exists(x.suffix);
    return (
      <button key={x.suffix} type="button" className={`suffix-card ${pick === x.suffix ? 'on' : ''} ${d ? 'has' : ''}`} onClick={() => setPick(x.suffix)} title={d ? `Đã có mã ${d.sku} — ${d.name}` : ''}>
        <b className="suffix-letter">{x.suffix}</b>
        <span className="suffix-label">{x.label.replace(/^[A-Z]+ — /, '')}</span>
        <span className="mono suffix-code">{base}{x.suffix}</span>
        {d && <Badge>đã có</Badge>}
      </button>
    );
  };
  return (
    <Modal wide title={`Tạo mã biến thể từ ${base}`} onClose={onClose}
      footer={<>
        <span className="muted" style={{ marginRight: 'auto', fontSize: 12 }}>Mã mới chép nhóm, nhãn, ngành, ĐVT, thuế của {base}; giá bán, barcode để trống. Enter = tạo</span>
        <Button variant="primary" disabled={!ok} onClick={() => onPick(sf)}>{sf ? `Tạo mã ${base}${sf}` : 'Chọn đuôi'}</Button>
        <Button onClick={onClose}>Thoát</Button></>}>
      <div className="full muted" style={{ fontSize: 12.5, marginBottom: 6 }}>Mã gốc <b className="mono">{base}</b> — {name}. Chọn chữ đuôi:</div>
      <div className="full suffix-group"><div className="suffix-title">Đuôi chuẩn</div><div className="suffix-grid">{SKU_SUFFIXES.filter((x) => x.official).map(card)}</div></div>
      <div className="full suffix-group"><div className="suffix-title">Đuôi riêng đang dùng</div><div className="suffix-grid">{SKU_SUFFIXES.filter((x) => !x.official).map(card)}
        <button type="button" className={`suffix-card ${pick === '*' ? 'on' : ''}`} onClick={() => setPick('*')}>
          <b className="suffix-letter">…</b><span className="suffix-label">Đuôi khác (1–3 chữ)</span>
          {pick === '*' && <input className="input mono" style={{ width: 80 }} autoFocus maxLength={3} placeholder="vd CB" value={other} onClick={(e) => e.stopPropagation()} onChange={(e) => setOther(e.target.value.toUpperCase())} />}
        </button>
      </div></div>
      {sf && (
        <div className={`full alert ${dup ? 'alert-bad' : 'alert-ok'}`} style={{ marginTop: 8 }}>
          {dup ? <>Mã <b className="mono">{dup.sku}</b> đã có ({dup.name}) — chọn đuôi khác.</>
            : <>Sẽ tạo <b className="mono">{base}{sf}</b> · tên <b>{variantName(name, sf)}</b> (sửa được trước khi Ghi)</>}
        </div>
      )}
      {(have.data?.length ?? 0) > 1 && <div className="full muted" style={{ fontSize: 12, marginTop: 6 }}>Các mã cùng gốc đang có: {have.data!.map((p) => p.sku).join(', ')}</div>}
    </Modal>
  );
}

/**
 * MÃ HÀNG CHA (họ mã 1 cấp): mã con trỏ về mã cha — mã kẹp quà / khuyến mại / chia giá / Z, B… của cùng sản phẩm (tự quét theo mã),
 * hoặc mã đặt tên khác nhưng bản chất là sản phẩm ấy (chọn tay). Phân tích đặt hàng cộng dồn cả họ vào mã cha. Mã cha thì liệt kê mã con.
 */
export function ParentSkuField({ sku, isNew, value, onChange }: { sku: string; isNew: boolean; value: string | null; onChange: (v: string | null) => void }) {
  const m = /^(\d{9})([A-Z]{1,3})$/.exec(sku.trim().toUpperCase());
  const suggest = m && m[2] !== 'T' ? m[1]! : '';
  // Mã mới: tự điền mã cha theo mã (bỏ đuôi) khi gõ mã — nhìn thấy ngay, bấm "Bỏ" / chọn mã khác thì thôi tự điền.
  const [touched, setTouched] = useState(false);
  const exists = useQuery({ queryKey: ['products', 'exists', suggest], enabled: isNew && Boolean(suggest), staleTime: 60_000,
    queryFn: async () => (await api.getPage<{ sku: string }[]>('/api/v1/products', { search: suggest, status: 'all', pageSize: 5 })).data });
  const ok = Boolean(exists.data?.some((p) => p.sku === suggest));
  useEffect(() => { if (isNew && !touched && (value ?? '') !== (ok ? suggest : '')) onChange(ok ? suggest : null); }, [isNew, touched, suggest, ok]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v: string | null) => { setTouched(true); onChange(v); };
  const kids = useQuery({ queryKey: ['products', 'children', sku], enabled: Boolean(sku) && !isNew, queryFn: () => api.get<{ sku: string; name: string }[]>('/api/v1/products', { parent: sku, pageSize: 200 }) });
  const list = kids.data ?? [];
  return (
    <Field label="Mã hàng cha (họ mã)" hint={list.length ? undefined : 'Trống = không thuộc họ mã nào. Mã có đuôi (Z, Q, K, M, B…) tự nhận mã gốc; mã đặt tên khác nhưng là cùng sản phẩm thì chọn tay. Đuôi T (có tem) đặt riêng — chỉ gán khi muốn gộp.'}>
      {list.length ? (
        <div style={{ fontSize: 12.5 }} title="Mã này là mã cha — phân tích đặt hàng cộng dồn các mã con vào mã này">
          <b>Là mã cha của {list.length} mã:</b> {list.map((k) => <Badge key={k.sku} style={{ marginRight: 4 }} title={k.name}>{k.sku}</Badge>)}
        </div>
      ) : (
        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
          <div style={{ flex: 1 }}><ItemPicker value={value ?? ''} onChange={(c) => pick(c || null)} /></div>
          {suggest && value !== suggest && <Button type="button" size="sm" title="Gán mã cha theo mã (bỏ đuôi)" onClick={() => pick(suggest)}>Theo mã: {suggest}</Button>}
          {value && <Button type="button" size="sm" title="Bỏ mã cha (không thuộc họ mã nào) — quét cha – con theo mã sẽ không gán lại" onClick={() => pick(null)}>Bỏ</Button>}
        </div>
      )}
    </Field>
  );
}
