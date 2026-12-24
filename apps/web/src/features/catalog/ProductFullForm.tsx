/**
 * Form trọn một mặt hàng (DM10) — khai ở phần mềm kế toán làm chuẩn, hệ thống bán hàng kéo về để hiển thị / bán.
 * Gộp các màn lẻ của hệ thống bán hàng vào một chỗ, bốn thẻ:
 *   Thông tin        mã hàng (sinh theo 3 cấp nhóm + số thứ tự), tên, nhóm / ngành / nhãn, barcode, xuất xứ, khối lượng,
 *                    ảnh, mô tả, ghi chú
 *   ĐVT & giá bán    đơn vị tính + tỉ lệ quy đổi (tỉ lệ 1 = đơn vị nhỏ nhất, chọn đơn vị bán chính) và giá theo từng đơn vị ở
 *                    bảng giá công ty + các bảng giá chi nhánh (thêm cột bảng giá cần khai; nút điền theo tỉ lệ)
 *   Trạng thái       hàng chính (chỉ bán theo giá công ty), sữa < 24 tháng, không được bán, BIT1, đang theo dõi
 *   Kế toán          thuế suất GTGT (tự đặt mã VAT ra / vào chuẩn; mã chi tiết gập lại), thuế TTĐB, nhóm hạch toán.
 *                    Không chịu thuế (KCT) là một lựa chọn thuế suất — máy chủ suy cờ KCT từ mã VAT ra.
 * Lưu một lần: PUT /api/v1/catalog/products/:sku (đơn vị tính thay cả bộ; ô giá để trống = chưa khai giá).
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { ErrorBox, Field, Loading, Modal, useViewAgain, Button, Alert, Tabs, Tab } from '@/components/ui';
import { ListPicker } from '@/components/pickers';
import { HelpDrawer } from '@/components/HelpDrawer';
import { PRODUCT_TABS } from '../../domains/product-tabs';
import { useEnabledModules } from '../../layout/useAppMenu';
import { UnitConversions, UnitSalePrices } from './UnitPrices';
import { skuInfo, variantName } from '@ketoan/contracts/purchasing';
import type { SkuPreview } from './product-form-common';
import { SkuSuffixPicker } from './ProductCodeFields';
import { type FullProduct, type ClassKind, type Unit, parseNum } from './product-full-common';
import { ProductNameFields } from './ProductNameFields';

export interface ItemClassLite { code: string; name: string; parentCode: string | null; isActive: boolean; skuCode?: string }
interface PostingGroup { code: string; name: string }
interface TaxCode { code: string; name: string; direction: string; isActive: boolean }
interface PriceList { code: string; name: string; isCompany: boolean; isActive: boolean; branchCodes: string[] }

const EMPTY: FullProduct = {
  sku: '', name: '', unit: '', note: '', groupCode: null, industryCode: null, brandCode: null, typeCode: null,
  postingGroupCode: null, taxOutCode: null, taxInCode: null, exciseRate: null, isActive: true,
  barcode: '', imageUrl: '', description: '', weightKg: null, origin: '',
  isMain: false, isUnder24m: false, noSale: false, exportAdjust: false, isKct: false, trackIdentifier: false,
  units: [{ unit: '', ratio: 1, isDefault: true, weightKg: null, note: '' }], prices: [],
};

/** Thuế suất thường dùng → cặp mã VAT ra / vào chuẩn. Mã khác (R08A, V051…) chọn ở "Mã thuế chi tiết". */
const VAT_RATES = [
  { key: '8', label: '8%', out: 'R08', in: 'V08' },
  { key: '10', label: '10%', out: 'R10', in: 'V10' },
  { key: '5', label: '5%', out: 'R05', in: 'V05' },
  { key: '0', label: '0% (hàng xuất khẩu)', out: 'R00', in: 'V00' },
  { key: 'kct', label: 'Không chịu thuế GTGT (KCT)', out: 'KCT', in: 'V13K' },
];

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '' : n.toLocaleString('vi-VN'));

