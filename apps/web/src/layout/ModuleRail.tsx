/**
 * Thanh phân hệ dọc sát mép trái: logo (về trang Tổng quan) và mọi phân hệ người dùng có quyền.
 * Bấm một phân hệ → trang chủ phân hệ (/app/<key>), menu chức năng của phân hệ hiện ở cột kế bên (SideNav).
 */
import { Link, useLocation } from 'react-router-dom';
import { BarChart3, LayoutGrid } from 'lucide-react';
import { ModuleIcon } from '../domains/icons';
import type { AppModule } from './menu';

export function ModuleRail({ modules, current, logo, tenantName }: { modules: AppModule[]; current: string; logo?: string | null; tenantName?: string }) {
  const home = useLocation().pathname === '/';
  return (
    <nav className="rail" aria-label="Phân hệ">
      <Link to="/" className={`rail-logo ${logo ? 'has-image' : ''}`} title={tenantName}>
        <span>{logo ? <img src={logo} alt={tenantName ?? ''} /> : <BarChart3 size={20} />}</span>
      </Link>
      <div className="rail-items">
        <Link to="/" className={`rail-item ${home ? 'active' : ''}`}><LayoutGrid size={20} />Tổng quan</Link>
        {modules.map((m) => (
          <Link key={m.key} to={`/app/${m.key}`} className={`rail-item ${!home && m.key === current ? 'active' : ''}`} title={m.description}>
            <ModuleIcon name={m.icon} size={20} />{m.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
