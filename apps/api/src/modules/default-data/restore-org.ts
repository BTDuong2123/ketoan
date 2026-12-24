/** Quay về dữ liệu gốc: chi nhánh, kho, ngân hàng, đối tượng. */
import { sql } from 'kysely';
import type { Db } from '../../db/client.js';
import { type RestoreResult, empty } from './restore-common.js';
import { readSeed } from './seed-files.js';

/** Tài khoản 112 chi tiết của tài khoản ngân hàng chưa có trong hệ thống tài khoản: tạo dưới tài khoản cấp trên gần nhất. */
export async function ensureBankAccount(trx: Db, tenantId: string, code: string, name: string, res: RestoreResult): Promise<boolean> {
  const exists = await trx.selectFrom('accounts').select('code').where('tenant_id', '=', tenantId).where('code', '=', code).executeTakeFirst();
  if (exists) return true;
  const parents = await trx.selectFrom('accounts').select(['code', 'level', 'is_posting']).where('tenant_id', '=', tenantId).where('code', 'in', Array.from({ length: code.length - 1 }, (_, i) => code.slice(0, i + 1))).execute();
  const parent = parents.filter((p) => !p.is_posting).sort((a, b) => b.code.length - a.code.length)[0];
  if (!parent || !code.startsWith('112')) { res.warnings.push(`Tài khoản ${code} chưa có, không tạo được (không thấy tài khoản cấp trên): khai ở DM tài khoản`); return false; }
  await trx.insertInto('accounts').values({ tenant_id: tenantId, code, name: `Tiền gửi ${name}`.slice(0, 250), parent_code: parent.code, level: parent.level + 1, normal_side: 'debit', is_posting: true }).execute();
  res.warnings.push(`Đã tạo tài khoản ${code} (dưới ${parent.code}) cho tài khoản ngân hàng`);
  return true;
}

/* ------------------------------------------------------------------ chi nhánh, đối tượng: chỉ thêm / cập nhật */
export async function restoreBranches(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<{ code: string; name: string; address: string | null; department_code: string | null; is_active: boolean; note?: string; company_name?: string; tax_code?: string; phone?: string; fax?: string }>('branches.jsonl').rows;
  const deps = new Set((await trx.selectFrom('dimensions').select('code').where('tenant_id', '=', tenantId).where('kind', '=', 'department').execute()).map((d) => d.code));
  const have = new Map((await trx.selectFrom('branches').select(['code', 'name', 'address', 'department_code', 'is_active', 'note', 'company_name', 'tax_code', 'phone', 'fax']).where('tenant_id', '=', tenantId).execute()).map((b) => [b.code, b]));
  /*
   * Shop đổi đuôi (lên Plus / Premium, đóng thành _OFF): cùng một cửa hàng (5 số đầu của mã). Mã mới chưa có mà đơn vị còn
   * đúng MỘT chi nhánh cũ cùng 5 số không còn trong gốc → đổi mã chi nhánh cũ sang mã mới (chứng từ, bút toán giữ nguyên
   * vì gắn theo id). Mã mới đã có → chi nhánh lẻ cùng 5 số không còn trong gốc thì ngừng theo dõi.
   */
  const store = (c: string) => (/^\d{5}/.test(c) ? c.slice(0, 5) : null);
  const seedCodes = new Set(rows.map((r) => r.code));
  const renamed: string[] = [];
  const stopped: string[] = [];
  for (const r of rows) {
    const key = store(r.code);
    if (!key) continue;
    const strays = [...have.keys()].filter((c) => !seedCodes.has(c) && store(c) === key);
    if (!strays.length) continue;
    if (!have.has(r.code) && strays.length === 1) {
      const old = strays[0]!;
      await trx.updateTable('branches').set({ code: r.code }).where('tenant_id', '=', tenantId).where('code', '=', old).execute();
      have.set(r.code, { ...have.get(old)!, code: r.code });
      have.delete(old);
      renamed.push(`${old} → ${r.code}`);
    } else {
      for (const c of strays) {
        if (have.get(c)!.is_active) {
          await trx.updateTable('branches').set({ is_active: false }).where('tenant_id', '=', tenantId).where('code', '=', c).execute();
          have.get(c)!.is_active = false;
          stopped.push(`${c} (dùng ${have.has(r.code) ? r.code : strays.join(', ')})`);
        }
      }
    }
  }
  if (renamed.length) res.warnings.push(`Đổi mã ${renamed.length} chi nhánh theo shop đổi đuôi: ${renamed.slice(0, 10).join('; ')}${renamed.length > 10 ? '…' : ''}`);
  if (stopped.length) res.warnings.push(`Ngừng theo dõi ${stopped.length} chi nhánh trùng cửa hàng không có trong gốc: ${stopped.slice(0, 10).join('; ')}${stopped.length > 10 ? '…' : ''}`);
  res.updated += renamed.length + stopped.length;
  let noDep = 0;
  for (const r of rows) {
    const dep = r.department_code && deps.has(r.department_code) ? r.department_code : null;
    if (r.department_code && !dep) noDep++;
    const cur = have.get(r.code);
    const info = { note: r.note ?? '', company_name: r.company_name ?? '', tax_code: r.tax_code ?? '', phone: r.phone ?? '', fax: r.fax ?? '' };
    if (!cur) { await trx.insertInto('branches').values({ tenant_id: tenantId, code: r.code, name: r.name, address: r.address, department_code: dep, is_active: r.is_active, ...info }).execute(); res.added++; }
    else if (cur.name !== r.name || (cur.address ?? null) !== r.address || cur.is_active !== r.is_active || (dep && cur.department_code !== dep)
      || Object.entries(info).some(([k, v]) => (cur as Record<string, unknown>)[k] !== v)) {
      await trx.updateTable('branches').set({ name: r.name, address: r.address, is_active: r.is_active, ...info, ...(dep ? { department_code: dep } : {}) }).where('tenant_id', '=', tenantId).where('code', '=', r.code).execute();
      res.updated++;
    }
  }
  if (noDep) res.warnings.push(`${noDep} chi nhánh chưa gắn được bộ phận vì danh mục bộ phận chưa có mã: quay về dữ liệu gốc của Danh mục bộ phận (ACC26) trước`);
  const own = [...have.keys()].filter((c) => !rows.some((r) => r.code === c));
  if (own.length) res.warnings.push(`Giữ nguyên ${own.length} chi nhánh không có trong dữ liệu gốc (${own.slice(0, 10).join(', ')}${own.length > 10 ? '…' : ''})`);
  return res;
}

