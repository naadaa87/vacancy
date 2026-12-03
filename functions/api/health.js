// GET /api/health — 설정 상태 확인 (민감 정보 없음)
import { json, hasDb, db, mailConfigured, mailFrom, gmailConfigured, adminAccount } from '../../lib/server.js';
export async function onRequestGet({ env }) {
  let dbOk = false, dbError = null;
  if (hasDb(env)) {
    try { const DB = await db(env); await DB.prepare('SELECT COUNT(*) AS n FROM users').first(); dbOk = true; }
    catch (e) { dbError = String(e && e.message || e).slice(0, 120); }
  }
  return json({
    ok: true,
    db_bound: hasDb(env),
    db_ready: dbOk,
    db_error: dbError,
    mail: mailConfigured(env),
    // 알림 받는 주소·보내는 주소는 넣지 않으면 기본값(spaceblank0100@gmail.com, noreply@vacancy.co.kr)으로 동작합니다. 관리자 아이디·비밀번호는 꼭 넣어야 합니다.
    mail_from_set: true, mail_from_default: !env.CONTACT_FROM, mail_from_domain: (String(mailFrom(env)).match(/@([^\s>]+)/) || [])[1] || '',
    gmail: gmailConfigured(env), gmail_client_set: !!env.GMAIL_CLIENT_ID, gmail_secret_set: !!env.GMAIL_CLIENT_SECRET, gmail_token_set: !!env.GMAIL_REFRESH_TOKEN,
    contact_to_set: true, contact_to_default: !env.CONTACT_TO,
    admin_set: !!adminAccount(env), admin_id_set: !!String(env.ADMIN_ID || '').trim(), admin_pw_set: !!String(env.ADMIN_PASSWORD || ''),
    site_url_default: !env.SITE_URL,
  });
}
