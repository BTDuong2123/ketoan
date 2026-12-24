/** Khối tên, mã, phân loại của form mặt hàng. */
import { Field, Button } from '@/components/ui';
import { ListPicker } from '@/components/pickers';
import { SKU_SUFFIXES } from '@ketoan/contracts/purchasing';
import type { SkuPreview } from './product-form-common';
import { SkuExplanation, ParentSkuField } from './ProductCodeFields';
import { type ClassKind, type FullProduct, parseNum } from './product-full-common';

/** Khối tên, mã, phân loại của mặt hàng. */
export function ProductNameFields({ pick, v, pickGroup, skuErr, isNew, set, setSkuAuto, otherSuffix, suffix, setOtherSuffix, pickSuffix, genSku, setHelp, skuHint, skuAuto, setImgBad, imgBad }: {
  pick: (k: ClassKind) => { code: string; name: string; }[];
  v: FullProduct;
  pickGroup: (c: string) => void;
  skuErr: string;
  isNew: boolean;
  set: (p: Partial<FullProduct>) => void;
  setSkuAuto: React.Dispatch<React.SetStateAction<boolean>>;
  otherSuffix: boolean;
  suffix: string;
  setOtherSuffix: React.Dispatch<React.SetStateAction<boolean>>;
  pickSuffix: (x: string) => void;
  genSku: (groupCode?: string | null, force?: boolean) => Promise<void>;
  setHelp: React.Dispatch<React.SetStateAction<boolean>>;
  skuHint: SkuPreview | null;
  skuAuto: boolean;
  setImgBad: React.Dispatch<React.SetStateAction<boolean>>;
  imgBad: boolean;
}) {
  return (
    <fieldset className="fgroup">
          <legend>Thông tin mặt hàng</legend>
          <Field label="Nhóm hàng (ngành → nhãn → nhóm sản phẩm)" full hint="Chọn nhóm là xong: ngành, nhãn tự điền; mặt hàng mới tự sinh mã = ngành (2) + nhãn (3) + nhóm (1) + số thứ tự (3) — quà khuyến mại: Q + nhãn + nhóm + 4 số">
            <ListPicker items={pick('group')} value={v.groupCode ?? ''} onChange={pickGroup} placeholder="Gõ tên nhóm / nhãn để tìm — chọn tới nhóm sản phẩm (cấp 3)" nameFirst />
          </Field>
          <Field label="Mã hàng (*)" hint={skuErr || undefined}>
            <div className="row" style={{ gap: 4 }}>
              <input className="input mono" value={v.sku} disabled={!isNew} placeholder={isNew ? 'Chọn nhóm hàng là tự sinh — gõ tay được' : ''} onChange={(e) => { set({ sku: e.target.value.trim().toUpperCase() }); setSkuAuto(false); }} style={{ flex: 1 }} />
              {isNew && <select className="select input" style={{ width: 150 }} value={otherSuffix || (suffix && !SKU_SUFFIXES.some((x) => x.suffix === suffix)) ? '*' : suffix} onChange={(e) => { const x = e.target.value; setOtherSuffix(x === '*'); if (x !== '*') pickSuffix(x); }} title="Ký tự thứ 10 theo quy tắc mã hàng: K chia giá · M khuyến mại · Q kẹp quà · T có tem; hoặc đuôi riêng (Z, B…)">
                <option value="">Mã thường (9 ký tự)</option>
                <optgroup label="Đuôi chuẩn">{SKU_SUFFIXES.filter((x) => x.official).map((x) => <option key={x.suffix} value={x.suffix}>{x.label}</option>)}</optgroup>
                <optgroup label="Đuôi riêng đang dùng">{SKU_SUFFIXES.filter((x) => !x.official).map((x) => <option key={x.suffix} value={x.suffix}>{x.label}</option>)}</optgroup>
                <option value="*">Đuôi khác (gõ 1–3 chữ)…</option>
              </select>}
              {isNew && (otherSuffix || (suffix && !SKU_SUFFIXES.some((x) => x.suffix === suffix))) && <input className="input mono" style={{ width: 70 }} autoFocus placeholder="vd CB" maxLength={3} value={suffix} onChange={(e) => pickSuffix(e.target.value)} title="Đuôi riêng 1–3 chữ cái, ví dụ CB" />}
              {isNew && <Button type="button" size="sm" onClick={() => void genSku(v.groupCode, true)} title="Lấy mã kế tiếp theo nhóm hàng đã chọn (thay mã đang có)">Sinh mã</Button>}
              <Button type="button" variant="help" size="sm" onClick={() => setHelp(true)} title="Quy tắc mã hàng, mã biến thể, cách kiểm tra">?</Button>
            </div>
            <SkuExplanation sku={v.sku} hint={skuHint} auto={skuAuto} isNew={isNew} />
          </Field>
          <Field label="Barcode" hint="Nhiều mã cách nhau dấu /"><input className="input mono" value={v.barcode} onChange={(e) => set({ barcode: e.target.value })} /></Field>
          <ParentSkuField sku={v.sku} isNew={isNew} value={v.parentSku ?? null} onChange={(parentSku) => set({ parentSku })} />
          <Field label="Tên hàng (*)" full><input className="input" value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          {(() => {
            // Có nhóm hàng và ngành / nhãn khớp cây nhóm: chỉ hiện (một chỗ khai — nhóm hàng); chưa khớp thì vẫn chọn tay được.
            const locked = Boolean(v.groupCode && skuHint && skuHint.industryCode === v.industryCode && skuHint.brandCode === v.brandCode);
            return <>
              <Field label="Ngành hàng" hint={locked ? 'Theo nhóm hàng' : undefined}><ListPicker items={pick('industry')} value={v.industryCode ?? ''} onChange={(c) => set({ industryCode: c || null })} placeholder="Tự lấy khi chọn nhóm hàng" nameFirst disabled={locked} /></Field>
              <Field label="Nhãn hàng (Brand)" hint={locked ? 'Theo nhóm hàng — khuyến mại, hạn mức, thưởng theo nhãn dùng nhãn này' : undefined}><ListPicker items={pick('brand')} value={v.brandCode ?? ''} onChange={(c) => set({ brandCode: c || null })} placeholder="Tự lấy khi chọn nhóm hàng" nameFirst disabled={locked} /></Field>
            </>;
          })()}
          <Field label="Xuất xứ"><input className="input" value={v.origin} onChange={(e) => set({ origin: e.target.value })} /></Field>
          <Field label="Khối lượng (kg / ĐVT nhỏ nhất)"><input className="input num" value={v.weightKg ?? ''} onChange={(e) => set({ weightKg: parseNum(e.target.value) })} /></Field>
          <Field label="Ảnh (đường dẫn)" full>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <input className="input" value={v.imageUrl} onChange={(e) => { setImgBad(false); set({ imageUrl: e.target.value }); }} placeholder="https://…" style={{ flex: 1 }} />
              {v.imageUrl && !imgBad && <img src={v.imageUrl} alt="" onError={() => setImgBad(true)} style={{ height: 48, width: 48, objectFit: 'contain', border: '1px solid var(--line)', borderRadius: 4 }} />}
              {v.imageUrl && imgBad && <span className="neg" style={{ fontSize: 12 }}>Không tải được ảnh</span>}
            </div>
          </Field>
          <Field label="Mô tả" full><textarea className="input" rows={3} value={v.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="Ghi chú" full><input className="input" value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        </fieldset>
  );
}
