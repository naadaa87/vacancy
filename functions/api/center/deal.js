/**
 * POST /api/center/deal — 프로젝트의 협의·수익배분 (lib/deal.js)
 *  {project_id, action:'get', as?}                                   보는 사람에게 보이는 조건표·월 정산 (+ 관리자는 협의 기록)
 *  관리자
 *  {action:'save', id?, title, scope, status, data}                  조건표 저장 (공유 중인 표의 내용이 바뀌면 판이 올라가고 확인 표시가 지워집니다)
 *  {action:'copy', id} · {action:'delete', id}
 *  {action:'share', id, landlord:bool, members:[참여자 id], notify}   공개 범위 — 임대인, 그리고 입점이 확정된 파트너만 골라 엽니다
 *  {action:'note_save', id?, deal_id?, date, kind, who, summary, agreed, open, next} · {action:'note_delete', id}
 *  {action:'settle_save', id?, deal_id, month, sales, count, actuals, memo, status} · {action:'settle_delete', id}
 *  임대인·파트너
 *  {action:'ack', id}                                                공유받은 조건표를 확인했다는 표시
 *
 * 파트너 공유 링크(/s/코드)와는 연결하지 않습니다. 협의 내용과 수익배분은 임대인센터에 로그인한 사람에게만 보입니다.
 */
import { handle, readJson, json, HttpError, nowIso } from '../../../lib/server.js';
import { projectCtx, requireWrite, requireProjectAdmin, toInt, toNum, todayKst, logp, touch, ownerLabel } from '../../../lib/center.js';
import { emit } from '../../../lib/workspace.js';
import { DEAL_STATUS, DEAL_STATUS_LABEL, NOTE_KINDS, PRESETS, PARTY_LABEL, cleanDeal, parseData, dealView, canSeeDeal, memberIds, calc, recoverAmount, settlePhase, isMonth, cleanActuals, dstr, dymd } from '../../../lib/deal.js';

const parse = (s, def) => { try { return s ? JSON.parse(s) : def; } catch (_) { return def; } };

