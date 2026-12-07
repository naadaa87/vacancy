/**
 * 프로젝트 문서 — 파트너 워크북의 양식 8종을 프로젝트 안에서 작성·공유·확인합니다.
 * POST /api/center/forms
 *  {project_id, action:'create', form('F1'~'F8'), title, gate, assignee, audience, direct_to}       (관리자)
 *  {project_id, action:'save', id, data}            관리자는 모든 칸, 담당자(assignee)는 담당 칸만
 *  {project_id, action:'share', id, audience, direct_to, assignee, notify}                           (관리자)
 *  {project_id, action:'request', id, target, due_date, detail, notify}  확인 요청(승인 기록) 보내기    (관리자)
 *  {project_id, action:'revise', id}   확정·공유된 문서를 새 버전으로 (이전 버전은 그대로 남김)         (관리자)
 *  {project_id, action:'void'|'delete', id}                                                          (관리자)
 *  {project_id, action:'comment', id, body}   문서에 의견 남기기 (소통 탭에도 함께 보입니다)
 * 문서의 확인·승인은 진행 의사 기록입니다. 계약의 체결은 각 계약서에서 따로 합니다.
 */
import { handle, readJson, json, HttpError, clip, nowIso } from '../../../lib/server.js';
import { projectCtx, requireWrite, pick, toInt, toDate, logp, touch, ownerLabel, AUDIENCES } from '../../../lib/center.js';
import { emit, ownerTarget, audienceTargets } from '../../../lib/workspace.js';
import { FORMS, GATE_IDS, formKeys } from '../../../lib/process.js';
import { canSeeForm, editableBy } from '../../../lib/flow.js';

const parse = s => { try { return s ? JSON.parse(s) : {}; } catch (_) { return {}; } };
const formName = f => `양식 ${FORMS[f.form] ? FORMS[f.form].no : ''} ${f.title}${(f.version || 1) > 1 ? ' v' + f.version : ''}`;