/** Kho theo chi nhánh (DM12): chỉ thêm / cập nhật; chi nhánh chưa có trong danh mục thì bỏ qua và báo. */
export async function restoreWarehouses(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<{ code: string; branch_code: string; name: string; address: string; is_active: boolean; is_default: boolean; is_promo: boolean; account: string; note: string }>('warehouses.jsonl').rows;
  const branches = new Map((await trx.selectFrom('branches').select(['id', 'code']).where('tenant_id', '=', tenantId).execute()).map((b) => [b.code, b.id]));
  const have = new Map((await trx.selectFrom('warehouses').selectAll().where('tenant_id', '=', tenantId).execute()).map((w) => [w.code, w]));
  const noBranch = new Set<string>();
  for (const r of rows) {
    const branchId = branches.get(r.branch_code);
    if (!branchId) { noBranch.add(r.branch_code); continue; }
    const v = { branch_id: branchId, name: r.name ?? '', address: r.address ?? '', is_active: r.is_active, is_default: r.is_default, is_promo: r.is_promo, account: r.account ?? '', note: r.note ?? '' };
    const cur = have.get(r.code);
    if (!cur) { await trx.insertInto('warehouses').values({ tenant_id: tenantId, code: r.code, ...v }).execute(); res.added++; }
    else if (Object.entries(v).some(([k, x]) => String((cur as Record<string, unknown>)[k]) !== String(x))) {
      await trx.updateTable('warehouses').set({ ...v, updated_at: new Date() }).where('tenant_id', '=', tenantId).where('code', '=', r.code).execute();
      res.updated++;
    }
  }
  if (noBranch.size) res.warnings.push(`Bỏ qua kho của ${noBranch.size} chi nhánh chưa có trong danh mục chi nhánh (${[...noBranch].slice(0, 10).join(', ')}): quay về dữ liệu gốc của Chi nhánh (DM02) trước`);
  const own = [...have.keys()].filter((c) => !rows.some((r) => r.code === c));
  if (own.length) res.warnings.push(`Giữ nguyên ${own.length} kho không có trong dữ liệu gốc (${own.slice(0, 10).join(', ')}${own.length > 10 ? '…' : ''})`);
  return res;
}

