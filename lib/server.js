/**
 * 공백 홈페이지 서버 공통 모듈 (Cloudflare Pages Functions에서 import)
 * - D1 테이블 자동 생성
 * - 비밀번호 해시(PBKDF2-SHA256), 세션 쿠키
 * - 이메일 발송(Resend)
 */

export const SESSION_COOKIE = 'gb_session';
export const LOGIN_HINT_COOKIE = 'gb_li'; // 화면 표시용(로그인 여부 힌트). 인증에는 쓰지 않음
const SESSION_DAYS = 30;
const PBKDF2_ITER = 100000;

/* ---------------- 응답 도우미 ---------------- */
export function json(data, status = 200, headers = {}) {
  const h = new Headers({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  for (const [k, v] of Object.entries(headers)) {
    if (Array.isArray(v)) v.forEach(x => h.append(k, x)); else h.set(k, v);
  }
  return new Response(JSON.stringify(data), { status, headers: h });
}
export const fail = (error, status = 400, extra = {}) => json({ ok: false, error, ...extra }, status);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const clip = (s, n = 300) => String(s ?? '').trim().slice(0, n);
export const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || ''));
export const normEmail = s => String(s || '').trim().toLowerCase();
export const nowIso = () => new Date().toISOString();

/* 같은 사이트에서 온 JSON 요청만 허용 (CSRF 방지) */
export async function readJson(request) {
  const origin = request.headers.get('Origin');
  if (origin) {
    const host = new URL(request.url).host;
    if (new URL(origin).host !== host) throw new HttpError('bad_origin', 403);
  }
  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new HttpError('bad_content_type', 415);
  try { return await request.json(); } catch { throw new HttpError('bad_request', 400); }
}

