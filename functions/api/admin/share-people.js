/**
 * 공유 파트너 DB — 관리자
 * 공유 링크의 열람자와 열람 신청자를 휴대폰 번호 기준 한 사람으로 모아 봅니다.
 * GET  /api/admin/share-people                 — 사람 목록 (열람 링크 수·열람·신청·최근 관심도)
 * GET  /api/admin/share-people?requests=1      — 모든 링크의 열람 신청 (대기 먼저)
 * GET  /api/admin/share-people?id=             — 한 사람: 받은 링크·신청 이력
 * POST /api/admin/share-people {action:'update', id, name, company, role, memo, tags}
 * POST /api/admin/share-people {action:'delete', id}   — 열람자 등록이 없는 사람만 (처리 끝난 신청 기록도 함께 지움)
 */
import { handle, readJson, json, HttpError, requireAdmin, clip } from '../../../lib/server.js';
import { sdb, toId, ROLES } from '../../../lib/share.js';

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await sdb(env);
  const q = new URL(request.url).searchParams;
  if (q.get('requests')) {
    const { results = [] } = await DB.prepare(`SELECT r.*, l.title ltitle, l.code lcode, p.code pcode, v.status vstatus FROM share_requests r
      JOIN share_links l ON l.id = r.link_id LEFT JOIN projects p ON p.id = l.project_id LEFT JOIN share_viewers v ON v.link_id = r.link_id AND v.phone = r.phone
      ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.id DESC LIMIT 500`).all();
    return json({ ok: true, items: results });
  }
  const id = toId(q.get('id'));
  if (id) {
    const c = await DB.prepare(`SELECT * FROM share_contacts WHERE id = ?1`).bind(id).first();
    if (!c) throw new HttpError('not_found', 404);
    const [vR, rR, mR] = await DB.batch([
      DB.prepare(`SELECT v.*, l.title ltitle, l.code lcode, l.status lstatus, p.code pcode,
          (SELECT COALESCE(SUM((julianday(w.last_at) - julianday(w.started_at)) * 86400), 0) FROM share_views w WHERE w.viewer_id = v.id) secs
        FROM share_viewers v JOIN share_links l ON l.id = v.link_id LEFT JOIN projects p ON p.id = l.project_id WHERE v.phone = ?1 ORDER BY v.id DESC`).bind(c.phone),
      DB.prepare(`SELECT r.*, l.title ltitle, l.code lcode FROM share_requests r JOIN share_links l ON l.id = r.link_id WHERE r.phone = ?1 ORDER BY r.id DESC`).bind(c.phone),
      DB.prepare(`SELECT m.link_id, m.body, m.meta, m.created_at, l.title ltitle FROM share_msgs m JOIN share_viewers v ON v.id = m.viewer_id JOIN share_links l ON l.id = m.link_id
        WHERE v.phone = ?1 AND m.author = 'viewer' ORDER BY m.id DESC LIMIT 100`).bind(c.phone),
    ]);
    return json({ ok: true, contact: c, links: vR.results || [], requests: rR.results || [], msgs: (mR.results || []).map(m => ({ ...m, meta: m.meta ? JSON.parse(m.meta) : null })), roles: ROLES });
  }
  const { results = [] } = await DB.prepare(`SELECT c.*,
      (SELECT COUNT(*) FROM share_viewers v WHERE v.phone = c.phone) links,
      (SELECT COUNT(*) FROM share_viewers v WHERE v.phone = c.phone AND v.first_at IS NOT NULL) opened,
      (SELECT COALESCE(SUM(v.views), 0) FROM share_viewers v WHERE v.phone = c.phone) views,
      (SELECT MAX(v.last_at) FROM share_viewers v WHERE v.phone = c.phone) last_view,
      (SELECT COUNT(*) FROM share_requests r WHERE r.phone = c.phone) reqs,
      (SELECT COUNT(*) FROM share_requests r WHERE r.phone = c.phone AND r.status = 'pending') pending,
      (SELECT COUNT(*) FROM share_msgs m JOIN share_viewers v ON v.id = m.viewer_id WHERE v.phone = c.phone AND m.author = 'viewer') msgs,
      (SELECT v.level FROM share_viewers v WHERE v.phone = c.phone AND v.level IS NOT NULL ORDER BY v.level_at DESC LIMIT 1) level
    FROM share_contacts c ORDER BY COALESCE(c.last_at, c.created_at) DESC LIMIT 2000`).all();
  return json({ ok: true, items: results, roles: ROLES });
});

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  await requireAdmin(env, request);
  const DB = await sdb(env);
  const c = await DB.prepare(`SELECT * FROM share_contacts WHERE id = ?1`).bind(toId(b.id) || 0).first();
  if (!c) throw new HttpError('not_found', 404);
  if (b.action === 'update') {
    await DB.prepare(`UPDATE share_contacts SET name = ?1, company = ?2, role = ?3, memo = ?4, tags = ?5 WHERE id = ?6`)
      .bind(clip(b.name, 40) || c.name, clip(b.company, 60) || null, clip(b.role, 40) || null, clip(b.memo, 1000) || null, clip(b.tags, 200) || null, c.id).run();
    return json({ ok: true });
  }
  if (b.action === 'delete') {
    const v = await DB.prepare(`SELECT COUNT(*) n FROM share_viewers WHERE phone = ?1`).bind(c.phone).first();
    if (v.n) throw new HttpError('validation', 422, { message: '열람자로 등록된 링크가 있어 지울 수 없습니다. 먼저 각 링크에서 열람자를 지워 주세요.' });
    await DB.prepare(`DELETE FROM share_requests WHERE phone = ?1 AND status != 'pending'`).bind(c.phone).run();
    await DB.prepare(`DELETE FROM share_contacts WHERE id = ?1`).bind(c.id).run();
    return json({ ok: true });
  }
  throw new HttpError('bad_action', 400);
});
