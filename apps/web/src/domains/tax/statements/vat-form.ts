/** Tính các chỉ tiêu tờ khai GTGT trên màn hình. */
import { type Manual, MANUAL } from './vat-return-common';

/** Cùng công thức với máy chủ (vat-return.service.ts → computeForm) để số đổi ngay khi gõ. */
export function computeForm(auto: Record<string, number>, manual: Manual): Record<string, number> {
  const v: Record<string, number> = { ...auto };
  for (const k of MANUAL) if (manual[k] !== undefined) v[k] = Number(manual[k]);
  for (const k of ['21', '22', '23a', '24a', '32b', '34a', '37', '38', '39a', '40b', '42']) v[k] = v[k] ?? 0;
  if (manual['25'] === undefined) v['25'] = auto['25'] ?? v['24'] ?? 0;
  const g = (k: string) => v[k] ?? 0;
  v['27'] = g('29') + g('30') + g('32') + g('32a') - g('32b');
  v['28'] = g('31') + g('33');
  v['34'] = g('26') + g('27') + g('34a');
  v['35'] = g('28');
  v['36'] = g('35') - g('25');
  const x = g('36') - g('22') + g('37') - g('38') - g('39a');
  v['40a'] = Math.max(x, 0);
  v['40'] = g('40a') - g('40b');
  v['41'] = Math.max(-x, 0);
  v['43'] = g('41') - g('42');
  return v;
}