/* multipart 등 JSON이 아닌 요청의 출처 확인 */
export function checkOrigin(request) {
  const origin = request.headers.get('Origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) throw new HttpError('bad_origin', 403);
}

export class HttpError extends Error {
  constructor(code, status = 400, extra = {}) { super(code); this.code = code; this.status = status; this.extra = extra; }
}
export function handle(fn) {
  return async (ctx) => {
    try { return await fn(ctx); }
    catch (e) {
      if (e instanceof HttpError) return fail(e.code, e.status, e.extra);
      console.error(e);
      return fail('server_error', 500);
    }
  };
}

/* ---------------- 데이터베이스 ---------------- */
let schemaReady = false;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    role TEXT,
    company TEXT,
    marketing INTEGER DEFAULT 0,
    email_verified INTEGER DEFAULT 0,
    is_admin INTEGER DEFAULT 0,
    failed_logins INTEGER DEFAULT 0,
    locked_until TEXT,
    terms_agreed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    last_login_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    ip TEXT,
    user_agent TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)`,
  `CREATE TABLE IF NOT EXISTS user_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    purpose TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS inquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    user_id INTEGER,
    name TEXT NOT NULL,
    role TEXT,
    phone TEXT NOT NULL,
    email TEXT NOT NULL,
    type TEXT NOT NULL,
    address TEXT NOT NULL,
    floor_area TEXT,
    status TEXT,
    conditions TEXT,
    message TEXT NOT NULL,
    marketing INTEGER DEFAULT 0,
    source TEXT,
    page TEXT,
    ip TEXT,
    user_agent TEXT,
    handled INTEGER DEFAULT 0,
    admin_memo TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_inquiries_created ON inquiries (created_at)`,
  `CREATE TABLE IF NOT EXISTS inquiry_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    inquiry_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    author TEXT,
    kind TEXT NOT NULL,
    body TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_notes_inquiry ON inquiry_notes (inquiry_id)`,
  `CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    created_by TEXT,
    kind TEXT NOT NULL DEFAULT 'report',
    title TEXT NOT NULL,
    body TEXT,
    link_url TEXT,
    file_name TEXT,
    file_type TEXT,
    file_size INTEGER,
    chunks INTEGER DEFAULT 0,
    is_ad INTEGER DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS file_chunks (
    document_id INTEGER NOT NULL,
    idx INTEGER NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (document_id, idx)
  )`,
  `CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id INTEGER NOT NULL,
    user_id INTEGER,
    inquiry_id INTEGER,
    email TEXT NOT NULL,
    name TEXT,
    token_hash TEXT NOT NULL UNIQUE,
    sent_at TEXT NOT NULL,
    mail_ok INTEGER DEFAULT 0,
    opened_at TEXT,
    open_count INTEGER DEFAULT 0,
    downloaded_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_deliv_doc ON deliveries (document_id)`,
  `CREATE INDEX IF NOT EXISTS idx_deliv_user ON deliveries (user_id)`,
  `CREATE TABLE IF NOT EXISTS unsubscribes (
    email TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
  )`,
];
// 이전 버전 inquiries 테이블에 없던 컬럼 추가 (이미 있으면 무시)
const MIGRATIONS = [
  `ALTER TABLE inquiries ADD COLUMN user_id INTEGER`,
  `ALTER TABLE inquiries ADD COLUMN admin_memo TEXT`,
  `ALTER TABLE inquiries ADD COLUMN stage TEXT DEFAULT 'new'`,
  `ALTER TABLE inquiries ADD COLUMN updated_at TEXT`,
  // 진행 기록 (2026-12): 다음 할 일·기한, 기록 고정·수정 시각
  `ALTER TABLE inquiries ADD COLUMN next_action TEXT`,
  `ALTER TABLE inquiries ADD COLUMN next_due TEXT`,
  `ALTER TABLE inquiry_notes ADD COLUMN pinned INTEGER DEFAULT 0`,
  `ALTER TABLE inquiry_notes ADD COLUMN updated_at TEXT`,
  // 접수 양식 개편 (2026-12): 접수번호, 재전송 중복 방지 키, 접수 종류(건물주·출점·소개), 목표·관계·회신 수단, 양식별 추가 항목
  `ALTER TABLE inquiries ADD COLUMN receipt TEXT`,
  `ALTER TABLE inquiries ADD COLUMN client_key TEXT`,
  `ALTER TABLE inquiries ADD COLUMN kind TEXT`,
  `ALTER TABLE inquiries ADD COLUMN goal TEXT`,
  `ALTER TABLE inquiries ADD COLUMN relation TEXT`,
  `ALTER TABLE inquiries ADD COLUMN reply_via TEXT`,
  `ALTER TABLE inquiries ADD COLUMN extra TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_inquiries_ckey ON inquiries (client_key)`,
  `CREATE INDEX IF NOT EXISTS idx_inquiries_receipt ON inquiries (receipt)`,
];

export function hasDb(env) { return !!(env && env.DB && typeof env.DB.prepare === 'function'); }

export async function db(env) {
  if (!hasDb(env)) throw new HttpError('db_not_configured', 503);
  if (!schemaReady) {
    for (const sql of SCHEMA) await env.DB.prepare(sql).run();
    for (const sql of MIGRATIONS) { try { await env.DB.prepare(sql).run(); } catch (_) { /* 이미 존재 */ } }
    try { await env.DB.prepare(`CREATE INDEX IF NOT EXISTS idx_inquiries_user ON inquiries (user_id)`).run(); } catch (_) {}
    try { await env.DB.prepare(`UPDATE inquiries SET stage = CASE WHEN handled = 1 THEN 'replied' ELSE 'new' END WHERE stage IS NULL`).run(); } catch (_) {}
    // 이메일 인증 절차를 없앴습니다 (2026-11). 예전에 인증하지 않은 회원도 모두 정상 회원으로 봅니다.
    try { await env.DB.prepare(`UPDATE users SET email_verified = 1 WHERE email_verified = 0`).run(); } catch (_) {}
    schemaReady = true;
  }
  return env.DB;
}

/* ---------------- 암호화 도우미 ---------------- */
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes); crypto.getRandomValues(a); return b64u(a);
}
export async function sha256(s) {
  return b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(password) {
  const salt = new Uint8Array(16); crypto.getRandomValues(salt);
  const bits = await pbkdf2(password, salt, PBKDF2_ITER);
  return `pbkdf2$${PBKDF2_ITER}$${b64u(salt)}$${b64u(bits)}`;
}
export async function verifyPassword(password, stored) {
  try {
    const [alg, iter, salt, hash] = String(stored).split('$');
    if (alg !== 'pbkdf2') return false;
    const bits = b64u(await pbkdf2(password, fromB64u(salt), parseInt(iter, 10)));
    if (bits.length !== hash.length) return false;
    let diff = 0; for (let i = 0; i < bits.length; i++) diff |= bits.charCodeAt(i) ^ hash.charCodeAt(i);
    return diff === 0;
  } catch { return false; }
}
export function passwordProblem(pw) {
  pw = String(pw || '');
  if (pw.length < 8) return '비밀번호는 8자 이상이어야 합니다.';
  if (pw.length > 128) return '비밀번호가 너무 깁니다.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return '영문과 숫자를 함께 사용해 주세요.';
  return null;
}

/* ---------------- 쿠키·세션 ---------------- */
export function getCookie(request, name) {
  const c = request.headers.get('Cookie') || '';
  for (const part of c.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}
function cookie(name, value, { maxAge, httpOnly = true, secure = true } = {}) {
  let s = `${name}=${encodeURIComponent(value)}; Path=/; SameSite=Lax`;
  if (secure) s += '; Secure';
  if (httpOnly) s += '; HttpOnly';
  if (maxAge !== undefined) s += `; Max-Age=${maxAge}`;
  return s;
}
const isLocal = request => { const h = new URL(request.url).hostname; return h === 'localhost' || h === '127.0.0.1'; };

export async function createSession(env, request, userId) {
  const DB = await db(env);
  const token = randomToken(32);
  const now = new Date();
  const exp = new Date(now.getTime() + SESSION_DAYS * 864e5);
  await DB.prepare(`INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip, user_agent) VALUES (?1,?2,?3,?4,?5,?6)`)
    .bind(await sha256(token), userId, now.toISOString(), exp.toISOString(),
      request.headers.get('CF-Connecting-IP') || '', clip(request.headers.get('User-Agent'), 200)).run();
  // 오래된 세션 정리
  await DB.prepare(`DELETE FROM sessions WHERE expires_at < ?1`).bind(now.toISOString()).run();
  const secure = !isLocal(request);
  const maxAge = SESSION_DAYS * 86400;
  return [cookie(SESSION_COOKIE, token, { maxAge, secure }), cookie(LOGIN_HINT_COOKIE, '1', { maxAge, httpOnly: false, secure })];
}
export function clearSessionCookies(request) {
  const secure = !isLocal(request);
  return [cookie(SESSION_COOKIE, '', { maxAge: 0, secure }), cookie(LOGIN_HINT_COOKIE, '', { maxAge: 0, httpOnly: false, secure })];
}
export async function destroySession(env, request) {
  const token = getCookie(request, SESSION_COOKIE);
  if (token && hasDb(env)) {
    const DB = await db(env);
    await DB.prepare(`DELETE FROM sessions WHERE token_hash = ?1`).bind(await sha256(token)).run();
  }
}

export async function currentUser(env, request) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token || !hasDb(env)) return null;
  const DB = await db(env);
  const row = await DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?1 AND s.expires_at > ?2`
  ).bind(await sha256(token), nowIso()).first();
  return row || null;
}
export async function requireUser(env, request) {
  const u = await currentUser(env, request);
  if (!u) throw new HttpError('unauthorized', 401);
  return u;
}
/* 환경변수를 넣지 않았을 때 쓰는 기본값 (Cloudflare에서 값을 넣으면 그 값이 우선) */
export const DEFAULTS = { admin: 'spaceblank0100@gmail.com', from: '공백 <noreply@vacancy.co.kr>', to: 'spaceblank0100@gmail.com' };
/* 관리자 계정 — Cloudflare Pages 환경변수로 정합니다 (회원가입·이메일 인증 없이)
   ADMIN_ID       (Text)   관리자 아이디. 이메일 주소를 권장(그 주소로 관리자 알림 메일이 갑니다). 'admin' 같은 아이디도 됩니다.
   ADMIN_PASSWORD (Secret) 관리자 비밀번호. 바꾸면 다음 로그인부터 새 비밀번호를 씁니다. */
