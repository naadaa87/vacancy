/**
 * 파트너 수요(RQ) — 운영사·브랜드·공급사가 원하는 공간 조건과 매칭 기록 (관리자)
 * GET  /api/admin/requests?status=&kstage=&q=   — 목록
 * GET  /api/admin/requests?id=                  — 상세 (매칭된 공간 포함)
 * POST /api/admin/requests {action:'save', id?, ...} · {action:'delete', id} · {action:'from_inquiry', inquiry_id}
 * 같은 회사라도 요청(조건)이 다르면 수요를 따로 만듭니다. 회사 정보는 파트너 명단과 연결할 수 있습니다.
 */
import { handle, readJson, json, HttpError, requireAdmin, clip, nowIso, db, fmtPhone } from '../../../lib/server.js';
import { cdb, toInt, toNum, toDate, pick } from '../../../lib/center.js';
import { KSTAGE_IDS, RQ_MODES, RQ_STATUS } from '../../../lib/process.js';

const TEXT = { org: 120, contact_name: 60, phone: 30, email: 120, concept: 300, regions: 300, space_types: 300, floors: 100, budget: 200, funding: 200, term: 100,
  essentials: 2000, cost_share: 1000, links: 1000, note: 4000, next_action: 300 };

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await cdb(env);
  const u = new URL(request.url);
  const id = toInt(u.searchParams.get('id'));
  if (id) {
    const item = await DB.prepare(`SELECT r.*, p.name partner_name, p.company partner_company FROM partner_requests r LEFT JOIN partners p ON p.id = r.partner_id WHERE r.id = ?1`).bind(id).first();
    if (!item) throw new HttpError('not_found', 404);
    const { results: matches = [] } = await DB.prepare(`SELECT m.id, m.project_id, m.version, m.status, m.score, m.checks, m.updated_at, m.created_at, pj.code, pj.title, pj.address, pj.gate
      FROM project_matches m JOIN projects pj ON pj.id = m.project_id WHERE m.request_id = ?1 ORDER BY m.updated_at DESC`).bind(id).all();
    return json({ ok: true, item, matches });
  }
  const where = [], args = [];
  const st = u.searchParams.get('status') || 'open';
  if (st === 'open') where.push(`r.status IN ('active','hold')`);
  else if (RQ_STATUS[st]) { args.push(st); where.push(`r.status = ?${args.length}`); }
  const ks = u.searchParams.get('kstage');
  if (KSTAGE_IDS.includes(ks)) { args.push(ks); where.push(`r.kstage = ?${args.length}`); }
  const q = clip(u.searchParams.get('q'), 60);
  if (q) { args.push(`%${q}%`); const n = args.length; where.push(`(r.org LIKE ?${n} OR r.concept LIKE ?${n} OR r.regions LIKE ?${n} OR r.space_types LIKE ?${n} OR r.code LIKE ?${n} OR r.note LIKE ?${n})`); }
  const { results = [] } = await DB.prepare(`SELECT r.*, (SELECT COUNT(*) FROM project_matches m WHERE m.request_id = r.id) matches,
      (SELECT MAX(score) FROM project_matches m WHERE m.request_id = r.id) best
    FROM partner_requests r ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE r.status WHEN 'active' THEN 0 WHEN 'hold' THEN 1 ELSE 2 END, COALESCE(r.updated_at, r.created_at) DESC LIMIT 500`).bind(...args).all();
  return json({ ok: true, items: results });
});

async function nextCode(DB) {
  const ym = new Date(Date.now() + 9 * 36e5).toISOString().slice(2, 7).replace('-', '');
  const r = await DB.prepare(`SELECT COUNT(*) n FROM partner_requests WHERE code LIKE ?1`).bind(`RQ-${ym}-%`).first();
  return `RQ-${ym}-${String((r ? r.n : 0) + 1).padStart(2, '0')}`;
}

