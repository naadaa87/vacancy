/**
 * 공유 링크 사진·도면 올리기 — 관리자
 * POST /api/admin/share-upload (multipart) link_id, kind(photo|plan|map), title, caption, file
 * 관리자 화면에서 긴 변 1800px 안팎으로 줄여서 올립니다. 이미지(JPG·PNG·WEBP·GIF)만 받습니다.
 */
import { handle, json, HttpError, requireAdmin, clip, nowIso, checkOrigin, saveFile, deleteFileChunks, MAX_FILE_BYTES } from '../../../lib/server.js';
import { sdb, FILE_KINDS, toId } from '../../../lib/share.js';

export const onRequestPost = handle(async ({ request, env }) => {
  checkOrigin(request);
  await requireAdmin(env, request);
  const DB = await sdb(env);
  let fd;
  try { fd = await request.formData(); } catch { throw new HttpError('bad_request', 400); }
  const l = await DB.prepare(`SELECT id FROM share_links WHERE id = ?1`).bind(toId(fd.get('link_id')) || 0).first();
  if (!l) throw new HttpError('not_found', 404);
  const file = fd.get('file');
  if (!file || typeof file === 'string' || !file.size) throw new HttpError('validation', 422, { message: '파일을 선택해 주세요.' });
  if (file.size > MAX_FILE_BYTES) throw new HttpError('file_too_large', 413, { message: '파일은 10MB 이하만 올릴 수 있습니다.' });
  if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type || '')) throw new HttpError('validation', 422, { message: '사진·도면 이미지(JPG, PNG, WEBP)만 올릴 수 있습니다. PDF 도면은 이미지로 바꿔 올려 주세요.' });
  const kind = FILE_KINDS.includes(fd.get('kind')) ? fd.get('kind') : 'photo';
  const now = nowIso();
  const mx = await DB.prepare(`SELECT COALESCE(MAX(sort), -1) + 1 s FROM share_files WHERE link_id = ?1`).bind(l.id).first();
  const r = await DB.prepare(`INSERT INTO share_files (link_id, kind, title, caption, name, mime, size, chunks, sort, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,0,?8,?9)`)
    .bind(l.id, kind, clip(fd.get('title'), 60) || null, clip(fd.get('caption'), 300) || null, clip(file.name || 'image', 120), file.type, file.size, mx.s, now).run();
  const id = r.meta.last_row_id;
  try {
    const chunks = await saveFile(env, id, await file.arrayBuffer(), 'sfile');
    await DB.prepare(`UPDATE share_files SET chunks = ?1 WHERE id = ?2`).bind(chunks, id).run();
  } catch (e) {
    await deleteFileChunks(env, id, 'sfile'); await DB.prepare(`DELETE FROM share_files WHERE id = ?1`).bind(id).run();
    throw e;
  }
  await DB.prepare(`UPDATE share_links SET updated_at = ?1 WHERE id = ?2`).bind(now, l.id).run();
  return json({ ok: true, id });
});
