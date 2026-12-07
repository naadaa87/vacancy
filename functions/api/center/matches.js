/**
 * 후보 매칭(MT) — 프로젝트 공간 하나와 파트너 수요 하나를 짝지어 필수조건 5가지와 적합도를 기록합니다 (관리자)
 * GET  /api/center/matches?project_id=   — 이 프로젝트의 매칭 + 추가할 수 있는 활성 수요
 * POST /api/center/matches {project_id, action:'save', id?, request_id, space, checks, check_notes, grades, status, note, next_action, next_due, origin, new_version}
 *      {project_id, action:'delete', id}
 * 미확인 조건이 하나라도 있으면 점수를 비워 두고 '보류', 확인된 충돌이 있으면 '제외'로 둡니다. 점수가 높아도 공개·지출·서명은 각각 따로 승인합니다.
 */
import { handle, readJson, json, HttpError, clip, nowIso } from '../../../lib/server.js';
import { projectCtx, requireProjectAdmin, toInt, toDate, logp, touch } from '../../../lib/center.js';
import { MATCH_CHECKS, CHECK_STATES, MATCH_SCORES, MATCH_STATUS, matchScore } from '../../../lib/process.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const u = new URL(request.url);
  const ctx = await projectCtx(env, request, u.searchParams.get('project_id'));
  if (ctx.role !== 'admin') throw new HttpError('forbidden', 403);
  const { results = [] } = await ctx.DB.prepare(`SELECT id, code, org, mode, concept, regions, space_types, area_min, area_max, budget, start_from, start_to, kstage, status, expires
    FROM partner_requests WHERE status IN ('active','hold') ORDER BY COALESCE(updated_at, created_at) DESC LIMIT 300`).all();
  return json({ ok: true, requests: results });
});

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const ctx = await projectCtx(env, request, b.project_id);
  requireProjectAdmin(ctx);
  const { DB, project, user } = ctx;
  const now = nowIso();

  if (b.action === 'save') {
    const checks = {}, notes = {}, grades = {};
    for (const k of Object.keys(MATCH_CHECKS)) { checks[k] = CHECK_STATES[(b.checks || {})[k]] ? b.checks[k] : 'unk'; notes[k] = clip((b.check_notes || {})[k], 300) || ''; }
    for (const k of Object.keys(MATCH_SCORES)) { const g = parseInt((b.grades || {})[k], 10); grades[k] = g >= 1 && g <= 5 ? g : 0; }
    const sc = matchScore(checks, grades);
    // 미확인 → 보류, 충돌 → 제외. 모두 통과했으면 관리자가 고른 상태(검토 중·후보 선정·제안 발송…)를 따릅니다
    let status = MATCH_STATUS[b.status] ? b.status : 'review';
    if (sc.state === 'excluded' && !['declined', 'closed'].includes(status)) status = 'excluded';
    else if (sc.state === 'hold' && !['declined', 'closed'].includes(status)) status = 'hold';
    else if ((status === 'hold' || status === 'excluded') && sc.state === 'review') status = 'review';
    const id = toInt(b.id);
    const prev = id ? await DB.prepare(`SELECT * FROM project_matches WHERE id = ?1 AND project_id = ?2`).bind(id, project.id).first() : null;
    if (id && !prev) throw new HttpError('not_found', 404);
    const rqId = prev ? prev.request_id : toInt(b.request_id);
    const rq = await DB.prepare(`SELECT id, code, org FROM partner_requests WHERE id = ?1`).bind(rqId).first();
    if (!rq) throw new HttpError('validation', 422, { message: '파트너 수요를 선택해 주세요.' });
    const vals = [clip(b.space, 200) || null, JSON.stringify(checks), JSON.stringify(notes), JSON.stringify(grades), sc.score, status, clip(b.note, 2000) || null, clip(b.next_action, 300) || null, toDate(b.next_due)];
    let mid;
    if (prev && !b.new_version) {
      await DB.prepare(`UPDATE project_matches SET space = ?1, checks = ?2, check_notes = ?3, grades = ?4, score = ?5, status = ?6, note = ?7, next_action = ?8, next_due = ?9, updated_at = ?10,
        released_at = CASE WHEN ?6 = 'offered' AND released_at IS NULL THEN ?10 ELSE released_at END WHERE id = ?11`).bind(...vals, now, prev.id).run();
      mid = prev.id;
    } else {
      // 같은 수요·공간 조합의 조건이 바뀌면 새 버전으로 남깁니다 (이전 버전은 감사용으로 보관)
      const top = await DB.prepare(`SELECT MAX(version) v FROM project_matches WHERE project_id = ?1 AND request_id = ?2`).bind(project.id, rqId).first();
      const ver = (top && top.v) ? top.v + 1 : 1;
      const r = await DB.prepare(`INSERT INTO project_matches (project_id, request_id, version, origin, space, checks, check_notes, grades, score, status, note, next_action, next_due, created_by, created_at, updated_at)
        VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?15)`).bind(project.id, rqId, ver, b.origin === 'partner' ? 'partner' : 'owner', ...vals, user.name, now).run();
      mid = r.meta.last_row_id;
      if (ver > 1) await DB.prepare(`UPDATE project_matches SET status = 'closed', updated_at = ?1 WHERE project_id = ?2 AND request_id = ?3 AND id != ?4 AND status NOT IN ('selected','declined','closed')`).bind(now, project.id, rqId, mid).run();
      await DB.prepare(`UPDATE partner_requests SET kstage = CASE WHEN kstage IN ('K0','K1','K2','K3') THEN 'K4' ELSE kstage END, updated_at = ?1 WHERE id = ?2`).bind(now, rqId).run();
    }
    if (status === 'selected') await DB.prepare(`UPDATE partner_requests SET kstage = 'K5', updated_at = ?1 WHERE id = ?2 AND kstage IN ('K0','K1','K2','K3','K4')`).bind(now, rqId).run();
    await touch(DB, project.id);
    if (!prev || prev.status !== status || b.new_version) await logp(DB, project.id, user.name, 'match', `후보 매칭 ${rq.code} ${rq.org}: ${MATCH_STATUS[status]}${sc.score != null ? ' · ' + sc.score + '점' : ''}`);
    return json({ ok: true, id: mid, status, score: sc.score, band: sc.band || null });
  }

  if (b.action === 'delete') {
    const m = await DB.prepare(`SELECT m.*, r.code, r.org FROM project_matches m JOIN partner_requests r ON r.id = m.request_id WHERE m.id = ?1 AND m.project_id = ?2`).bind(toInt(b.id), project.id).first();
    if (!m) throw new HttpError('not_found', 404);
    await DB.prepare(`DELETE FROM project_matches WHERE id = ?1`).bind(m.id).run();
    await logp(DB, project.id, user.name, 'match', `후보 매칭 삭제: ${m.code} ${m.org}`);
    return json({ ok: true });
  }
  throw new HttpError('bad_action', 400);
});
