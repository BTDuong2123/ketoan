/** Hằng số, định dạng số dùng chung của phiếu mua. */
import { type PDoc } from '@ketoan/contracts/purchasing';
import { type PurchaseData } from '../data';

export type Tab = 'lines' | 'payment' | 'invoices' | 'accounting' | 'cost' | 'files' | 'supplier-files' | 'history';
export const num = (s: string) => { const n = Number(s.replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const fmt = (n: number | undefined) => (n ? n.toLocaleString('vi-VN') : '');
let seq = 0;
export const newKey = () => `L${Date.now().toString(36)}${(seq++).toString(36)}`;
export interface CatalogProduct { sku: string; name: string; unit: string; taxInCode: string | null; brandCode?: string | null }
export type PurchaseFormProps = { value: PDoc; data: PurchaseData; onClose: () => void; onSaved: () => void; onOpen?: (d: PDoc) => void };