async function payload(ctx) {
  const { DB, project, role } = ctx;
  const { results: rows = [] } = await DB.prepare(`SELECT * FROM project_deals WHERE project_id = ?1 ORDER BY id`).bind(project.id).all();
  const seen = rows.filter(r => canSeeDeal(ctx, r));
  const ids = new Set(seen.map(r => r.id));
  const { results: st = [] } = await DB.prepare(`SELECT * FROM project_deal_settles WHERE project_id = ?1 ORDER BY month`).bind(project.id).all();
  const settles = st.filter(s => ids.has(s.deal_id) && (role === 'admin' || s.status === 'shared')).map(s => ({
    id: s.id, deal_id: s.deal_id, month: s.month, sales: s.sales, count: s.count, phase: s.phase, status: s.status,
    result: parse(s.result, null), actuals: role === 'admin' ? parse(s.actuals, {}) : undefined, memo: s.memo || '', updated_at: s.updated_at }));
  const out = { ok: true, role, preview: !!ctx.preview, deals: seen.map(r => dealView(ctx, r)), settles, labels: { status: DEAL_STATUS_LABEL, party: PARTY_LABEL } };
  if (role === 'admin') {
    const { results: notes = [] } = await DB.prepare(`SELECT * FROM project_deal_notes WHERE project_id = ?1 ORDER BY date DESC, id DESC`).bind(project.id).all();
    out.notes = notes;
    out.presets = PRESETS;
    out.members = ctx.members.filter(m => m.status === 'active').map(m => ({ id: m.id, name: m.name, company: m.company || '', alias: m.alias || '', role: m.role }));
    out.landlord_access = !!(ctx.landlord && project.landlord_access);
  }
  return out;
}

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const ctx = await projectCtx(env, request, b.project_id, { as: b.as || null });
  const { DB, project, user, members } = ctx;
  const now = nowIso();
  const action = b.action || 'get';

  if (action === 'get') return json(await payload(ctx));

  const dealOf = async id => {
    const r = await DB.prepare(`SELECT * FROM project_deals WHERE id = ?1 AND project_id = ?2`).bind(toInt(id) || 0, project.id).first();
    if (!r) throw new HttpError('not_found', 404, { message: '조건표를 찾을 수 없습니다.' });
    return r;
  };

  // 임대인·파트너: 확인 표시
  if (action === 'ack') {
    requireWrite(ctx);
    if (ctx.role === 'admin') throw new HttpError('forbidden', 403);
    const d = await dealOf(b.id);
    if (!canSeeDeal(ctx, d)) throw new HttpError('not_found', 404);
    const acks = parse(d.acks, {}) || {};
    const me = ctx.role === 'landlord' ? 'l' : 'm:' + ctx.member.id;
    if (!acks[me]) {
      acks[me] = now;
      await DB.prepare(`UPDATE project_deals SET acks = ?1 WHERE id = ?2`).bind(JSON.stringify(acks), d.id).run();
      const who = ownerLabel({ ...ctx, role: 'admin' }, me);
      await logp(DB, project.id, who, 'deal', `조건표 확인: ${d.title} (${d.version || 1}판)`);
      await emit(ctx, request, ['admin'], { kind: 'deal', tab: 'deal', text: `${who}님이 조건표를 확인했습니다: ${d.title}` });
    }
    return json({ ok: true });
  }

  requireProjectAdmin(ctx);

  if (action === 'save') {
    const title = dstr(b.title, 80) || '수익배분 조건표';
    const scope = dstr(b.scope, 80);
    const status = DEAL_STATUS.includes(b.status) ? b.status : 'draft';
    const data = cleanDeal(b.data);
    const dataJson = JSON.stringify(data);
    const id = toInt(b.id);
    if (id) {
      const ex = await dealOf(id);
      const shared = !!ex.share_landlord || memberIds(ex.share_members).length > 0;
      // 임대인·파트너가 보는 내용이 바뀌었는지: 내부 메모와 운영 파트너 이름은 보이지 않으므로 빼고 비교합니다
      const pub = s => { const d = parseData(s); delete d.internal; d.operator_name = ''; return JSON.stringify(d); };
      const changed = pub(ex.data) !== pub(dataJson) || ex.title !== title || (ex.scope || '') !== scope;
      const bump = shared && changed;
      const agreedAt = status === 'agreed' ? (ex.status === 'agreed' && !changed ? ex.agreed_at : todayKst()) : null;
      await DB.prepare(`UPDATE project_deals SET title=?1, scope=?2, status=?3, data=?4, version=?5, acks=?6, agreed_at=?7, updated_at=?8 WHERE id=?9`)
        .bind(title, scope || null, status, dataJson, (ex.version || 1) + (bump ? 1 : 0), bump ? null : ex.acks, agreedAt, now, id).run();
      if (ex.status !== status) await logp(DB, project.id, user.name, 'deal', `조건표 상태: ${title} — ${DEAL_STATUS_LABEL[ex.status]} → ${DEAL_STATUS_LABEL[status]}`);
      else if (changed) await logp(DB, project.id, user.name, 'deal', `조건표 수정: ${title}${bump ? ` (${(ex.version || 1) + 1}판)` : ''}`);
      await touch(DB, project.id);
      return json({ ok: true, id, bumped: bump });
    }
    const n = await DB.prepare(`SELECT COUNT(*) n FROM project_deals WHERE project_id = ?1`).bind(project.id).first();
    if (n && n.n >= 30) throw new HttpError('validation', 422, { message: '조건표는 프로젝트마다 30건까지 만들 수 있습니다.' });
    const r = await DB.prepare(`INSERT INTO project_deals (project_id, title, scope, status, data, agreed_at, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)`)
      .bind(project.id, title, scope || null, status, dataJson, status === 'agreed' ? todayKst() : null, now).run();
    await logp(DB, project.id, user.name, 'deal', `조건표 작성: ${title}`);
    await touch(DB, project.id);
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }

  if (action === 'copy') {
    const ex = await dealOf(b.id);
    const r = await DB.prepare(`INSERT INTO project_deals (project_id, title, scope, status, data, created_at, updated_at) VALUES (?1,?2,?3,'draft',?4,?5,?5)`)
      .bind(project.id, dstr(ex.title + ' (다른 안)', 80), ex.scope, ex.data, now).run();
    await logp(DB, project.id, user.name, 'deal', `조건표 복사: ${ex.title}`);
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }

  if (action === 'delete') {
    const ex = await dealOf(b.id);
    await DB.batch([
      DB.prepare(`DELETE FROM project_deal_settles WHERE deal_id = ?1`).bind(ex.id),
      DB.prepare(`UPDATE project_deal_notes SET deal_id = NULL WHERE deal_id = ?1`).bind(ex.id),
      DB.prepare(`DELETE FROM project_deals WHERE id = ?1`).bind(ex.id),
    ]);
    await logp(DB, project.id, user.name, 'deal', `조건표 삭제: ${ex.title}`);
    return json({ ok: true });
  }

  if (action === 'share') {
    const ex = await dealOf(b.id);
    const active = members.filter(m => m.status === 'active');
    const want = [...new Set((Array.isArray(b.members) ? b.members : []).map(toInt))].filter(id => active.some(m => m.id === id));
    const landlord = b.landlord ? 1 : 0;
    const was = memberIds(ex.share_members);
    await DB.prepare(`UPDATE project_deals SET share_landlord = ?1, share_members = ?2, updated_at = ?3 WHERE id = ?4`).bind(landlord, want.join(',') || null, now, ex.id).run();
    const added = want.filter(id => !was.includes(id)), removed = was.filter(id => !want.includes(id));
    const names = ids => ids.map(id => { const m = members.find(x => x.id === id); return m ? m.name : '#' + id; }).join(', ');
    const parts = [];
    if (!!ex.share_landlord !== !!landlord) parts.push(`임대인 ${landlord ? '공유' : '공유 해제'}`);
    if (added.length) parts.push(`파트너 공개: ${names(added)}`);
    if (removed.length) parts.push(`파트너 공개 해제: ${names(removed)}`);
    if (parts.length) await logp(DB, project.id, user.name, 'deal', `조건표 공개 범위 — ${ex.title}: ${parts.join(' / ')}`);
    let mailed = 0;
    const note = { kind: 'deal', tab: 'deal', text: `수익배분 조건표가 공유되었습니다: ${ex.title}`, mail: !!b.notify, subject: '수익배분 조건표 공유',
      lead: `'${ex.title}' 조건표를 공유드립니다. 임대인센터의 '협의·배분'에서 내용을 확인하시고, 확인 버튼을 눌러 주세요.`, button: '조건표 보기' };
    if (landlord && !ex.share_landlord) mailed += (await emit(ctx, request, ['landlord'], note)) || 0;
    const newly = added.map(id => members.find(m => m.id === id)).filter(Boolean);
    if (newly.length) mailed += (await emit(ctx, request, newly, note)) || 0;
    await touch(DB, project.id);
    return json({ ok: true, mailed });
  }

  if (action === 'note_save') {
    const dealId = toInt(b.deal_id);
    if (dealId) await dealOf(dealId);
    const kind = NOTE_KINDS.includes(b.kind) ? b.kind : 'meeting';
    const f = { date: dymd(b.date) || todayKst(), who: dstr(b.who, 120), summary: dstr(b.summary, 4000), agreed: dstr(b.agreed, 3000), open: dstr(b.open, 3000), next: dstr(b.next, 2000) };
    if (!f.summary && !f.agreed && !f.open && !f.next) throw new HttpError('validation', 422, { message: '협의 내용을 한 칸 이상 적어 주세요.' });
    const id = toInt(b.id);
    if (id) {
      const ex = await DB.prepare(`SELECT id FROM project_deal_notes WHERE id = ?1 AND project_id = ?2`).bind(id, project.id).first();
      if (!ex) throw new HttpError('not_found', 404);
      await DB.prepare(`UPDATE project_deal_notes SET deal_id=?1, date=?2, kind=?3, who=?4, summary=?5, agreed=?6, open=?7, next=?8, updated_at=?9 WHERE id=?10`)
        .bind(dealId, f.date, kind, f.who || null, f.summary || null, f.agreed || null, f.open || null, f.next || null, now, id).run();
      return json({ ok: true, id });
    }
    const r = await DB.prepare(`INSERT INTO project_deal_notes (project_id, deal_id, date, kind, who, summary, agreed, open, next, author, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11)`)
      .bind(project.id, dealId, f.date, kind, f.who || null, f.summary || null, f.agreed || null, f.open || null, f.next || null, user.name, now).run();
    await logp(DB, project.id, user.name, 'deal', `협의 기록: ${f.date}${f.who ? ' · ' + f.who : ''}`);
    await touch(DB, project.id);
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  }
  if (action === 'note_delete') {
    await DB.prepare(`DELETE FROM project_deal_notes WHERE id = ?1 AND project_id = ?2`).bind(toInt(b.id) || 0, project.id).run();
    return json({ ok: true });
  }

  if (action === 'settle_save') {
    const deal = await dealOf(b.deal_id);
    if (!isMonth(b.month)) throw new HttpError('validation', 422, { message: '정산 월을 선택해 주세요.' });
    const sales = toInt(b.sales);
    if (sales == null || sales < 0) throw new HttpError('validation', 422, { message: '그달 매출을 입력해 주세요.' });
    const count = Math.max(0, toNum(b.count) || 0);
    const data = parseData(deal.data);
    const actuals = cleanActuals(b.actuals, data.deductions.length);
    // 이전 달까지 회수 대상 주체가 받은 누적액으로 회수 전·후를 가릅니다
    const { results: prev = [] } = await DB.prepare(`SELECT result FROM project_deal_settles WHERE deal_id = ?1 AND month < ?2`).bind(deal.id, b.month).all();
    const rp = data.recover.party;
    const prior = rp && rp !== 'none' ? prev.reduce((s, x) => s + (((parse(x.result, {}) || {}).parties || {})[rp] || 0), 0) : 0;
    const phase = settlePhase(data, prior);
    const result = calc(data, sales, count, phase, actuals);
    result.prior = prior; result.recover_amount = recoverAmount(data); result.recover_party = rp; result.version = deal.version || 1;
    const status = b.status === 'shared' ? 'shared' : 'draft';
    const ex = await DB.prepare(`SELECT * FROM project_deal_settles WHERE deal_id = ?1 AND month = ?2`).bind(deal.id, b.month).first();
    if (ex) {
      await DB.prepare(`UPDATE project_deal_settles SET sales=?1, count=?2, actuals=?3, result=?4, phase=?5, memo=?6, status=?7, updated_at=?8 WHERE id=?9`)
        .bind(sales, count, JSON.stringify(actuals), JSON.stringify(result), phase, dstr(b.memo, 1000) || null, status, now, ex.id).run();
    } else {
      await DB.prepare(`INSERT INTO project_deal_settles (project_id, deal_id, month, sales, count, actuals, result, phase, memo, status, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?11)`)
        .bind(project.id, deal.id, b.month, sales, count, JSON.stringify(actuals), JSON.stringify(result), phase, dstr(b.memo, 1000) || null, status, now).run();
    }
    await logp(DB, project.id, user.name, 'deal', `월 정산 ${b.month}: ${deal.title} — 매출 ${sales.toLocaleString('ko-KR')}원, 배분 재원 ${result.pool.toLocaleString('ko-KR')}원${status === 'shared' ? ' (공유)' : ''}`);
    let mailed = 0;
    if (status === 'shared' && (!ex || ex.status !== 'shared')) {
      const note = { kind: 'deal', tab: 'deal', text: `${b.month} 월 정산이 올라왔습니다: ${deal.title}`, mail: !!b.notify, subject: `${b.month} 월 정산 안내`,
        lead: `'${deal.title}'의 ${b.month} 정산 내역을 올렸습니다. 임대인센터의 '협의·배분'에서 매출, 공제, 배분 금액을 확인하실 수 있습니다.`, button: '정산 내역 보기' };
      if (deal.share_landlord) mailed += (await emit(ctx, request, ['landlord'], note)) || 0;
      const ms = memberIds(deal.share_members).map(id => members.find(m => m.id === id)).filter(Boolean);
      if (ms.length) mailed += (await emit(ctx, request, ms, note)) || 0;
    }
    await touch(DB, project.id);
    return json({ ok: true, phase, mailed });
  }
  if (action === 'settle_delete') {
    await DB.prepare(`DELETE FROM project_deal_settles WHERE id = ?1 AND project_id = ?2`).bind(toInt(b.id) || 0, project.id).run();
    return json({ ok: true });
  }

  throw new HttpError('bad_action', 400);
});