export async function restorePartners(trx: Db, tenantId: string): Promise<RestoreResult> {
  const res = empty();
  const rows = readSeed<Record<string, unknown>>('partners.jsonl').rows;
  const groups = new Set((await trx.selectFrom('partner_groups').select('code').where('tenant_id', '=', tenantId).execute()).map((g) => g.code));
  let noGroup = 0;
  for (let i = 0; i < rows.length; i += 2000) {
    const chunk = rows.slice(i, i + 2000).map((r) => {
      const g = r.group_code && groups.has(String(r.group_code)) ? r.group_code : null;
      if (r.group_code && !g) noGroup++;
      return { ...r, group_code: g };
    });
    const r = await sql<{ inserted: boolean }>`
      INSERT INTO partners (tenant_id, code, name, kind, group_code, tax_code, address, phone, email, contact_name, bank_account_no, bank_account_holder, bank_name, payment_term_days, credit_limit, max_open_docs,
                            mobile, fax, website, position, company_name, company_address, short_name, note, manager_code, branch_code, is_active, created_at, created_by)
      SELECT ${tenantId}, x.code, x.name, x.kind, x.group_code, x.tax_code, x.address, x.phone, x.email, COALESCE(x.contact_name, ''), COALESCE(x.bank_account_no, ''), COALESCE(x.bank_account_holder, ''), COALESCE(x.bank_name, ''), x.payment_term_days, x.credit_limit, x.max_open_docs,
             COALESCE(x.mobile, ''), COALESCE(x.fax, ''), COALESCE(x.website, ''), COALESCE(x.position, ''), COALESCE(x.company_name, ''), COALESCE(x.company_address, ''), COALESCE(x.short_name, ''), COALESCE(x.note, ''), x.manager_code, x.branch_code, COALESCE(x.is_active, true), COALESCE(x.created_date::timestamptz, now()), COALESCE(x.created_by, '')
        FROM jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb) AS x(code text, name text, kind text, group_code text, tax_code text, address text, phone text, email text, contact_name text, bank_account_no text, bank_account_holder text, bank_name text, payment_term_days int, credit_limit numeric, max_open_docs int,
             mobile text, fax text, website text, position text, company_name text, company_address text, short_name text, note text, manager_code text, branch_code text, is_active boolean, created_date date, created_by text)
      ON CONFLICT (tenant_id, code) DO UPDATE SET name = EXCLUDED.name, kind = EXCLUDED.kind, group_code = COALESCE(EXCLUDED.group_code, partners.group_code),
             mobile = EXCLUDED.mobile, fax = EXCLUDED.fax, website = EXCLUDED.website, position = EXCLUDED.position, company_name = EXCLUDED.company_name,
             company_address = EXCLUDED.company_address, short_name = EXCLUDED.short_name, note = EXCLUDED.note, manager_code = EXCLUDED.manager_code,
             branch_code = EXCLUDED.branch_code, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, created_by = EXCLUDED.created_by,
             tax_code = COALESCE(EXCLUDED.tax_code, partners.tax_code), address = COALESCE(EXCLUDED.address, partners.address), phone = EXCLUDED.phone,
             email = COALESCE(EXCLUDED.email, partners.email), contact_name = CASE WHEN EXCLUDED.contact_name <> '' THEN EXCLUDED.contact_name ELSE partners.contact_name END,
             bank_account_no = CASE WHEN EXCLUDED.bank_account_no <> '' THEN EXCLUDED.bank_account_no ELSE partners.bank_account_no END,
             bank_account_holder = CASE WHEN EXCLUDED.bank_account_holder <> '' THEN EXCLUDED.bank_account_holder ELSE partners.bank_account_holder END,
             bank_name = CASE WHEN EXCLUDED.bank_name <> '' THEN EXCLUDED.bank_name ELSE partners.bank_name END,
             payment_term_days = COALESCE(EXCLUDED.payment_term_days, partners.payment_term_days), credit_limit = COALESCE(EXCLUDED.credit_limit, partners.credit_limit),
             max_open_docs = COALESCE(EXCLUDED.max_open_docs, partners.max_open_docs), updated_at = now()
      RETURNING (xmax = 0) AS inserted`.execute(trx);
    for (const x of r.rows) if (x.inserted) res.added++; else res.updated++;
  }
  if (noGroup) res.warnings.push(`${noGroup} đối tượng chưa gắn được nhóm vì nhóm chưa có: quay về dữ liệu gốc của Nhóm đối tượng (DM08) trước`);
  return res;
}
