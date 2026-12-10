/**
 * 공유 링크 상태 (파트너 화면이 처음 열릴 때)
 * GET /api/share/state?code=  → { status: active|paused|closed|expired, unlocked, preview }
 * 링크 제목·주소 같은 내용은 4자리를 확인하기 전에는 내보내지 않습니다.
 */
import { handle, json, currentUser, isAdmin } from '../../../lib/server.js';
import { sdb, findLink, viewerOf, linkState } from '../../../lib/share.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const DB = await sdb(env);
  const link = await findLink(DB, new URL(request.url).searchParams.get('code'));
  const status = linkState(link);
  const viewer = await viewerOf(DB, request, link);
  let preview = false;
  if (!viewer) { const u = await currentUser(env, request); preview = !!(u && isAdmin(env, u)); }
  if (status !== 'active' && !preview) return json({ ok: true, status, unlocked: false, preview: false });
  return json({ ok: true, status, unlocked: !!viewer, preview });
});
