/** Dùng chung của đơn đặt hàng. */

export const n = (v: unknown) => { const x = typeof v === 'number' ? v : Number(String(v ?? '').replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return Number.isFinite(x) ? x : 0; };
let seq = 0;
export const key = () => `L${Date.now().toString(36)}${(seq++).toString(36)}`;
