/**
 * 공유 링크 사진·도면 (4자리 확인을 마친 기기, 또는 관리자)
 * GET /api/share/file?code=&id=
 */
import { handle, HttpError, fileResponse } from '../../../lib/server.js';
import { shareCtx, toId } from '../../../lib/share.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const u = new URL(request.url);
  const { DB, link } = await shareCtx(env, request, u.searchParams.get('code'));
  const f = await DB.prepare(`SELECT * FROM share_files WHERE id = ?1 AND link_id = ?2`).bind(toId(u.searchParams.get('id')) || 0, link.id).first();
  if (!f) throw new HttpError('not_found', 404);
  const res = await fileResponse(env, { id: f.id, file_name: f.name || 'image', file_type: f.mime }, true, 'sfile');
  const h = new Headers(res.headers);
  h.set('Cache-Control', 'private, max-age=3600');
  return new Response(res.body, { status: 200, headers: h });
});