/** startTab / startEditing: mở thẳng một thẻ ở chế độ sửa (ví dụ "+ĐVT" trên phiếu mua mở thẻ ĐVT). */
export function ProductFullForm({ sku, initial, initialSuffix = '', classes, groupPath, onClose, startTab, startEditing }: {
  sku: string | null; // null = thêm mới
  initial?: Partial<FullProduct>;
  /** Tạo mã biến thể: đuôi mã đặt sẵn (K, M, Q, T, Z…). */
  initialSuffix?: string;
  classes: Record<ClassKind, ItemClassLite[]>;
  groupPath: (c: string | null) => string;
  onClose: () => void;
  startTab?: string;
  startEditing?: boolean;
}) {
  const qc = useQueryClient();
  const isNew = sku === null;
  const [tab, setTab] = useState<string>(startTab ?? 'info');
  const enabled = useEnabledModules();
  const extraTabs = PRODUCT_TABS.filter((t) => !enabled || enabled.has(t.module));
  const [v, setV] = useState<FullProduct>({ ...EMPTY, ...initial });
  const [shownLists, setShownLists] = useState<string[]>([]);
  const [skuHint, setSkuHint] = useState<SkuPreview | null>(null);
  const [skuErr, setSkuErr] = useState('');
  // Mã tự sinh theo nhóm (auto) hay người dùng gõ tay (không ghi đè mã gõ tay khi đổi nhóm). Đuôi mã: K/M/Q/T hoặc đuôi riêng.
  const [skuAuto, setSkuAuto] = useState(!initial?.sku);
  const [suffix, setSuffix] = useState(initialSuffix);
  const [variant, setVariant] = useState<string | null>(null);
  const [chooseVariant, setChooseVariant] = useState(false);
  const [otherSuffix, setOtherSuffix] = useState(false);
  const [help, setHelp] = useState(false);
  const [imgBad, setImgBad] = useState(false);
  const [taxDetail, setTaxDetail] = useState(false);
  const set = (p: Partial<FullProduct>) => setV((x) => ({ ...x, ...p }));

  const loaded = useQuery({ queryKey: ['catalog-product', sku], queryFn: () => api.get<FullProduct>(`/api/v1/catalog/products/${encodeURIComponent(sku!)}`), enabled: !isNew });
  const lists = useQuery({ queryKey: ['price-lists'], queryFn: () => api.get<PriceList[]>('/api/v1/catalog/price-lists'), staleTime: 60_000 }).data ?? [];
  const taxes = useQuery({ queryKey: ['tax-codes'], queryFn: () => api.get<TaxCode[]>('/api/v1/tax-codes'), staleTime: 60_000 }).data ?? [];
  const pgroups = useQuery({ queryKey: ['groups'], queryFn: () => api.get<PostingGroup[]>('/api/v1/posting/groups'), staleTime: 60_000 }).data ?? [];

  useEffect(() => {
    if (!loaded.data) return;
    const d = loaded.data;
    setV({ ...d, units: d.units.length ? d.units : [{ unit: d.unit || '', ratio: 1, isDefault: true, weightKg: null, note: '' }] });
  }, [loaded.data]);

  // Cột giá hiện sẵn: bảng giá công ty + bảng giá đã có giá cho mặt hàng này.
  const company = lists.find((l) => l.isCompany);
  useEffect(() => {
    // Lấy theo dữ liệu vừa tải (v chưa kịp cập nhật trong cùng lượt vẽ).
    const has = new Set([...(loaded.data?.prices ?? []), ...v.prices].map((p) => p.priceListCode));
    setShownLists((cur) => {
      const want = [...(company ? [company.code] : []), ...lists.filter((l) => !l.isCompany && has.has(l.code)).map((l) => l.code)];
      return [...new Set([...want, ...cur])];
    });
  }, [lists, company, loaded.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const priceOf = (list: string, unit: string) => v.prices.find((p) => p.priceListCode === list && p.unit === unit);
  const setPrice = (list: string, unit: string, price: number | null) => setV((x) => {
    const rest = x.prices.filter((p) => !(p.priceListCode === list && p.unit === unit));
    const old = priceOf(list, unit);
    return { ...x, prices: [...rest, { priceListCode: list, unit, price, isDefaultUnit: old?.isDefaultUnit ?? false, note: old?.note ?? '' }] };
  });
  const setUnit = (i: number, p: Partial<Unit>) => setV((x) => {
    const units = x.units.map((u, j) => (j === i ? { ...u, ...p } : { ...u, ...(p.isDefault ? { isDefault: false } : {}), ...(p.isPurchaseDefault ? { isPurchaseDefault: false } : {}) }));
    // Đổi tên đơn vị: dời giá theo tên mới.
    const prices = p.unit !== undefined ? x.prices.map((pr) => (pr.unit === x.units[i]!.unit ? { ...pr, unit: p.unit! } : pr)) : x.prices;
    return { ...x, units, prices };
  });

  /**
   * Chọn nhóm hàng (cây ngành → nhãn → nhóm, quy tắc mã hàng) là đủ: ngành, nhãn tự lấy theo cây (mã ngành = mã nhóm
   * cấp 1, mã nhãn = mã nhóm cấp 2); mặt hàng mới thì mã hàng tự sinh (ngành + nhãn + nhóm + số thứ tự). Mã SKU của nhóm
   * chưa khai thì máy chủ tự suy từ mã đang có / tự cấp số kế tiếp.
   */
  const fromGroup = (r: Pick<SkuPreview, 'industryCode' | 'brandCode'>) => ({
    ...(classes.industry.some((c) => c.code === r.industryCode) ? { industryCode: r.industryCode } : {}),
    ...(classes.brand.some((c) => c.code === r.brandCode) ? { brandCode: r.brandCode } : {}),
  });
  /** Mã thường (9 ký tự) của một mã — bỏ chữ đuôi nếu có. */
  const baseOf = (x: string) => skuInfo(x).base || x;
  /**
   * Sinh mã theo nhóm. force = bấm "Sinh mã" (luôn lấy mã mới); không force (đổi nhóm) thì chỉ thay khi mã đang là mã tự sinh /
   * còn trống — mã gõ tay giữ nguyên. Lỗi (chọn nhóm chưa tới cấp 3…) thì xoá mã tự sinh cũ và ngành / nhãn đã tự điền theo
   * nhóm trước, không để lại số cũ gây nhầm.
   */
  const genSku = async (groupCode = v.groupCode, force = false) => {
    setSkuErr('');
    const prev = skuHint;
    setSkuHint(null);
    const clearOld = () => set({ ...((skuAuto || force) && isNew ? { sku: '' } : {}), ...(prev && v.industryCode === prev.industryCode ? { industryCode: null } : {}), ...(prev && v.brandCode === prev.brandCode ? { brandCode: null } : {}) });
    if (!groupCode) { clearOld(); return setSkuErr('Chọn nhóm hàng (tới nhóm sản phẩm — cấp 3) trước'); }
    try {
      const r = await api.get<SkuPreview>('/api/v1/catalog/next-sku', { groupCode });
      setSkuHint(r);
      const take = isNew && (force || skuAuto || !v.sku.trim());
      set({ ...(take ? { sku: r.sku + suffix } : {}), ...fromGroup(r) });
      if (take) setSkuAuto(true);
    } catch (e) { setSkuErr(errorText(e)); clearOld(); }
  };
  const pickGroup = (c: string) => { set({ groupCode: c || null }); void genSku(c || null); };
  const pickSuffix = (x: string) => { const sf = x.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3); setSuffix(sf); if (v.sku.trim()) set({ sku: baseOf(v.sku.trim()) + sf, ...(v.name.trim() && !suffix ? { name: variantName(v.name, sf) } : {}) }); };
  // Danh sách nhóm: chỉ nhóm sản phẩm (cấp 3 trở xuống) — không chọn nhầm ngành / nhãn (cấp 1, 2).
  const depth = useMemo(() => {
    const by = new Map(classes.group.map((c) => [c.code, c]));
    const d = new Map<string, number>();
    const of = (code: string, seen = new Set<string>()): number => {
      if (d.has(code)) return d.get(code)!;
      const c = by.get(code);
      if (!c || seen.has(code)) return 0;
      seen.add(code);
      const root = !c.parentCode;
      const n = root ? (/^nhóm hàng$/i.test(c.name.trim()) ? 0 : 1) : of(c.parentCode!, seen) + 1;
      d.set(code, n);
      return n;
    };
    classes.group.forEach((c) => of(c.code));
    return d;
  }, [classes.group]);

  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: () => {
      const units = v.units.filter((u) => u.unit.trim()).map((u) => ({ unit: u.unit.trim(), ratio: Number(u.ratio), isDefault: u.isDefault, isPurchaseDefault: Boolean(u.isPurchaseDefault), weightKg: u.weightKg, note: u.note }));
      const unitNames = new Set(units.map((u) => u.unit));
      const prices = v.prices.filter((p) => unitNames.has(p.unit)).map((p) => ({ priceListCode: p.priceListCode, unit: p.unit, price: p.price, isDefaultUnit: p.isDefaultUnit, note: p.note }));
      const { sku: _s, unit: _u, units: _us, prices: _ps, ...rest } = v;
      return api.put<FullProduct>(`/api/v1/catalog/products/${encodeURIComponent(v.sku.trim())}${isNew ? '?new=1' : ''}`, { ...rest, units, prices });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['products'] });
      void qc.invalidateQueries({ queryKey: ['catalog-product'] });
      void qc.invalidateQueries({ queryKey: ['price-lists'] });
      void qc.invalidateQueries({ queryKey: ['item-classes'] });
      void qc.invalidateQueries({ queryKey: ['unit-names'] });
      if (isNew) onClose(); else viewAgain[1]();
    },
  });

  const vatRate = VAT_RATES.find((r) => r.out === v.taxOutCode && (r.in === v.taxInCode || !v.taxInCode));
  const pick = (k: ClassKind) => classes[k].filter((c) => (c.isActive && (k !== 'group' || (depth.get(c.code) ?? 0) >= 3)) || c.code === v[`${k}Code` as const]).map((c) => ({ code: c.code, name: k === 'group' ? groupPath(c.code) : c.name }));
  const tabBtn = (k: typeof tab, label: string) => <Tab key={k} active={tab === k} onClick={() => setTab(k)}>{label}</Tab>;
  const flag = (k: 'isMain' | 'isUnder24m' | 'noSale' | 'exportAdjust' | 'isActive', label: string, hint: string) => (
    <label className="checkbox" style={{ alignItems: 'flex-start', display: 'flex', gap: 8, padding: '6px 0' }}>
      <input type="checkbox" checked={Boolean(v[k])} onChange={(e) => set({ [k]: e.target.checked } as Partial<FullProduct>)} />
      <span><b>{label}</b><br /><span className="muted" style={{ fontSize: 12 }}>{hint}</span></span>
    </label>
  );

  if (!isNew && loaded.isLoading) return <Modal key="posting" wide title="Mặt hàng" onClose={onClose} footer={null}><Loading /></Modal>;

  return (<>
    <Modal key="form" viewAgain={viewAgain} viewFirst={!isNew && !startEditing} wide title={isNew ? 'Thêm mặt hàng' : `Mặt hàng ${v.sku} — ${v.name}`} onClose={onClose}
      footer={<>
        {!isNew && <Button data-view-ok style={{ marginRight: 'auto' }} title="Tạo mã mới = mã này + chữ đuôi (K chia giá, M khuyến mại, Q kẹp quà, T có tem, Z / B…): chép nhóm, nhãn, ĐVT, thuế; tên đặt theo quy định" onClick={() => setChooseVariant(true)}>Tạo mã biến thể…</Button>}
        <Button variant="primary" disabled={save.isPending || !v.sku.trim() || !v.name.trim()} onClick={() => save.mutate()}>Ghi</Button><Button onClick={onClose}>Thoát</Button></>}>
      <ErrorBox error={loaded.error ? errorText(loaded.error) : null} />
      <Tabs className="full" style={{ marginBottom: 8 }}>
                  {tabBtn('info', 'Thông tin')}{tabBtn('units', `Đơn vị tính (${v.units.filter((u) => u.unit.trim()).length})`)}{tabBtn('status', 'Trạng thái')}{tabBtn('acc', 'Kế toán')}{extraTabs.map((t) => tabBtn(t.key, t.label))}{tabBtn('prices', 'Giá bán')}
                  <span className="spacer" style={{ flex: 1 }} />
                  <Button type="button" variant="help" size="sm" onClick={() => setHelp(true)} title="Cách khai mặt hàng, ĐVT, giá, sinh mã hàng">? Hướng dẫn</Button>
                </Tabs>
      {help && <HelpDrawer guideKey="products" onClose={() => setHelp(false)} />}

      {tab === 'info' && (
        <ProductNameFields pick={pick} v={v} pickGroup={pickGroup} skuErr={skuErr} isNew={isNew} set={set} setSkuAuto={setSkuAuto} otherSuffix={otherSuffix} suffix={suffix} setOtherSuffix={setOtherSuffix} pickSuffix={pickSuffix} genSku={genSku} setHelp={setHelp} skuHint={skuHint} skuAuto={skuAuto} setImgBad={setImgBad} imgBad={imgBad} />
      )}

      {tab === 'units' && (
        <UnitConversions units={v.units} onUnit={setUnit}
          onAdd={(u) => set({ units: [...v.units, u] })}
          onRemove={(i) => setV((x) => ({ ...x, units: x.units.filter((_, j) => j !== i), prices: x.prices.filter((p) => p.unit !== x.units[i]!.unit) }))} />
      )}
      {tab === 'prices' && <UnitSalePrices units={v.units} prices={v.prices} lists={lists} shown={shownLists} setShown={setShownLists} setPrice={setPrice} />}

      {extraTabs.filter((t) => t.key === tab).map((t) => <t.Component key={t.key} sku={isNew ? '' : v.sku} name={v.name} units={v.units.map((u) => u.unit.trim()).filter(Boolean)} />)}

      {tab === 'status' && (
        <fieldset className="fgroup">
          <legend>Trạng thái bán / xuất</legend>
          <div className="full">
            {flag('isMain', 'Hàng chính', 'Bán theo giá bảng giá công ty, không lấy giá chi nhánh. Bỏ tích: ưu tiên giá chi nhánh rồi tới giá công ty.')}
            {flag('isUnder24m', 'Sữa cho trẻ dưới 24 tháng (Luật thuế)', 'Nghiêm cấm mọi chương trình khuyến mại cho mặt hàng này.')}
            {flag('noSale', 'Không được bán (vật tư chỉ nhập)', 'Không hiện ở màn bán hàng; chỉ nhập kho / dùng nội bộ.')}
            {flag('exportAdjust', 'Được xuất điều chỉnh dù vẫn bán (BIT1)', 'Cho phép lập phiếu xuất điều chỉnh với mặt hàng đang bán.')}
            {flag('isActive', 'Đang theo dõi (đang dùng)', 'Bỏ tích để ngừng mặt hàng (không xoá dữ liệu cũ).')}
          </div>
        </fieldset>
      )}

      {tab === 'acc' && (
        <fieldset className="fgroup">
          <legend>Kế toán</legend>
          <Field label="Thuế suất GTGT" hint={vatRate ? `Mã VAT ra ${v.taxOutCode} · vào ${v.taxInCode ?? '(trống)'}` : v.taxOutCode ? `Đang dùng mã riêng: ra ${v.taxOutCode} · vào ${v.taxInCode ?? '(trống)'} — sửa ở Mã thuế chi tiết` : 'Chưa khai thuế suất'}>
            <select className="select input" value={vatRate?.key ?? (v.taxOutCode ? 'other' : '')} onChange={(e) => {
              const r = VAT_RATES.find((x) => x.key === e.target.value);
              if (r) set({ taxOutCode: r.out, taxInCode: r.in }); else if (!e.target.value) set({ taxOutCode: null, taxInCode: null });
            }}>
              <option value="">(chưa khai)</option>
              {VAT_RATES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
              {!vatRate && v.taxOutCode && <option value="other">Mã riêng: {v.taxOutCode}</option>}
            </select>
          </Field>
          <Field label="Nhóm hạch toán" hint="Quyết định tài khoản kho, giá vốn, doanh thu; trống = nhóm mặc định">
            <select className="select input" value={v.postingGroupCode ?? ''} onChange={(e) => set({ postingGroupCode: e.target.value || null })}>
              <option value="">(Nhóm mặc định)</option>{pgroups.map((g) => <option key={g.code} value={g.code}>{g.code} — {g.name}</option>)}
            </select>
          </Field>
          <div className="full">
            <Button type="button" size="xs" onClick={() => setTaxDetail((x) => !x)}>{taxDetail ? '▾' : '▸'} Mã thuế chi tiết (kế toán){v.exciseRate ? ` · TTĐB ${v.exciseRate}%` : ''}</Button>
          </div>
          {taxDetail && (
            <>
              <Field label="Mã VAT ra"><select className="select input" value={v.taxOutCode ?? ''} onChange={(e) => set({ taxOutCode: e.target.value || null })}><option value="">(trống)</option>{taxes.filter((t) => t.direction === 'output' && (t.isActive || t.code === v.taxOutCode)).map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}</select></Field>
              <Field label="Mã VAT vào"><select className="select input" value={v.taxInCode ?? ''} onChange={(e) => set({ taxInCode: e.target.value || null })}><option value="">(trống)</option>{taxes.filter((t) => t.direction === 'input' && (t.isActive || t.code === v.taxInCode)).map((t) => <option key={t.code} value={t.code}>{t.code} — {t.name}</option>)}</select></Field>
              <Field label="Thuế tiêu thụ đặc biệt (%)" hint="Chỉ hàng chịu thuế TTĐB (rượu, bia, nước ngọt có đường…). Sữa, bỉm, đồ dùng: để trống."><input className="input num" value={v.exciseRate ?? ''} onChange={(e) => set({ exciseRate: parseNum(e.target.value) })} /></Field>
            </>
          )}
          {classes.type.length > 0 && <Field label="Loại hàng"><ListPicker items={pick('type')} value={v.typeCode ?? ''} onChange={(c) => set({ typeCode: c || null })} placeholder="Bấm để chọn" nameFirst /></Field>}
        </fieldset>
      )}
      {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
    </Modal>
    {chooseVariant && <SkuSuffixPicker base={baseOf(v.sku)} name={v.name} onClose={() => setChooseVariant(false)} onPick={(sf) => { setChooseVariant(false); setVariant(sf); }} />}
    {/* Form mã biến thể đặt NGOÀI và SAU form đang xem: nằm trên, nhận phím; form xem khoá mọi ô / nút bên trong nó. */}
    {variant && <ProductFullForm sku={null} classes={classes} groupPath={groupPath} initialSuffix={variant} onClose={() => setVariant(null)}
      initial={{ ...v, sku: baseOf(v.sku) + variant, name: variantName(v.name, variant), barcode: '', prices: [] }} />}
  </>);
}
