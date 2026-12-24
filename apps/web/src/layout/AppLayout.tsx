/**
 * Khung trang sau khi đăng nhập:
 *   [ModuleRail: phân hệ] [SideNav: chức năng của phân hệ] [thanh trên + vùng làm việc nhiều thẻ]
 * Kiểu dáng: styles/layout.css, menu.css, topbar.css, workspace-tabs.css.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, PanelLeftOpen } from 'lucide-react';
import { WorkBranchButton } from '@/components/WorkBranch';
import { useAuth, inFrame } from '@/lib/auth';
import { workBranch } from '@/lib/workBranch';
import { AssistantBubble, AssistantDock } from '../addins/assistant/AssistantBubble';
import { useTenant } from '../features/system/TenantPage';
import { OnlineUsers } from './OnlineUsers';
import { useFitTables } from './fitTables';
import { MenuSearch } from './MenuSearch';
import { MobileNav } from './MobileNav';
import { ModuleRail } from './ModuleRail';
import { PinBar } from './PinBar';
import { PrintSign } from './PrintSign';
import { SideNav } from './SideNav';
import { useSideNavSize } from './sideNavSize';
import { TabWorkspace } from './TabWorkspace';
import { useActiveModule } from './useActiveModule';
import { useAddIns, useAppMenu } from './useAppMenu';
import { useEnvLabel } from './useEnvLabel';
import { UserMenu } from './UserMenu';
import { Badge } from '@/components/ui';

export function AppLayout() {
  const { user } = useAuth();
  // Chi nhánh đang làm việc lưu theo đơn vị × người dùng.
  workBranch.setScope(user ? `${user.tenant.id}:${user.id}` : '');
  const { pathname } = useLocation();
  const [mobileNav, setMobileNav] = useState(false);
  const nav = useSideNavSize();
  const menu = useAppMenu();
  const mod = useActiveModule(menu);
  const { data: tenant } = useTenant();
  const hasAssistant = useAddIns().some((a) => a.id === 'assistant');
  const { envLabel, taxBook } = useEnvLabel();
  useFitTables();
  useParentSearch();

  const envBanner = envLabel ? <div className="env-banner">{envLabel} · dữ liệu thử</div> : null;
  const page = <main className="page"><TabWorkspace menu={menu} /><PrintSign /></main>;

  // Nhúng trong trang quản trị: menu nằm bên trang quản trị → chỉ còn màn hình.
  if (inFrame) return <div className="shell embed">{envBanner}{page}</div>;

  // Trang Tổng quan đã là lưới phân hệ nên không cần menu chức năng.
  const hasNav = pathname !== '/';
  const showNav = hasNav && !nav.collapsed;
  return (
    <>
      {envBanner}
      <div className="shell" style={{ '--nav-w': `${showNav ? nav.width : 0}px` } as CSSProperties}>
        <ModuleRail modules={mod.modules} current={mod.current.key} logo={tenant?.logo} tenantName={user?.tenant.name} />
        {showNav
          ? <SideNav title={<Link to={`/app/${mod.current.key}`}>{mod.current.label}</Link>} items={mod.items} onCollapse={() => nav.collapse(true)} onResizeStart={nav.startResize} />
          : <span />}
        <div className="shell-main">
          <header className="topbar">
            <button type="button" className="icon-btn mobile-nav-btn" onClick={() => setMobileNav(true)} aria-label="Mở menu"><Menu size={20} /></button>
            {hasNav && nav.collapsed && <button type="button" className="icon-btn nav-open" onClick={() => nav.collapse(false)} aria-label="Mở menu chức năng" title="Mở menu chức năng"><PanelLeftOpen size={18} /></button>}
            <MenuSearch items={menu} />
            <PinBar menu={menu} />
            <div className="topbar-right">
              {taxBook && <Badge tone="bad">SỔ THUẾ</Badge>}
              {hasAssistant && <AssistantDock />}
              <OnlineUsers menu={menu} />
              <WorkBranchButton />
              <UserMenu />
            </div>
          </header>
          {page}
        </div>
      </div>
      {hasAssistant && <AssistantBubble menu={menu} />}
      {mobileNav && <MobileNav modules={mod.modules} current={mod.current.key} menu={menu} onChoose={mod.choose} onClose={() => setMobileNav(false)} />}
    </>
  );
}

/** Khi nhúng: Ctrl + K mở ô tìm màn của trang quản trị. */
function useParentSearch() {
  useEffect(() => {
    if (!inFrame) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); window.parent.postMessage({ type: 'ketoan:search' }, '*'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
