/** Trạng thái và thao tác của phiếu mua (hook). Giao diện: PurchaseForm.tsx. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { TAX_RATE, autoLineType, computeDoc, defaultUnitFor, orderProgress, orderReconcile, priceFor, promoBoard, ratioOf, receiptFromOrder, skuInfo, syncGifts, type LineType, type PDoc, type PLine, type ProductUnit, type PromoRow, type SupplierProduct, type Check, type TraceItem } from '@ketoan/contracts/purchasing';
import { useQuery } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { openNextInEdit } from '@/components/ui';
import { GOODS_KINDS, P, lastUsed, today, purchaseApi, useBrands, useNames, useSupplierBrands, vnd, type Analysis, type StoredDoc } from '../data';
import { dmy } from '../common';
import { type CatalogItem } from '../components/ProductPicker';
import { type ImportedLine } from './purchaseLineExcel';
import { stockSnapshot, useHierarchy, useNeedOf } from '../max-stock/api';
import { type SupplierOrderInfo } from './SupplierOrderPreview';
import { invoiceApi, receiptPartsFromInvoice } from '../invoices/api';
import { type PurchaseFormProps, type Tab, type CatalogProduct, newKey, fmt } from './purchase-form-common';

/** Trạng thái và thao tác của phiếu mua: dữ liệu phiếu, phân tích từ máy chủ, sửa dòng, ghi, duyệt, huỷ. Giao diện ở PhieuMuaForm. */
export function usePurchaseForm({ value, data, onClose, onSaved, onOpen }: PurchaseFormProps) {
  const [v, setV] = useState<PDoc>(value);
  const [stored, setStored] = useState<StoredDoc | undefined>(data.docs.find((d) => d.id === value.id));
  const [a, setA] = useState<Analysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [tab, setTab] = useState<Tab>(GOODS_KINDS.includes(value.kind) ? 'lines' : 'accounting');
  // Đầu phiếu thu gọn được thành một dòng tóm tắt — nhường chỗ cho bảng hàng. Phiếu có từ 4 dòng hàng thì mở ra đã thu gọn.
  const [headOpen, setHeadOpen] = useState(() => value.lines.filter((l) => l.sku).length < 4);
  const autoFolded = useRef(value.lines.filter((l) => l.sku).length >= 4);
  useEffect(() => { if (!autoFolded.current && v.lines.filter((l) => l.sku).length >= 4) { autoFolded.current = true; setHeadOpen(false); } }, [v.lines]);
  const [selKey, setSelKey] = useState<string>(value.lines.find((l) => l.lineType === 'buy')?.lineKey ?? '');
  const [payDate, setPayDate] = useState('');
  const [help, setHelp] = useState(false);
  const [fill, setFill] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pickGoods, setPickGoods] = useState<{ text: string; lineType: LineType } | null>(null);
  const [promoOpen, setPromoOpen] = useState(false);
  const [excelLines, setExcelLines] = useState(false);
  const [promoNote, setPromoNote] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [dirty, setDirty] = useState(false);
  const names = useNames();
  const brands = useBrands(data.policies);
  const supplierBrands = useSupplierBrands(v.partnerCode || undefined);
  // Phiếu đã duyệt / huỷ: chỉ xem. Phiếu đã ghi (nháp, chờ duyệt): mở ở chế độ xem, bấm "Sửa" mới sửa; Gửi duyệt / Duyệt
  // vẫn bấm được khi đang xem (không đổi nội dung phiếu).
  const frozen = v.status === 'approved' || v.status === 'cancelled';
  const [viewing, setViewing] = useState(!value.id.startsWith('new-') && !frozen);
  const readOnly = frozen || viewing;
  useEffect(() => {
    if (!viewing || frozen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'F2') { e.preventDefault(); setViewing(false); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [viewing, frozen]);
  // Mặt hàng chưa khai đủ ĐVT: mở form mặt hàng ngay trên phiếu, khai xong tải lại ĐVT của mã.
  const [productSku, setProductSku] = useState<string | null>(null);
  const [supplierPreview, setSupplierPreview] = useState(false);
  const hier = useHierarchy();
  const branchWhs = hier.data?.branches.find((b) => b.code === v.branchCode)?.warehouses ?? [];
  // PHÂN KHO: phiếu có hàng ra / vào kho (trừ đơn đặt — đơn dùng "Giao tại kho") chọn MỘT phân kho ở đầu phiếu, mọi dòng đi theo.
  // Mặc định = kho mặc định của chi nhánh; đổi chi nhánh mà kho cũ không thuộc chi nhánh mới thì về kho mặc định của chi nhánh mới.
  const showKho = ['receipt', 'return', 'exchange', 'gift_in', 'gift_out'].includes(v.kind);
  const activeWhs = branchWhs.filter((w) => w.isActive || w.code === v.warehouseCode);
  const defaultWh = (branchWhs.find((w) => w.isDefault && w.isActive) ?? (branchWhs.filter((w) => w.isActive).length === 1 ? branchWhs.find((w) => w.isActive) : undefined))?.code ?? '';
  useEffect(() => {
    // Đơn đặt: "Giao tại kho" điền sẵn kho mặc định THẬT của chi nhánh (ghi rõ mã · tên), không để chữ "Kho mặc định" chung chung.
    if (v.kind !== 'order' || readOnly || !hier.data || !v.branchCode) return;
    if (v.deliveryWarehouse && branchWhs.some((w) => w.code === v.deliveryWarehouse)) return;
    if ((v.deliveryWarehouse ?? '') !== defaultWh) setV((x) => ({ ...x, deliveryWarehouse: defaultWh || undefined }));
  }, [v.kind, readOnly, hier.data, v.branchCode, v.deliveryWarehouse, defaultWh]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!showKho || readOnly || !hier.data || !v.branchCode) return;
    if (v.warehouseCode && branchWhs.some((w) => w.code === v.warehouseCode)) return;
    if ((v.warehouseCode ?? '') !== defaultWh) setV((x) => ({ ...x, warehouseCode: defaultWh || undefined }));
  }, [showKho, readOnly, hier.data, v.branchCode, v.warehouseCode, defaultWh]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Thông tin NCC + nơi giao cho mẫu đơn gửi NCC. */
  const supplierOrderInfo = (): SupplierOrderInfo => {
    const p = names.partner(v.partnerCode) as { name?: string; address?: string | null; phone?: string | null } | undefined;
    const w = branchWhs.find((x) => x.code === v.deliveryWarehouse);
    return { code: v.partnerCode, name: p?.name ?? names.partnerName(v.partnerCode), address: p?.address ?? '', phone: p?.phone ?? '', branchName: names.branchName(v.branchCode), warehouse: w ? `${w.name} (${w.code})` : undefined };
  };
  const closeProduct = async () => {
    const sku = productSku; setProductSku(null);
    if (!sku) return;
    const u = await purchaseApi.units([sku]).catch(() => ({} as Record<string, ProductUnit[]>));
    setExtra((x) => ({ ...x, units: { ...x.units, ...u } }));
    setV((x) => ({ ...x })); // phân tích lại với ĐVT mới
  };
  const isGoods = GOODS_KINDS.includes(v.kind);
  const isGiftDoc = v.kind === 'gift_in' || v.kind === 'gift_out';
  // Ngày nghỉ lễ (MH12): hạn "N ngày làm việc" bỏ cả ngày lễ — trùng với hạn máy chủ tính (tab Hạn trả tiền, hạn lưu vào phiếu).
  const settings = useQuery({ queryKey: ['purchasing', 'settings'], queryFn: () => api.get<{ holidays: string[] }>(`${P}/settings`), staleTime: 300_000 });
  const holidays = settings.data?.holidays;
  const set = (p: Partial<PDoc>) => { setV((x) => ({ ...x, ...p })); setDirty(true); };
  const setLine = (key: string, p: Partial<PLine>) => { setV((x) => ({ ...x, lines: x.lines.map((l) => (l.lineKey === key ? { ...l, ...p } : l)) })); setDirty(true); };

  // Máy chủ phân tích sau mỗi lần sửa (chờ 400 ms ngừng gõ); phiếu đã duyệt chỉ phân tích một lần.
  const seqRef = useRef(0);
  useEffect(() => {
    if (!v.partnerCode || !v.branchCode || !v.docDate) { setA(null); return; }
    const my = ++seqRef.current;
    const t = setTimeout(() => {
      setAnalyzing(true);
      purchaseApi.analyze(v).then((r) => { if (my === seqRef.current) { setA(r); setErr(''); } }).catch((e) => { if (my === seqRef.current) setErr(errorText(e)); }).finally(() => { if (my === seqRef.current) setAnalyzing(false); });
    }, 400);
    return () => clearTimeout(t);
  }, [v]);

  // Giá mua & ĐVT: lấy ngay khi chọn mã (chưa chờ phân tích) + bản máy chủ trả về trong phân tích.
  const [extra, setExtra] = useState<{ prices: SupplierProduct[]; units: Record<string, ProductUnit[]> }>({ prices: [], units: {} });
  const prices = useMemo(() => { const own = a?.prices ?? []; return [...own, ...extra.prices.filter((x) => !own.some((o) => o.id === x.id))]; }, [a, extra]);
  const unitsOf = (sku: string) => a?.units[sku] ?? extra.units[sku] ?? [];
  // ĐVT của các mã (giá vốn thực tế / ĐVT quy về ĐVT nhỏ nhất — mua Thùng + quà Lon vẫn đúng).
  const allUnits = useMemo(() => ({ ...extra.units, ...(a?.units ?? {}) }), [a, extra]);
  const calc = useMemo(() => computeDoc(v, data.policies, { holidays: holidays ?? [], units: allUnits }), [v, data.policies, holidays, allUnits]);
  // Lấy dòng hàng từ hoá đơn NCC đã nhập ở MH22 (cùng NCC): thay dòng hàng hiện có (hỏi trước), ghi số / ngày hoá đơn, giá chưa thuế.
  const invQ = useQuery({ queryKey: ['purchasing', 'invoices', v.partnerCode, 'for-receipt'], enabled: v.kind === 'receipt' && !readOnly && Boolean(v.partnerCode), staleTime: 30_000, queryFn: () => invoiceApi.list({ partnerCode: v.partnerCode, status: 'active' }) });
  const supplierInvoices = (invQ.data ?? []).filter((x) => x.state !== 'cancelled');
  const [fromInv, setFromInv] = useState<{ busy: boolean; note: string }>({ busy: false, note: '' });
  /** Hộp chọn chứng từ đang mở: đơn đặt / hoá đơn NCC / phiếu nhập gốc. */
  const [chon, setChon] = useState<'order' | 'invoices' | 'receipt' | null>(null);
  /** Hoá đơn còn dòng chưa nhận diện mã: mở hộp hoá đơn để chọn mã ngay (dứt điểm — phần mềm học), ghi xong mới điền phiếu. */
  const [invoicePrompt, setInvoicePrompt] = useState<{ id: string; count: number } | null>(null);
  const takeInvoice = async (id: string, after?: 'fixed') => {
    if (!after && v.lines.some((l) => l.sku) && !window.confirm('Thay các dòng hàng đang có bằng dòng của hoá đơn NCC?')) return;
    setFromInv({ busy: true, note: '' });
    try {
      const r = await receiptPartsFromInvoice(id);
      if (r.unmatched && !after) { setFromInv({ busy: false, note: '' }); openNextInEdit(); setInvoicePrompt({ id, count: r.unmatched }); return; }
      set({ invoice: r.invoice, priceIncludesVat: false, lines: r.lines });
      setTab('lines');
      setFromInv({ busy: false, note: r.unmatched ? `${r.unmatched} dòng hoá đơn chưa nhận diện mã nên chưa đưa vào — chọn mã ở MH22 rồi lấy lại` : '' });
    } catch (e) { setFromInv({ busy: false, note: errorText(e) }); }
  };
  const fixedOf = (l: { sku: string; unit: string }) => priceFor(prices, { date: v.docDate, partnerCode: v.partnerCode || undefined, sku: l.sku, unit: l.unit }, unitsOf(l.sku));
  /** Đổi ĐVT của dòng: đơn giá quy đổi theo tỉ lệ (Thùng 48 hộp → Hộp chia 48). */
  const changeUnit = (l: PLine, unit: string) => { const us = unitsOf(l.sku); setLine(l.lineKey, { unit, ...(l.price > 0 && us.length ? { price: Math.round((l.price / ratioOf(us, l.unit)) * ratioOf(us, unit)) } : {}) }); };
  // Phiếu đã duyệt / đã huỷ: khung Kiểm tra hiện kết quả CHỐT lúc duyệt (không còn "chặn duyệt" — đã duyệt rồi, kể cả duyệt ngoại lệ).
  const closed = v.status === 'approved' || v.status === 'cancelled';
  const checks: Check[] = closed
    ? [...(stored?.override ? [{ level: 'info' as const, code: 'override', text: `Đã duyệt ngoại lệ bởi ${stored.override.by}: ${stored.override.reason}` }] : []), ...((stored?.checks ?? a?.checks ?? []) as Check[]).map((c) => ({ ...c, blocking: false }))]
    : a?.checks ?? [];
  const blocking = closed ? [] : a?.blocking ?? [];
  const sel = calc.lines.find((l) => l.lineKey === selKey);
  const lineLevel = (key: string) => (checks.some((c) => c.lineKey === key && c.level === 'error') ? 'bad' : checks.some((c) => c.lineKey === key && c.level === 'warn') ? 'warn' : '');
  const partnerDocs = data.docs.filter((d) => d.partnerCode === v.partnerCode && d.id !== v.id && d.status === 'approved');
  const orders = partnerDocs.filter((d) => d.kind === 'order');
  const receipts = partnerDocs.filter((d) => d.kind === 'receipt');

  /** Chọn mã hàng → tên, ĐVT, thuế đầu vào từ danh mục; đơn giá gợi ý = giá cố định (quy về loại giá của phiếu). */
  const pickSku = async (key: string, sku: string, lt?: LineType, wantUnit?: string) => {
    setLine(key, { sku });
    setSelKey(key);
    if (!sku) return;
    try {
      const [p, sp] = await Promise.all([
        api.get<CatalogProduct>(`/api/v1/catalog/products/${encodeURIComponent(sku)}`),
        purchaseApi.supplierProducts({ sku, ...(v.partnerCode ? { partnerCode: v.partnerCode, withGeneral: true } : {}) }).catch(() => ({ rows: [] as SupplierProduct[], units: {} as Record<string, ProductUnit[]> })),
      ]);
      setExtra((x) => ({ prices: [...x.prices.filter((r) => r.sku !== sku), ...sp.rows], units: { ...x.units, ...sp.units } }));
      const us = sp.units[sku] ?? [];
      const unit = (wantUnit && us.find((u) => u.unit.toLowerCase() === wantUnit.toLowerCase())?.unit) || defaultUnitFor(us, sp.rows, v.partnerCode, sku, p.unit);
      const taxCode = p.taxInCode ?? 'V08';
      const line = v.lines.find((l) => l.lineKey === key);
      const isBuy = (lt ?? line?.lineType) === 'buy';
      const fixed = priceFor(sp.rows, { date: v.docDate, partnerCode: v.partnerCode || undefined, sku, unit }, us);
      const rate = TAX_RATE[taxCode] ?? 0;
      const conv = (price: number, inc: boolean) => (inc === v.priceIncludesVat ? price : inc ? Math.round(price / (1 + rate / 100)) : Math.round(price * (1 + rate / 100)));
      const price = isBuy && fixed ? conv(fixed.price, fixed.row.priceIncludesVat) : line?.price ?? 0;
      const kind = skuInfo(sku).kind;
      // Tên, ĐVT, thuế suất, nhãn: theo danh mục mặt hàng (không sửa tay trên phiếu).
      // Mặt hàng của NCC: ghi chú khai sẵn tự điền vào ghi chú dòng (dòng chưa ghi), kèm mã / tên hàng bên NCC.
      const own = v.partnerCode ? sp.rows.find((r) => r.partnerCode === v.partnerCode && r.sku === sku && (r.note || r.supplierSku || r.supplierName)) : undefined;
      const meta = { sku, name: p.name, unit, taxCode, brandCode: p.brandCode ?? undefined, ...(own ? { supplierSku: own.supplierSku || line?.supplierSku, supplierName: own.supplierName || line?.supplierName, ...(!line?.note && own.note ? { note: own.note } : {}) } : {}) };
      if (kind === 'promo' || kind === 'gift') setLine(key, { ...meta, price: 0, lineType: 'gift_consumer' });
      else setLine(key, { ...meta, price, lineType: isBuy || price > 0 ? 'buy' : autoLineType(sku, 0, { policies: data.policies, date: v.docDate, partnerCode: v.partnerCode, branchCode: v.branchCode }) });
    } catch { /* mã chưa có trong danh mục hàng */ }
  };
  /** Nhập dòng hàng từ Excel: thêm dòng, tên / thuế / nhãn / ĐVT mặc định / giá NCC lấy như khi chọn mã, rồi ghi đè các cột tệp có ghi. */
  const importLines = async (rows: ImportedLine[]) => {
    setExcelLines(false);
    // Giá trong tệp ghi rõ gồm / chưa thuế khác loại giá của phiếu → quy đổi theo thuế suất mua vào của mặt hàng.
    const tax = new Map((rows.some((r) => r.priceIncludesVat !== undefined) ? await purchaseApi.lookupProducts([...new Set(rows.map((r) => r.sku))]) : []).map((p) => [p.sku, p.taxInCode ?? 'V08']));
    rows = rows.map((r) => (r.price !== undefined && r.priceIncludesVat !== undefined && r.priceIncludesVat !== v.priceIncludesVat ? { ...r, price: toDocBasis(r.price, r.priceIncludesVat, tax.get(r.sku) ?? 'V08') } : r));
    const made = rows.map((r) => ({ key: newKey(), r, type: (isGiftDoc || r.gift ? 'gift_consumer' : 'buy') as LineType }));
    setV((x) => ({ ...x, lines: [...x.lines.filter((l) => l.sku), ...made.map(({ key, r, type }) => ({ lineKey: key, sku: r.sku, name: '', unit: r.unit ?? '', qty: r.qty, price: r.price ?? 0, taxCode: 'V08', lineType: type, ...(v.kind === 'exchange' ? { dir: 'in' as const } : {}) }))] }));
    setDirty(true); setTab('lines');
    for (let i = 0; i < made.length; i += 8) {
      await Promise.all(made.slice(i, i + 8).map(async ({ key, r, type }) => {
        await pickSku(key, r.sku, type, r.unit);
        setLine(key, { qty: r.qty, ...(r.price !== undefined ? (r.price > 0 && !r.gift ? { price: r.price, lineType: 'buy' as const } : { price: r.price }) : {}), ...(r.pct !== undefined ? { discountPct: r.pct } : {}),
          ...(r.lotNo ? { lotNo: r.lotNo } : {}), ...(r.mfgDate ? { mfgDate: r.mfgDate } : {}), ...(r.expDate ? { expDate: r.expDate } : {}) });
      }));
    }
  };
  /** Thêm mặt hàng từ bộ chọn / ô gõ mã: mã đã có (cùng loại dòng) thì cộng 1, chưa có thì thêm dòng (giá, ĐVT tự lấy). */
  const addProduct = (p: CatalogItem, lineType: LineType = 'buy') => {
    const type: LineType = isGiftDoc ? 'gift_consumer' : lineType;
    const same = v.lines.find((l) => l.sku === p.sku && l.lineType === type && !l.autoGift);
    if (same) { setLine(same.lineKey, { qty: same.qty + 1 }); setSelKey(same.lineKey); return; }
    const key = newKey();
    setV((x) => ({ ...x, lines: [...x.lines.filter((l) => l.sku), { lineKey: key, sku: p.sku, name: p.name, unit: p.unit, qty: 1, price: 0, taxCode: p.taxInCode ?? 'V08', lineType: type, brandCode: p.brandCode ?? undefined, ...(v.kind === 'exchange' ? { dir: 'in' as const } : {}) }] }));
    setDirty(true); setSelKey(key);
    void pickSku(key, p.sku, type);
  };

  /**
   * Đổi "Đơn giá nhập vào là" khi đã có đơn giá: hỏi cách đổi — OK = quy đổi đơn giá theo thuế suất từng dòng, TỔNG GIỮ NGUYÊN
   * (đơn giá đã đúng, chỉ chọn nhầm loại); Huỷ = giữ nguyên số đơn giá đang gõ (số đó vốn là loại mới), tổng tính lại.
   */
  const [repricing, setRepricing] = useState<boolean | null>(null);
  const changePriceType = (inc: boolean) => {
    if (inc === v.priceIncludesVat) return;
    if (!v.lines.some((l) => l.sku && l.price > 0)) { set({ priceIncludesVat: inc }); lastUsed.set({ priceIncludesVat: inc }); return; }
    setRepricing(inc); // đã có đơn giá: hỏi cách đổi (hộp 3 lựa chọn bên dưới)
  };
  /** keep = quy đổi đơn giá để TỔNG GIỮ NGUYÊN; false = giữ số đơn giá đang gõ, tổng tính lại. */
  const applyRepricing = (keep: boolean) => {
    const inc = repricing!;
    setRepricing(null);
    lastUsed.set({ priceIncludesVat: inc });
    if (!keep) { set({ priceIncludesVat: inc }); return; }
    const conv = (x: number, taxCode: string) => { const r = TAX_RATE[taxCode] ?? 0; return inc ? Math.round(x * (1 + r / 100) * 100) / 100 : Math.round((x / (1 + r / 100)) * 100) / 100; };
    set({ priceIncludesVat: inc, lines: v.lines.map((l) => (l.price > 0 ? { ...l, price: conv(l.price, l.taxCode), ...(l.discountAmt ? { discountAmt: conv(l.discountAmt, l.taxCode) } : {}) } : l)) });
  };
  /** Quy một giá (gồm / chưa VAT) về loại đơn giá của phiếu. */
  const toDocBasis = (price: number, inc: boolean, taxCode: string) => { const r = TAX_RATE[taxCode] ?? 0; return inc === v.priceIncludesVat ? price : inc ? Math.round(price / (1 + r / 100)) : Math.round(price * (1 + r / 100)); };
  /** Gợi ý giá dưới ô đơn giá: giá cố định (theo ĐVT) và lần nhập gần nhất, bấm để dùng. */
  /**
   * Dòng chữ dưới ô đơn giá — so với GIÁ MUA ĐÃ THOẢ THUẬN với NCC (giá cố định khai ở Mặt hàng & giá mua), không có thì so với
   * LẦN NHẬP GẦN NHẤT: "✓ đúng giá NCC" · "cao hơn giá NCC 3,2% (380.000) — bấm để dùng" · chưa nhập giá: "Dùng giá NCC 380.000".
   * Mục đích: hoá đơn ghi sai giá / NCC tăng giá là thấy ngay khi nhập, trước khi duyệt.
   */
  const priceHints = (l: PLine) => {
    if (!l.sku || l.lineType !== 'buy') return null;
    const f = fixedOf(l);
    const h = a?.priceHistory[l.sku]?.[0];
    const fp = f ? toDocBasis(f.price, f.row.priceIncludesVat, l.taxCode) : 0;
    const lp = h ? toDocBasis(h.unitPrice, h.includesVat, l.taxCode) : 0;
    const ref = fp || lp;
    if (!ref) return null;
    const what = fp ? (f!.row.partnerCode ? 'giá NCC' : 'giá mua chung') : 'lần nhập trước';
    const tip = fp ? `Giá đã thoả thuận ${f!.row.partnerCode ? 'với NCC' : '(giá mua chung)'}: ${fmt(Number(f!.row.price))} / ${f!.row.unit}${f!.row.unit.toLowerCase() !== l.unit.toLowerCase() ? ` (quy về ${l.unit})` : ''}` : `Lần nhập trước: phiếu ${h!.docNo} ngày ${dmy(h!.date)}`;
    if (!l.price) return <div className="purchase-price-hint"><button type="button" title={`${tip} — bấm để dùng`} onClick={() => setLine(l.lineKey, { price: ref })}>Dùng {what} {fmt(ref)}</button></div>;
    const diff = ((l.price - ref) / ref) * 100;
    const warn = a?.priceWarnPct ?? 2;
    if (Math.abs(diff) < 0.05) return <div className="purchase-price-hint"><span className="ok" title={tip}>✓ đúng {what}</span></div>;
    return (
      <div className="purchase-price-hint">
        <button type="button" className={Math.abs(diff) > warn ? 'bad' : 'warn'} title={`${tip} — bấm để dùng giá này`} onClick={() => setLine(l.lineKey, { price: ref })}>
          {diff > 0 ? 'cao' : 'thấp'} hơn {what} {Math.abs(diff).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}% ({fmt(ref)})
        </button>
      </div>
    );
  };
  const applyLastPrice = (key: string, sku: string) => {
    const h = a?.priceHistory[sku]?.[0];
    if (!h) return;
    const line = v.lines.find((l) => l.lineKey === key);
    const rate = TAX_RATE[line?.taxCode ?? ''] ?? 0;
    const p = h.includesVat === v.priceIncludesVat ? h.unitPrice : h.includesVat ? Math.round(h.unitPrice / (1 + rate / 100)) : Math.round(h.unitPrice * (1 + rate / 100));
    // Lần trước nhập khác ĐVT (Thùng ↔ Hộp): quy về ĐVT của dòng.
    const us = unitsOf(sku);
    setLine(key, { price: line && h.unit && us.length && h.unit.toLowerCase() !== line.unit.toLowerCase() ? Math.round((p / ratioOf(us, h.unit)) * ratioOf(us, line.unit)) : p });
  };
  /** Đổi đơn giá: giá 0 = hàng tặng (chia giá hay không theo mã / chính sách KM của NCC), giá > 0 = hàng mua. */
  const setPrice = (l: PLine, price: number) => setLine(l.lineKey, price > 0 ? { price, lineType: 'buy' } : { price: 0, lineType: l.lineType === 'buy' ? autoLineType(l.sku, 0, { policies: data.policies, date: v.docDate, partnerCode: v.partnerCode, branchCode: v.branchCode }) : l.lineType });
  const isOrder = v.kind === 'order';
  // Đơn đặt: chụp số liệu tồn (phân tích đặt hàng của chi nhánh cha) lúc lưu cho dòng chưa có — như thuế, lưu theo lúc đặt.
  const need = useNeedOf(v.branchCode, isOrder && v.status === 'draft');
  // force (lúc bấm Ghi đơn nháp): chụp lại số của ĐÚNG lúc lưu cho mọi dòng — lưu cùng đơn, mở lại / xuất mẫu NCC là số lúc lưu.
  // Đơn đã gửi duyệt / đã duyệt không chụp lại (giữ số lúc lưu cuối).
  const withSnapshot = (d: PDoc, force = false): PDoc => (d.kind !== 'order' || !need.rows.size || (force && d.status !== 'draft') ? d
    : { ...d, lines: d.lines.map((l) => { if (l.lineType !== 'buy' || !l.sku || (l.stockInfo && !force)) return l; const snap = stockSnapshot(need.rows, l.sku, d.docNo || undefined); return snap ? { ...l, ...snap } : l; }) });
  // Thêm hàng (chọn mã, điền từ NCC, nhập Excel…) là hiện ngay phân tích tồn trên dòng — không đợi bấm Ghi.
  useEffect(() => {
    if (!isOrder || v.status !== 'draft' || !need.rows.size || !v.lines.some((l) => l.lineType === 'buy' && l.sku && !l.stockInfo && (need.rows.has(l.sku) || [...need.rows.values()].some((r) => r.members?.some((m) => m.sku === l.sku))))) return;
    setV((x) => withSnapshot(x));
  }, [v.lines, need.rows, isOrder, v.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const prog = isOrder && !v.id.startsWith('new-') ? orderProgress(v, data.docs, undefined, { ...data.units, ...(a?.units ?? {}) }) : null;
  // Theo vết đơn: từng mã đặt / đã nhận (phiếu đã duyệt) / đang chờ + mã NCC giao ngoài đơn, đổi mã (đủ chi tiết ở MH21).
  const recon = prog ? orderReconcile(v, data.docs, { ...data.units, ...(a?.units ?? {}) }) : null;
  /** Phiếu gần nhất của NCC này (đơn đặt / nhập mua) để chép dòng hàng — hàng mua lặp lại thì khỏi gõ lại. */
  const lastOfPartner = v.partnerCode ? data.docs.filter((d) => d.partnerCode === v.partnerCode && d.id !== v.id && d.status !== 'cancelled' && (d.kind === 'receipt' || d.kind === 'order') && d.lines.some((l) => l.sku)).sort((x, y) => y.docDate.localeCompare(x.docDate))[0] : undefined;
  const linesBlank = v.lines.every((l) => !l.sku);
  /** Trả tiền NCC: nợ còn phải trả theo sổ để gợi ý số tiền (trả hết / trả phần đến hạn / trả phiếu đã chọn). */
  const due = useQuery({
    queryKey: ['purchasing', 'due', v.partnerCode], enabled: v.kind === 'payment' && Boolean(v.partnerCode) && !readOnly,
    queryFn: () => api.get<{ rows: { docNo: string; purchaseDocId?: string; dueDate: string; remaining: number }[] }>(`${P}/due`, { partnerCode: v.partnerCode }),
  });
  const dueRows = due.data?.rows ?? [];
  const debtAll = dueRows.reduce((s, r) => s + r.remaining, 0);
  const debtDue = dueRows.filter((r) => r.dueDate && r.dueDate <= today()).reduce((s, r) => s + r.remaining, 0);
  const refDoc = data.docs.find((d) => d.id === v.refIds?.[0]);
  /** Nợ còn lại theo sổ của một phiếu nhập (0 = đã trả hết; phiếu chưa duyệt chưa vào sổ). */
  const debtOf = (d: Pick<StoredDoc, 'id' | 'docNo'>) => dueRows.filter((r) => r.purchaseDocId === d.id || r.docNo === d.docNo).reduce((s, r) => s + r.remaining, 0);
  const debtRef = refDoc ? debtOf(refDoc) : 0;
  const copyLines = (d: StoredDoc) => {
    // Phiếu nhập chép từ ĐƠN ĐẶT: như "Lập phiếu nhập kho từ đơn" — phần còn lại của từng mã + hàng tặng trên đơn, gắn luôn với đơn
    // (trước đây chỉ chép dòng hàng mua → mất dòng quà, đơn 3 mặt hàng thành phiếu nhập 2).
    if (d.kind === 'order' && v.kind === 'receipt') {
      const r = receiptFromOrder(d, data.docs, v.docDate || today(), data.units);
      set({ priceIncludesVat: r.priceIncludesVat, refIds: [d.id], lines: r.lines, ...(r.warehouseCode && !v.warehouseCode ? { warehouseCode: r.warehouseCode } : {}) });
      return;
    }
    // Chép làm mẫu: hàng mua + hàng tặng (giữ loại dòng); phiếu đổi hàng chỉ chép hàng mua làm dòng trả đi.
    const keep = d.lines.filter((l) => l.sku && (l.lineType === 'buy' || v.kind !== 'exchange'));
    set({ priceIncludesVat: d.priceIncludesVat, lines: keep.map((l) => ({ lineKey: newKey(), sku: l.sku, name: l.name, unit: l.unit, qty: l.qty, price: l.price, taxCode: l.taxCode, lineType: l.lineType, brandCode: l.brandCode, ...(v.kind === 'exchange' ? { dir: 'out' as const } : {}) })) });
  };
  /** Chọn NCC → nhớ cho phiếu sau. Nhãn không chọn ở phiếu: lấy theo mặt hàng từng dòng. */
  const pickPartner = (c: string) => {
    set({ partnerCode: c });
    if (c) lastUsed.set({ partnerCode: c });
  };

  // KHUYẾN MẠI TỰ ÁP (như quầy bán hàng): bảng hàng / NCC / ngày / chi nhánh đổi → tự thêm, chỉnh, bỏ dòng quà theo chương trình.
  // Dòng quà người dùng sửa số lượng thì giữ nguyên (bảng khuyến mại báo thiếu / thừa để bấm sửa). Chiết khấu dòng / đơn tự áp
  // trong bộ máy tính khi ô CK để trống.
  const promoOn = !readOnly && (v.kind === 'receipt' || v.kind === 'order');
  useEffect(() => {
    if (!promoOn) return;
    const r = syncGifts(v, data.policies);
    if (!r.changes.length) return;
    setV((x) => ({ ...x, lines: r.lines })); setDirty(true); setPromoNote(r.changes);
  }, [v.lines, v.partnerCode, v.docDate, v.branchCode, v.skipPolicies, promoOn, data.policies]); // eslint-disable-line react-hooks/exhaustive-deps
  // Dòng chưa có nhãn / tên (điền từ mặt hàng NCC, chép phiếu cũ, lập từ đơn, quà khác mã): tra danh mục một lần mỗi mã —
  // nhãn của dòng cần cho khuyến mại theo nhãn; quà tự thêm khác mã hàng mua lấy tên, ĐVT, thuế.
  const looked = useRef(new Set<string>());
  useEffect(() => {
    const miss = [...new Set(v.lines.filter((l) => l.sku && (l.brandCode === undefined || (l.autoGift && !l.name)) && !looked.current.has(l.sku)).map((l) => l.sku))];
    if (!miss.length || readOnly) return;
    miss.forEach((x) => looked.current.add(x));
    void purchaseApi.lookupProducts(miss).then((ps) => setV((x) => ({ ...x, lines: x.lines.map((l) => {
      const p = ps.find((q) => q.sku === l.sku);
      if (!p) return l;
      const named = l.autoGift && !l.name ? { name: p.name, unit: l.unit || p.unit, taxCode: p.taxInCode ?? l.taxCode } : {};
      return { ...l, ...named, ...(l.brandCode === undefined && p.brandCode ? { brandCode: p.brandCode } : {}) };
    }) }))).catch(() => undefined);
  }, [v.lines, readOnly]);
  // Phiếu nhập lập từ đơn đặt: thuế suất lấy lại theo MẶT HÀNG lúc nhập kho (đơn đặt lưu thuế lúc đặt; thuế đổi thì phiếu nhập theo
  // thuế mới), rồi lưu vào phiếu — sau này xem lại vẫn đúng thuế lúc nhập. Chạy một lần cho phiếu mới.
  const taxSynced = useRef('');
  useEffect(() => {
    if (readOnly || v.kind !== 'receipt' || !v.id.startsWith('new-') || !(v.refIds ?? []).length || taxSynced.current === v.id) return;
    taxSynced.current = v.id;
    const skus = [...new Set(v.lines.filter((l) => l.sku && l.lineType === 'buy').map((l) => l.sku))];
    if (!skus.length) return;
    void purchaseApi.lookupProducts(skus).then((ps) => setV((x) => ({ ...x, lines: x.lines.map((l) => {
      const p = ps.find((q) => q.sku === l.sku);
      return p?.taxInCode && l.lineType === 'buy' && p.taxInCode !== l.taxCode ? { ...l, taxCode: p.taxInCode } : l;
    }) }))).catch(() => undefined);
  }, [v.id, v.kind, readOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  // Quà tặng công ty tự mua: theo quy tắc mã hàng, quà khuyến mại có mã riêng bắt đầu bằng "Q" (Q + nhãn + nhóm + 4 số).
  // Phiếu nhập toàn mã quà → tự hiểu là mua quà để tặng (vào sổ quà tặng), không có ô đánh dấu tay.
  useEffect(() => {
    if (readOnly || v.kind !== 'receipt' || v.gift) return;
    const buy = v.lines.filter((l) => l.sku && l.lineType === 'buy');
    if (buy.length && buy.every((l) => skuInfo(l.sku).kind === 'gift')) setV((x) => ({ ...x, gift: { source: 'self_buy', hasVat: Boolean(x.invoice) } }));
  }, [v.lines, v.kind, readOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  // F3: mở danh mục mặt hàng để thêm (đang sửa phiếu có dòng hàng, chưa mở hộp chọn nào).
  useEffect(() => {
    if (readOnly || !isGoods) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'F3' && !pickGoods && !fill && !promoOpen && !productSku) { e.preventDefault(); setTab('lines'); setPickGoods({ text: '', lineType: 'buy' }); } };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [readOnly, isGoods, pickGoods, fill, promoOpen, productSku]);
  // Phiếu đã duyệt: bảng khuyến mại theo VẾT CHỐT lúc duyệt (mã chính sách, CK bậc, CK đơn…) — không tính lại theo số đã chốt
  // (số chốt được ghi vào dòng như CK tay, tính lại sẽ thành "ghi trên phiếu" và mất dòng CK bậc).
  const board = useMemo<PromoRow[]>(() => {
    const trace = (stored?.policyTrace ?? []) as TraceItem[];
    if (v.status !== 'approved' || !trace.length) return promoBoard(v, data.policies, calc);
    const amt = (t: TraceItem) => (t.amount ? ` = ${t.kind === 'payment_discount' ? '' : '−'}${vnd(t.amount)}` : '');
    return [
      ...trace.filter((t) => ['item_discount', 'qty_tier', 'trade_discount', 'payment_discount', 'promo_gift', 'manual'].includes(t.kind))
        .map((t, i): PromoRow => ({ key: `chot|${i}`, status: 'applied', kind: t.kind, policy: t.policy, name: data.policies.find((p) => p.code === t.policy)?.name ?? t.policy, text: `${t.text}${amt(t)}` })),
      ...promoBoard(v, data.policies, calc).filter((r) => r.kind === 'promo_gift' && r.status !== 'hint'),
    ];
  }, [v, data.policies, calc, stored]);
  /** Bỏ tích / tích lại một chương trình trên phiếu này: CK, bậc, quà, CKTT của nó tự gỡ / tự áp lại. */
  const togglePromo = (code: string, on: boolean) => { const cur = v.skipPolicies ?? []; set({ skipPolicies: on ? cur.filter((x) => x !== code) : [...new Set([...cur, code])] }); };
  const promoAction = (r: PromoRow) => {
    if (!r.action) return;
    if (r.action.type === 'add_qty' && r.lineKey) setLine(r.lineKey, { qty: r.action.qty! });
    else if (r.action.type === 'use_policy' && r.lineKey) setLine(r.lineKey, { discountPct: undefined, discountAmt: undefined });
    else if (r.action.type === 'gift_fix' && r.giftSku && r.lineType) {
      // Sửa quà về đúng số chương trình: gộp các dòng quà cùng mã thành một dòng tự chạy theo hàng mua (chưa có dòng thì tự thêm).
      // Số quà theo ĐVT tặng của chương trình (vd 2 Hộp) — dòng quà đang ghi ĐVT khác thì đổi luôn về ĐVT đó.
      const same = v.lines.filter((l) => l.lineType === r.lineType && l.sku === r.giftSku && (!l.program || l.program === r.policy));
      const keep = same[0];
      if (!keep) return;
      set({ lines: v.lines.flatMap((l) => (l.lineKey === keep.lineKey ? [{ ...l, qty: r.action!.qty!, ...(r.giftUnit ? { unit: r.giftUnit } : {}), autoGift: true, program: r.policy }] : same.includes(l) ? [] : [l])) });
    }
  };

  /** Chạy một thao tác máy chủ; lưu trước nếu phiếu đang sửa dở. */
  const act = async (fn: (id: string) => Promise<StoredDoc>, needSave = true) => {
    setBusy(true); setErr('');
    try {
      let id = v.id;
      if (needSave && (dirty || v.id.startsWith('new-'))) {
        const saved = await purchaseApi.save(withSnapshot(v, true));
        id = saved.id; setV(saved); setStored(saved); setDirty(false);
      }
      const out = await fn(id);
      setV(out); setStored(out); setDirty(false);
      onSaved();
    } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  const save = () => act(async () => { const s = await purchaseApi.save(withSnapshot(v, true)); return s; }, false);
  // Cảnh báo chặn được duyệt ngoại lệ (người có quyền, ghi lý do): vượt hạn mức, đổi mã so với đơn, nhập ngoài đơn khi MH12 bắt buộc theo đơn.
  const creditOnly = blocking.length > 0 && blocking.every((c) => c.code === 'credit_exceeded' || c.code === 'code_swap' || c.code === 'po_none');
  // Phiếu nhập NGOÀI ĐƠN (không theo đơn đặt nào): ngoại lệ được phép — bắt buộc lý do, đóng dấu khi duyệt, kế toán rà soát riêng.
  const outside = v.kind === 'receipt' && !(v.refIds ?? []).length;
  const problems = [
    !v.partnerCode && 'Chưa chọn nhà cung cấp',
    !v.branchCode && 'Chưa chọn chi nhánh',
    isGoods && !v.lines.length && 'Chưa có dòng hàng',
    isGoods && v.lines.some((l) => !l.sku || !(l.qty > 0)) && 'Có dòng thiếu mã hoặc số lượng',
    isGoods && !isGiftDoc && v.kind !== 'exchange' && calc.orderDiscount > calc.gross - calc.lineDiscount && 'Chiết khấu trên đơn lớn hơn tiền hàng',
    isGoods && v.lines.some((l) => l.price < 0 || (l.discountPct ?? 0) < 0 || (l.discountPct ?? 0) > 100) && 'Đơn giá / chiết khấu % không hợp lệ',
    isGoods && !isGiftDoc && v.lines.some((l) => l.lineType === 'buy' && l.qty > 0 && !(l.price > 0)) && 'Có dòng hàng mua chưa nhập đơn giá (hàng tặng thì chọn loại hàng tặng)',
    (v.kind === 'order' || v.kind === 'receipt') && v.lines.length > 0 && !v.lines.some((l) => l.lineType === 'buy' && l.qty > 0 && l.price > 0) && 'Chưa có dòng hàng mua có đơn giá — tổng tiền 0 (chỉ có quà thì lập phiếu Nhận quà)',
    !isGoods && v.kind !== 'payment' && !(v.amount && v.amount > 0) && 'Chưa nhập số tiền',
    (v.kind === 'cost' || (v.kind === 'rebate' && !v.rebate)) && !(v.refIds ?? []).length && 'Chưa chọn phiếu nhập',
    v.kind === 'payment' && !((v.amount ?? 0) + (v.paymentDiscountAmount ?? 0) > 0) && 'Chưa nhập số tiền',
  ].filter(Boolean) as string[];

  const tabs: [Tab, string][] = v.kind === 'order'
    ? [['lines', `Hàng đặt (${v.lines.length})`], ['files', 'Tệp đính kèm'], ['supplier-files', 'Tệp của NCC'], ['history', 'Lịch sử']]
    : isGoods && !isGiftDoc
    ? [['lines', `Hàng hoá (${v.lines.length})`], ['payment', 'Hạn trả tiền'], ['invoices', 'Hoá đơn & đối soát'], ['accounting', 'Hạch toán'], ['cost', 'Giá vốn thực tế'], ['files', 'Tệp đính kèm'], ['supplier-files', 'Tệp của NCC'], ['history', 'Lịch sử']]
    : isGiftDoc ? [['lines', `Quà (${v.lines.length})`], ['accounting', 'Hạch toán'], ['files', 'Tệp đính kèm'], ['history', 'Lịch sử']] : [['accounting', 'Hạch toán'], ['files', 'Tệp đính kèm'], ['history', 'Lịch sử']];
  const priceLabel = isGiftDoc ? 'Giá trị / ĐVT' : v.priceIncludesVat ? 'Đơn giá gồm thuế' : 'Đơn giá chưa thuế';
  const refReceipt = receipts.find((r) => (v.refIds ?? []).includes(r.id));
  return {
    onClose, viewing, frozen, setViewing, v, outside, dirty, readOnly, setHelp, help, supplierPreview, supplierOrderInfo, setSupplierPreview, repricing,
    setRepricing, applyRepricing, excelLines, priceLabel, showKho, defaultWh, setExcelLines, importLines, promoOpen, board,
    promoAction, togglePromo, setPromoOpen, pickGoods, supplierBrands, setPickGoods, isGiftDoc, addProduct, productSku,
    closeProduct, invoicePrompt, setInvoicePrompt, takeInvoice, chon, names, orders, data, set, setChon, supplierInvoices, receipts, debtOf, fill,
    setFill, setTab, tab, headOpen, setHeadOpen, activeWhs, isGoods, brands, pickPartner, linesBlank, copyLines, fromInv,
    changePriceType, due, debtAll, debtDue, debtRef, refDoc, refReceipt, isOrder, calc, tabs, promoOn, promoNote, lastOfPartner,
    setSelKey, selKey, lineLevel, setLine, pickSku, unitsOf, changeUnit, setProductSku, need, setPrice, priceHints, a,
    payDate, setPayDate, checks, stored, analyzing, prog, recon, onOpen, blocking, sel, fixedOf, toDocBasis, applyLastPrice,
    err, problems, creditOnly, busy, save, act,
  };
}
