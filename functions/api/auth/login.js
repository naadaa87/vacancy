// POST /api/auth/login — 로그인
// 관리자: Cloudflare 환경변수 ADMIN_ID / ADMIN_PASSWORD 와 같으면 관리자 계정으로 로그인합니다 (회원가입 필요 없음).
import { handle, readJson, json, HttpError, db, normEmail, nowIso, verifyPassword, hashPassword, randomToken, createSession, adminAccount, sameSecret } from '../../../lib/server.js';

const MAX_FAILS = 5, LOCK_MIN = 15;

async function fail(DB, u) {
  const fails = (u.failed_logins || 0) + 1;
  const lock = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MIN * 6e4).toISOString() : null;
  await DB.prepare(`UPDATE users SET failed_logins = ?1, locked_until = ?2 WHERE id = ?3`).bind(lock ? 0 : fails, lock, u.id).run();
  throw new HttpError(lock ? 'locked' : 'invalid_credentials', lock ? 429 : 401, lock ? { until: lock } : {});
}

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const email = normEmail(b.email);
  const password = String(b.password || '');
  if (!email || !password) throw new HttpError('validation', 422);
  const DB = await db(env);
  const A = adminAccount(env);

  /* 관리자 로그인 */
  if (A && (email === A.id || email === A.email)) {
    const now = nowIso();
    let u = await DB.prepare(`SELECT * FROM users WHERE email = ?1`).bind(A.email).first();
    if (!u) {
      // 처음 로그인할 때 관리자 계정을 만듭니다. 이 계정의 비밀번호는 쓰지 않고, 항상 ADMIN_PASSWORD 로 확인합니다.
      await DB.prepare(`INSERT INTO users (email, password_hash, name, role, email_verified, is_admin, created_at, updated_at) VALUES (?1,?2,'관리자','other',1,0,?3,?3)`)
        .bind(A.email, await hashPassword(randomToken(24)), now).run();
      u = await DB.prepare(`SELECT * FROM users WHERE email = ?1`).bind(A.email).first();
    }
    if (u.locked_until && u.locked_until > now) throw new HttpError('locked', 429, { until: u.locked_until });
    if (!(await sameSecret(password, A.password))) await fail(DB, u);
    // 처음 관리자로 로그인할 때 이 계정에 남아 있던 다른 로그인은 모두 끊습니다 (예전에 같은 이메일로 가입한 사람이 있었을 경우 대비)
    if (!u.is_admin) await DB.prepare(`DELETE FROM sessions WHERE user_id = ?1`).bind(u.id).run();
    await DB.prepare(`UPDATE users SET is_admin = 1, email_verified = 1, password_hash = ?1, failed_logins = 0, locked_until = NULL, last_login_at = ?2, updated_at = ?2 WHERE id = ?3`)
      .bind(await hashPassword(randomToken(24)), now, u.id).run();
    const cookies = await createSession(env, request, u.id);
    return json({ ok: true, admin: true }, 200, { 'Set-Cookie': cookies });
  }

  /* 일반 회원 로그인 */
  const u = await DB.prepare(`SELECT * FROM users WHERE email = ?1`).bind(email).first();
  if (!u) { await verifyPassword(password, 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAA'); throw new HttpError('invalid_credentials', 401); }
  if (u.locked_until && u.locked_until > nowIso()) throw new HttpError('locked', 429, { until: u.locked_until });
  if (!(await verifyPassword(password, u.password_hash))) await fail(DB, u);
  await DB.prepare(`UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ?1 WHERE id = ?2`).bind(nowIso(), u.id).run();
  const cookies = await createSession(env, request, u.id);
  return json({ ok: true }, 200, { 'Set-Cookie': cookies });
});
