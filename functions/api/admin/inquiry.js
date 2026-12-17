// GET  /api/admin/inquiry?id= — 문의 상세 (진행 기록·발송자료·같은 고객의 다른 문의 포함)
// POST /api/admin/inquiry {id, stage?, admin_memo?} — 단계·요약 메모 변경
// POST /api/admin/inquiry {id, action:'next', next_action, next_due} — 다음 할 일·기한 정하기 (빈 값이면 지움)
// POST /api/admin/inquiry {id, action:'next_done'} — 다음 할 일 완료 (진행 기록에 남기고 비움)
import { handle, readJson, json, HttpError, db, requireAdmin, clip, nowIso, STAGE_IDS, stageLabel, isOpenStage, addNote, isDay, kstDay, PHONE_SQL } from '../../../lib/server.js';

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const id = parseInt(new URL(request.url).searchParams.get('id'), 10);
  const DB = await db(env);
  const inq = await DB.prepare(`SELECT * FROM inquiries WHERE id = ?1`).bind(id).first();
  if (!inq) throw new HttpError('not_found', 404);
  const [notes, dels, others, member] = await DB.batch([
    DB.prepare(`SELECT * FROM inquiry_notes WHERE inquiry_id = ?1 ORDER BY id DESC`).bind(id),
    DB.prepare(`SELECT d.id, d.sent_at, d.mail_ok, d.opened_at, d.downloaded_at, d.email, doc.title, doc.file_name, doc.id document_id
      FROM deliveries d JOIN documents doc ON doc.id = d.document_id WHERE d.inquiry_id = ?1 OR (d.email = ?2) ORDER BY d.id DESC`).bind(id, inq.email),
    DB.prepare(`SELECT id, created_at, type, address, stage FROM inquiries WHERE ((email = ?1 AND email != '') OR ${PHONE_SQL('phone')} = ?2) AND id != ?3 ORDER BY id DESC LIMIT 10`).bind(inq.email, String(inq.phone || '').replace(/\D/g, '') || '-', id),
    DB.prepare(`SELECT id, name, email, phone, role, company, created_at, email_verified, marketing FROM users WHERE id = ?1 OR email = ?2 LIMIT 1`).bind(inq.user_id || -1, inq.email),
  ]);
  return json({ ok: true, item: inq, today: kstDay(), notes: notes.results || [], deliveries: dels.results || [], others: others.results || [], member: (member.results || [])[0] || null });
});

const mmdd = d => d ? `${+d.slice(5, 7)}/${+d.slice(8, 10)}` : '';

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const admin = await requireAdmin(env, request);
  const id = parseInt(b.id, 10);
  const DB = await db(env);
  const inq = await DB.prepare(`SELECT id, stage, admin_memo, next_action, next_due FROM inquiries WHERE id = ?1`).bind(id).first();
  if (!inq) throw new HttpError('not_found', 404);

  if (b.action === 'next') {
    const act = clip(b.next_action, 200);
    const due = b.next_due ? String(b.next_due) : '';
    if (due && !isDay(due)) throw new HttpError('validation', 422);
    if (!act && due) throw new HttpError('validation', 422, { message: '할 일 내용을 적어 주세요.' });
    if (act === (inq.next_action || '') && due === (inq.next_due || '')) return json({ ok: true, unchanged: true });
    await DB.prepare(`UPDATE inquiries SET next_action = ?1, next_due = ?2, updated_at = ?3 WHERE id = ?4`).bind(act || null, due || null, nowIso(), id).run();
    if (act) await addNote(env, id, 'todo', `다음 할 일: ${act}${due ? ` (기한 ${mmdd(due)})` : ''}`, admin.name);
    else if (inq.next_action) await addNote(env, id, 'todo', `다음 할 일 취소: ${inq.next_action}`, admin.name);
    return json({ ok: true });
  }
  if (b.action === 'next_done') {
    if (!inq.next_action) return json({ ok: true, unchanged: true });
    await DB.prepare(`UPDATE inquiries SET next_action = NULL, next_due = NULL, updated_at = ?1 WHERE id = ?2`).bind(nowIso(), id).run();
    await addNote(env, id, 'todo', `완료: ${inq.next_action}`, admin.name);
    return json({ ok: true });
  }

  const stage = b.stage !== undefined ? String(b.stage) : (inq.stage || 'new');
  if (!STAGE_IDS.includes(stage)) throw new HttpError('validation', 422);
  const memo = b.admin_memo !== undefined ? clip(b.admin_memo, 1000) : inq.admin_memo;
  await DB.prepare(`UPDATE inquiries SET stage = ?1, handled = ?2, admin_memo = ?3, updated_at = ?4 WHERE id = ?5`)
    .bind(stage, isOpenStage(stage) ? 0 : 1, memo, nowIso(), id).run();
  if (stage !== (inq.stage || 'new')) await addNote(env, id, 'stage', `${stageLabel(inq.stage)} → ${stageLabel(stage)}`, admin.name);
  return json({ ok: true });
});
