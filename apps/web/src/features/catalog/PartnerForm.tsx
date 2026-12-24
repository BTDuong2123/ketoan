/** Form đối tượng (khách hàng, nhà cung cấp, khác). */
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorText } from '@/lib/api';
import { money } from '@/lib/format';
import { Field, Modal, useViewAgain, Alert, Button, Tab, Tabs } from '@/components/ui';
import { ListPicker } from '@/components/pickers';
import { useBranches } from '@/components/filters';
import { useGroups, useEmployees, type Partner, type Group, type Dim, KIND, num } from './partners-common';
import { SupplierFields } from './SupplierFields';
import { TaxCodeField } from './TaxCodeField';

/** Gợi ý mã mới của API: theo dãy mã của nhóm, của loại, hoặc tiền tố mặc định. */
interface NextCode { code: string; basis: 'group' | 'kind' | 'default'; series: string | null; count: number }

const NOUN: Record<string, string> = { customer: 'khách hàng', supplier: 'nhà cung cấp', employee: 'nhân viên', internal: 'đơn vị nội bộ', other: 'đối tượng' };

/**
 * Form đối tượng DÙNG CHUNG — nơi duy nhất khai / sửa thông tin gốc của NCC (tên, MST, địa chỉ, nhóm, tài khoản, liên hệ).
 * Hồ sơ NCC (phân hệ Mua hàng) mở đúng form này. code trống = thêm mới.
 */
export function PartnerEditor({ code, kind = 'supplier', onClose }: { code?: string; kind?: 'customer' | 'supplier'; onClose: () => void }) {
  const groups = useGroups();
  const employees = useEmployees();
  const q = useQuery({ queryKey: ['partner-one', code], queryFn: () => api.get<Partner[]>('/api/v1/partners', { search: code, status: 'all', pageSize: 50 }), enabled: Boolean(code) });
  if (code && !q.data) return null;
  const value = code ? q.data?.find((p) => p.code === code) : undefined;
  if (code && !value) return null;
  return <PartnerForm value={value ?? { isNew: true, kind, isActive: true, groupCode: null }} groups={groups.data ?? []} employees={employees.data ?? []} onClose={onClose} />;
}

const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const todayText = () => new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

/**
 * Form đối tượng theo màn "Khách hàng / Nhà cung cấp" của phần mềm cũ (frmKhachhang2):
 *   - Thuộc kiểu, Thuộc nhóm, Mã bắt buộc; tạo mới: chọn nhóm (hoặc đổi kiểu) thì mã tự nhảy theo dãy mã của nhóm
 *     (GET /partners/next-code), trừ khi người dùng đã tự gõ mã; nút "Lấy mã mới" lấy lại;
 *   - tạo mới gõ Mobile / Telephone / Mã số thuế đã có ở đối tượng khác: hỏi có mở đối tượng đó để sửa không;
 *   - tạo mới gửi POST (mã trùng → báo lỗi, không ghi đè), sửa gửi PUT.
 */
