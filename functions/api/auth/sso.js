// POST /api/auth/sso — choisijun.com 통합 관리자 로그인. 표가 맞으면 관리자 계정으로 로그인합니다.
import { db, createSession, adminAccount } from '../../../lib/server.js';
import { openAdminAccount } from '../../../lib/admin-login.js';
import { ssoTicketOk, ssoGo } from '../../../lib/family-sso.js';

export async function onRequestPost({ request, env }) {
  const A = adminAccount(env);
  if (!A || !(await ssoTicketOk(request, 'gongbaek'))) return ssoGo('/admin');
  const u = await openAdminAccount(await db(env), A);
  return ssoGo('/admin', await createSession(env, request, u.id));
}
