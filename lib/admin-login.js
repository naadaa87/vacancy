// 관리자 계정 준비 — 비밀번호 로그인(login.js)과 통합 로그인(sso.js)이 함께 씁니다.
import { nowIso, hashPassword, randomToken } from './server.js';

/** 관리자 계정을 찾고, 없으면 만듭니다. 이 계정의 비밀번호는 쓰지 않고, 항상 ADMIN_PASSWORD 로 확인합니다. */
export async function findAdminAccount(DB, A) {
  const find = () => DB.prepare(`SELECT * FROM users WHERE email = ?1`).bind(A.email).first();
  const u = await find();
  if (u) return u;
  await DB.prepare(`INSERT INTO users (email, password_hash, name, role, email_verified, is_admin, created_at, updated_at) VALUES (?1,?2,'관리자','other',1,0,?3,?3)`)
    .bind(A.email, await hashPassword(randomToken(24)), nowIso()).run();
  return find();
}

/** 본인 확인이 끝난 뒤 부릅니다: 관리자 권한을 켜고 로그인 기록을 남깁니다 */
export async function openAdminAccount(DB, A, found) {
  const u = found || await findAdminAccount(DB, A);
  // 처음 관리자로 로그인할 때 이 계정에 남아 있던 다른 로그인은 모두 끊습니다 (예전에 같은 이메일로 가입한 사람이 있었을 경우 대비)
  if (!u.is_admin) await DB.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(u.id).run();
  await DB.prepare(`UPDATE users SET is_admin = 1, email_verified = 1, password_hash = ?1, failed_logins = 0, locked_until = NULL, last_login_at = ?2, updated_at = ?2 WHERE id = ?3`)
    .bind(await hashPassword(randomToken(24)), nowIso(), u.id).run();
  return u;
}
