/** Tài khoản đang đăng nhập (góc phải thanh trên): tên, vai trò, đơn vị; đổi mật khẩu, đăng xuất. */
import { useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { ROLE_LABELS, type Role } from '@ketoan/contracts';
import { ChangePasswordModal } from '@/features/access/ChangePasswordModal';
import { useAuth } from '@/lib/auth';
import { useClickOutside } from '@/lib/useClickOutside';

/** Chữ viết tắt trong ảnh đại diện: chữ đầu của họ và của tên. */
const initials = (name?: string) => {
  const w = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[w.length - 1]![0] : '')).toUpperCase();
};

export function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const box = useClickOutside<HTMLDivElement>(open, () => setOpen(false));
  return (
    <div className="user-menu" ref={box}>
      <button type="button" className="user-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Tài khoản" title={user?.fullName}>{initials(user?.fullName)}</button>
      {open && (
        <div className="user-pop">
          <div className="user-pop-head">
            <b>{user?.fullName}</b>
            <span className="muted">{user?.email}</span>
            <span className="muted">{ROLE_LABELS[user?.role as Role] ?? user?.role} · {user?.tenant.name}</span>
          </div>
          <button type="button" onClick={() => { setOpen(false); setChangingPassword(true); }}><KeyRound size={16} /> Đổi mật khẩu</button>
          <button type="button" onClick={logout}><LogOut size={16} /> Đăng xuất</button>
        </div>
      )}
      {changingPassword && <ChangePasswordModal onClose={() => setChangingPassword(false)} />}
    </div>
  );
}