export function adminAccount(env) {
  const id = String(env.ADMIN_ID || '').trim().toLowerCase();
  const password = String(env.ADMIN_PASSWORD || '');
  if (!id || !password) return null;
  const email = isEmail(id) ? id : (id.replace(/[^a-z0-9._-]/g, '') || 'admin') + '@admin.invalid';
  return { id, password, email };
}
export const adminEmails = env => { const a = adminAccount(env); return a ? [a.email] : []; };
export const mailFrom = env => env.CONTACT_FROM || DEFAULTS.from;

export function isAdmin(env, user) {
  if (!user) return false;
  // 관리자 아이디·비밀번호(환경변수)로 로그인한 계정만 관리자입니다. 아이디를 바꾸면 이전 계정의 권한은 사라집니다.
  const a = adminAccount(env);
  return !!a && !!user.is_admin && normEmail(user.email) === a.email;
}
export const isAdminEmail = (env, email) => { const a = adminAccount(env); return !!a && normEmail(email) === a.email; };
// 두 문자열을 같은 시간에 비교 (비밀번호 비교용)
export async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha256(String(a)), sha256(String(b))]);
  let d = x.length ^ y.length; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}
export async function requireAdmin(env, request) {
  const u = await requireUser(env, request);
  if (!isAdmin(env, u)) throw new HttpError('forbidden', 403);
  return u;
}
export function publicUser(env, u) {
  return {
    id: u.id, email: u.email, name: u.name, phone: u.phone || '', role: u.role || '', company: u.company || '',
    marketing: !!u.marketing, email_verified: !!u.email_verified, created_at: u.created_at,
    is_admin: isAdmin(env, u),
  };
}

