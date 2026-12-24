/** Dùng chung của màn Cơ sở dữ liệu mua hàng. */
import { type ReactNode } from 'react';
import { Card } from '@/components/ui';
import '../purchasing.css';
import './db-schema.css';

interface DbColumn { name: string; type: string; nullable: boolean; default: string | null; comment: string | null }
interface DbTable { name: string; layer: 'module' | 'catalog' | 'core'; label: string; purpose: string; comment: string | null; rows: number; columns: DbColumn[]; indexes: { name: string; def: string }[]; triggers: { name: string; timing: string; events: string; fn: string; note: string }[] }
export interface Schema { layers: { layer: string; label: string; tables: string[] }[]; tables: DbTable[]; migrations: string[] }
export interface Scenario { th: number; title: string; how: string; expected?: string; result?: string; ok?: boolean }
export type Tab = 'schema-summary' | 'overview' | 'examples' | 'process' | 'units' | 'tables' | 'json' | 'scenarios' | 'extensions';
export const LAYER_CLS: Record<string, string> = { module: 'db-l-module', catalog: 'db-l-catalog', core: 'db-l-core' };
export const T = ({ n, onOpen }: { n: string; onOpen?: (n: string) => void }) => <button type="button" className="db-tag mono" onClick={() => onOpen?.(n)} title="Xem cột, chỉ mục, trigger">{n}</button>;
export const Panel = ({ title, children }: { title: ReactNode; children: ReactNode }) => <Card className="db-panel"><h3>{title}</h3>{children}</Card>;
