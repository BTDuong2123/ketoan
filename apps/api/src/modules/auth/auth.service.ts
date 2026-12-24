/**
 * Luật đăng nhập: kiểm mật khẩu, trạng thái, cấp phiên.
 */
import { db } from '../../db/client.js';
import { Errors } from '../../core/errors.js';
import type { AuthContext } from '../../core/auth.js';
import { fakeVerify, verifyPassword } from '../../core/security/password.js';
import { signSession } from '../../core/security/tokens.js';
import { loginGuard } from '../../core/security/login-guard.js';
import { authRepository } from './auth.repository.js';
import type { LoginBody, SessionUser } from './auth.schemas.js';

export const authService = {
  async login(body: LoginBody, ip: string): Promise<{ token: string; user: SessionUser }> {
    const guard = loginGuard(`${body.tenantCode}/${body.email}`, ip);
    guard.check();
    const row = await authRepository.findUserForLogin(db, body.tenantCode, body.email);
    // Cùng một thông báo cho mọi trường hợp sai để không lộ email nào tồn tại.
    const invalid = Errors.unauthorized('Mã đơn vị, email hoặc mật khẩu không đúng');
    const usable = row && row.is_active && row.tenant_active ? row : null;
    if (!usable) await fakeVerify(body.password);
    if (!usable || !(await verifyPassword(body.password, usable.password_hash))) { guard.fail(); throw invalid; }
    guard.success();

    await authRepository.touchLogin(db, usable.id);
    const token = await signSession({ sub: usable.id, tid: usable.tenant_id, role: usable.role, name: usable.full_name, sv: Number(usable.session_version) });
    return {
      token,
      user: {
        id: usable.id,
        email: usable.email,
        fullName: usable.full_name,
        role: usable.role,
        tenant: { id: usable.tenant_id, code: usable.tenant_code, name: usable.tenant_name },
        permissions: [],
      },
    };
  },

  async me(auth: AuthContext): Promise<SessionUser> {
    if (auth.kind !== 'user') throw Errors.forbidden('Chỉ dùng cho người dùng đăng nhập');
    const userId = auth.actor.slice('user:'.length);
    const row = await authRepository.findUserById(db, auth.tenantId, userId);
    if (!row) throw Errors.unauthorized();
    return {
      id: row.id,
      email: row.email,
      fullName: row.full_name,
      role: row.role,
      tenant: { id: row.tenant_id, code: row.tenant_code, name: row.tenant_name },
      permissions: [...auth.permissions],
    };
  },
};