/* ---------------- 일회용 토큰 (비밀번호 재설정) ---------------- */
export async function issueUserToken(env, userId, purpose, hours) {
  const DB = await db(env);
  const token = randomToken(32);
  const now = new Date();
  await DB.prepare(`DELETE FROM user_tokens WHERE user_id = ?1 AND purpose = ?2 AND used_at IS NULL`).bind(userId, purpose).run();
  await DB.prepare(`INSERT INTO user_tokens (token_hash, user_id, purpose, created_at, expires_at) VALUES (?1,?2,?3,?4,?5)`)
    .bind(await sha256(token), userId, purpose, now.toISOString(), new Date(now.getTime() + hours * 36e5).toISOString()).run();
  return token;
}
export async function consumeUserToken(env, token, purpose) {
  const DB = await db(env);
  const h = await sha256(String(token || ''));
  const row = await DB.prepare(`SELECT * FROM user_tokens WHERE token_hash = ?1 AND purpose = ?2`).bind(h, purpose).first();
  if (!row || row.used_at || row.expires_at < nowIso()) return null;
  await DB.prepare(`UPDATE user_tokens SET used_at = ?1 WHERE token_hash = ?2`).bind(nowIso(), h).run();
  return row.user_id;
}

/* ---------------- 이메일 (Resend) ----------------
 * RESEND_API_BASE 는 로컬 테스트용(메일 내용 확인)입니다. 운영에서는 설정하지 않습니다. */
