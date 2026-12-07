/**
 * 운영 보드 — 주간 진행 점검에서 먼저 볼 일 (관리자)
 * GET /api/admin/ops
 *   새 문의(담당 배정·첫 회신), 회신·안내 기한, 임대인·파트너 차례, 확인 요청 대기, 보류(사유·담당·다음 확인일),
 *   한 단계에 오래 머문 프로젝트, 문서 확인 중, 만료가 다가온 파트너 수요, 보류 중인 매칭, 제휴 파트너 후속 연락
 * 건마다 '다음 조치 하나, 담당, 날짜'가 보이도록 정리합니다.
 */
import { handle, json, requireAdmin, kstDay } from '../../../lib/server.js';
import { cdb, ACTIVE_STAGES } from '../../../lib/center.js';
import { addDays } from '../../../lib/workspace.js';

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await cdb(env);
  const today = kstDay(); const soon = addDays(today, 2); const exp = addDays(today, 14);
  const act = ACTIVE_STAGES.map(s => `'${s}'`).join(',');
  const q = [
    DB.prepare(`SELECT id, created_at, name, type, address, stage, next_action, next_due, receipt FROM inquiries WHERE COALESCE(stage,'new') = 'new' ORDER BY id DESC LIMIT 50`),
    DB.prepare(`SELECT id, created_at, name, type, address, stage, next_action, next_due, receipt FROM inquiries WHERE next_action IS NOT NULL AND next_due IS NOT NULL AND next_due <= ?1 AND COALESCE(stage,'new') NOT IN ('closed') ORDER BY next_due LIMIT 50`).bind(soon),
    DB.prepare(`SELECT p.id, p.code, p.title, p.stage, p.gate, p.gate_at, p.pm, p.next_action, p.next_due, p.status_note, p.hold_kind, p.hold_reason, p.hold_owner, p.hold_until, p.hold_resume, p.verdict, p.prio, p.updated_at,
        l.name landlord_name,
        (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.owner = 'l' AND t.status != 'done') ball_l,
        (SELECT MIN(t.due_date) FROM project_tasks t WHERE t.project_id = p.id AND t.owner = 'l' AND t.status != 'done') ball_l_due,
        (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.owner LIKE 'm:%' AND t.status != 'done') ball_p,
        (SELECT MIN(t.due_date) FROM project_tasks t WHERE t.project_id = p.id AND t.owner LIKE 'm:%' AND t.status != 'done') ball_p_due,
        (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.status != 'done' AND t.due_date IS NOT NULL AND t.due_date < ?1) overdue,
        (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.gate = p.gate) gate_total,
        (SELECT COUNT(*) FROM project_tasks t WHERE t.project_id = p.id AND t.gate = p.gate AND t.status = 'done') gate_done
      FROM projects p LEFT JOIN landlords l ON l.id = p.landlord_id WHERE p.stage IN (${act}, 'hold') ORDER BY COALESCE(p.next_due, '9999-12-31'), p.updated_at DESC`).bind(today),
    DB.prepare(`SELECT a.id, a.project_id, a.title, a.target, a.due_date, a.created_at, a.gate, a.form_id, p.code, p.title ptitle FROM project_approvals a JOIN projects p ON p.id = a.project_id
      WHERE a.status = 'pending' ORDER BY COALESCE(a.due_date, '9999-12-31'), a.id LIMIT 80`),
    DB.prepare(`SELECT f.id, f.project_id, f.form, f.title, f.version, f.status, f.assignee, f.updated_at, p.code, p.title ptitle FROM project_forms f JOIN projects p ON p.id = f.project_id
      WHERE f.status IN ('review','shared') AND f.assignee IS NOT NULL ORDER BY f.updated_at LIMIT 80`),
    DB.prepare(`SELECT id, code, org, mode, kstage, status, expires, next_action, next_due FROM partner_requests WHERE status IN ('active','hold') AND (
      (expires IS NOT NULL AND expires <= ?1) OR (next_due IS NOT NULL AND next_due <= ?2)) ORDER BY COALESCE(expires, next_due) LIMIT 50`).bind(exp, soon),
    DB.prepare(`SELECT m.id, m.project_id, m.status, m.next_action, m.next_due, m.updated_at, r.code rq_code, r.org, p.code, p.title ptitle FROM project_matches m
      JOIN partner_requests r ON r.id = m.request_id JOIN projects p ON p.id = m.project_id WHERE m.status = 'hold' ORDER BY m.updated_at LIMIT 50`),
    DB.prepare(`SELECT kstage k, COUNT(*) n FROM partner_requests WHERE status IN ('active','hold') GROUP BY kstage`),
    // 제휴 파트너 대장 — 후속 연락 기한이 된 곳
    DB.prepare(`SELECT id, ext_key, name, status, deal, owner, next_action, next_due, last_contact_at FROM retail_partners
      WHERE next_due IS NOT NULL AND next_due <= ?1 AND status IN ('prospect','contacted','talking','confirmed','hold') ORDER BY next_due, id LIMIT 60`).bind(soon),
  ];
  let r;
  try { r = await DB.batch(q); }
  catch (e) { // 이전 버전 DB(문의 접수번호 열이 아직 없을 때)
    q[0] = DB.prepare(`SELECT id, created_at, name, type, address, stage, next_action, next_due FROM inquiries WHERE COALESCE(stage,'new') = 'new' ORDER BY id DESC LIMIT 50`);
    q[1] = DB.prepare(`SELECT id, created_at, name, type, address, stage, next_action, next_due FROM inquiries WHERE next_action IS NOT NULL AND next_due IS NOT NULL AND next_due <= ?1 AND COALESCE(stage,'new') NOT IN ('closed') ORDER BY next_due LIMIT 50`).bind(soon);
    r = await DB.batch(q);
  }
  const P = r[2].results || [];
  const dayMs = 864e5;
  const daysIn = iso => iso ? Math.floor((Date.parse(today + 'T00:00:00Z') - Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z')) / dayMs) : null;
  P.forEach(p => { p.days_in_gate = daysIn(p.gate_at); });
  const out = {
    today,
    new_inquiries: r[0].results || [],
    inquiry_followups: r[1].results || [],
    due: P.filter(p => p.stage !== 'hold' && p.next_due && p.next_due <= soon),
    landlord_turn: P.filter(p => p.stage !== 'hold' && p.ball_l > 0),
    partner_turn: P.filter(p => p.stage !== 'hold' && p.ball_p > 0),
    holds: P.filter(p => p.stage === 'hold'),
    stuck: P.filter(p => p.stage !== 'hold' && p.days_in_gate != null && p.days_in_gate >= 21),
    no_next: P.filter(p => p.stage !== 'hold' && !p.next_action && !p.next_due),
    approvals: r[3].results || [],
    forms: r[4].results || [],
    requests: r[5].results || [],
    match_holds: r[6].results || [],
    kstages: r[7].results || [],
    retail: r[8].results || [],
    projects: P,
  };
  return json({ ok: true, ...out });
});
