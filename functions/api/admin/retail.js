/**
 * 제휴 파트너 대장 — 공실을 채울 리테일·운영 파트너 (관리자 전용)
 *
 * GET  /api/admin/retail?track=&deal=&status=&grade=&region=&floor=&category=&prio=1&email=1&due=1&q=   — 목록 + 건수
 * GET  /api/admin/retail?...&format=csv                                                                — 엑셀(CSV)
 * GET  /api/admin/retail?id=                                                                           — 상세 + 연락 기록 + 연결된 수요
 * GET  /api/admin/retail?settings=1                                                                    — 제안 메일 문안·서명·하루 한도
 * POST /api/admin/retail {action: 'save'|'delete'|'log'|'log_edit'|'log_delete'|'bulk'|'preview'|'mail'|'settings'|
 *                                 'import'|'to_request'|'to_partner'|'from_inquiry', ...}
 *
 * 이 대장은 홈페이지에 나가지 않습니다. 공개 화면(/api/partners/public)에는 '제휴 확정' + '홈페이지 공개 허용'인 곳만 이름이 나갑니다.
 */
import { handle, readJson, json, HttpError, requireAdmin, clip, nowIso, isEmail, normEmail, kstDay, kstStr, textToHtml,
  sendPersonalMail, personalMailConfigured, gmailConfigured, gmailSender, db } from '../../../lib/server.js';
import { cdb, toInt, toDate, pick } from '../../../lib/center.js';
import { addDays, kvGet, kvSet } from '../../../lib/workspace.js';
import { TRACKS, DEALS, DEAL_IDS, RP_STATUS, RP_STATUS_IDS, LOG_KINDS, AUTO_KINDS, REGIONS, FLOORS, GRADES,
  DEFAULT_TEMPLATES, DEFAULT_SIGNATURE, DEFAULT_DAILY_CAP, MAIL_VARS, renderMail, csvSplit, csvJoin } from '../../../lib/retail.js';
import { RQ_MODES } from '../../../lib/process.js';

// 불러오기·수정에서 다루는 '조사 정보' 칸 (진행 정보와 따로 관리합니다)
const REF = { name: 120, operator: 120, category: 60, service: 120, role: 60, grade: 2, base: 300, rank_note: 200, space_fit: 600, first_space: 300,
  cost_note: 800, terms: 800, facts: 3000, proposal: 2000, check_items: 2000, contact: 600, sns: 200, inquiry_url: 500, country: 120, kr_route: 120,
  batch: 60, evidence_scope: 600, priority_note: 1000 };
const LIST_COLS = `id, ext_key, name, operator, category, service, deal, track, grade, regions, floors, space_fit, priority, status, owner, next_action, next_due,
  last_contact_at, contacts, emails, phones, inquiry_url, show_public, confirmed_at, updated_at`;
const OPEN_EXCEPT = `status NOT IN ('excluded','optout','declined')`;

