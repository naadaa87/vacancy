/**
 * 공유 링크 내용 (4자리 확인을 마친 기기, 또는 관리자 미리보기)
 * GET /api/share/content?code=
 */
import { handle, json } from '../../../lib/server.js';
import { shareCtx, parseJson, cleanContent, cleanContact, threadOf, viewerLabel } from '../../../lib/share.js';

export const onRequestGet = handle(async ({ request, env }) => {
  const ctx = await shareCtx(env, request, new URL(request.url).searchParams.get('code'));
  const { DB, link, viewer, preview } = ctx;
  const { results: files = [] } = await DB.prepare(`SELECT id, kind, title, caption, mime FROM share_files WHERE link_id = ?1 ORDER BY sort, id`).bind(link.id).all();
  let thread = [], notices = [], memo = null;
  const { results: notes = [] } = await DB.prepare(`SELECT id, body, created_at FROM share_msgs WHERE link_id = ?1 AND kind = 'notice' ORDER BY id DESC LIMIT 20`).bind(link.id).all();
  notices = notes.map(n => ({ id: n.id, body: n.body, at: n.created_at }));
  if (viewer) {
    const key = threadOf(viewer);
    const { results = [] } = await DB.prepare(`SELECT m.*, v.name vname, v.company vcompany FROM share_msgs m LEFT JOIN share_viewers v ON v.id = m.viewer_id
      WHERE m.link_id = ?1 AND m.thread = ?2 AND m.kind != 'notice' ORDER BY m.id LIMIT 300`).bind(link.id, key).all();
    thread = results.map(m => ({ id: m.id, kind: m.kind, mine: m.author === 'viewer' && m.viewer_id === viewer.id,
      who: m.author === 'admin' ? '공백' : m.viewer_id === viewer.id ? '나' : viewerLabel({ name: m.vname || '', company: m.vcompany }),
      body: m.body || '', meta: parseJson(m.meta, null), at: m.created_at }));
    const n = await DB.prepare(`SELECT body, updated_at FROM share_notes WHERE link_id = ?1 AND viewer_id = ?2`).bind(link.id, viewer.id).first();
    memo = n ? { body: n.body || '', at: n.updated_at } : { body: '', at: null };
  }
  return json({
    ok: true, preview,
    viewer: viewer ? { name: viewer.name, company: viewer.company || '', last4: viewer.last4, level: viewer.level || '' } : { name: '관리자 미리보기', company: '', last4: '0000', level: '' },
    link: { title: link.title, code: link.code, updated_at: link.updated_at || link.created_at, expires: link.expires },
    content: cleanContent(parseJson(link.content, {})), contact: cleanContact(parseJson(link.contact, {})),
    files: files.map(f => ({ id: f.id, kind: f.kind, title: f.title || '', caption: f.caption || '' })),
    thread, notices, memo,
  });
});