export function PartnerForm({ value, groups, employees, onClose }: { value: Partial<Partner> & { isNew?: boolean }; groups: Group[]; employees: Dim[]; onClose: () => void }) {
  const qc = useQueryClient();
  const branches = useBranches().data ?? [];
  // Nhà cung cấp là doanh nghiệp: MỘT bộ tên / địa chỉ chính thức (đúng trên hoá đơn) — mở form lấy khối công ty trước.
  const [v, setV] = useState<Partial<Partner>>(() => {
    const x: Partial<Partner> = { kind: 'customer', isActive: true, ...value };
    return x.kind === 'supplier' ? { ...x, name: x.companyName || x.name, address: x.companyAddress || x.address } : x;
  });
  const [isNew, setIsNew] = useState(Boolean(value.isNew));
  const [codeTouched, setCodeTouched] = useState(Boolean(value.code));
  const [codeHint, setCodeHint] = useState('');
  const [invalid, setInvalid] = useState<string[]>([]);
  const [tab, setTab] = useState<'general' | 'trade' | 'internal'>('general');
  const set = (p: Partial<Partner>) => setV((x) => ({ ...x, ...p }));
  const kind = v.kind ?? 'customer';
  const noun = NOUN[kind] ?? 'đối tượng';
  const choices = groups.filter((g) => (g.isActive && (g.kind === 'any' || g.kind === kind)) || g.code === v.groupCode);
  const txt = (k: keyof Partner, label: string, full = false, mono = false, onBlur?: (val: string) => void) => (
    <Field label={label} full={full}><input className={`input ${mono ? 'mono' : ''}`} value={String(v[k] ?? '')} onChange={(e) => set({ [k]: e.target.value } as Partial<Partner>)} onBlur={onBlur ? (e) => onBlur(e.target.value.trim()) : undefined} /></Field>
  );

  // Mã mới theo nhóm / kiểu (như phần mềm cũ: đổi nhóm thì sinh lại mã). Đổi nhóm liên tục: chỉ nhận kết quả của lần gọi sau cùng.
  const codeReq = useRef(0);
  const fetchCode = async (groupCode: string | null | undefined, k: string, force = false) => {
    if (!isNew || (codeTouched && !force)) return;
    const seq = ++codeReq.current;
    try {
      const r = await api.get<NextCode>('/api/v1/partners/next-code', { groupCode: groupCode || undefined, kind: k });
      if (seq !== codeReq.current) return;
      setV((x) => ({ ...x, code: r.code }));
      setCodeTouched(false);
      setCodeHint(r.basis === 'group' ? `Nối dãy ${r.series} của nhóm (${r.count} mã)` : r.basis === 'kind' ? `Nối dãy ${r.series} của ${NOUN[k] ?? 'đối tượng'} (${r.count} mã)` : 'Chưa có dãy mã để nối, dùng tiền tố mặc định');
    } catch { /* không lấy được thì để người dùng tự gõ */ }
  };
  useEffect(() => { if (isNew && !value.code) void fetchCode(v.groupCode, kind, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeKind = (k: string) => {
    const keepGroup = groups.some((g) => g.code === v.groupCode && (g.kind === 'any' || g.kind === k));
    const groupCode = keepGroup ? v.groupCode : null;
    set({ kind: k, groupCode });
    void fetchCode(groupCode, k);
  };
  const changeGroup = (groupCode: string | null) => { set({ groupCode }); void fetchCode(groupCode, kind); };

  // Đã có đối tượng dùng số điện thoại / mã số thuế này: hỏi mở đối tượng đó (SearchKhachHangByCallerID / ByMST của phần mềm cũ).
  const checkDuplicate = async (field: 'phone' | 'taxCode', val: string, label: string) => {
    // Mã số thuế là duy nhất: đang sửa đối tượng đã có mà đổi sang MST của đối tượng khác thì báo ngay (Ghi sẽ bị từ chối).
    if (!isNew && field === 'taxCode' && val && val !== (value.taxCode ?? '').trim()) {
      const other = (await api.get<Partner[]>('/api/v1/partners/lookup', { taxCode: val, exclude: v.code }).catch(() => []))[0];
      if (other) window.alert(`Mã số thuế ${val} đã có ở ${NOUN[other.kind] ?? 'đối tượng'} ${other.code} - ${other.name}. Mỗi mã số thuế chỉ dùng cho một đối tượng.`);
      return;
    }
    if (!isNew || !val) return;
    const found = await api.get<Partner[]>('/api/v1/partners/lookup', { [field]: val }).catch(() => []);
    const p = found[0];
    if (p && window.confirm(`${label} ${val} đã có ở ${NOUN[p.kind] ?? 'đối tượng'} ${p.code} - ${p.name}. Mở ${p.code} để sửa?`)) {
      setV(p);
      setIsNew(false);
      setCodeHint('');
    }
  };

  const validate = () => {
    const bad: string[] = [];
    if (!v.kind) bad.push('Thuộc kiểu');
    // Bắt buộc nhóm khi thêm mới (như phần mềm cũ); đối tượng cũ chưa có nhóm (khách tự tạo từ máy bán hàng) vẫn sửa được.
    if (isNew && choices.length && !v.groupCode) bad.push('Thuộc nhóm');
    if (!v.code?.trim()) bad.push(`Mã ${noun}`);
    if (v.email?.trim() && !isEmail(v.email.trim())) bad.push('Email không hợp lệ');
    setInvalid(bad);
    return !bad.length;
  };

  const viewAgain = useViewAgain();
  const save = useMutation({
    mutationFn: () => {
      const code = (v.code ?? '').trim();
      const body = {
        name: v.name ?? '', kind, taxCode: v.taxCode?.trim() || undefined, address: v.address || undefined, email: v.email?.trim() || undefined, phone: v.phone?.trim() || undefined,
        groupCode: v.groupCode || null, isActive: v.isActive ?? true, paymentTermDays: v.paymentTermDays ?? null, creditLimit: v.creditLimit ?? null, note: v.note ?? '',
        contactName: v.contactName ?? '', bankAccountNo: v.bankAccountNo ?? '', bankAccountHolder: v.bankAccountHolder ?? '', bankName: v.bankName ?? '', maxOpenDocs: v.maxOpenDocs ?? null,
        mobile: v.mobile ?? '', fax: v.fax ?? '', website: v.website ?? '', position: v.position ?? '', shortName: v.shortName ?? '',
        companyName: kind === 'supplier' ? v.name ?? '' : v.companyName ?? '', companyAddress: kind === 'supplier' ? v.address ?? '' : v.companyAddress ?? '',
        managerCode: v.managerCode || null, branchCode: v.branchCode || null,
        birthDate: v.birthDate || null, gender: v.gender ?? '', alias: v.alias ?? '', isProspect: v.isProspect ?? false, customerType: v.customerType ?? '',
        alsoKinds: (v.alsoKinds ?? []).filter((k) => k !== kind && (k === 'customer' || k === 'supplier')),
      };
      return isNew ? api.post('/api/v1/partners', { code, ...body }) : api.put(`/api/v1/partners/${encodeURIComponent(code)}`, body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['partners'] }); void qc.invalidateQueries({ queryKey: ['partner-groups'] });
      // Đang nằm trong khung của trang quản trị → báo mã đối tượng vừa lưu để bên đó chọn luôn.
      // Mở từ nút "+" NCC của phiếu nhập (cửa sổ riêng) → báo cửa sổ phiếu để tải lại NCC và chọn luôn.
      if (window.opener) window.opener.postMessage({ type: 'ketoan:partner-saved', code: (v.code ?? '').trim(), kind }, window.location.origin);
      if (isNew) onClose(); else viewAgain[1]();
    },
  });
  const submit = () => { if (validate()) save.mutate(); };
  const half = { gridColumn: 'span 2', alignSelf: 'start' } as const;

  return (
    <Modal viewAgain={viewAgain} viewFirst={!isNew} wide title="Khách hàng / Nhà cung cấp" onClose={onClose}
      footer={<>
        <label className="checkbox chk-explain"><input type="checkbox" checked={v.isActive ?? true} onChange={(e) => set({ isActive: e.target.checked })} /> <span><b>{kind === 'supplier' ? 'Đang giao dịch' : 'Theo dõi'}</b><small>{(v.isActive ?? true) ? 'Đang dùng — hiện trong ô chọn khi lập phiếu' : 'Ngừng — không hiện khi lập phiếu mới, số liệu cũ giữ nguyên'}</small></span></label>
        <span className="muted" data-view-ok style={{ marginRight: 'auto', fontSize: 12 }}>{isNew ? 'Tạo mới' : `Tạo bởi ${v.createdBy || '—'}${v.createdTime ? ` lúc ${new Date(v.createdTime).toLocaleString('vi-VN', { hour12: false })}` : v.createdAt ? ` ngày ${new Date(v.createdAt).toLocaleDateString('vi-VN')}` : ''}`}</span>
        <Button variant="primary" disabled={save.isPending} onClick={submit}>Ghi</Button><Button onClick={onClose}>Thoát</Button>
      </>}>
      <div className="full row" style={{ gap: 10, alignItems: 'center', flexWrap: 'wrap', background: 'var(--surface-2, #eef1f5)', padding: '6px 10px', borderRadius: 6 }}>
        {(() => {
          // VAI TRÒ — một chỗ, nói thẳng: Nhà cung cấp (bán cho mình) / Khách hàng (mua của mình), tích một hoặc cả hai.
          // Lưu: kind = vai trò chính (có NCC thì NCC), also_kinds = vai trò thêm. Loại khác (nhân viên, nội bộ…) chọn riêng.
          const sup = kind === 'supplier' || (v.alsoKinds ?? []).includes('supplier');
          const cus = kind === 'customer' || (v.alsoKinds ?? []).includes('customer');
          const setRoles = (s2: boolean, c2: boolean) => {
            if (!s2 && !c2) return; // phải có ít nhất một vai trò
            const k = s2 ? 'supplier' : 'customer';
            if (k !== kind) changeKind(k);
            set({ kind: k, alsoKinds: s2 && c2 ? ['customer'] : [] });
          };
          const role = (on: boolean, label: string, what: string, onChange: (x: boolean) => void) => (
            <label className={`role-chk ${on ? 'on' : ''}`}><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /> <span><b>{label}</b><small>{what}</small></span></label>
          );
          const other = kind !== 'supplier' && kind !== 'customer';
          return <>
            <b>Đối tượng này là <span className="neg">*</span></b>
            {role(sup && !other, 'Nhà cung cấp', 'bán hàng cho mình — dùng ở phiếu mua', (x) => (other ? (changeKind('supplier'), set({ kind: 'supplier', alsoKinds: [] })) : setRoles(x, cus)))}
            {role(cus && !other, 'Khách hàng', 'mua hàng của mình — dùng ở phiếu bán', (x) => (other ? (changeKind('customer'), set({ kind: 'customer', alsoKinds: [] })) : setRoles(sup, x)))}
            <select className="select input" style={{ width: 170 }} value={other ? kind : ''} title="Đối tượng không phải khách hàng / nhà cung cấp" onChange={(e) => { if (e.target.value) { changeKind(e.target.value); set({ kind: e.target.value, alsoKinds: [] }); } }}>
              <option value="">Loại khác…</option>{Object.entries(KIND).filter(([k]) => k !== 'customer' && k !== 'supplier').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            {sup && cus && !other && <span className="role-note">Vừa bán vừa mua: hiện ở cả danh sách nhà cung cấp và khách hàng (cùng một mã); công nợ phải trả (331) và phải thu (131) theo dõi riêng</span>}
          </>;
        })()}
        {!isNew && <span className="muted">Sửa {noun} {v.code}</span>}
      </div>
      {kind === 'supplier' && <SupplierFields v={v} set={set} txt={txt} choices={choices} isNew={isNew} codeHint={codeHint} noun={noun}
        changeGroup={changeGroup} fetchCode={() => void fetchCode(v.groupCode, kind, true)} setCode={(c) => { set({ code: c }); setCodeTouched(true); }} checkDuplicate={checkDuplicate} />}
      {kind !== 'supplier' && <Tabs className="full">
                  <Tab active={tab === 'general'} onClick={() => setTab('general')}>Thông tin chung</Tab>
                  <Tab active={tab === 'trade'} onClick={() => setTab('trade')}>Mua bán hàng</Tab>
                  <Tab active={tab === 'internal'} onClick={() => setTab('internal')}>Nội bộ quản lý</Tab>
                </Tabs>}
      {kind !== 'supplier' && tab === 'general' && (
        <>
          <div style={{ ...half, display: 'grid', gap: 8 }}>
            <Field label="Ngày tạo KH"><input className="input" value={v.createdAt ? new Date(v.createdAt).toLocaleDateString('vi-VN') : todayText()} disabled /></Field>
            <Field label="Thuộc nhóm (*)"><ListPicker items={choices.map((g) => ({ code: g.code, name: g.name }))} value={v.groupCode ?? ''} onChange={(g) => changeGroup(g || null)} placeholder="Bấm để chọn" emptyText={`Chưa có nhóm cho ${noun}`} /></Field>
            <Field label={`Mã ${noun} (*)`} hint={isNew ? codeHint : undefined}>
              <div className="row" style={{ gap: 6 }}>
                <input className="input mono" style={{ flex: 1 }} value={v.code ?? ''} disabled={!isNew} onChange={(e) => { set({ code: e.target.value }); setCodeTouched(true); }} />
                {isNew && <Button type="button" size="sm" title="Lấy mã kế tiếp theo dãy mã của nhóm" onClick={() => void fetchCode(v.groupCode, kind, true)}>↻ Lấy mã mới</Button>}
              </div>
            </Field>
          </div>
          <div style={{ ...half, display: 'grid', gap: 8 }}>
            <label className="checkbox chk-explain"><input type="checkbox" checked={v.isProspect ?? false} onChange={(e) => set({ isProspect: e.target.checked })} /> <span><b>Khách hàng tiềm năng</b><small>Khách chưa mua lần nào — để chăm sóc, tiếp thị; bỏ tích khi khách đã mua</small></span></label>
            <Field label="Ghi chú"><textarea className="input" rows={4} value={v.note ?? ''} onChange={(e) => set({ note: e.target.value })} style={{ resize: 'vertical', minHeight: 86 }} /></Field>
          </div>
          <fieldset className="fgroup" style={half}>
            <legend>Thông tin cá nhân</legend>
            <Field label={`Tên ${noun}`} full><input className="input" value={v.name ?? ''} onChange={(e) => set({ name: e.target.value })} autoFocus={!isNew} /></Field>
            {txt('address', 'Địa chỉ NR', true)}
            {txt('mobile', 'Mobile', false, true, (val) => void checkDuplicate('phone', val, 'Số di động'))}
            {txt('phone', 'Telephone', false, true, (val) => void checkDuplicate('phone', val, 'Số điện thoại'))}
            <Field label="Ngày sinh"><input type="date" className="input" value={v.birthDate ?? ''} onChange={(e) => set({ birthDate: e.target.value || null })} /></Field>
            <Field label="Giới tính">
              <select className="select input" value={v.gender ?? ''} onChange={(e) => set({ gender: e.target.value })}><option value="">—</option><option value="male">Nam</option><option value="female">Nữ</option></select>
            </Field>
            {txt('email', 'Email')}
            <Field label="Loại khách hàng">
              <select className="select input" value={v.customerType ?? ''} onChange={(e) => set({ customerType: e.target.value })}><option value="">—</option><option value="personal">KH cá nhân</option><option value="business">KH doanh nghiệp</option></select>
            </Field>
          </fieldset>
          <fieldset className="fgroup" style={half}>
            <legend>Thông tin công ty</legend>
            <TaxCodeField value={v.taxCode ?? ''} onChange={(taxCode) => set({ taxCode })} autoWhenEmpty={isNew && !v.companyName} excludeCode={isNew ? undefined : v.code}
              onBlurCheck={(val) => void checkDuplicate('taxCode', val, 'Mã số thuế')}
              onFill={(f, overwrite) => set({
                taxCode: f.taxCode,
                ...(f.name && (overwrite || !v.companyName) ? { companyName: f.name } : {}),
                ...(f.address && (overwrite || !v.companyAddress) ? { companyAddress: f.address } : {}),
                ...(f.shortName && (overwrite || !v.shortName) ? { shortName: f.shortName } : {}),
                ...(!v.name && f.name ? { name: f.name } : {}),
                ...(f.representative && !v.contactName ? { contactName: f.representative } : {}),
              })} />
            {txt('companyName', 'Tên công ty', true)}
            {txt('shortName', 'Tên viết tắt')}
            {txt('alias', 'Alias')}
            {txt('companyAddress', 'Địa chỉ Cty', true)}
            {txt('fax', 'Fax', false, true)}
            {txt('website', 'Website', true)}
            {txt('contactName', 'Người đại diện')}
            {txt('position', 'Chức vụ')}
          </fieldset>
        </>
      )}
      {kind !== 'supplier' && tab === 'trade' && (
        <>
          <fieldset className="fgroup">
            <legend>Công nợ</legend>
            <Field label="Giới hạn nợ (VND)" hint="Trống = không giới hạn; báo cáo tuổi nợ cảnh báo khi vượt">
              <input className="input num" inputMode="numeric" value={v.creditLimit === null || v.creditLimit === undefined ? '' : money(v.creditLimit, { blankZero: false })} onChange={(e) => set({ creditLimit: num(e.target.value) })} />
            </Field>
            <Field label="Giới hạn ngày nợ" hint="Hạn thanh toán; trống = dùng hạn chung trên báo cáo tuổi nợ">
              <input className="input num" inputMode="numeric" value={v.paymentTermDays ?? ''} onChange={(e) => set({ paymentTermDays: num(e.target.value) })} />
            </Field>
            <Field label="Giới hạn số phiếu nợ" hint="Trống = không giới hạn">
              <input className="input num" inputMode="numeric" value={v.maxOpenDocs ?? ''} onChange={(e) => set({ maxOpenDocs: num(e.target.value) })} />
            </Field>
          </fieldset>
          <fieldset className="fgroup">
            <legend>Tài khoản</legend>
            {txt('bankAccountNo', 'Số TK', false, true)}
            {txt('bankAccountHolder', 'Chủ TK')}
            {txt('bankName', 'Mở tại', true)}
          </fieldset>
        </>
      )}
      {kind !== 'supplier' && tab === 'internal' && (
        <>
          <fieldset className="fgroup">
            <legend>Thông tin nội bộ quản lý</legend>
            <Field label="Người quản lý"><ListPicker items={employees.filter((e) => e.isActive || e.code === v.managerCode).map((e) => ({ code: e.code, name: e.name }))} value={v.managerCode ?? ''} onChange={(managerCode) => set({ managerCode: managerCode || null })} placeholder="Bấm để chọn" /></Field>
            <Field label="Chi nhánh quản lý"><ListPicker items={branches.map((b) => ({ code: b.code, name: b.name }))} value={v.branchCode ?? ''} onChange={(branchCode) => set({ branchCode: branchCode || null })} placeholder="Bấm để chọn" /></Field>
          </fieldset>
          <fieldset className="fgroup">
            <legend>Tạo và sửa thông tin khách hàng</legend>
            <Field label="User tạo"><input className="input" value={v.createdBy ?? ''} disabled /></Field>
            <Field label="Ngày tạo"><input className="input" value={v.createdAt ?? ''} disabled /></Field>
          </fieldset>
        </>
      )}
      {invalid.length > 0 && <Alert tone="bad" className="full">Chưa nhập đủ: {invalid.join(', ')}</Alert>}
      {save.error && <Alert tone="bad" className="full">{errorText(save.error)}</Alert>}
    </Modal>
  );
}