export function mailConfigured(env) { return !!env.RESEND_API_KEY; }
// 메일을 받을 수 없는 주소 (이메일이 아닌 관리자 아이디로 만든 계정 등)
const undeliverable = a => !a || /\.invalid$/i.test(String(a).trim());
export async function sendMail(env, { to, subject, html, text, replyTo }) {
  if (!env.RESEND_API_KEY) return false;
  to = (Array.isArray(to) ? to : [to]).filter(a => !undeliverable(a));
  if (!to.length) return false;
  const from = mailFrom(env);
  try {
    const r = await fetch(`${env.RESEND_API_BASE || 'https://api.resend.com'}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: Array.isArray(to) ? to : [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!r.ok) console.error('resend', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error(e); return false; }
}
/* Gmail 발송 — 고객 한 분에게 가는 메일(문의 회신, 문의 접수 확인, 한 명에게 보내는 자료)을
   대표 지메일 계정에서 직접 보냅니다. 받는 분에게는 "공간백서 공백 <spaceblank0100@gmail.com>"으로 보이고,
   지메일 보낸편지함에도 남습니다. 여러 명에게 한꺼번에 보내는 메일과 관리자 알림은 계속 Resend로 나갑니다.
   GMAIL_CLIENT_ID (Text) · GMAIL_CLIENT_SECRET (Secret) · GMAIL_REFRESH_TOKEN (Secret) — 셋 다 있어야 켜집니다.
   GMAIL_SENDER (Text, 기본 spaceblank0100@gmail.com) · GMAIL_SENDER_NAME (Text, 기본 공간백서 공백)
   Gmail 발송이 실패하면 같은 메일을 Resend로 보냅니다. */
export const gmailConfigured = env => !!(env.GMAIL_CLIENT_ID && env.GMAIL_CLIENT_SECRET && env.GMAIL_REFRESH_TOKEN);
export const gmailSender = env => ({
  email: String(env.GMAIL_SENDER || 'spaceblank0100@gmail.com').trim(),
  name: String(env.GMAIL_SENDER_NAME || '공간백서 공백').trim(),
});
let gmailToken = null; // { key, value, exp } — 같은 인스턴스 안에서 재사용
async function gmailAccessToken(env) {
  if (gmailToken && gmailToken.key === env.GMAIL_REFRESH_TOKEN && gmailToken.exp > Date.now() + 60000) return gmailToken.value;
  const r = await fetch(`${env.GMAIL_OAUTH_BASE || 'https://oauth2.googleapis.com'}/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GMAIL_CLIENT_ID, client_secret: env.GMAIL_CLIENT_SECRET, refresh_token: env.GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' }).toString(),
  });
  if (!r.ok) { console.error('gmail token', r.status, await r.text()); gmailToken = null; return null; }
  const j = await r.json();
  gmailToken = { key: env.GMAIL_REFRESH_TOKEN, value: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return j.access_token;
}
const utf8b64 = s => { let bin = ''; for (const b of new TextEncoder().encode(s)) bin += String.fromCharCode(b); return btoa(bin); };
// 메일 머리글용 한글 인코딩 (RFC 2047, 한 조각 75자 이내)
export function encodeHeaderWord(s) {
  s = String(s || '').replace(/[\r\n]+/g, ' ');
  if (/^[\x20-\x7e]*$/.test(s)) return s;
  const parts = []; let cur = '', bytes = 0;
  for (const ch of s) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > 45) { parts.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += n;
  }
  if (cur) parts.push(cur);
  return parts.map(p => `=?UTF-8?B?${utf8b64(p)}?=`).join('\r\n ');
}
const cleanAddr = a => String(a || '').replace(/[\r\n<>",]/g, '').trim();
function mimeAddress(name, email) {
  email = cleanAddr(email);
  if (!name) return email;
  const n = /^[\x20-\x7e]*$/.test(name) ? `"${String(name).replace(/["\\\r\n]/g, '')}"` : encodeHeaderWord(name);
  return `${n} <${email}>`;
}
const wrap76 = s => s.replace(/.{1,76}/g, '$&\r\n');
export function buildMime({ from, to, replyTo, subject, text, html }) {
  const boundary = 'gb_' + randomToken(12).replace(/[^A-Za-z0-9]/g, '');
  const head = [
    `From: ${from}`, `To: ${cleanAddr(to)}`, ...(replyTo ? [`Reply-To: ${cleanAddr(replyTo)}`] : []),
    `Subject: ${encodeHeaderWord(subject)}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, 'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', wrap76(utf8b64(body || ''))].join('\r\n');
  return head.join('\r\n') + '\r\n\r\n' + part('text/plain', text || '') + '\r\n' + part('text/html', html || '') + `\r\n--${boundary}--\r\n`;
}
export async function sendGmail(env, { to, subject, html, text, replyTo }) {
  if (!gmailConfigured(env) || undeliverable(to)) return false;
  try {
    const token = await gmailAccessToken(env);
    if (!token) return false;
    const s = gmailSender(env);
    // 답장 주소가 보내는 주소와 같으면 따로 넣지 않습니다
    const rt = replyTo && cleanAddr(replyTo).toLowerCase() !== s.email.toLowerCase() ? replyTo : '';
    const raw = btoa(buildMime({ from: mimeAddress(s.name, s.email), to, replyTo: rt, subject, text, html })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const r = await fetch(`${env.GMAIL_API_BASE || 'https://gmail.googleapis.com'}/gmail/v1/users/me/messages/send`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }),
    });
    if (!r.ok) { console.error('gmail send', r.status, await r.text()); if (r.status === 401) gmailToken = null; }
    return r.ok;
  } catch (e) { console.error(e); return false; }
}
/* 고객 한 분에게 보내는 메일: Gmail이 설정돼 있으면 Gmail, 아니면(또는 실패하면) Resend.
   결과: { ok, via: 'gmail' | 'resend' | null } */
export async function sendPersonalMail(env, m) {
  if (gmailConfigured(env) && await sendGmail(env, m)) return { ok: true, via: 'gmail' };
  const ok = await sendMail(env, m);
  return { ok, via: ok ? 'resend' : null };
}
export const personalMailConfigured = env => mailConfigured(env) || gmailConfigured(env);

export function mailLayout(title, bodyHtml) {
  return `<div style="font-family:Pretendard,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:15px;line-height:1.7;color:#141619;max-width:560px">
  <div style="border-top:4px solid #e5501c;padding-top:18px;font-weight:800;letter-spacing:.02em">GONG BAEK <span style="color:#7a8087;font-weight:600">공백</span></div>
  <h2 style="margin:18px 0 10px;font-size:20px">${esc(title)}</h2>${bodyHtml}
  <p style="margin-top:28px;color:#7a8087;font-size:12px">주식회사 블랭크 · 공실개발 솔루션 공백 · vacancy.co.kr</p></div>`;
}
export function siteOrigin(env, request) {
  return (env.SITE_URL || new URL(request.url).origin).replace(/\/$/, '');
}

export const LABEL = {
  role: { owner: '임대인·건물주', agent: '관리인·위임 대리인', seller: '매각 예정 소유주·투자자', broker: '중개법인·공인중개사', developer: '시행사·디벨로퍼', operator: '운영사·브랜드',
    supplier: '상품·유통', service: '운영·설비', expert: '현장 전문가', other: '기타' },
  type: { develop: '공실 개발·운영 검토', lease: '임대 조건 검토', sell: '매각 준비', undecided: '검토 방향 미정', valueup: '매각 전 밸류업', partner: '공간·프로젝트 소개', tenant: '출점·운영 조건 등록', other: '기타' },
  kind: { owner: '건물주 검토 요청', tenant: '출점·운영 조건 등록', refer: '공간·프로젝트 소개' },
  goal: { develop: '공실 개발·운영', lease: '임대 조건 검토', sell: '매각 준비', undecided: '아직 미정' },
  relation: { owner: '소유주 본인', agent: '관리·위임', other: '기타', introducer: '소개만' },
  mode: { store: '입점·운영', pilot: '단기 실증·팝업', supply: '설치·유통 제휴', service: '운영·설비 서비스', other: '기타' },
};


/* ---------------- 문의 진행 단계 ---------------- */
export const STAGES = [
  { id: 'new', label: '신규', user: '접수' },
  { id: 'review', label: '검토 중', user: '검토 중' },
  { id: 'replied', label: '1차 회신', user: '회신 완료' },
  { id: 'site', label: '현장진단', user: '현장진단 진행' },
  { id: 'proposal', label: '제안', user: '제안 진행' },
  { id: 'contract', label: '계약', user: '계약' },
  { id: 'hold', label: '보류', user: '보류' },
  { id: 'closed', label: '종료', user: '종료' },
];
export const STAGE_IDS = STAGES.map(s => s.id);
export const stageLabel = id => (STAGES.find(s => s.id === id) || STAGES[0]).label;
export const isOpenStage = id => id === 'new' || id === 'review' || !id;

/* 진행 기록 종류 — 관리자가 직접 남기는 기록 (수정·삭제 가능)
   자동 기록: email(메일 회신) · doc(자료 발송) · stage(단계 변경) · todo(다음 할 일) */
export const NOTE_KINDS = { note: '메모', call: '통화', msg: '문자·카톡', meet: '미팅·방문', mail: '메일(직접)' };
export const isManualNote = k => Object.prototype.hasOwnProperty.call(NOTE_KINDS, k);
/* 한국 날짜 YYYY-MM-DD */
export const kstDay = (ms = Date.now()) => new Date(ms + 9 * 36e5).toISOString().slice(0, 10);
export const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s + 'T00:00:00Z'));

export async function addNote(env, inquiryId, kind, body, author) {
  const DB = await db(env);
  const r = await DB.prepare(`INSERT INTO inquiry_notes (inquiry_id, created_at, author, kind, body) VALUES (?1,?2,?3,?4,?5)`)
    .bind(inquiryId, nowIso(), author || null, kind, clip(body, 8000)).run();
  return r && r.meta ? r.meta.last_row_id : null;
}

/* 본문 텍스트 → 메일 HTML (줄바꿈 유지, 링크 자동) */
/* 연락처 하이픈 형식 — 010-1234-5678 / 02-123-4567 / 1588-1234. 알 수 없는 형식은 그대로 (public/assets/js/phone.js 와 같은 규칙) */
export function fmtPhone(v) {
  const s = String(v == null ? '' : v).trim(); if (!s) return '';
  let d = s.replace(/\D/g, '');
  if (/^\+?\s*82/.test(s) && d.startsWith('82')) d = d.slice(2).startsWith('0') ? d.slice(2) : '0' + d.slice(2);
  if (/^02/.test(d)) {
    if (d.length === 9) return d.replace(/^(02)(\d{3})(\d{4})$/, '$1-$2-$3');
    if (d.length === 10) return d.replace(/^(02)(\d{4})(\d{4})$/, '$1-$2-$3');
  } else if (/^1[5-9]\d{6}$/.test(d)) return d.replace(/^(\d{4})(\d{4})$/, '$1-$2');
  else if (/^050\d{9}$/.test(d)) return d.replace(/^(\d{4})(\d{4})(\d{4})$/, '$1-$2-$3');
  else if (/^0\d{9,10}$/.test(d)) return d.length === 10 ? d.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3') : d.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1-$2-$3');
  return s;
}
// 저장 형식이 달라도(하이픈 유무·공백) 같은 번호로 찾기 위한 SQL 식
export const PHONE_SQL = col => `REPLACE(REPLACE(REPLACE(${col}, '-', ''), ' ', ''), '.', '')`;

export function textToHtml(t) {
  return esc(t).split(/\n{2,}/).map(p => `<p style="margin:0 0 14px">${p.replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#0b2138">$1</a>')}</p>`).join('');
}

/* 여러 통 발송 (Resend batch: 1회 100통). 결과: 각 메일 성공 여부 배열 */
export async function sendMailBatch(env, mails) {
  if (mails.some(m => undeliverable(m.to))) {
    const ok = mails.filter(m => !undeliverable(m.to)), res = await sendMailBatch(env, ok);
    let k = 0; return mails.map(m => undeliverable(m.to) ? false : res[k++]);
  }
  if (!env.RESEND_API_KEY || !mails.length) return mails.map(() => false);
  const from = mailFrom(env);
  const out = [];
  for (let i = 0; i < mails.length; i += 100) {
    const part = mails.slice(i, i + 100).map(m => ({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text,
      ...(m.replyTo ? { reply_to: m.replyTo } : {}), ...(m.headers ? { headers: m.headers } : {}) }));
    let ok = false;
    try {
      const r = await fetch(`${env.RESEND_API_BASE || 'https://api.resend.com'}/emails/batch`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(part),
      });
      ok = r.ok; if (!ok) console.error('resend batch', r.status, await r.text());
    } catch (e) { console.error(e); }
    part.forEach(() => out.push(ok));
  }
  return out;
}

/* 파일을 D1에 나눠 저장 (R2 없이). base64 텍스트, 조각당 약 700KB */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const CHUNK = 700 * 1024;
function bytesToB64(u8) {
  let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function b64ToBytes(b64) {
  const bin = atob(b64); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
const CHUNK_STORES = { doc: ['file_chunks', 'document_id'], pfile: ['pfile_chunks', 'file_id'], sfile: ['sfile_chunks', 'file_id'] };
export async function saveFile(env, documentId, buffer, store = 'doc') {
  const DB = await db(env);
  const [table, col] = CHUNK_STORES[store];
  const u8 = new Uint8Array(buffer); let n = 0;
  for (let off = 0; off < u8.length; off += CHUNK, n++) {
    await DB.prepare(`INSERT INTO ${table} (${col}, idx, data) VALUES (?1,?2,?3)`).bind(documentId, n, bytesToB64(u8.subarray(off, off + CHUNK))).run();
  }
  return n;
}
export async function deleteFileChunks(env, id, store = 'doc') {
  const DB = await db(env);
  const [table, col] = CHUNK_STORES[store];
  await DB.prepare(`DELETE FROM ${table} WHERE ${col} = ?1`).bind(id).run();
}
export async function fileResponse(env, doc, inline = false, store = 'doc') {
  const DB = await db(env);
  const [table, col] = CHUNK_STORES[store];
  const { results = [] } = await DB.prepare(`SELECT data FROM ${table} WHERE ${col} = ?1 ORDER BY idx`).bind(doc.id).all();
  const parts = results.map(r => b64ToBytes(r.data));
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total); let o = 0; parts.forEach(p => { out.set(p, o); o += p.length; });
  const name = doc.file_name || 'file';
  return new Response(out, { headers: {
    'Content-Type': doc.file_type || 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } });
}
export const fmtSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB';

/* ISO(UTC) → 한국시간 'YYYY-MM-DD HH:MM' (엑셀 내려받기용) */
export const kstStr = iso => { if (!iso) return ''; const d = new Date(new Date(iso).getTime() + 9 * 36e5); return isNaN(d) ? String(iso) : d.toISOString().slice(0, 16).replace('T', ' '); };
