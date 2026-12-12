/**
 * GET /api/admin/deals — 전체 프로젝트의 협의·수익배분 현황 (관리자)
 * 프로젝트마다 조건표 상태, 시설비, 임대인 몫, 공개 범위, 최근 협의일, 남은 쟁점을 한 줄로 돌려줍니다.
 */
import { handle, json, requireAdmin } from '../../../lib/server.js';
import { cdb } from '../../../lib/center.js';
import { parseData, memberIds, simulate, recoverAmount, PARTY_KEYS } from '../../../lib/deal.js';

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await cdb(env);
  const [dealsR, notesR, projR, setR] = await DB.batch([
    DB.prepare(`SELECT d.*, p.code pcode, p.title ptitle, p.stage pstage FROM project_deals d JOIN projects p ON p.id = d.project_id ORDER BY d.updated_at DESC`),
    DB.prepare(`SELECT project_id, date, open, next FROM project_deal_notes ORDER BY date DESC, id DESC`),
    DB.prepare(`SELECT id, code, title, stage FROM projects WHERE stage NOT IN ('done','dropped') ORDER BY id DESC`),
    DB.prepare(`SELECT deal_id, COUNT(*) n, MAX(month) last FROM project_deal_settles GROUP BY deal_id`),
  ]);
  const lastNote = new Map();
  for (const n of notesR.results || []) if (!lastNote.has(n.project_id)) lastNote.set(n.project_id, n);
  const st = new Map((setR.results || []).map(s => [s.deal_id, s]));
  const items = (dealsR.results || []).map(r => {
    const d = parseData(r.data);
    const sims = simulate(d);
    const mid = sims.length ? sims[Math.floor((sims.length - 1) / 2)] : null;
    const acks = (() => { try { return JSON.parse(r.acks || '{}') || {}; } catch (_) { return {}; } })();
    const n = lastNote.get(r.project_id);
    const parties = {};
    for (const k of PARTY_KEYS) if (d.parties[k].mode !== 'none') parties[k] = { mode: d.parties[k].mode, before: d.parties[k].before, after: d.parties[k].after };
    return { id: r.id, project_id: r.project_id, pcode: r.pcode, ptitle: r.ptitle, title: r.title, scope: r.scope || '', status: r.status, version: r.version || 1,
      item: d.item, operator: d.operator, capex_mode: d.capex.mode, capex_total: d.capex.total, recover_party: d.recover.party, recover_amount: recoverAmount(d),
      parties, mid: mid ? { sales: mid.sales, pool: mid.before.pool, parties: mid.before.parties, months: mid.months } : null,
      sale: !!d.sale.planned, share_landlord: !!r.share_landlord, share_members: memberIds(r.share_members).length, acked: Object.keys(acks).length,
      settles: (st.get(r.id) || {}).n || 0, last_settle: (st.get(r.id) || {}).last || null,
      last_note: n ? n.date : null, open: n ? n.open || '' : '', next: n ? n.next || '' : '', updated_at: r.updated_at };
  });
  const have = new Set(items.map(x => x.project_id));
  const empty = (projR.results || []).filter(p => !have.has(p.id)).map(p => ({ id: p.id, code: p.code, title: p.title, stage: p.stage, last_note: (lastNote.get(p.id) || {}).date || null }));
  return json({ ok: true, items, empty });
});
