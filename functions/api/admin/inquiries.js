// GET /api/admin/inquiries?stage=&q=&format=csv — 문의 목록 (관리자)
//   stage: all · open(처리 대기) · followup(다음 할 일 기한이 오늘이거나 지남) · 단계 id
//   q: 이름·연락처·이메일·주소·문의 내용·요약 메모·진행 기록에서 찾기
import { handle, json, db, requireAdmin, clip, LABEL, STAGE_IDS, stageLabel, kstStr, kstDay, NOTE_KINDS, fmtPhone } from '../../../lib/server.js';

const KIND_LABEL = { ...NOTE_KINDS, email: '메일 회신', doc: '자료 발송', todo: '다음 할 일' };

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await db(env);
  const url = new URL(request.url);
  const q = clip(url.searchParams.get('q'), 60);
  const stage = url.searchParams.get('stage') || 'all';
  const today = kstDay();
  const where = [], args = [];
  if (q) {
    args.push(`%${q}%`);
    where.push(`(i.name LIKE ?1 OR i.email LIKE ?1 OR i.phone LIKE ?1 OR i.address LIKE ?1 OR i.message LIKE ?1 OR i.admin_memo LIKE ?1 OR i.next_action LIKE ?1
      OR i.id IN (SELECT inquiry_id FROM inquiry_notes WHERE body LIKE ?1))`);
  }
  if (stage === 'open') where.push(`i.stage IN ('new','review')`);
  else if (stage === 'followup') { args.push(today); where.push(`i.next_action IS NOT NULL AND i.next_due IS NOT NULL AND i.next_due <= ?${args.length}`); }
  else if (STAGE_IDS.includes(stage)) { args.push(stage); where.push(`i.stage = ?${args.length}`); }
  // 최근 기록: 단계 변경·다음 할 일(별도 열에 보임)을 뺀 가장 최근 기록 1건
  const sql = `SELECT i.id, i.created_at, i.updated_at, i.user_id, i.name, i.role, i.phone, i.email, i.type, i.address, i.floor_area, i.status, i.conditions, i.message,
      i.marketing, i.stage, i.admin_memo, i.source, i.next_action, i.next_due,
      ln.created_at last_note_at, ln.kind last_note_kind, ln.body last_note,
      (SELECT COUNT(*) FROM inquiry_notes c WHERE c.inquiry_id = i.id AND c.kind NOT IN ('stage','todo')) note_count
    FROM inquiries i
    LEFT JOIN inquiry_notes ln ON ln.id = (SELECT MAX(n.id) FROM inquiry_notes n WHERE n.inquiry_id = i.id AND n.kind NOT IN ('stage','todo'))
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.id DESC LIMIT 1000`;
  const { results = [] } = await DB.prepare(sql).bind(...args).all();
  const [counts, fu] = await DB.batch([
    DB.prepare(`SELECT COALESCE(stage,'new') k, COUNT(*) n FROM inquiries GROUP BY k`),
    // fu: 기한 된 다음 할 일 / at: 메뉴 배지용 (처리 대기 + 기한 된 다음 할 일, 중복 제외)
    DB.prepare(`SELECT SUM(CASE WHEN next_action IS NOT NULL AND next_due IS NOT NULL AND next_due <= ?1 THEN 1 ELSE 0 END) fu,
      SUM(CASE WHEN COALESCE(stage,'new') IN ('new','review') OR (next_action IS NOT NULL AND next_due IS NOT NULL AND next_due <= ?1) THEN 1 ELSE 0 END) at FROM inquiries`).bind(today),
  ]);
  const F = (fu.results || [])[0] || {};
  if (url.searchParams.get('format') !== 'csv') {
    for (const r of results) if (r.last_note && r.last_note.length > 120) r.last_note = r.last_note.slice(0, 120) + '…';
  }

  if (url.searchParams.get('format') === 'csv') {
    const cols = [['id', '번호'], ['created_at', '접수일시'], ['stage', '진행단계'], ['name', '이름/소속'], ['role', '구분'], ['phone', '연락처'], ['email', '이메일'],
      ['type', '문의유형'], ['address', '주소'], ['floor_area', '층수·면적'], ['status', '현재 상태'], ['conditions', '임대조건·예산'], ['message', '문의내용'],
      ['marketing', '마케팅동의'], ['admin_memo', '요약 메모'], ['next_action', '다음 할 일'], ['next_due', '기한'],
      ['last_note_at', '최근 기록일시'], ['last_note', '최근 기록'], ['note_count', '기록 수'], ['user_id', '회원번호']];
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const val = (r, k) => k === 'phone' ? fmtPhone(r.phone) : k === 'role' ? (LABEL.role[r.role] || r.role) : k === 'type' ? (LABEL.type[r.type] || r.type) : k === 'stage' ? stageLabel(r.stage)
      : (k === 'created_at' || k === 'last_note_at') ? kstStr(r[k]) : k === 'last_note' ? (r.last_note ? `[${KIND_LABEL[r.last_note_kind] || r.last_note_kind}] ${r.last_note}` : '') : r[k];
    const csv = '﻿' + cols.map(c => cell(c[1])).join(',') + '\r\n' + results.map(r => cols.map(([k]) => cell(val(r, k))).join(',')).join('\r\n');
    return new Response(csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="gongbaek-inquiries-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } });
  }
  return json({ ok: true, today, items: results, counts: { ...Object.fromEntries((counts.results || []).map(c => [c.k, c.n])) }, followup: F.fu || 0, attention: F.at || 0 });
});
