/**
 * 파트너 공유 링크 (vacancy.co.kr/s/코드)
 * - 임대인센터 프로젝트에서 만든 공간 정보를 주요 파트너에게만 보여 줍니다.
 * - 링크 주소는 공개돼도 괜찮고, 관리자가 등록한 열람자의 휴대폰 번호 뒤 4자리를 맞게 넣어야 열립니다.
 *   4자리 확인은 서버에서 하고, 내용·사진은 확인된 기기에만 내려줍니다.
 * - 열람자별 열람 기록, 관심 표시·문의(공백과 1:1 대화), 공지, 내 메모를 남깁니다.
 */
import { HttpError, nowIso, clip, randomToken, sha256, getCookie, currentUser, isAdmin, esc, mailLayout, sendMail, mailConfigured, siteOrigin } from './server.js';
import { cdb, toInt, normPhone, todayKst, adminInbox } from './center.js';

export const LINK_STATUS = ['active', 'paused', 'closed'];
export const FILE_KINDS = ['photo', 'plan', 'map'];
export const LEVELS = ['적극 검토', '검토 중', '이번엔 패스'];
// 임대 조건은 링크에 싣지 않고, 관심 있는 파트너와 미팅에서 따로 이야기합니다. ('임대 조건'은 예전 기록 호환용)
export const REQUESTS = ['현장 답사', '미팅 요청', '추가 사진·자료', '통화 요청', '임대 조건'];
export const WHY = ['위치', '면적', '층', '업종', '공사 부담', '시기', '임대 조건'];
export const SESSION_DAYS = 30;
export const DEFAULT_CONTACT = { name: '최시준', phone: '010-2384-9580', email: 'spaceblank0100@gmail.com', site: 'vacancy.co.kr' };

