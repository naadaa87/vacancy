// POST /api/admin/notes — 문의 진행 기록
//   새 기록   {inquiry_id, body, kind?, stage?}           kind: note·call·msg·meet·mail (기본 note), stage를 주면 단계도 함께 변경
//   수정     {action:'edit', id, body, kind?}             직접 남긴 기록만
//   고정     {action:'pin', id, pinned}                   중요한 기록을 맨 위에 고정
//   삭제     {action:'delete', id}                        직접 남긴 기록만
import { handle, readJson, json, HttpError, db, requireAdmin, addNote, clip, nowIso, isManualNote, STAGE_IDS, stageLabel, isOpenStage } from '../../../lib/server.js';

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const admin = await requireAdmin(env, request);
  const DB = await db(env);
  const action = b.action || 'add';

  if (action === 'add') {
    const id = parseInt(b.inquiry_id, 10), body = clip(b.body, 4000);
    const kind = isManualNote(b.kind) ? b.kind : 'note';
    if (!id || !body) throw new HttpError('validation', 422);
    const inq = await DB.prepare(`SELECT id, stage FROM inquiries WHERE id = ?1`).bind(id).first();
    if (!inq) throw new HttpError('not_found', 404);
    const noteId = await addNote(env, id, kind, body, admin.name);
    const cur = inq.stage || 'new';
    let stage = cur;
    if (b.stage && b.stage !== cur) {
      if (!STAGE_IDS.includes(b.stage)) throw new HttpError('validation', 422);
      stage = b.stage;
      await addNote(env, id, 'stage', `${stageLabel(cur)} → ${stageLabel(stage)}`, admin.name);
    }
    await DB.prepare(`UPDATE inquiries SET stage = ?1, handled = ?2, updated_at = ?3 WHERE id = ?4`).bind(stage, isOpenStage(stage) ? 0 : 1, nowIso(), id).run();
    return json({ ok: true, id: noteId, stage });
  }

  const nid = parseInt(b.id, 10);
  const note = nid ? await DB.prepare(`SELECT * FROM inquiry_notes WHERE id = ?1`).bind(nid).first() : null;
  if (!note) throw new HttpError('not_found', 404);

  if (action === 'pin') {
    await DB.prepare(`UPDATE inquiry_notes SET pinned = ?1 WHERE id = ?2`).bind(b.pinned ? 1 : 0, nid).run();
    return json({ ok: true });
  }
  // 수정·삭제는 직접 남긴 기록만 (메일 회신·자료 발송·단계 변경 같은 자동 기록은 그대로 보존)
  if (!isManualNote(note.kind)) throw new HttpError('locked', 409);
  if (action === 'edit') {
    const body = clip(b.body, 4000);
    if (!body) throw new HttpError('validation', 422);
    const kind = isManualNote(b.kind) ? b.kind : note.kind;
    if (body === note.body && kind === note.kind) return json({ ok: true, unchanged: true });
    await DB.prepare(`UPDATE inquiry_notes SET body = ?1, kind = ?2, updated_at = ?3 WHERE id = ?4`).bind(body, kind, nowIso(), nid).run();
    return json({ ok: true });
  }
  if (action === 'delete') {
    await DB.prepare(`DELETE FROM inquiry_notes WHERE id = ?1`).bind(nid).run();
    return json({ ok: true });
  }
  throw new HttpError('validation', 422);
});
