/**
 * 프로젝트 진행 관리 데이터 — 단계(G) 진행률, 지금 누구 차례인지, 문서(양식), 후보 매칭, 참고 자료
 * 보는 사람(관리자·파트너·임대인) 권한에 맞춰 거른 값만 내려줍니다.
 */
import { makeMasker, memberLabel, ownerLabel, todayKst } from './center.js';
import { defsFor, FORMS, matchScore, GATES } from './process.js';

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch (_) { return d; } };

/* ---------------- 문서(양식) 보이는 범위 ---------------- */
export function canSeeForm(ctx, f) {
  if (ctx.role === 'admin') return true;
  if (f.status === 'draft' || f.status === 'void') return false;
  const me = ctx.role === 'landlord' ? 'l' : 'm:' + ctx.member.id;
  if (f.assignee === me) return true;
  if (ctx.role === 'partner') return f.audience === 'team' || f.audience === 'all' || (f.audience === 'direct' && f.direct_to === me);
  return f.audience === 'all' || (f.audience === 'direct' && f.direct_to === 'l');
}
// 이 사람이 고칠 수 있는 칸 묶음: 관리자 전체 / 담당자(assignee)는 by:'x' 칸만, 확정·이전 버전은 아무도 못 고침
export function editableBy(ctx, f) {
  if (ctx.preview) return null;
  if (['agreed', 'superseded', 'void'].includes(f.status)) return null;
  if (ctx.role === 'admin') return 'all';
  const me = ctx.role === 'landlord' ? 'l' : 'm:' + ctx.member.id;
  return f.assignee === me && f.status !== 'review' ? 'x' : null;
}
export function formOut(ctx, mask, f) {
  const data = parse(f.data, {});
  const md = {};
  for (const [k, v] of Object.entries(data)) md[k] = typeof v === 'string' ? mask(v) : v;
  const o = { id: f.id, group_id: f.group_id || f.id, version: f.version || 1, form: f.form, title: mask(f.title), gate: f.gate, data: md, status: f.status,
    assignee: f.assignee || null, assignee_label: f.assignee ? ownerLabel(ctx, f.assignee) : null, match_id: f.match_id || undefined,
    created_at: f.created_at, updated_at: f.updated_at, shared_at: f.shared_at, agreed_at: f.agreed_at, edit: editableBy(ctx, f) };
  if (ctx.role !== 'landlord') { o.audience = f.audience; o.direct_to = f.direct_to || null; }
  if (ctx.role === 'admin') { o.note = f.note; o.created_by = f.created_by; }
  if (ctx.role === 'landlord' && o.assignee && o.assignee !== 'l') o.assignee = 'p';
  return o;
}

/* ---------------- 지금 누구 차례인가 ---------------- */
// 임대인에게 요청한 자료·확인, 파트너 몫, 공백 몫을 세서 화면 상단에 '지금 할 일'로 보여줍니다.
export function ballOf(ctx, tasks, approvals, forms) {
  const td = todayKst();
  const open = tasks.filter(t => t.status !== 'done');
  const lDocs = open.filter(t => t.owner === 'l' && t.kind === 'doc');
  const lTasks = open.filter(t => t.owner === 'l' && t.kind !== 'doc');
  const lAp = approvals.filter(a => a.status === 'pending' && (a.target === 'l' || (ctx.role === 'landlord' && a.mine)));
  const lForms = forms.filter(f => f.assignee === 'l' && f.status === 'shared');
  const pOpen = open.filter(t => /^m:|^p$/.test(t.owner || ''));
  const gbOpen = open.filter(t => t.owner === 'gb');
  const late = open.filter(t => t.due_date && t.due_date < td);
  const out = {
    landlord: { docs: lDocs.length, tasks: lTasks.length, approvals: lAp.length, forms: lForms.length },
    partner: pOpen.length, gongbaek: gbOpen.length, late: late.length,
  };
  const lTotal = lDocs.length + lTasks.length + lAp.length + lForms.length;
  out.turn = lTotal ? 'landlord' : pOpen.length ? 'partner' : 'gongbaek';
  // 고객용 표시: 「자료 보완」 「답변 대기」는 진행 단계와 따로 보여줍니다
  out.flags = [];
  if (lDocs.length) out.flags.push('자료 보완');
  if (lAp.length || lForms.length) out.flags.push('답변 대기');
  return out;
}

/* ---------------- 화면 데이터 ---------------- */
export async function flowPayload(ctx, base) {
  const { DB, project, role } = ctx; const mask = makeMasker(ctx); const pid = project.id;
  const stmts = [DB.prepare(`SELECT * FROM project_forms WHERE project_id = ?1 ORDER BY COALESCE(group_id, id), version DESC, id DESC`).bind(pid)];
  if (role === 'admin') {
    stmts.push(DB.prepare(`SELECT m.*, r.code rq_code, r.org, r.mode, r.concept, r.regions, r.area_min, r.area_max, r.budget, r.start_from, r.start_to, r.kstage, r.status rq_status, r.expires
      FROM project_matches m JOIN partner_requests r ON r.id = m.request_id WHERE m.project_id = ?1 ORDER BY m.request_id, m.version DESC`).bind(pid));
    stmts.push(DB.prepare(`SELECT id, src, title, summary, gates, part FROM kb_docs WHERE gates LIKE ?1 ORDER BY CASE src WHEN 'note' THEN 0 WHEN 'guide' THEN 1 WHEN 'handbook' THEN 2 ELSE 3 END, sort LIMIT 8`).bind(`%${project.gate || 'G0'}%`));
  }
  let res;
  try { res = await DB.batch(stmts); } catch (e) { res = stmts.map(() => ({ results: [] })); }
  const forms = (res[0].results || []).filter(f => canSeeForm(ctx, f)).map(f => formOut(ctx, mask, f));
  const out = { defs: defsFor(role), forms };

  // 단계별 진행률 (보는 사람에게 보이는 추진사항 기준)
  const prog = {};
  for (const g of GATES) prog[g.id] = { total: 0, done: 0 };
  for (const t of base.tasks || []) if (t.gate && prog[t.gate]) { prog[t.gate].total++; if (t.status === 'done') prog[t.gate].done++; }
  out.gate_progress = prog;
  out.ball = ballOf(ctx, base.tasks || [], base.approvals || [], forms);

  if (role === 'admin') {
    out.matches = (res[1].results || []).map(m => {
      const checks = parse(m.checks, {}), grades = parse(m.grades, {});
      const sc = matchScore(checks, grades);
      return { id: m.id, request_id: m.request_id, version: m.version, origin: m.origin, space: m.space, checks, check_notes: parse(m.check_notes, {}), grades, score: m.score, band: sc.band || null,
        status: m.status, note: m.note, next_action: m.next_action, next_due: m.next_due, released_at: m.released_at, updated_at: m.updated_at || m.created_at,
        rq: { code: m.rq_code, org: m.org, mode: m.mode, concept: m.concept, regions: m.regions, area_min: m.area_min, area_max: m.area_max, budget: m.budget, start_from: m.start_from, start_to: m.start_to, kstage: m.kstage, status: m.rq_status, expires: m.expires } };
    });
    out.kb = res[2].results || [];
  }
  return out;
}
export { FORMS, memberLabel };