export const onRequestPost = handle(async ({ request, env }) => {
  const admin = await requireAdmin(env, request);
  const DB = await cdb(env);
  const b = await readJson(request);
  const now = nowIso();

  if (b.action === 'from_inquiry') {
    // 출점·운영 조건 등록(문의)을 수요로 옮깁니다. 이미 옮긴 문의면 그 수요를 돌려줍니다.
    const iq = await (await db(env)).prepare(`SELECT * FROM inquiries WHERE id = ?1`).bind(toInt(b.inquiry_id)).first();
    if (!iq) throw new HttpError('not_found', 404);
    const ex = await DB.prepare(`SELECT id FROM partner_requests WHERE inquiry_id = ?1`).bind(iq.id).first();
    if (ex) return json({ ok: true, id: ex.id, existed: true });
    let x = {}; try { x = iq.extra ? JSON.parse(iq.extra) : {}; } catch (_) {}
    const code = await nextCode(DB);
    const r = await DB.prepare(`INSERT INTO partner_requests (code, inquiry_id, org, contact_name, phone, email, mode, concept, regions, space_types, area_min, area_max, start_from, essentials, cost_share, links,
        kstage, status, note, created_by, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,'K1','active',?17,?18,?19,?19)`)
      .bind(code, iq.id, clip(x.org || iq.name, 120), clip(x.contact || iq.name, 60), fmtPhone(clip(iq.phone, 30)) || null, clip(iq.email, 120) || null, RQ_MODES[x.mode] ? x.mode : 'store',
        clip(x.concept || iq.status, 300) || null, clip(x.regions || iq.address, 300) || null, clip(x.space_types, 300) || null, toNum(x.area_min), toNum(x.area_max), clip(x.start, 100) || null,
        clip(x.essentials || iq.conditions, 2000) || null, clip(x.cost_share, 1000) || null, clip(x.links, 1000) || null, clip(iq.message, 4000) || null, admin.name, now).run();
    return json({ ok: true, id: r.meta.last_row_id, code }, 201);
  }

  if (b.action === 'save') {
    const id = toInt(b.id);
    const v = {};
    for (const [k, n] of Object.entries(TEXT)) if (b[k] !== undefined) v[k] = (k === 'phone' ? fmtPhone(clip(b[k], n)) : clip(b[k], n)) || null;
    if (b.mode !== undefined) v.mode = RQ_MODES[b.mode] ? b.mode : 'other';
    if (b.kstage !== undefined) v.kstage = pick(b.kstage, KSTAGE_IDS, 'K1');
    if (b.status !== undefined) v.status = RQ_STATUS[b.status] ? b.status : 'active';
    for (const k of ['area_min', 'area_max']) if (b[k] !== undefined) v[k] = toNum(b[k]);
    for (const k of ['start_from', 'start_to', 'expires', 'next_due']) if (b[k] !== undefined) v[k] = toDate(b[k]);
    if (b.partner_id !== undefined) v.partner_id = toInt(b.partner_id) || null;
    if (b.verified !== undefined) v.verified_at = b.verified ? now : null;
    if (!id) {
      if (!v.org) throw new HttpError('validation', 422, { message: '회사·브랜드명을 입력해 주세요.' });
      v.code = await nextCode(DB); v.created_by = admin.name; v.created_at = now; v.updated_at = now;
      if (!v.kstage) v.kstage = 'K1';
      const ks = Object.keys(v);
      const r = await DB.prepare(`INSERT INTO partner_requests (${ks.join(',')}) VALUES (${ks.map((_, i) => '?' + (i + 1)).join(',')})`).bind(...ks.map(k => v[k])).run();
      return json({ ok: true, id: r.meta.last_row_id, code: v.code }, 201);
    }
    if (v.org === null) throw new HttpError('validation', 422, { message: '회사·브랜드명을 입력해 주세요.' });
    v.updated_at = now;
    const ks = Object.keys(v);
    await DB.prepare(`UPDATE partner_requests SET ${ks.map((k, i) => `${k} = ?${i + 1}`).join(', ')} WHERE id = ?${ks.length + 1}`).bind(...ks.map(k => v[k]), id).run();
    // 조건이 바뀌면 진행 중인 매칭은 다시 점검해야 합니다 (핸드북: 최소 기간 등이 바뀌면 필수조건 재확인)
    const material = ['area_min', 'area_max', 'budget', 'start_from', 'start_to', 'term', 'essentials', 'mode'].some(k => b[k] !== undefined && b.recheck);
    if (material) await DB.prepare(`UPDATE project_matches SET status = 'hold', note = COALESCE(note || char(10), '') || ?1, updated_at = ?2 WHERE request_id = ?3 AND status IN ('review','shortlist')`)
      .bind(`${now.slice(0, 10)} 수요 조건 변경 — 필수조건 다시 확인`, now, id).run();
    return json({ ok: true });
  }

  if (b.action === 'delete') {
    const id = toInt(b.id);
    const n = await DB.prepare(`SELECT COUNT(*) n FROM project_matches WHERE request_id = ?1`).bind(id).first();
    if (n && n.n) throw new HttpError('validation', 422, { message: '매칭 기록이 있는 수요는 지우지 않고 종료로 바꿔 주세요.' });
    await DB.prepare(`DELETE FROM partner_requests WHERE id = ?1`).bind(id).run();
    return json({ ok: true });
  }
  throw new HttpError('bad_action', 400);
});
