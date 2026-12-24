/** Dùng chung của màn Kiến trúc & Nghiệp vụ. */

interface SchemaColumn { name: string; type: string; nullable: boolean; default: string | null; identity: boolean; comment: string | null; hint: string | null; references: { table: string; column: string } | null }

export interface SchemaTable {
  name: string; group: string; label: string; term: string | null; purpose: string | null; module: string | null; comment: string | null; rowEstimate: number;
  columns: SchemaColumn[]; primaryKey: string[];
  foreignKeys: { name: string; columns: string[]; refTable: string; refColumns: string[]; def: string }[];
  referencedBy: { name: string; table: string; columns: string[] }[];
  constraints: { name: string; kind: 'unique' | 'check'; def: string }[];
  indexes: { name: string; unique: boolean; def: string }[];
  triggers: { name: string; func: string; def: string; note: string | null }[];
}

export interface SchemaGroup { key: string; label: string; summary: string }
export interface SchemaDto { groups: SchemaGroup[]; tables: SchemaTable[] }

/** Tên bảng bấm được. */
export function T({ name, onTable }: { name: string; onTable: (n: string) => void }) {
  return <button className="arch-table-link mono" onClick={() => onTable(name)} title="Xem cấu trúc bảng">{name}</button>;
}
