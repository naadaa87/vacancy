/**
 * GET  /api/center/project?id=&as=  — 프로젝트 상세 (보는 사람 권한에 맞춰 거른 데이터)
 * POST /api/center/project {id, action}
 *   update  — 건물·의뢰 정보 수정 (관리자)
 *   stage   — 진행 단계 변경 {stage, notify}
 *   access  — 임대인 열람 허용 {landlord_access}
 *   landlord — 임대인 연결 변경 {landlord_id}
 *   invite_landlord — 임대인에게 임대인센터 안내 메일
 *   delete  — 프로젝트 삭제 {confirm: code}
 */
import { handle, readJson, json, HttpError, clip, nowIso, deleteFileChunks } from '../../../lib/server.js';
import { projectCtx, projectPayload, markSeen, requireProjectAdmin, PSTAGE_IDS, ACTIVE_STAGES, pstageLabel, PSTAGES, cleanKinds, pick, toDate, toInt,
  logp, touch, notify, KINDS } from '../../../lib/center.js';
import { workspacePayload, emit } from '../../../lib/workspace.js';
import { flowPayload } from '../../../lib/flow.js';
import { GATES, GATE_IDS, gateOf, gateStage, STAGE_GATE, ROUTES, HOLD_REASONS, AXES, AXIS_GRADES, EVIDENCE, HARD_GATES, HARD_STATES, SOLUTIONS, VERDICTS,
  PRIORITY_CRITERIA, priorityGrade, PURPOSES, stepOf } from '../../../lib/process.js';
import { gateRows, insertTasks } from '../../../lib/center.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const u = new URL(request.url);
  const ctx = await projectCtx(env, request, u.searchParams.get('id'), { as: u.searchParams.get('as') });
  const data = await projectPayload(ctx);
  const plus = await workspacePayload(ctx);
  if (plus.stats_plus) { Object.assign(data.stats, plus.stats_plus); delete plus.stats_plus; }
  const flow = await flowPayload(ctx, { tasks: data.tasks, approvals: plus.approvals });
  await markSeen(ctx);
  return json({ ok: true, ...data, ...plus, flow });
});