/* ---------------- 테이블 ---------------- */
let shareReady = false;
const SHARE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS share_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE, project_id INTEGER, title TEXT NOT NULL, status TEXT DEFAULT 'active', expires TEXT,
    content TEXT, contact TEXT, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_share_project ON share_links (project_id)`,
  `CREATE TABLE IF NOT EXISTS share_viewers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    link_id INTEGER NOT NULL, partner_id INTEGER, name TEXT NOT NULL, company TEXT, phone TEXT NOT NULL, last4 TEXT NOT NULL,
    status TEXT DEFAULT 'active', note TEXT, level TEXT, level_at TEXT, agreed_at TEXT, first_at TEXT, last_at TEXT, views INTEGER DEFAULT 0,
    created_at TEXT NOT NULL, updated_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sv_link ON share_viewers (link_id, last4)`,
  `CREATE TABLE IF NOT EXISTS share_sessions (
    token_hash TEXT PRIMARY KEY, link_id INTEGER NOT NULL, viewer_id INTEGER NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_ss_viewer ON share_sessions (viewer_id)`,
  `CREATE TABLE IF NOT EXISTS share_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, link_id INTEGER NOT NULL, ip TEXT, ok INTEGER DEFAULT 0, at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sa_link ON share_attempts (link_id, at)`,
  `CREATE TABLE IF NOT EXISTS share_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT, link_id INTEGER NOT NULL, viewer_id INTEGER NOT NULL,
    started_at TEXT NOT NULL, last_at TEXT NOT NULL, zooms INTEGER DEFAULT 0, maps INTEGER DEFAULT 0, ua TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_svw_link ON share_views (link_id, started_at)`,
  `CREATE TABLE IF NOT EXISTS share_msgs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, link_id INTEGER NOT NULL, viewer_id INTEGER, thread TEXT,
    author TEXT NOT NULL, kind TEXT NOT NULL, body TEXT, meta TEXT, created_at TEXT NOT NULL, done_at TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sm_link ON share_msgs (link_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS share_notes (
    link_id INTEGER NOT NULL, viewer_id INTEGER NOT NULL, body TEXT, updated_at TEXT, PRIMARY KEY (link_id, viewer_id)
  )`,
  `CREATE TABLE IF NOT EXISTS share_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT, link_id INTEGER NOT NULL, kind TEXT DEFAULT 'photo', title TEXT, caption TEXT,
    name TEXT, mime TEXT, size INTEGER, chunks INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sf_link ON share_files (link_id, sort)`,
  `CREATE TABLE IF NOT EXISTS share_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT, link_id INTEGER NOT NULL, name TEXT NOT NULL, company TEXT, role TEXT, phone TEXT NOT NULL,
    message TEXT, status TEXT DEFAULT 'pending', ip TEXT, viewer_id INTEGER, reason TEXT, created_at TEXT NOT NULL, decided_at TEXT, decided_by TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sr_link ON share_requests (link_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_sr_phone ON share_requests (phone)`,
  `CREATE TABLE IF NOT EXISTS share_contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL UNIQUE, name TEXT, company TEXT, role TEXT, source TEXT, memo TEXT, tags TEXT,
    created_at TEXT NOT NULL, last_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS sfile_chunks (
    file_id INTEGER NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (file_id, idx)
  )`,
];

export async function sdb(env) {
  const DB = await cdb(env);
  if (!shareReady) {
    await DB.batch(SHARE_SCHEMA.map(s => DB.prepare(s)));
    // 기존 열람자를 공유 파트너 DB로 (한 번만, 이미 있으면 건너뜀)
    await DB.prepare(`INSERT OR IGNORE INTO share_contacts (phone, name, company, source, created_at, last_at)
      SELECT phone, name, company, 'viewer', MIN(created_at), MAX(COALESCE(last_at, created_at)) FROM share_viewers GROUP BY phone`).run();
    shareReady = true;
  }
  return DB;
}

/* ---------------- 도우미 ---------------- */
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newCode(len = 8) {
  const a = new Uint8Array(len); crypto.getRandomValues(a);
  return Array.from(a, x => ALPHA[x % ALPHA.length]).join('');
}
export async function uniqueCode(DB) {
  for (let i = 0; i < 6; i++) {
    const c = newCode();
    if (!(await DB.prepare(`SELECT id FROM share_links WHERE code = ?1`).bind(c).first())) return c;
  }
  throw new HttpError('server_error', 500);
}
export const isCode = c => /^[a-z2-9]{6,16}$/.test(String(c || ''));
export const cookieName = code => 'gbs_' + code;
// 같은 회사 담당자끼리는 공백과의 대화를 함께 봅니다. 회사가 비어 있으면 본인만 봅니다.
export const threadOf = v => (v.company && String(v.company).trim() ? 'c:' + String(v.company).trim().toLowerCase() : 'v:' + v.id);
export function maskName(n) {
  const s = String(n || '').trim();
  if (s.length <= 1) return s + '*';
  if (s.length === 2) return s[0] + '*';
  return s[0] + '*'.repeat(s.length - 2) + s[s.length - 1];
}
export const maskPhone = p => { const d = normPhone(p); return d.length >= 8 ? d.slice(0, 3) + '-****-' + d.slice(-4) : d; };
export const linkOpen = l => l.status === 'active' && (!l.expires || l.expires >= todayKst());
export const linkState = l => (l.status === 'closed' ? 'closed' : l.expires && l.expires < todayKst() ? 'expired' : l.status === 'paused' ? 'paused' : 'active');
const isLocal = request => { const h = new URL(request.url).hostname; return h === 'localhost' || h === '127.0.0.1'; };
export function shareCookie(request, code, token, maxAge) {
  let s = `${cookieName(code)}=${encodeURIComponent(token)}; Path=/; SameSite=Lax; HttpOnly; Max-Age=${maxAge}`;
  if (!isLocal(request)) s += '; Secure';
  return s;
}
export const ipOf = request => request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';

/* ---------------- 내용 (관리자가 편집하는 페이지 구성) ---------------- */
const S = (v, n = 300) => clip(v, n);
const arr = (v, max, fn) => (Array.isArray(v) ? v : []).slice(0, max).map(fn).filter(Boolean);
const TONES = ['a', 'o', ''];
const STACK_ST = ['vacant', 'soon', 'used', 'base'];
export function cleanContent(c) {
  c = c && typeof c === 'object' ? c : {};
  const o = {
    headline: S(c.headline, 80), region: S(c.region, 40), address: S(c.address, 160), access: S(c.access, 160), lede: S(c.lede, 900),
    tags: arr(c.tags, 8, t => (S(t && t.t, 40) ? { t: S(t.t, 40), tone: TONES.includes(t.tone) ? t.tone : '' } : null)),
    facts: arr(c.facts, 6, f => (S(f && f.l, 40) || S(f && f.v, 40) ? { l: S(f.l, 40), v: S(f.v, 40), s: S(f.s, 80) } : null)),
    stack_title: S(c.stack_title, 40),
    stack: arr(c.stack, 30, r => (S(r && r.f, 12) ? { f: S(r.f, 12), t: S(r.t, 60), st: STACK_ST.includes(r.st) ? r.st : 'used' } : null)),
    floors_title: S(c.floors_title, 80), floors_lead: S(c.floors_lead, 400), floors_note: S(c.floors_note, 500),
    // 층별 카드는 사실만 싣습니다(면적·용도·공간 특징·확인할 점). 업종 추천(예전 best·next)은 저장하지도 내려주지도 않습니다.
    floors: arr(c.floors, 20, x => (S(x && x.f, 12) ? { f: S(x.f, 12), st: S(x.st, 20), area: S(x.area, 60), reg: S(x.reg, 80), desc: S(x.desc, 400), check: S(x.check, 300) } : null)),
    // 입지·상권·장점: g = 구분(입지·상권·장점 등), t = 한 줄 제목, d = 설명
    points_title: S(c.points_title, 80), points_lead: S(c.points_lead, 400), points_src: S(c.points_src, 200),
    points: arr(c.points, 12, x => (S(x && x.t, 60) ? { g: S(x.g, 10), t: S(x.t, 60), d: S(x.d, 300) } : null)),
    photos_title: S(c.photos_title, 80), photos_lead: S(c.photos_lead, 400), photos_src: S(c.photos_src, 200),
    plan_title: S(c.plan_title, 80), plan_lead: S(c.plan_lead, 400), plan_src: S(c.plan_src, 200),
    plan_notes: arr(c.plan_notes, 12, s => S(s, 200) || null),
    loc_title: S(c.loc_title, 80), loc_lead: S(c.loc_lead, 400), loc_src: S(c.loc_src, 200), map_query: S(c.map_query, 120),
    timeline_title: S(c.timeline_title, 40), timeline_src: S(c.timeline_src, 200),
    timeline: arr(c.timeline, 10, x => (S(x && x.t, 80) ? { d: S(x.d, 20), t: S(x.t, 80), s: S(x.s, 120) } : null)),
    spec_title: S(c.spec_title, 80), spec_lead: S(c.spec_lead, 400), spec_src: S(c.spec_src, 200),
    specs: arr(c.specs, 14, x => (S(x && x.k, 20) ? { k: S(x.k, 20), v: S(x.v, 160) } : null)),
    checks: arr(c.checks, 10, x => (S(x && x.t, 40) ? { t: S(x.t, 40), d: S(x.d, 240) } : null)),
    // 임대 조건·계약 방식·임대인 협의 내용(예전 deal)은 링크에 싣지 않습니다.
    ask_title: S(c.ask_title, 80), ask_lead: S(c.ask_lead, 300),
    footer: arr(c.footer, 5, s => S(s, 300) || null),
  };
  return o;
}
/* 공유 링크를 보낼 때(카톡 미리보기·입장 화면) 보여 줄 지역: 시·도 + 시·군·구까지만.
 * 예) '서울 동대문구 장한로 25' → '서울 동대문구', '경기도 성남시 분당구 …' → '경기 성남시 분당구' */
const SIDO = { 서울특별시: '서울', 서울시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주', 대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종',
  경기도: '경기', 강원도: '강원', 강원특별자치도: '강원', 충청북도: '충북', 충청남도: '충남', 전라북도: '전북', 전북특별자치도: '전북', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주', 제주도: '제주' };
export function regionOf(address) {
  const t = String(address || '').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!t.length) return '';
  const out = [];
  let i = 0, sido = false;
  if (SIDO[t[0]] || /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)$/.test(t[0])) { out.push(SIDO[t[0]] || t[0]); i = 1; sido = true; }
  for (; i < t.length && out.length < 3; i++) {
    if (/(시|군|구)$/.test(t[i]) && !/\d/.test(t[i])) { out.push(t[i]); if (/구$|군$/.test(t[i])) break; }
    else break;
  }
  return out.length > (sido ? 1 : 0) ? out.join(' ') : '';
}
export const linkRegion = content => clip((content && content.region) || regionOf(content && content.address), 40);

export function cleanContact(c) {
  c = c && typeof c === 'object' ? c : {};
  const site = S(c.site, 80).replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return { name: S(c.name, 40) || DEFAULT_CONTACT.name, phone: S(c.phone, 30), email: S(c.email, 120), site: /^[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./%]*)?$/i.test(site) ? site : DEFAULT_CONTACT.site };
}
export const parseJson = (s, def) => { try { return s ? JSON.parse(s) : def; } catch (_) { return def; } };

/* 임대인센터 프로젝트 정보로 처음 내용을 채웁니다. 임대인 정보·내부 메모·가격은 가져오지 않습니다. */
const UNIT_TO = { vacant: ['vacant', '공실'], nego: ['vacant', '협의 중'], leased: ['used', '입주 중'], owner: ['used', '자가 사용'] };
const floorNum = f => { const s = String(f || '').toUpperCase().replace(/\s/g, ''); const m = s.match(/^(B|지하)?(\d+)/); if (!m) return -99; return m[1] ? -+m[2] : +m[2]; };
export async function contentFromProject(DB, projectId) {
  const p = await DB.prepare(`SELECT * FROM projects WHERE id = ?1`).bind(projectId).first();
  if (!p) return null;
  const { results: units = [] } = await DB.prepare(`SELECT * FROM project_units WHERE project_id = ?1 ORDER BY sort, id`).bind(projectId).all();
  const byFloor = new Map();
  for (const u of units) {
    const f = String(u.floor || '').trim() || '-';
    if (!byFloor.has(f)) byFloor.set(f, []);
    byFloor.get(f).push(u);
  }
  const floors = [...byFloor.entries()].sort((a, b) => floorNum(b[0]) - floorNum(a[0]));
  const fl = f => (/^\d+$/.test(f) ? f + 'F' : f);
  const stack = floors.map(([f, us]) => {
    const vac = us.filter(u => u.status === 'vacant' || u.status === 'nego');
    const u = vac[0] || us[0];
    const [st, label] = UNIT_TO[u.status] || ['used', '입주 중'];
    const area = vac.reduce((a, x) => a + (+x.area || 0), 0);
    return { f: fl(f), t: [label, vac.length && area ? Math.round(area) + '㎡' : ''].filter(Boolean).join(' · '), st };
  });
  const vacant = units.filter(u => u.status === 'vacant' || u.status === 'nego');
  const vacArea = vacant.reduce((a, x) => a + (+x.area || 0), 0);
  const facts = [];
  if (vacArea) facts.push({ l: '비어 있는 면적', v: `약 ${Math.round(vacArea).toLocaleString('ko-KR')}㎡`, s: `${(vacArea * 0.3025).toFixed(1)}평, ${vacant.length}개 구획` });
  if (p.scale) facts.push({ l: '규모', v: S(p.scale, 40), s: '' });
  if (p.gross_area) facts.push({ l: '연면적', v: S(p.gross_area, 40), s: '' });
  if (p.built_year) facts.push({ l: '사용승인', v: S(p.built_year, 40), s: '' });
  const vfl = [...new Set(vacant.map(u => fl(String(u.floor || '').trim())).filter(Boolean))];
  return cleanContent({
    headline: p.building_name || p.title, address: p.address || '',
    tags: vfl.length ? [{ t: vfl.join('·') + ' 공실', tone: 'a' }] : [],
    facts, stack_title: '층별 현황', stack,
    floors_title: '층별 공간 정보', floors: vacant.map(u => ({ f: fl(String(u.floor || '').trim()) + (u.unit ? ' ' + u.unit : ''), st: UNIT_TO[u.status] ? UNIT_TO[u.status][1] : '공실', area: +u.area ? `${Math.round(+u.area * 10) / 10}㎡ (약 ${(+u.area * 0.3025).toFixed(1)}평)` : '', reg: '', desc: '', check: '' })),
    map_query: p.address || '', specs: [p.address ? { k: '소재지', v: p.address } : null, p.scale ? { k: '규모', v: p.scale } : null, p.building_use ? { k: '주용도', v: p.building_use } : null].filter(Boolean),
  });
}

/* ---------------- 접근 확인 ----------------
 * 결과: { DB, link, viewer, preview }  — 열람자 세션이 없으면 관리자 로그인일 때만 미리보기로 엽니다. */
export async function findLink(DB, code) {
  if (!isCode(code)) throw new HttpError('not_found', 404);
  const link = await DB.prepare(`SELECT * FROM share_links WHERE code = ?1`).bind(code).first();
  if (!link) throw new HttpError('not_found', 404);
  return link;
}
export async function viewerOf(DB, request, link) {
  const token = getCookie(request, cookieName(link.code));
  if (!token) return null;
  const s = await DB.prepare(`SELECT * FROM share_sessions WHERE token_hash = ?1 AND link_id = ?2 AND expires_at > ?3`).bind(await sha256(token), link.id, nowIso()).first();
  if (!s) return null;
  const v = await DB.prepare(`SELECT * FROM share_viewers WHERE id = ?1 AND link_id = ?2 AND status = 'active'`).bind(s.viewer_id, link.id).first();
  return v || null;
}
export async function shareCtx(env, request, code, { allowPreview = true } = {}) {
  const DB = await sdb(env);
  const link = await findLink(DB, code);
  const viewer = await viewerOf(DB, request, link);
  if (viewer) {
    const st = linkState(link);
    if (st !== 'active') throw new HttpError(st, st === 'paused' ? 423 : 410);
    return { DB, link, viewer, preview: false };
  }
  if (allowPreview) {
    const u = await currentUser(env, request);
    if (u && isAdmin(env, u)) return { DB, link, viewer: null, preview: true, admin: u };
  }
  const st = linkState(link);
  if (st !== 'active') throw new HttpError(st, st === 'paused' ? 423 : 410);
  throw new HttpError('locked', 401);
}

export async function createViewerSession(DB, request, link, viewer) {
  const token = randomToken(32);
  const now = new Date();
  let exp = new Date(now.getTime() + SESSION_DAYS * 864e5);
  if (link.expires) { const e = new Date(link.expires + 'T23:59:59+09:00'); if (e < exp) exp = e; }
  await DB.prepare(`INSERT INTO share_sessions (token_hash, link_id, viewer_id, created_at, expires_at) VALUES (?1,?2,?3,?4,?5)`)
    .bind(await sha256(token), link.id, viewer.id, now.toISOString(), exp.toISOString()).run();
  await DB.prepare(`DELETE FROM share_sessions WHERE expires_at < ?1`).bind(now.toISOString()).run();
  return shareCookie(request, link.code, token, Math.max(60, Math.floor((exp - now) / 1000)));
}

/* ---------------- 관리자 알림 메일 ---------------- */
export async function mailAdmin(env, request, link, subject, lines) {
  if (!mailConfigured(env)) return false;
  const to = adminInbox(env);
  if (!to) return false;
  const url = `${siteOrigin(env, request)}/admin#/share/${link.id}`;
  const body = lines.filter(Boolean).map(l => `<p style="margin:0 0 8px">${esc(l).replace(/\n/g, '<br>')}</p>`).join('');
  const html = mailLayout(subject, `<p><b>${esc(link.title)}</b></p>${body}<p style="margin:22px 0"><a href="${url}" style="display:inline-block;background:#e5501c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600">관리자 화면에서 보기</a></p>`);
  return sendMail(env, { to, subject: `[공백] ${subject} — ${link.title}`, html, text: `${link.title}\n${lines.filter(Boolean).join('\n')}\n\n${url}` });
}

/* 공유 파트너 DB: 휴대폰 번호 하나에 한 사람. 열람자 등록·열람 신청·승인 때마다 최신 정보로 맞춥니다. */
export const ROLES = ['중개사·중개법인', '리테일·입점 담당', '프랜차이즈 점포개발', '운영·위탁 파트너', '투자·자산운용', '시공·인테리어', '기타'];
export async function upsertContact(DB, { phone, name, company, role, source }) {
  phone = normPhone(phone);
  if (!/^\d{8,12}$/.test(phone)) return null;
  const now = nowIso();
  await DB.prepare(`INSERT INTO share_contacts (phone, name, company, role, source, created_at, last_at) VALUES (?1,?2,?3,?4,?5,?6,?6)
    ON CONFLICT (phone) DO UPDATE SET name = COALESCE(NULLIF(excluded.name, ''), share_contacts.name), company = COALESCE(NULLIF(excluded.company, ''), share_contacts.company),
      role = COALESCE(NULLIF(excluded.role, ''), share_contacts.role), last_at = excluded.last_at`)
    .bind(phone, clip(name, 40) || null, clip(company, 60) || null, clip(role, 40) || null, source || null, now).run();
  const r = await DB.prepare(`SELECT id FROM share_contacts WHERE phone = ?1`).bind(phone).first();
  return r ? r.id : null;
}

export const viewerLabel = v => `${v.name}${v.company ? ' · ' + v.company : ''}`;
export const toId = toInt;
