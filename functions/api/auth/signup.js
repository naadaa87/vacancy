// POST /api/auth/signup — 회원가입
// 이메일 인증 없이 바로 가입됩니다.
import { handle, readJson, json, HttpError, db, clip, fmtPhone, isEmail, normEmail, nowIso, hashPassword, passwordProblem,
  createSession, isAdminEmail } from '../../../lib/server.js';

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  if (b.website) return json({ ok: true }); // 허니팟
  const email = normEmail(b.email);
  const name = clip(b.name, 60);
  const phone = fmtPhone(clip(b.phone, 30));
  const role = clip(b.role, 30);
  const company = clip(b.company, 100);
  const fields = [];
  if (!name) fields.push('name');
  if (!isEmail(email)) fields.push('email');
  if (phone && phone.replace(/\D/g, '').length < 9) fields.push('phone');
  if (!role) fields.push('role');
  if (b.agree_terms !== true || b.agree_privacy !== true) fields.push('agree');
  const pwErr = passwordProblem(b.password);
  if (pwErr) fields.push('password');
  if (fields.length) throw new HttpError('validation', 422, { fields, message: pwErr || undefined });

  if (isAdminEmail(env, email)) throw new HttpError('validation', 422, { fields: ['email'], message: '이 이메일은 관리자 아이디로 쓰고 있어 회원가입할 수 없습니다. 관리자는 /admin 에서 바로 로그인하세요.' });
  const DB = await db(env);
  const exists = await DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(email).first();
  if (exists) throw new HttpError('email_taken', 409);

  const now = nowIso();
  const res = await DB.prepare(
    `INSERT INTO users (email, password_hash, name, phone, role, company, marketing, terms_agreed_at, email_verified, created_at, updated_at)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,1,?9,?9)`
  ).bind(email, await hashPassword(b.password), name, phone, role, company, b.marketing ? 1 : 0, now, now).run();
  const userId = res.meta.last_row_id;

  const cookies = await createSession(env, request, userId);
  return json({ ok: true }, 201, { 'Set-Cookie': cookies });
});