const urlOk = u => (/^https?:\/\/[^\s<>"']+$/i.test(String(u || '').trim()) ? String(u).trim() : '');
const emailsOf = v => csvJoin((Array.isArray(v) ? v : String(v || '').split(/[\s,;/]+/)).map(normEmail).filter(isEmail).slice(0, 6));
const phonesOf = v => csvJoin((Array.isArray(v) ? v : String(v || '').split(/[,;/]+/)).map(x => clip(x, 30)).filter(x => /\d{3,}/.test(x)).slice(0, 6));
const listOf = (v, allowed) => csvJoin((Array.isArray(v) ? v : csvSplit(v)).filter(x => !allowed || allowed.includes(x)));
const linksOf = v => [...new Set((Array.isArray(v) ? v : String(v || '').split(/\s+/)).map(urlOk).filter(Boolean))].slice(0, 12).join('\n');
const dealOf = (d, fallback = 'equip') => (DEALS[d] ? d : fallback);
const trackOf = d => DEALS[d][1];
const keyOf = id => `RP-${String(id).padStart(4, '0')}`;

async function settingsOf(DB) {
  let s = {};
  try { s = JSON.parse(await kvGet(DB, 'rp_mail', '{}')) || {}; } catch (_) { s = {}; }
  const templates = Array.isArray(s.templates) && s.templates.length ? s.templates : DEFAULT_TEMPLATES;
  return { templates, signature: s.signature || DEFAULT_SIGNATURE, daily_cap: toInt(s.daily_cap) || DEFAULT_DAILY_CAP, custom: !!(s.templates && s.templates.length) };
}
async function sentToday(DB) {
  // 한국 날짜 기준 오늘 0시부터
  const start = new Date(Date.parse(kstDay() + 'T00:00:00Z') - 9 * 36e5).toISOString();
  const r = await DB.prepare(`SELECT COUNT(*) n FROM retail_partner_log WHERE kind = 'sent' AND created_at >= ?1`).bind(start).first();
  return r ? r.n : 0;
}
async function log(DB, rpId, kind, body, o = {}) {
  await DB.prepare(`INSERT INTO retail_partner_log (rp_id, created_at, kind, body, subject, to_addr, project_id, author, auto) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9)`)
    .bind(rpId, nowIso(), kind, clip(body, 6000) || null, clip(o.subject, 300) || null, clip(o.to, 200) || null, toInt(o.project_id) || null, o.author || null, AUTO_KINDS[kind] ? 1 : 0).run();
}
const stLabel = s => RP_STATUS[s] || s;

/* ---------------- 목록 조건 ---------------- */
function filters(u) {
  const where = [], args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace(/\?/g, '?' + args.length)); };
  const st = u.searchParams.get('status') || '';
  if (st === 'all') { /* 전체 */ } else if (RP_STATUS[st]) add(`status = ?`, st); else where.push(OPEN_EXCEPT);
  const tr = u.searchParams.get('track'); if (TRACKS[tr]) add(`track = ?`, tr);
  const dl = u.searchParams.get('deal'); if (DEALS[dl]) add(`deal = ?`, dl);
  const gr = u.searchParams.get('grade'); if (GRADES[gr]) add(`grade = ?`, gr);
  const rg = u.searchParams.get('region'); if (REGIONS.includes(rg)) add(`(',' || COALESCE(regions,'') || ',') LIKE ?`, `%,${rg},%`);
  const fl = u.searchParams.get('floor'); if (FLOORS.includes(fl)) add(`(',' || COALESCE(floors,'') || ',') LIKE ?`, `%,${fl},%`);
  const cat = clip(u.searchParams.get('category'), 60); if (cat) add(`category = ?`, cat);
  if (u.searchParams.get('prio') === '1') where.push(`priority = 1`);
  if (u.searchParams.get('email') === '1') where.push(`COALESCE(emails,'') != ''`);
  if (u.searchParams.get('due') === '1') add(`next_due IS NOT NULL AND next_due <= ?`, kstDay());
  if (u.searchParams.get('public') === '1') where.push(`show_public = 1`);
  const q = clip(u.searchParams.get('q'), 60);
  if (q) {
    args.push(`%${q}%`); const n = args.length;
    where.push(`(name LIKE ?${n} OR operator LIKE ?${n} OR service LIKE ?${n} OR category LIKE ?${n} OR ext_key LIKE ?${n} OR src_ids LIKE ?${n} OR base LIKE ?${n} OR space_fit LIKE ?${n} OR memo LIKE ?${n} OR contact LIKE ?${n} OR emails LIKE ?${n} OR tags LIKE ?${n})`);
  }
  return { where: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await cdb(env);
  const u = new URL(request.url);

  if (u.searchParams.get('settings')) {
    const s = await settingsOf(DB);
    return json({ ok: true, ...s, vars: MAIL_VARS, sent_today: await sentToday(DB), mail: personalMailConfigured(env), gmail: gmailConfigured(env), sender: gmailConfigured(env) ? gmailSender(env) : null, defaults: DEFAULT_TEMPLATES, default_signature: DEFAULT_SIGNATURE });
  }

  const id = toInt(u.searchParams.get('id'));
  if (id) {
    const item = await DB.prepare(`SELECT * FROM retail_partners WHERE id = ?1`).bind(id).first();
    if (!item) throw new HttpError('not_found', 404);
    const [logs, rqs, pt] = await DB.batch([
      DB.prepare(`SELECT l.*, p.code project_code, p.title project_title FROM retail_partner_log l LEFT JOIN projects p ON p.id = l.project_id WHERE l.rp_id = ?1 ORDER BY l.id DESC LIMIT 300`).bind(id),
      DB.prepare(`SELECT id, code, org, kstage, status, updated_at, (SELECT COUNT(*) FROM project_matches m WHERE m.request_id = r.id) matches FROM partner_requests r WHERE r.retail_id = ?1 ORDER BY id DESC`).bind(id),
      DB.prepare(`SELECT id, name, company, email, status FROM partners WHERE id = ?1`).bind(item.partner_id || 0),
    ]);
    return json({ ok: true, item, logs: logs.results || [], requests: rqs.results || [], partner: (pt.results || [])[0] || null });
  }

  const { where, args } = filters(u);
  if (u.searchParams.get('format') === 'csv') {
    const { results = [] } = await DB.prepare(`SELECT * FROM retail_partners ${where} ORDER BY priority DESC, id LIMIT 5000`).bind(...args).all();
    const cols = [['ext_key', '코드'], ['src_ids', '조사 ID'], ['name', '업체'], ['operator', '운영사'], ['track', '트랙'], ['deal', '참여 형태'], ['category', '분야'], ['service', '업종'],
      ['regions', '권역'], ['floors', '추천 층'], ['space_fit', '추천 공간'], ['grade', '근거 등급'], ['priority', '우선 제안'], ['status', '상태'], ['owner', '담당'], ['next_action', '다음 조치'],
      ['next_due', '기한'], ['last_contact_at', '최근 연락'], ['contacts', '연락 횟수'], ['contact_name', '담당자'], ['emails', '이메일'], ['phones', '전화'], ['contact', '연락 경로'],
      ['inquiry_url', '문의 링크'], ['terms', '거래 방식'], ['cost_note', '비용 검토'], ['memo', '메모']];
    const val = (r, k) => k === 'track' ? (TRACKS[r.track] || {}).label : k === 'deal' ? (DEALS[r.deal] || [r.deal])[0] : k === 'status' ? stLabel(r.status)
      : k === 'priority' ? (r.priority ? '우선' : '') : k === 'last_contact_at' ? kstStr(r[k]) : r[k];
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
    const csv = '﻿' + cols.map(c => cell(c[1])).join(',') + '\r\n' + results.map(r => cols.map(([k]) => cell(val(r, k))).join(',')).join('\r\n');
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="gongbaek-retail-partners-${kstDay()}.csv"`, 'Cache-Control': 'no-store' } });
  }

  const today = kstDay();
  const [list, byStatus, byTrack, cats, due] = await DB.batch([
    DB.prepare(`SELECT ${LIST_COLS} FROM retail_partners ${where} ORDER BY CASE status WHEN 'talking' THEN 0 WHEN 'contacted' THEN 1 WHEN 'confirmed' THEN 2 WHEN 'prospect' THEN 3 ELSE 4 END,
      priority DESC, CASE grade WHEN 'A' THEN 0 WHEN 'B' THEN 1 ELSE 2 END, id LIMIT 3000`).bind(...args),
    DB.prepare(`SELECT status k, COUNT(*) n FROM retail_partners GROUP BY status`),
    DB.prepare(`SELECT track k, COUNT(*) n FROM retail_partners WHERE ${OPEN_EXCEPT} GROUP BY track`),
    DB.prepare(`SELECT category k, COUNT(*) n FROM retail_partners WHERE category IS NOT NULL AND category != '' GROUP BY category ORDER BY n DESC`),
    DB.prepare(`SELECT COUNT(*) n FROM retail_partners WHERE next_due IS NOT NULL AND next_due <= ?1 AND ${OPEN_EXCEPT}`).bind(today),
  ]);
  const cnt = rs => Object.fromEntries((rs.results || []).map(x => [x.k, x.n]));
  return json({ ok: true, today, items: list.results || [], counts: { status: cnt(byStatus), track: cnt(byTrack), due: (due.results[0] || {}).n || 0 },
    categories: cats.results || [], labels: { tracks: TRACKS, deals: DEALS, status: RP_STATUS, regions: REGIONS, floors: FLOORS, grades: GRADES, log_kinds: LOG_KINDS, auto_kinds: AUTO_KINDS } });
});

/* ---------------- 저장 ---------------- */
function refFields(b) {
  const v = {};
  for (const [k, n] of Object.entries(REF)) if (b[k] !== undefined) v[k] = k === 'inquiry_url' ? (urlOk(b[k]) || null) : (clip(b[k], n) || null);
  if (v.grade !== undefined && v.grade && !GRADES[v.grade]) v.grade = null;
  if (b.deal !== undefined) { v.deal = dealOf(b.deal); v.track = trackOf(v.deal); }
  if (b.emails !== undefined) v.emails = emailsOf(b.emails) || null;
  if (b.phones !== undefined) v.phones = phonesOf(b.phones) || null;
  if (b.regions !== undefined) v.regions = listOf(b.regions, REGIONS) || null;
  if (b.floors !== undefined) v.floors = listOf(b.floors, FLOORS) || null;
  if (b.links !== undefined) v.links = linksOf(b.links) || null;
  if (b.priority !== undefined) v.priority = b.priority ? 1 : 0;
  return v;
}
function workFields(b) {
  const v = {};
  if (b.status !== undefined) v.status = pick(b.status, RP_STATUS_IDS, 'prospect');
  for (const [k, n] of Object.entries({ owner: 40, next_action: 300, memo: 4000, tags: 300, contact_name: 60, public_name: 80, public_note: 200 })) if (b[k] !== undefined) v[k] = clip(b[k], n) || null;
  if (b.next_due !== undefined) v.next_due = toDate(b.next_due);
  if (b.show_public !== undefined) v.show_public = b.show_public ? 1 : 0;
  if (b.partner_id !== undefined) v.partner_id = toInt(b.partner_id) || null;
  return v;
}
async function update(DB, id, v) {
  const ks = Object.keys(v);
  if (!ks.length) return;
  await DB.prepare(`UPDATE retail_partners SET ${ks.map((k, i) => `${k} = ?${i + 1}`).join(', ')} WHERE id = ?${ks.length + 1}`).bind(...ks.map(k => v[k]), id).run();
}
// 상태가 바뀔 때의 공통 처리 (기록·확정일·공개 해제)
async function applyStatus(DB, ex, next, author, v) {
  if (!next || next === ex.status) return;
  v.status = next;
  if (next === 'confirmed' && !ex.confirmed_at) v.confirmed_at = nowIso();
  if (next !== 'confirmed') v.show_public = 0;
  if (next === 'optout') { v.next_action = null; v.next_due = null; }
  await log(DB, ex.id, 'status', `${stLabel(ex.status)} → ${stLabel(next)}`, { author });
}

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const admin = await requireAdmin(env, request);
  const DB = await cdb(env);
  const now = nowIso();
  const one = async id => { const x = await DB.prepare(`SELECT * FROM retail_partners WHERE id = ?1`).bind(toInt(id) || 0).first(); if (!x) throw new HttpError('not_found', 404); return x; };

  /* ----- 새로 만들기·고치기 ----- */
  if (b.action === 'save') {
    const ref = refFields(b), work = workFields(b);
    if (!b.id) {
      if (!ref.name) throw new HttpError('validation', 422, { fields: ['name'], message: '업체·브랜드명을 입력해 주세요.' });
      const v = { deal: 'equip', track: 'install', ...ref, ...work, status: work.status || 'prospect', src: 'manual', created_by: admin.name, created_at: now, updated_at: now, edited: 1 };
      if (v.status !== 'confirmed') v.show_public = 0; else v.confirmed_at = now;
      const ks = Object.keys(v);
      const r = await DB.prepare(`INSERT INTO retail_partners (${ks.join(',')}) VALUES (${ks.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...ks.map(k => v[k])).run();
      const id = r.meta.last_row_id;
      await DB.prepare(`UPDATE retail_partners SET ext_key = ?1 WHERE id = ?2`).bind(keyOf(id), id).run();
      await log(DB, id, 'status', '직접 등록', { author: admin.name });
      return json({ ok: true, id, key: keyOf(id) }, 201);
    }
    const ex = await one(b.id);
    if (ref.name === null) throw new HttpError('validation', 422, { fields: ['name'], message: '업체·브랜드명을 입력해 주세요.' });
    const changedRef = Object.keys(ref).some(k => String(ref[k] ?? '') !== String(ex[k] ?? ''));
    const v = { ...ref, ...work, updated_at: now };
    delete v.status;
    if (changedRef) v.edited = 1;
    await applyStatus(DB, ex, work.status, admin.name, v);
    if ((v.status || ex.status) !== 'confirmed') v.show_public = 0;
    await update(DB, ex.id, v);
    return json({ ok: true });
  }

  if (b.action === 'delete') {
    const ex = await one(b.id);
    await DB.batch([
      DB.prepare(`DELETE FROM retail_partner_log WHERE rp_id = ?1`).bind(ex.id),
      DB.prepare(`UPDATE partner_requests SET retail_id = NULL WHERE retail_id = ?1`).bind(ex.id),
      DB.prepare(`DELETE FROM retail_partners WHERE id = ?1`).bind(ex.id),
    ]);
    return json({ ok: true });
  }

  /* ----- 연락 기록 ----- */
  if (b.action === 'log') {
    const ex = await one(b.id);
    const kind = LOG_KINDS[b.kind] ? b.kind : 'note';
    const body = clip(b.body, 6000);
    if (!body && kind === 'note') throw new HttpError('validation', 422, { message: '기록할 내용을 적어 주세요.' });
    await log(DB, ex.id, kind, body, { author: admin.name, project_id: b.project_id });
    const v = { updated_at: now };
    let next = RP_STATUS[b.status] ? b.status : null;
    if (['mail', 'call', 'form', 'dm', 'meet'].includes(kind)) {
      v.last_contact_at = now; v.contacts = (ex.contacts || 0) + 1;
      if (!next && ex.status === 'prospect') next = 'contacted';
    }
    if (kind === 'reply') { v.replied_at = now; if (!next && ['prospect', 'contacted'].includes(ex.status)) next = 'talking'; }
    if (b.next_action !== undefined) v.next_action = clip(b.next_action, 300) || null;
    if (b.next_due !== undefined) v.next_due = toDate(b.next_due);
    await applyStatus(DB, ex, next, admin.name, v);
    await update(DB, ex.id, v);
    return json({ ok: true });
  }
  if (b.action === 'log_edit' || b.action === 'log_delete') {
    const l = await DB.prepare(`SELECT * FROM retail_partner_log WHERE id = ?1`).bind(toInt(b.log_id) || 0).first();
    if (!l) throw new HttpError('not_found', 404);
    if (l.auto) throw new HttpError('validation', 422, { message: '자동으로 남은 기록은 고치거나 지울 수 없습니다.' });
    if (b.action === 'log_delete') await DB.prepare(`DELETE FROM retail_partner_log WHERE id = ?1`).bind(l.id).run();
    else await DB.prepare(`UPDATE retail_partner_log SET body = ?1, kind = ?2, edited_at = ?3 WHERE id = ?4`).bind(clip(b.body, 6000) || null, LOG_KINDS[b.kind] ? b.kind : l.kind, now, l.id).run();
    return json({ ok: true });
  }

  /* ----- 여러 곳 한꺼번에 ----- */
  if (b.action === 'bulk') {
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(toInt).filter(Boolean).slice(0, 1000);
    if (!ids.length) throw new HttpError('validation', 422, { message: '고른 업체가 없습니다.' });
    let n = 0;
    for (let i = 0; i < ids.length; i += 50) {
      const { results = [] } = await DB.prepare(`SELECT * FROM retail_partners WHERE id IN (${ids.slice(i, i + 50).map(() => '?').join(',')})`).bind(...ids.slice(i, i + 50)).all();
      for (const ex of results) {
        const v = { updated_at: now };
        if (b.owner !== undefined) v.owner = clip(b.owner, 40) || null;
        if (b.next_due !== undefined) v.next_due = toDate(b.next_due);
        if (b.next_action !== undefined) v.next_action = clip(b.next_action, 300) || null;
        if (b.priority !== undefined) v.priority = b.priority ? 1 : 0;
        await applyStatus(DB, ex, RP_STATUS[b.status] ? b.status : null, admin.name, v);
        await update(DB, ex.id, v); n++;
      }
    }
    return json({ ok: true, updated: n });
  }

  /* ----- 제안 메일 ----- */
  if (b.action === 'settings') {
    const tpls = (Array.isArray(b.templates) ? b.templates : []).slice(0, 12).map((t, i) => ({
      id: clip(t.id, 20).replace(/[^\w-]/g, '') || 't' + (i + 1), name: clip(t.name, 60) || '문안 ' + (i + 1), track: TRACKS[t.track] ? t.track : '',
      subject: clip(t.subject, 200), body: clip(t.body, 6000),
    })).filter(t => t.subject && t.body);
    const cap = Math.max(1, Math.min(300, toInt(b.daily_cap) || DEFAULT_DAILY_CAP));
    await kvSet(DB, 'rp_mail', JSON.stringify({ templates: b.reset ? [] : tpls, signature: b.reset ? '' : clip(b.signature, 1500), daily_cap: cap }));
    return json({ ok: true });
  }
  if (b.action === 'preview' || b.action === 'mail') {
    const ex = await one(b.id);
    const S = await settingsOf(DB);
    const tpl = S.templates.find(t => t.id === b.template) || S.templates.find(t => t.track === ex.track) || S.templates[0];
    const extra = { space: clip(b.space, 1500), signature: S.signature };
    const subject = renderMail(b.subject != null && b.subject !== '' ? b.subject : tpl.subject, ex, extra);
    const body = renderMail(b.body != null && b.body !== '' ? b.body : tpl.body, ex, extra);
    const emails = csvSplit(ex.emails);
    if (b.action === 'preview') return json({ ok: true, subject, body, to: emails[0] || '', emails, template: tpl.id, optout: ex.status === 'optout' });

    if (ex.status === 'optout') throw new HttpError('validation', 422, { message: '연락을 원하지 않는다고 한 업체입니다. 상태를 바꾸기 전에는 보낼 수 없습니다.' });
    if (['excluded', 'declined'].includes(ex.status) && !b.force) throw new HttpError('validation', 422, { message: `${stLabel(ex.status)} 상태인 업체입니다. 다시 연락하려면 상태를 먼저 바꿔 주세요.` });
    const to = normEmail(b.to || emails[0]);
    if (!isEmail(to)) throw new HttpError('validation', 422, { fields: ['to'], message: '받는 이메일 주소가 없습니다. 상세 화면에서 이메일을 넣거나 문의 페이지로 연락해 주세요.' });
    if (/\(지역과 층, 면적을 적어 주세요\)/.test(body)) throw new HttpError('validation', 422, { fields: ['space'], message: '제안 공간을 적어 주세요.' });
    if (!subject.trim() || !body.trim()) throw new HttpError('validation', 422, { message: '제목과 본문을 확인해 주세요.' });
    if (!personalMailConfigured(env)) throw new HttpError('mail_not_configured', 503);
    if (await sentToday(DB) >= S.daily_cap) throw new HttpError('validation', 422, { message: `오늘 보낼 수 있는 제안 메일 ${S.daily_cap}통을 모두 보냈습니다. 내일 이어서 보내 주세요. (한도는 제안 문안 화면에서 바꿀 수 있습니다)` });
    // 같은 업체에 같은 날 두 번 나가지 않도록 (여러 곳 보내기에서 같은 곳이 겹칠 때)
    if (!b.force) {
      const start = new Date(Date.parse(kstDay() + 'T00:00:00Z') - 9 * 36e5).toISOString();
      const dup = await DB.prepare(`SELECT id FROM retail_partner_log WHERE rp_id = ?1 AND kind = 'sent' AND created_at >= ?2`).bind(ex.id, start).first();
      if (dup) throw new HttpError('validation', 422, { error_code: 'sent_today', message: '오늘 이미 제안 메일을 보낸 업체입니다.' });
    }
    const html = `<div style="font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:15px;line-height:1.75;color:#1f2328;max-width:640px">${textToHtml(body)}</div>`;
    const replyTo = gmailConfigured(env) ? gmailSender(env).email : (env.CONTACT_TO || 'spaceblank0100@gmail.com').split(',')[0].trim();
    const sent = await sendPersonalMail(env, { to, subject, html, text: body, replyTo });
    if (!sent.ok) throw new HttpError('mail_failed', 502);
    await log(DB, ex.id, 'sent', body, { subject, to, project_id: b.project_id, author: admin.name });
    const v = { updated_at: now, last_contact_at: now, contacts: (ex.contacts || 0) + 1 };
    if (!ex.next_due || ex.next_due <= kstDay()) { v.next_action = '제안 메일 회신 확인'; v.next_due = addDays(kstDay(), 5); }
    await applyStatus(DB, ex, ex.status === 'prospect' ? 'contacted' : null, admin.name, v);
    await update(DB, ex.id, v);
    return json({ ok: true, via: sent.via, to });
  }

  /* ----- 불러오기 (공백 제휴 파트너 JSON) ----- */
  if (b.action === 'import') {
    const rows = (Array.isArray(b.partners) ? b.partners : []).slice(0, 100);
    const sum = { added: 0, updated: 0, skipped: 0, kept: 0, bad: 0 };
    const keys = rows.map(p => clip(p && p.key, 40)).filter(Boolean);
    const exist = new Map();
    if (keys.length) {
      const { results = [] } = await DB.prepare(`SELECT id, ext_key, import_hash, edited FROM retail_partners WHERE ext_key IN (${keys.map(() => '?').join(',')})`).bind(...keys).all();
      results.forEach(r => exist.set(r.ext_key, r));
    }
    const stmts = [], newLogs = [];
    for (const p of rows) {
      const key = clip(p && p.key, 40);
      if (!key || !clip(p.name, 120)) { sum.bad++; continue; }
      const ref = refFields({ ...p, deal: dealOf(p.deal, p.track === 'tenant' ? 'lease' : 'equip') });
      ref.src = csvJoin(p.src || []) || null; ref.src_ids = csvJoin(p.src_ids || [key]) || null; ref.import_hash = clip(p.hash, 40) || null;
      const ex = exist.get(key);
      if (!ex) {
        const v = { ...ref, ext_key: key, status: RP_STATUS[p.status] ? p.status : 'prospect', memo: clip(p.memo, 4000) || null, created_by: admin.name, created_at: now, updated_at: now };
        if (v.status === 'confirmed') v.confirmed_at = now;
        const ks = Object.keys(v);
        stmts.push(DB.prepare(`INSERT INTO retail_partners (${ks.join(',')}) VALUES (${ks.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...ks.map(k => v[k])));
        newLogs.push(key); sum.added++;
      } else if (ex.import_hash && ex.import_hash === ref.import_hash) {
        sum.skipped++;
      } else if (ex.edited && !b.overwrite) {
        // 관리자 화면에서 고친 업체는 조사 정보를 건드리지 않고, 새로 찾은 링크·연락처만 보탭니다
        stmts.push(DB.prepare(`UPDATE retail_partners SET import_hash = ?1, src_ids = ?2, updated_at = ?3 WHERE id = ?4`).bind(ref.import_hash, ref.src_ids, now, ex.id));
        sum.kept++;
      } else {
        const v = { ...ref, updated_at: now, edited: 0 };
        const ks = Object.keys(v);
        stmts.push(DB.prepare(`UPDATE retail_partners SET ${ks.map((k, i) => `${k} = ?${i + 1}`).join(', ')} WHERE id = ?${ks.length + 1}`).bind(...ks.map(k => v[k]), ex.id));
        sum.updated++;
      }
    }
    if (stmts.length) await DB.batch(stmts);
    if (newLogs.length) {
      const { results = [] } = await DB.prepare(`SELECT id FROM retail_partners WHERE ext_key IN (${newLogs.map(() => '?').join(',')})`).bind(...newLogs).all();
      const src = clip(b.file, 120) || '제휴 파트너 파일';
      await DB.batch(results.map(r => DB.prepare(`INSERT INTO retail_partner_log (rp_id, created_at, kind, body, author, auto) VALUES (?1,?2,'import',?3,?4,1)`).bind(r.id, now, `${src}에서 불러옴`, admin.name)));
    }
    return json({ ok: true, ...sum });
  }

  /* ----- 다른 대장과 연결 ----- */
  if (b.action === 'to_request') {
    // 회신으로 출점·운영 조건을 받으면 파트너 수요(RQ)로 옮겨 프로젝트 후보 매칭에 씁니다
    const ex = await one(b.id);
    const has = await DB.prepare(`SELECT id, code FROM partner_requests WHERE retail_id = ?1 ORDER BY id DESC LIMIT 1`).bind(ex.id).first();
    if (has && !b.again) return json({ ok: true, id: has.id, code: has.code, existed: true });
    const MODE = { equip: 'supply', popup: 'pilot', program: 'service', channel: 'other', supply: 'supply', lease: 'store', franchise: 'store', consign: 'service' };
    const ym = new Date(Date.now() + 9 * 36e5).toISOString().slice(2, 7).replace('-', '');
    const c = await DB.prepare(`SELECT COUNT(*) n FROM partner_requests WHERE code LIKE ?1`).bind(`RQ-${ym}-%`).first();
    const code = `RQ-${ym}-${String((c ? c.n : 0) + 1).padStart(2, '0')}`;
    const r = await DB.prepare(`INSERT INTO partner_requests (code, retail_id, org, contact_name, phone, email, mode, concept, regions, space_types, essentials, cost_share, links, kstage, status, note, next_action, created_by, created_at, updated_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,'K1','active',?14,?15,?16,?17,?17)`)
      .bind(code, ex.id, clip(ex.name, 120), clip(ex.contact_name, 60) || null, csvSplit(ex.phones)[0] || null, csvSplit(ex.emails)[0] || null, MODE[ex.deal] || 'other',
        clip(ex.service || ex.category, 300) || null, clip(String(ex.regions || '').replace(/,/g, ', ') || ex.base, 300) || null,
        clip([String(ex.floors || '').replace(/,/g, ', '), ex.space_fit].filter(Boolean).join(' / '), 300) || null, clip(ex.check_items, 2000) || null, clip(ex.terms, 1000) || null,
        clip(ex.inquiry_url, 1000) || null, clip(ex.proposal, 4000) || null, '회신 받은 조건으로 K2 검증', admin.name, now).run();
    await log(DB, ex.id, 'link', `파트너 수요 ${code}로 등록`, { author: admin.name });
    return json({ ok: true, id: r.meta.last_row_id, code }, 201);
  }
  if (b.action === 'to_partner') {
    // 제휴가 정해져 임대인센터 프로젝트에 참여할 때: 임대인센터 파트너 명단에 올리고 연결합니다
    const ex = await one(b.id);
    const email = normEmail(b.email || csvSplit(ex.emails)[0]);
    if (!isEmail(email)) throw new HttpError('validation', 422, { message: '임대인센터 파트너로 올리려면 담당자 이메일이 필요합니다.' });
    let pt = await DB.prepare(`SELECT id FROM partners WHERE email = ?1`).bind(email).first();
    if (!pt) {
      const u = await DB.prepare(`SELECT id FROM users WHERE email = ?1`).bind(email).first();
      const r = await DB.prepare(`INSERT INTO partners (name, company, field, phone, email, agreement, memo, status, user_id, created_at, updated_at) VALUES (?1,?2,'retail',?3,?4,'none',?5,'active',?6,?7,?7)`)
        .bind(clip(ex.contact_name || ex.name, 60), clip(ex.operator || ex.name, 100), csvSplit(ex.phones)[0] || null, email, `제휴 파트너 대장 ${ex.ext_key}에서 등록`, u ? u.id : null, now).run();
      pt = { id: r.meta.last_row_id };
    }
    await DB.prepare(`UPDATE retail_partners SET partner_id = ?1, updated_at = ?2 WHERE id = ?3`).bind(pt.id, now, ex.id).run();
    await log(DB, ex.id, 'link', '임대인센터 파트너 명단과 연결', { author: admin.name });
    return json({ ok: true, partner_id: pt.id });
  }
  if (b.action === 'from_inquiry') {
    // 홈페이지 '출점·운영 조건 등록'으로 먼저 연락해 온 곳을 대장에 올립니다
    const iq = await (await db(env)).prepare(`SELECT * FROM inquiries WHERE id = ?1`).bind(toInt(b.inquiry_id) || 0).first();
    if (!iq) throw new HttpError('not_found', 404);
    const has = await DB.prepare(`SELECT id, ext_key FROM retail_partners WHERE inquiry_id = ?1`).bind(iq.id).first();
    if (has) return json({ ok: true, id: has.id, key: has.ext_key, existed: true });
    let x = {}; try { x = iq.extra ? JSON.parse(iq.extra) : {}; } catch (_) {}
    const MODE_DEAL = { store: 'lease', pilot: 'popup', supply: 'equip', service: 'consign', other: 'lease' };
    const deal = x.deal_pref === 'share' ? (x.mode === 'pilot' ? 'popup' : 'equip') : ['lease', 'revenue'].includes(x.deal_pref) ? 'lease' : (MODE_DEAL[x.mode] || 'lease');
    const v = { name: clip(x.org || iq.name, 120), contact_name: clip(x.contact || iq.name, 60) || null, emails: emailsOf(iq.email) || null, phones: phonesOf(iq.phone) || null,
      contact: clip([iq.name, iq.phone, iq.email].filter(Boolean).join(' / '), 600), deal, track: trackOf(deal), service: clip(x.concept, 120) || null, base: clip(x.regions || iq.address, 300) || null,
      space_fit: clip([x.space_types, (x.area_min || x.area_max) ? `${x.area_min || '?'}~${x.area_max || '?'}㎡` : ''].filter(Boolean).join(' / '), 600) || null,
      check_items: clip(x.essentials, 2000) || null, terms: clip([x.deal_pref_label, x.cost_share].filter(Boolean).join(' / '), 800) || null, links: linksOf(x.links) || null,
      regions: listOf(['수도권', '경상', '충청', '전라', '강원', '제주', '전국'].filter(r => String(x.regions || iq.address || '').includes(r)), REGIONS) || null,
      status: 'talking', inquiry_id: iq.id, src: 'homepage', priority: 1, edited: 1, created_by: admin.name, created_at: now, updated_at: now, last_contact_at: iq.created_at, contacts: 1, replied_at: iq.created_at };
    const ks = Object.keys(v);
    const r = await DB.prepare(`INSERT INTO retail_partners (${ks.join(',')}) VALUES (${ks.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...ks.map(k => v[k])).run();
    const id = r.meta.last_row_id;
    await DB.prepare(`UPDATE retail_partners SET ext_key = ?1 WHERE id = ?2`).bind(keyOf(id), id).run();
    await log(DB, id, 'import', `홈페이지 출점·운영 조건 등록(문의 #${iq.id}${iq.receipt ? ' · ' + iq.receipt : ''})에서 옮김`, { author: admin.name });
    return json({ ok: true, id, key: keyOf(id) }, 201);
  }
  throw new HttpError('bad_action', 400);
});