const TEXT_FIELDS = { title: 120, address: 200, building_name: 100, building_use: 100, scale: 100, land_area: 50, gross_area: 50, built_year: 20,
  vacancy: 2000, request: 4000, goal: 2000, finance: 4000, internal_memo: 4000, next_action: 300, outcome: 4000 };

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const ctx = await projectCtx(env, request, b.id);
  requireProjectAdmin(ctx);
  const { DB, project, user } = ctx;
  const now = nowIso();

  if (b.action === 'update') {
    const sets = []; const args = [];
    for (const [k, n] of Object.entries(TEXT_FIELDS)) if (b[k] !== undefined) { sets.push(`${k} = ?`); args.push(clip(b[k], n) || null); }
    if (b.title !== undefined && !clip(b.title, 120)) throw new HttpError('validation', 422, { message: '프로젝트 이름을 입력해 주세요.' });
    if (b.kinds !== undefined) { sets.push('kinds = ?'); args.push(cleanKinds(b.kinds)); }
    if (b.priority !== undefined) { sets.push('priority = ?'); args.push(pick(b.priority, ['high', 'normal', 'low'], 'normal')); }
    for (const k of ['start_date', 'due_date']) if (b[k] !== undefined) { sets.push(`${k} = ?`); args.push(toDate(b[k])); }
    if (!sets.length) return json({ ok: true });
    sets.push('updated_at = ?'); args.push(now);
    await DB.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).bind(...args, project.id).run();
    const changed = Object.keys(b).filter(k => TEXT_FIELDS[k] || ['kinds', 'priority', 'start_date', 'due_date'].includes(k));
    if (changed.some(k => k !== 'internal_memo' && k !== 'next_action')) await logp(DB, project.id, user.name, 'update', '프로젝트 정보 수정');
    return json({ ok: true });
  }

  if (b.action === 'stage') {
    const stage = pick(b.stage, PSTAGE_IDS, null);
    if (!stage) throw new HttpError('validation', 422);
    if (stage === project.stage) return json({ ok: true });
    const closed = ACTIVE_STAGES.includes(stage) ? null : (project.closed_at || now);
    // 진행 단계(G)와 맞춥니다: 보류·중단은 G를 그대로 두고(재개할 자리), 다른 단계로 옮기면 그 단계의 첫 G로
    let gate = project.gate || STAGE_GATE[project.stage] || 'G0';
    if (stage !== 'hold' && stage !== 'dropped' && gateStage(gate) !== stage) gate = STAGE_GATE[stage] || gate;
    await DB.prepare(`UPDATE projects SET stage = ?1, closed_at = ?2, updated_at = ?3, gate = ?5, gate_at = CASE WHEN gate = ?5 THEN gate_at ELSE ?3 END WHERE id = ?4`).bind(stage, closed, now, project.id, gate).run();
    await logp(DB, project.id, user.name, 'stage', `${pstageLabel(project.stage)} → ${pstageLabel(stage)}`);
    // 단계가 바뀌면 화면 알림은 항상, 메일은 관리자가 고른 경우에만 (임대인에게는 쉬운 단계 이름으로)
    const S = PSTAGES.find(s => s.id === stage) || {};
    const targets = ['landlord', ...ctx.members.filter(m => m.status === 'active')];
    const mailed = await emit({ ...ctx, project: { ...project, stage } }, request, targets, { kind: 'stage', tab: 'overview',
      text: r => `진행 단계가 '${r.role === 'landlord' ? S.ext : S.label}'(으)로 바뀌었습니다.`, mail: !!b.notify, subject: '진행 단계 안내' });
    return json({ ok: true, mailed });
  }

  /* ---------- 진행 관리 (G0~G8) ---------- */
  if (b.action === 'gate') {
    const g = gateOf(b.gate);
    if (!g) throw new HttpError('validation', 422, { message: '진행 단계를 선택해 주세요.' });
    const prev = gateOf(project.gate) || gateOf(STAGE_GATE[project.stage]) || GATES[0];
    const stage = g.stage;
    const closed = stage === 'done' ? (project.closed_at || now) : null;
    await DB.prepare(`UPDATE projects SET gate = ?1, gate_at = ?2, stage = ?3, closed_at = ?4, updated_at = ?2,
      hold_kind = NULL, hold_reason = NULL, hold_owner = NULL, hold_until = NULL, hold_resume = NULL, status_note = ?6, next_due = ?7 WHERE id = ?5`)
      .bind(g.id, now, stage, closed, project.id, b.status_note !== undefined ? (clip(b.status_note, 300) || null) : project.status_note, b.next_due !== undefined ? toDate(b.next_due) : project.next_due).run();
    const note = clip(b.note, 500);
    await logp(DB, project.id, user.name, 'gate', `${prev.id} ${prev.name} → ${g.id} ${g.name}${note ? ' — ' + note : ''}`);
    if (prev.stage !== stage) await logp(DB, project.id, user.name, 'stage', `${pstageLabel(project.stage === 'hold' ? prev.stage : project.stage)} → ${pstageLabel(stage)}`);
    let seeded = 0;
    if (b.seed) seeded = await seedGate(DB, project, g.id, !!ctx.landlord, 'core');
    const targets = ['landlord', ...ctx.members.filter(m => m.status === 'active')];
    const custChanged = prev.stage !== stage || project.stage === 'hold';
    const mailed = (custChanged || b.notify) ? await emit({ ...ctx, project: { ...project, stage, gate: g.id } }, request, targets, { kind: 'stage', tab: 'overview',
      text: r => r.role === 'landlord' ? `진행 단계가 '${stepOf(g.id).label} · ${g.sub}'(으)로 바뀌었습니다. ${g.l_todo}` : `진행 단계가 '${stepOf(g.id).label} · ${g.name}'(으)로 바뀌었습니다.`,
      mail: !!b.notify, subject: '진행 단계 안내', lead: r => r.role === 'landlord' ? `${g.l_now} ${g.l_todo}` : `${g.aim}` }) : 0;
    return json({ ok: true, seeded, mailed });
  }

  if (b.action === 'seed') {
    const g = gateOf(b.gate || project.gate);
    if (!g) throw new HttpError('validation', 422);
    // scope: core(핵심만) · extra(세부만) · all / titles: 세부 체크리스트에서 고른 항목만
    const scope = ['core', 'extra', 'all'].includes(b.scope) ? b.scope : 'all';
    const titles = Array.isArray(b.titles) ? new Set(b.titles.map(String)) : null;
    const n = await seedGate(DB, project, g.id, !!ctx.landlord, scope, titles);
    if (n) await logp(DB, project.id, user.name, 'task', `${g.name} ${scope === 'core' ? '핵심' : '세부'} 할 일 ${n}건 추가`);
    return json({ ok: true, added: n });
  }

  if (b.action === 'status') {
    const sets = [], args = [];
    if (b.status_note !== undefined) { sets.push('status_note = ?'); args.push(clip(b.status_note, 300) || null); }
    if (b.next_due !== undefined) { sets.push('next_due = ?'); args.push(toDate(b.next_due)); }
    if (b.next_action !== undefined) { sets.push('next_action = ?'); args.push(clip(b.next_action, 300) || null); }
    if (b.pm !== undefined) { sets.push('pm = ?'); args.push(clip(b.pm, 60) || null); }
    if (b.route !== undefined) { sets.push('route = ?'); args.push(ROUTES[b.route] ? b.route : null); }
    if (b.purpose !== undefined) { sets.push('purpose = ?'); args.push(PURPOSES[b.purpose] ? b.purpose : null); }
    if (b.broker_note !== undefined) { sets.push('broker_note = ?'); args.push(clip(b.broker_note, 1000) || null); }
    if (!sets.length) return json({ ok: true });
    sets.push('updated_at = ?'); args.push(now);
    await DB.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ?`).bind(...args, project.id).run();
    if (b.route !== undefined && (b.route || null) !== (project.route || null)) await logp(DB, project.id, user.name, 'route', `진행 경로: ${ROUTES[b.route] ? ROUTES[b.route].label : '미정'}`);
    if (b.status_note !== undefined && clip(b.status_note, 300) && b.notify) {
      await emit(ctx, request, ['landlord'], { kind: 'info', tab: 'overview', text: clip(b.status_note, 300), mail: true, subject: '진행 안내', lead: clip(b.status_note, 300) + (toDate(b.next_due) ? ` 다음 안내 예정일은 ${toDate(b.next_due)}입니다.` : '') });
    }
    return json({ ok: true });
  }

  if (b.action === 'hold') {
    const reason = clip(b.hold_reason, 300);
    if (!reason) throw new HttpError('validation', 422, { message: '무엇 때문에 멈추는지 한 줄로 적어 주세요. 임대인 화면에도 보입니다.' });
    const until = toDate(b.hold_until);
    await DB.prepare(`UPDATE projects SET stage = 'hold', hold_kind = ?1, hold_reason = ?2, hold_owner = ?3, hold_until = ?4, hold_resume = ?5, gate = COALESCE(gate, ?7), updated_at = ?6, next_due = COALESCE(?4, next_due) WHERE id = ?8`)
      .bind(HOLD_REASONS[b.hold_kind] ? b.hold_kind : 'etc', reason, clip(b.hold_owner, 100) || null, until, clip(b.hold_resume, 300) || null, now, STAGE_GATE[project.stage] || 'G2', project.id).run();
    await logp(DB, project.id, user.name, 'hold', `보류: ${reason}${b.hold_owner ? ' · 담당 ' + clip(b.hold_owner, 100) : ''}${until ? ' · 다음 확인 ' + until : ''}${b.hold_resume ? ' · 재개 조건 ' + clip(b.hold_resume, 300) : ''}`);
    if (project.stage !== 'hold') await logp(DB, project.id, user.name, 'stage', `${pstageLabel(project.stage)} → ${pstageLabel('hold')}`);
    const mailed = await emit({ ...ctx, project: { ...project, stage: 'hold' } }, request, ['landlord', ...ctx.members.filter(m => m.status === 'active')], { kind: 'stage', tab: 'overview',
      text: `진행을 잠시 멈췄습니다: ${reason}${until ? ` (다음 안내 ${until})` : ''}`, mail: !!b.notify, subject: '진행 보류 안내',
      lead: `${reason}${b.hold_resume ? ` 다시 진행하려면 ${clip(b.hold_resume, 300)}` : ''}${until ? ` 담당자가 ${until}에 다시 안내드립니다.` : ''}` });
    return json({ ok: true, mailed });
  }

  if (b.action === 'resume') {
    if (project.stage !== 'hold' && project.stage !== 'dropped') return json({ ok: true });
    const gate = project.gate || STAGE_GATE.diagnosis;
    const stage = gateStage(gate);
    await DB.prepare(`UPDATE projects SET stage = ?1, closed_at = NULL, hold_kind = NULL, hold_reason = NULL, hold_owner = NULL, hold_until = NULL, hold_resume = NULL, updated_at = ?2 WHERE id = ?3`).bind(stage, now, project.id).run();
    await logp(DB, project.id, user.name, 'stage', `${pstageLabel(project.stage)} → ${pstageLabel(stage)}`);
    await logp(DB, project.id, user.name, 'hold', `재개${clip(b.note, 300) ? ': ' + clip(b.note, 300) : ''}`);
    await emit({ ...ctx, project: { ...project, stage } }, request, ['landlord', ...ctx.members.filter(m => m.status === 'active')], { kind: 'stage', tab: 'overview', text: '멈췄던 진행을 다시 시작합니다.', mail: !!b.notify, subject: '진행 재개 안내' });
    return json({ ok: true });
  }

  if (b.action === 'diagnosis') {
    const D = b.diagnosis || {};
    const axes = {}; for (const k of Object.keys(AXES)) { const a = (D.axes || {})[k] || {}; axes[k] = { g: AXIS_GRADES[a.g] ? a.g : 'unk', e: EVIDENCE[a.e] ? a.e : 'unk', n: clip(a.n, 300) || '' }; }
    const hard = {}; for (const k of Object.keys(HARD_GATES)) { const h = (D.hard || {})[k] || {}; hard[k] = { s: HARD_STATES[h.s] ? h.s : '', n: clip(h.n, 300) || '' }; }
    const solutions = (Array.isArray(D.solutions) ? D.solutions : []).filter(x => SOLUTIONS[x]);
    const prio = {}; let ptotal = 0; for (const k of Object.keys(PRIORITY_CRITERIA)) { const v = Math.max(0, Math.min(3, parseInt((D.prio || {})[k], 10) || 0)); prio[k] = v; ptotal += v; }
    const allScored = Object.values(prio).every(v => v > 0);
    const out = { axes, hard, solutions, prio, funnel: clip(D.funnel, 600) || '', causes: clip(D.causes, 1000) || '', summary: clip(D.summary, 1500) || '', updated_at: now, by: user.name };
    const verdict = VERDICTS[D.verdict] ? D.verdict : null;
    await DB.prepare(`UPDATE projects SET diagnosis = ?1, verdict = ?2, prio = ?3, purpose = COALESCE(?4, purpose), updated_at = ?5 WHERE id = ?6`)
      .bind(JSON.stringify(out), verdict, allScored ? priorityGrade(ptotal) : null, PURPOSES[D.purpose] ? D.purpose : null, now, project.id).run();
    await logp(DB, project.id, user.name, 'diagnosis', `진단 기록 저장${verdict ? ' · 판정 ' + VERDICTS[verdict] : ''}${allScored ? ' · 우선순위 ' + priorityGrade(ptotal) + ' (' + ptotal + '점)' : ''}`);
    return json({ ok: true, prio: allScored ? priorityGrade(ptotal) : null, total: ptotal });
  }

  if (b.action === 'access') {
    const v = b.landlord_access ? 1 : 0;
    await DB.prepare(`UPDATE projects SET landlord_access = ?1, updated_at = ?2 WHERE id = ?3`).bind(v, now, project.id).run();
    await logp(DB, project.id, user.name, 'access', v ? '임대인 열람 허용' : '임대인 열람 중지');
    return json({ ok: true });
  }

  if (b.action === 'landlord') {
    const lid = toInt(b.landlord_id);
    if (lid) { const l = await DB.prepare(`SELECT id, name FROM landlords WHERE id = ?1`).bind(lid).first(); if (!l) throw new HttpError('not_found', 404); }
    await DB.prepare(`UPDATE projects SET landlord_id = ?1, updated_at = ?2 WHERE id = ?3`).bind(lid || null, now, project.id).run();
    await logp(DB, project.id, user.name, 'landlord', lid ? '임대인 연결 변경' : '임대인 연결 해제');
    return json({ ok: true });
  }

  if (b.action === 'invite_landlord') {
    if (!ctx.landlord || !ctx.landlord.email) throw new HttpError('validation', 422, { message: '임대인 이메일이 등록되어 있지 않습니다.' });
    if (!project.landlord_access) throw new HttpError('validation', 422, { message: '먼저 임대인 열람을 허용해 주세요.' });
    const mailed = await notify(ctx, request, ['landlord'], { subject: '임대인센터 안내', button: '진행 상황 보기',
      lead: '의뢰하신 건의 진행 상황, 공백의 보고, 요청 자료를 임대인센터에서 한곳에서 확인하실 수 있습니다.' });
    if (!mailed) throw new HttpError('mail_failed', 502, { message: '메일을 보내지 못했습니다. 이메일 발송 설정을 확인해 주세요.' });
    await DB.prepare(`UPDATE landlords SET invited_at = ?1 WHERE id = ?2`).bind(now, ctx.landlord.id).run();
    await logp(DB, project.id, user.name, 'invite', '임대인에게 임대인센터 안내 메일 발송');
    return json({ ok: true });
  }

  if (b.action === 'delete') {
    if (String(b.confirm || '') !== String(project.code || project.id)) throw new HttpError('validation', 422, { message: '확인용 프로젝트 코드가 맞지 않습니다.' });
    const { results: files = [] } = await DB.prepare(`SELECT id FROM project_files WHERE project_id = ?1`).bind(project.id).all();
    for (const f of files) await deleteFileChunks(env, f.id, 'pfile');
    await DB.batch([DB.prepare(`DELETE FROM event_rsvp WHERE event_id IN (SELECT id FROM project_events WHERE project_id = ?1)`).bind(project.id)]
      .concat(['project_files', 'project_posts', 'project_tasks', 'project_units', 'project_money', 'project_log', 'project_members', 'project_seen',
        'project_events', 'project_approvals', 'post_acks', 'project_reviews', 'notifs', 'project_forms', 'project_matches'].map(t => DB.prepare(`DELETE FROM ${t} WHERE project_id = ?1`).bind(project.id)))
      .concat([DB.prepare(`DELETE FROM projects WHERE id = ?1`).bind(project.id)]));
    return json({ ok: true });
  }

  throw new HttpError('bad_action', 400);
});

// 단계 기본 업무를 추진사항에 넣습니다 (같은 단계에 같은 이름이 있으면 건너뜀)
async function seedGate(DB, project, gate, hasLandlord, scope = 'all', titles = null) {
  const { results: ex = [] } = await DB.prepare(`SELECT title FROM project_tasks WHERE project_id = ?1 AND gate = ?2`).bind(project.id, gate).all();
  const have = new Set(ex.map(r => r.title));
  const rows = gateRows(gate, hasLandlord, scope).filter(r => !have.has(r.title) && (!titles || titles.has(r.title) || titles.has(r.title.replace(/ · (파트너|임대인)$/, ''))));
  const mx = await DB.prepare(`SELECT COALESCE(MAX(sort), 0) s FROM project_tasks WHERE project_id = ?1`).bind(project.id).first();
  await insertTasks(DB, project.id, rows, (mx ? mx.s : 0) + 1);
  return rows.length;
}
