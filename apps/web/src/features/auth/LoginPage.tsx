import { useEffect, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { BarChart3 } from 'lucide-react';
import { useAuth, inFrame, askParentLogin } from '@/lib/auth';
import { api, errorText } from '@/lib/api';
import { Field, Button, Alert } from '@/components/ui';

export function LoginPage() {
  const { user, login } = useAuth();
  const [tenantCode, setTenant] = useState(() => {
    try { return localStorage.getItem('ketoan.tenant') ?? ''; } catch { return ''; }
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Hai cách đăng nhập, người dùng tự chọn (KHÔNG tự chuyển trang): (1) tài khoản ERP — mã đơn vị, email, mật khẩu (tài khoản
  // cấp cho kế toán); (2) nút "Đăng nhập bằng tài khoản trang quản trị" → sang hệ thống quản trị lấy vé, đang đăng nhập bên đó
  // là quay lại vào luôn. Nút chỉ hiện khi máy chủ đã cấu hình đăng nhập qua trang quản trị.
  const [ssoUrl, setSsoUrl] = useState<string | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  useEffect(() => {
    if (user) return;
    if (inFrame) { askParentLogin(); return; }
    void api.get<{ loginUrl: string | null }>('/api/v1/auth/wp-sso').then((r) => setSsoUrl(r.loginUrl)).catch(() => { /* không có thì chỉ đăng nhập bằng mật khẩu */ });
  }, [user]);
  const loginByAdmin = () => {
    if (!ssoUrl) return;
    setRedirecting(true);
    const back = window.location.origin + '/';
    window.location.href = ssoUrl + (ssoUrl.includes('?') ? '&' : '?') + 'return=' + encodeURIComponent(back);
  };

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(tenantCode.trim(), email.trim(), password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <aside className="login-side">
        <div className="login-brand"><span><BarChart3 size={20} /></span> ERP Kế toán</div>
        <div>
          <h2>Sổ sách, kho và công nợ ở cùng một chỗ</h2>
          <p>Lập chứng từ một lần, sổ cái, tồn kho, công nợ và báo cáo thuế tự cập nhật theo.</p>
        </div>
      </aside>
      <main className="login-main">
        <form className="login-card" onSubmit={submit}>
          <h1>Đăng nhập</h1>
          <Field label="Mã đơn vị">
            <input className="input" value={tenantCode} onChange={(e) => setTenant(e.target.value)} required autoComplete="organization" />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" autoFocus />
          </Field>
          <Field label="Mật khẩu">
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
          </Field>
          {error && <Alert tone="bad" role="alert">{error}</Alert>}
          <Button variant="primary" className="btn-block" disabled={busy || redirecting}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</Button>
          {(ssoUrl || inFrame) && (
            <>
              <div className="login-or">hoặc</div>
              <Button type="button" className="btn-block" disabled={busy || redirecting || inFrame} onClick={loginByAdmin} title="Dùng tài khoản trang quản trị bán hàng: đang đăng nhập bên đó thì vào luôn; quyền theo phân quyền ở trang quản trị">
                                          {inFrame || redirecting ? 'Đang chuyển sang trang quản trị…' : 'Đăng nhập bằng tài khoản trang quản trị'}
                                        </Button>
            </>
          )}
        </form>
      </main>
    </div>
  );
}