function checkWho(ctx, who) {
  if (!who) return null;
  if (who === 'l') { if (!ctx.landlord) throw new HttpError('validation', 422, { message: '연결된 임대인이 없습니다.' }); return 'l'; }
  if (ctx.members.some(m => 'm:' + m.id === who && m.status === 'active')) return who;
  throw new HttpError('validation', 422, { message: '담당자를 다시 선택해 주세요.' });
}

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const ctx = await projectCtx(env, request, b.project_id);
  requireWrite(ctx);
  const { DB, project, role, user } = ctx;
  const now = nowIso();
  const actor = role === 'admin' ? user.name : ownerLabel({ ...ctx, role: 'admin' }, role === 'landlord' ? 'l' : 'm:' + ctx.member.id);

  if (b.action === 'create') {
    if (role !== 'admin') throw new HttpError('forbidden', 403);
    const F = FORMS[b.form];
    if (!F) throw new HttpError('validation', 422, { message: '양식을 선택해 주세요.' });
    const title = clip(b.title, 120) || F.name;
    const assignee = checkWho(ctx, b.assignee || null);
    const r = await DB.prepare(`INSERT INTO project_forms (project_id, version, form, title, gate, data, status, audience, direct_to, assignee, match_id, note, created_by, created_at, updated_at)
      VALUES (?1,1,?2,?3,?4,?5,'draft',?6,?7,?8,?9,?10,?11,?12,?12)`)
      .bind(project.id, b.form, title, GATE_IDS.includes(b.gate) ? b.gate : (project.gate || F.gate), JSON.stringify(cleanData(b.form, b.data || {}, 'all')),
        pick(b.audience, AUDIENCES, 'internal'), b.audience === 'direct' ? checkWho(ctx, b.direct_to) : null, assignee, toInt(b.match_id), clip(b.note, 1000) || null, user.name, now).run();
    const id = r.meta.last_row_id;
    await DB.prepare(`UPDATE project_forms SET group_id = ?1 WHERE id = ?1`).bind(id).run();
    await logp(DB, project.id, user.name, 'form', `문서 작성 시작: 양식 ${F.no} ${title}`);
    return json({ ok: true, id }, 201);
  }

  const f = await DB.prepare(`SELECT * FROM project_forms WHERE id = ?1 AND project_id = ?2`).bind(toInt(b.id), project.id).first();
  if (!f || !canSeeForm(ctx, f)) throw new HttpError('not_found', 404);

  if (b.action === 'save') {
    const scope = editableBy(ctx, f);
    if (!scope) throw new HttpError('forbidden', 403, { message: f.status === 'agreed' ? '확정된 문서입니다. 바꾸려면 새 버전을 만들어 주세요.' : '이 문서를 고칠 수 있는 권한이 없습니다.' });
    const cur = parse(f.data);
    const next = { ...cur, ...cleanData(f.form, b.data || {}, scope) };
    const sets = ['data = ?1', 'updated_at = ?2']; const args = [JSON.stringify(next), now];
    if (role === 'admin' && b.title !== undefined && clip(b.title, 120)) { sets.push(`title = ?${args.length + 1}`); args.push(clip(b.title, 120)); }
    if (role === 'admin' && b.note !== undefined) { sets.push(`note = ?${args.length + 1}`); args.push(clip(b.note, 1000) || null); }
    args.push(f.id);
    await DB.prepare(`UPDATE project_forms SET ${sets.join(', ')} WHERE id = ?${args.length}`).bind(...args).run();
    await touch(DB, project.id);
    if (role !== 'admin') {
      await logp(DB, project.id, actor, 'form', `문서 작성: ${formName(f)}`);
      await emit(ctx, request, ['admin'], { kind: 'info', tab: 'docs', text: `${actor}님이 문서를 작성했습니다: ${formName(f)}`, mail: true, subject: '문서 작성 알림',
        lead: `${actor}님이 '${formName(f)}' 문서의 담당 칸을 채웠습니다. 내용을 확인해 주세요.`, authorType: role, memberId: ctx.member ? ctx.member.id : null });
    }
    return json({ ok: true });
  }

  if (b.action === 'comment') {
    const body = clip(b.body, 3000);
    if (!body) throw new HttpError('validation', 422, { message: '의견을 입력해 주세요.' });
    // 의견은 소통 글로 남깁니다: 임대인·파트너 의견은 공백과 1:1, 공백 의견은 문서 공개 범위를 따릅니다
    let audience = 'direct', direct = role === 'landlord' ? 'l' : role === 'partner' ? 'm:' + ctx.member.id : null;
    if (role === 'admin') { audience = f.audience === 'internal' ? 'internal' : f.audience; direct = f.audience === 'direct' ? f.direct_to : null; if (f.assignee && audience === 'internal') { audience = 'direct'; direct = f.assignee; } }
    const r = await DB.prepare(`INSERT INTO project_posts (project_id, author_type, author_user_id, member_id, kind, audience, direct_to, status, body, created_at, updated_at, form_id)
      VALUES (?1,?2,?3,?4,'opinion',?5,?6,'published',?7,?8,?8,?9)`)
      .bind(project.id, role === 'admin' ? 'admin' : role, user.id, ctx.member ? ctx.member.id : null, audience, direct, `[${formName(f)}] ${body}`, now, f.id).run();
    await touch(DB, project.id);
    const targets = role === 'admin' ? audienceTargets(ctx, audience, direct) : ['admin'];
    await emit(ctx, request, targets, { kind: 'post', tab: 'docs', text: `문서 의견: ${formName(f)}`, body, mail: role !== 'admin', subject: '문서 의견', lead: `'${formName(f)}' 문서에 의견이 남겨졌습니다.`,
      authorType: role === 'admin' ? 'admin' : role, memberId: ctx.member ? ctx.member.id : null });
    return json({ ok: true, id: r.meta.last_row_id });
  }

  if (role !== 'admin') throw new HttpError('forbidden', 403);

  if (b.action === 'share') {
    if (['superseded', 'void'].includes(f.status)) throw new HttpError('validation', 422, { message: '이전 버전이나 폐기한 문서는 공유할 수 없습니다.' });
    const audience = pick(b.audience, AUDIENCES, f.audience || 'team');
    const direct = audience === 'direct' ? checkWho(ctx, b.direct_to || f.direct_to) : null;
    const assignee = b.assignee !== undefined ? checkWho(ctx, b.assignee || null) : f.assignee;
    const status = f.status === 'draft' ? 'shared' : f.status;
    await DB.prepare(`UPDATE project_forms SET audience = ?1, direct_to = ?2, assignee = ?3, status = ?4, shared_at = COALESCE(shared_at, ?5), updated_at = ?5 WHERE id = ?6`)
      .bind(audience, direct, assignee, status, now, f.id).run();
    await logp(DB, project.id, user.name, 'form', `문서 공유: ${formName(f)} (${{ internal: '공백 내부', team: '참여자', all: '임대인 포함', direct: '1:1 ' + ownerLabel(ctx, direct) }[audience]})${assignee ? ' · 작성 담당 ' + ownerLabel(ctx, assignee) : ''}`);
    const targets = audienceTargets(ctx, audience, direct);
    if (assignee) { const t = ownerTarget(ctx, assignee); if (t && !targets.includes(t)) targets.push(t); }
    const mailed = await emit(ctx, request, targets, { kind: 'info', tab: 'docs', text: r => (assignee && ((assignee === 'l' && r.role === 'landlord') || (r.member && 'm:' + r.member.id === assignee)) ? `작성을 부탁드립니다: ${formName(f)}` : `공유된 문서: ${formName(f)}`),
      mail: !!b.notify, subject: '문서 공유', lead: `'${formName(f)}' 문서가 공유되었습니다. 임대인센터의 문서 탭에서 확인해 주세요.`, button: '문서 보기' });
    return json({ ok: true, mailed });
  }

  if (b.action === 'request') {
    if (!['shared', 'draft', 'review'].includes(f.status)) throw new HttpError('validation', 422, { message: '확정·이전 버전 문서는 다시 확인 요청할 수 없습니다. 새 버전을 만들어 주세요.' });
    const target = checkWho(ctx, b.target);
    if (!target) throw new HttpError('validation', 422, { message: '확인받을 사람을 선택해 주세요.' });
    const due = toDate(b.due_date);
    // 확인 요청 대상이 문서를 볼 수 있어야 합니다
    let audience = f.audience, direct = f.direct_to;
    if (audience === 'internal') { audience = 'direct'; direct = target; }
    if (target === 'l' && audience === 'team') { audience = 'all'; }
    const title = `${formName(f)} 확인`;
    const r = await DB.prepare(`INSERT INTO project_approvals (project_id, kind, title, detail, target, due_date, status, created_by, created_at, updated_at, gate, form_id, version, scope)
      VALUES (?1,'approve',?2,?3,?4,?5,'pending',?6,?7,?7,?8,?9,?10,?11)`)
      .bind(project.id, title, clip(b.detail, 2000) || FORMS[f.form].next, target, due, user.name, now, f.gate, f.id, f.version || 1, clip(b.scope, 1000) || null).run();
    await DB.prepare(`UPDATE project_forms SET status = 'review', audience = ?1, direct_to = ?2, shared_at = COALESCE(shared_at, ?3), updated_at = ?3 WHERE id = ?4`).bind(audience, direct, now, f.id).run();
    await logp(DB, project.id, user.name, 'approval', `문서 확인 요청: ${formName(f)} → ${ownerLabel(ctx, target)}${due ? ' (기한 ' + due + ')' : ''}`);
    const mailed = await emit(ctx, request, [ownerTarget(ctx, target)], { kind: 'approval', tab: 'docs', text: `문서 확인을 요청드립니다: ${formName(f)}`, mail: b.notify !== false, subject: '문서 확인 요청',
      lead: `'${formName(f)}' 문서를 확인하시고 승인하거나 수정 의견을 남겨 주세요.${due ? ' 기한: ' + due + '.' : ''}`, button: '문서 확인하기' });
    return json({ ok: true, approval_id: r.meta.last_row_id, mailed });
  }

  if (b.action === 'revise') {
    if (f.status === 'draft') throw new HttpError('validation', 422, { message: '작성 중인 문서는 그대로 고치면 됩니다.' });
    const gid = f.group_id || f.id;
    const top = await DB.prepare(`SELECT MAX(version) v FROM project_forms WHERE group_id = ?1`).bind(gid).first();
    const ver = ((top && top.v) || f.version || 1) + 1;
    const r = await DB.prepare(`INSERT INTO project_forms (project_id, group_id, version, form, title, gate, data, status, audience, direct_to, assignee, match_id, note, created_by, created_at, updated_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,'draft',?8,?9,?10,?11,?12,?13,?14,?14)`)
      .bind(project.id, gid, ver, f.form, f.title, f.gate, f.data, f.audience, f.direct_to, f.assignee, f.match_id, f.note, user.name, now).run();
    await DB.prepare(`UPDATE project_forms SET status = 'superseded', updated_at = ?1 WHERE group_id = ?2 AND id != ?3 AND status != 'void'`).bind(now, gid, r.meta.last_row_id).run();
    await DB.prepare(`UPDATE project_approvals SET status = 'cancel', updated_at = ?1 WHERE form_id IN (SELECT id FROM project_forms WHERE group_id = ?2) AND status = 'pending'`).bind(now, gid).run();
    await logp(DB, project.id, user.name, 'form', `새 버전 작성: ${f.title} v${ver} (이전 버전 보관)`);
    return json({ ok: true, id: r.meta.last_row_id, version: ver });
  }

  if (b.action === 'void') {
    await DB.prepare(`UPDATE project_forms SET status = 'void', updated_at = ?1 WHERE id = ?2`).bind(now, f.id).run();
    await DB.prepare(`UPDATE project_approvals SET status = 'cancel', updated_at = ?1 WHERE form_id = ?2 AND status = 'pending'`).bind(now, f.id).run();
    await logp(DB, project.id, user.name, 'form', `문서 폐기: ${formName(f)}`);
    return json({ ok: true });
  }
  if (b.action === 'delete') {
    if (f.status !== 'draft') throw new HttpError('validation', 422, { message: '공유한 적이 있는 문서는 지우지 않고 폐기로 남깁니다.' });
    await DB.prepare(`DELETE FROM project_forms WHERE id = ?1`).bind(f.id).run();
    await logp(DB, project.id, user.name, 'form', `작성 중 문서 삭제: ${formName(f)}`);
    return json({ ok: true });
  }
  throw new HttpError('bad_action', 400);
});

// 양식에 있는 칸만, 한 칸 2000자까지 받습니다. scope 'x'면 담당자 칸(by:'x')만
function cleanData(form, data, scope) {
  const keys = new Set(formKeys(form, scope === 'x' ? 'x' : null));
  const out = {};
  for (const [k, v] of Object.entries(data || {})) if (keys.has(k)) out[k] = clip(v, 2000) || '';
  return out;
}
