/**
 * 파트너 공유 링크 관리 — 관리자
 * GET  /api/admin/shares                 — 전체 목록 (열람·문의 요약)
 * GET  /api/admin/shares?project_id=     — 프로젝트의 공유 링크
 * GET  /api/admin/shares?id=             — 상세 (열람자·사진·반응·문의·열람 기록)
 * POST /api/admin/shares {action, ...}
 *   create {project_id?, title?}           새 링크 (프로젝트 정보로 처음 내용을 채움)
 *   update {id, title?, status?, expires?, contact?, content?}
 *   suggest {id}                           프로젝트 정보로 만든 내용 제안 (저장하지 않음)
 *   viewer_add {id, name, company, phone, partner_id?, note}
 *   viewer_update {viewer_id, name?, company?, phone?, status?, note?}
 *   viewer_delete {viewer_id}
 *   reply {id, thread, body} · notice {id, body} · msg_done {msg_id, done} · msg_delete {msg_id}
 *   file_update {file_id, kind?, title?, caption?} · file_order {id, ids[]} · file_delete {file_id}
 *   file_import {id, pfile_id, kind?}      프로젝트 자료실의 사진·도면을 가져오기
 *   import {id, bundle}                    꾸러미(.json: 내용·연락처·사진·열람자) 불러오기
 *   req_approve {request_id} · req_reject {request_id, reason} · req_delete {request_id}   열람 신청 처리
 *   regen {id}                             링크 주소 새로 만들기 (예전 주소와 열람 기기 모두 끊김)
 *   delete {id}
 */
import { handle, readJson, json, HttpError, requireAdmin, clip, nowIso, saveFile, deleteFileChunks, MAX_FILE_BYTES } from '../../../lib/server.js';
import { normPhone, todayKst } from '../../../lib/center.js';
import { sdb, uniqueCode, cleanContent, cleanContact, contentFromProject, parseJson, LINK_STATUS, FILE_KINDS, DEFAULT_CONTACT, toId, maskPhone, upsertContact } from '../../../lib/share.js';

const LIST_SQL = `SELECT l.id, l.code, l.title, l.status, l.expires, l.project_id, l.created_at, l.updated_at, p.code pcode, p.title ptitle,
  (SELECT COUNT(*) FROM share_viewers v WHERE v.link_id = l.id AND v.status = 'active') viewers,
  (SELECT COUNT(*) FROM share_viewers v WHERE v.link_id = l.id AND v.first_at IS NOT NULL) opened,
  (SELECT COUNT(*) FROM share_views w WHERE w.link_id = l.id) views,
  (SELECT COUNT(*) FROM share_viewers v WHERE v.link_id = l.id AND v.level = '적극 검토') hot,
  (SELECT COUNT(*) FROM share_msgs m WHERE m.link_id = l.id AND m.author = 'viewer' AND m.done_at IS NULL) open_msgs,
  (SELECT MAX(v.last_at) FROM share_viewers v WHERE v.link_id = l.id) last_at,
  (SELECT COUNT(*) FROM share_requests r WHERE r.link_id = l.id AND r.status = 'pending') pending
  FROM share_links l LEFT JOIN projects p ON p.id = l.project_id`;

const addDays = (n) => new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const okDate = v => { const t = String(v || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null; const d = new Date(t + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === t ? t : null; };
const IMG = /^image\/(jpeg|png|webp|gif)$/;
function b64Bytes(b64) {
  const bin = atob(String(b64 || '').replace(/^data:[^,]*,/, '').replace(/\s/g, ''));
  const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8;
}
const DEFAULT_TITLES = {
  stack_title: '층별 현황', floors_title: '층마다 맞는 쓰임', photos_title: '현장 사진', plan_title: '평면도', loc_title: '위치',
  timeline_title: '주변 개발 일정', spec_title: '건물 기본 정보', deal_title: '조건과 진행 방식', ask_title: '검토 의견과 문의를 보내 주세요',
};

async function linkById(DB, id) {
  const l = await DB.prepare(`SELECT * FROM share_links WHERE id = ?1`).bind(toId(id) || 0).first();
  if (!l) throw new HttpError('not_found', 404);
  return l;
}
async function touch(DB, id) { await DB.prepare(`UPDATE share_links SET updated_at = ?1 WHERE id = ?2`).bind(nowIso(), id).run(); }

export const onRequestGet = handle(async ({ request, env }) => {
  await requireAdmin(env, request);
  const DB = await sdb(env);
  const q = new URL(request.url).searchParams;
  const id = toId(q.get('id'));
  if (id) {
    const l = await linkById(DB, id);
    const project = l.project_id ? await DB.prepare(`SELECT id, code, title, address, building_name FROM projects WHERE id = ?1`).bind(l.project_id).first() : null;
    const [vR, fR, mR, wR, aR, pfR, ptR, rR] = await DB.batch([
      DB.prepare(`SELECT v.*,
          (SELECT COUNT(*) FROM share_msgs m WHERE m.viewer_id = v.id AND m.author = 'viewer') msgs,
          (SELECT COALESCE(SUM((julianday(w.last_at) - julianday(w.started_at)) * 86400), 0) FROM share_views w WHERE w.viewer_id = v.id) secs
        FROM share_viewers v WHERE v.link_id = ?1 ORDER BY v.id`).bind(l.id),
      DB.prepare(`SELECT id, kind, title, caption, name, mime, size, sort, created_at FROM share_files WHERE link_id = ?1 ORDER BY sort, id`).bind(l.id),
      DB.prepare(`SELECT m.*, v.name vname, v.company vcompany FROM share_msgs m LEFT JOIN share_viewers v ON v.id = m.viewer_id WHERE m.link_id = ?1 ORDER BY m.id DESC LIMIT 500`).bind(l.id),
      DB.prepare(`SELECT w.*, v.name vname, v.company vcompany FROM share_views w LEFT JOIN share_viewers v ON v.id = w.viewer_id WHERE w.link_id = ?1 ORDER BY w.id DESC LIMIT 300`).bind(l.id),
      DB.prepare(`SELECT ok, COUNT(*) n FROM share_attempts WHERE link_id = ?1 AND at > ?2 GROUP BY ok`).bind(l.id, new Date(Date.now() - 7 * 864e5).toISOString()),
      DB.prepare(`SELECT id, name, mime, size, category, created_at FROM project_files WHERE project_id = ?1 AND mime LIKE 'image/%' ORDER BY id DESC LIMIT 100`).bind(l.project_id || 0),
      DB.prepare(`SELECT id, name, company, phone FROM partners WHERE status = 'active' AND phone IS NOT NULL AND phone != '' ORDER BY company, name`),
      DB.prepare(`SELECT r.*, v.status vstatus FROM share_requests r LEFT JOIN share_viewers v ON v.link_id = r.link_id AND v.phone = r.phone WHERE r.link_id = ?1 ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.id DESC LIMIT 300`).bind(l.id),
    ]);
    const att = { ok: 0, fail: 0 }; for (const r of aR.results || []) att[r.ok ? 'ok' : 'fail'] = r.n;
    return json({
      ok: true,
      link: { ...l, content: { ...DEFAULT_TITLES, ...cleanContent(parseJson(l.content, {})) }, contact: cleanContact(parseJson(l.contact, DEFAULT_CONTACT)) },
      project, viewers: (vR.results || []).map(v => ({ ...v, phone_masked: maskPhone(v.phone), secs: Math.round(v.secs || 0) })),
      files: fR.results || [], msgs: (mR.results || []).map(m => ({ ...m, meta: parseJson(m.meta, null) })), views: wR.results || [], attempts: att,
      project_files: pfR.results || [], partners: ptR.results || [], requests: rR.results || [],
    });
  }
  const pid = toId(q.get('project_id'));
  const { results = [] } = pid
    ? await DB.prepare(`${LIST_SQL} WHERE l.project_id = ?1 ORDER BY l.id DESC`).bind(pid).all()
    : await DB.prepare(`${LIST_SQL} ORDER BY CASE l.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, COALESCE(l.updated_at, l.created_at) DESC LIMIT 300`).all();
  return json({ ok: true, items: results, today: todayKst() });
});

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const admin = await requireAdmin(env, request);
  const DB = await sdb(env);
  const now = nowIso();
  const a = b.action;

  if (a === 'create') {
    let content = {}, title = clip(b.title, 80), pid = toId(b.project_id) || null;
    if (pid) {
      const p = await DB.prepare(`SELECT id, title, building_name FROM projects WHERE id = ?1`).bind(pid).first();
      if (!p) throw new HttpError('not_found', 404);
      content = (await contentFromProject(DB, pid)) || {};
      if (!title) title = (p.building_name || p.title) + ' 공간 정보';
    }
    if (!title) title = '새 공유 링크';
    const code = await uniqueCode(DB);
    const r = await DB.prepare(`INSERT INTO share_links (code, project_id, title, status, expires, content, contact, created_by, created_at, updated_at) VALUES (?1,?2,?3,'active',?4,?5,?6,?7,?8,?8)`)
      .bind(code, pid, title, okDate(b.expires) || addDays(60), JSON.stringify({ ...DEFAULT_TITLES, ...cleanContent(content) }), JSON.stringify(DEFAULT_CONTACT), admin.name || 'admin', now).run();
    return json({ ok: true, id: r.meta.last_row_id, code });
  }

  if (a === 'suggest') {
    const l = await linkById(DB, b.id);
    if (!l.project_id) throw new HttpError('validation', 422, { message: '연결된 프로젝트가 없습니다.' });
    return json({ ok: true, content: await contentFromProject(DB, l.project_id) });
  }

  if (a === 'update') {
    const l = await linkById(DB, b.id);
    const sets = [], vals = [];
    const put = (col, v) => { sets.push(`${col} = ?${vals.length + 1}`); vals.push(v); };
    if (b.title !== undefined) { const t = clip(b.title, 80); if (!t) throw new HttpError('validation', 422, { message: '제목을 넣어 주세요.' }); put('title', t); }
    if (b.status !== undefined) put('status', LINK_STATUS.includes(b.status) ? b.status : l.status);
    if (b.expires !== undefined) put('expires', b.expires ? okDate(b.expires) : null);
    if (b.contact !== undefined) put('contact', JSON.stringify(cleanContact(b.contact)));
    if (b.content !== undefined) put('content', JSON.stringify(cleanContent(b.content)));
    if (!sets.length) return json({ ok: true });
    put('updated_at', now);
    await DB.prepare(`UPDATE share_links SET ${sets.join(', ')} WHERE id = ?${vals.length + 1}`).bind(...vals, l.id).run();
    if (b.status === 'closed') await DB.prepare(`DELETE FROM share_sessions WHERE link_id = ?1`).bind(l.id).run();
    return json({ ok: true });
  }

  if (a === 'viewer_add' || a === 'viewer_update') {
    let v = null, l;
    if (a === 'viewer_update') {
      v = await DB.prepare(`SELECT * FROM share_viewers WHERE id = ?1`).bind(toId(b.viewer_id) || 0).first();
      if (!v) throw new HttpError('not_found', 404);
      l = await linkById(DB, v.link_id);
    } else l = await linkById(DB, b.id);
    const name = b.name !== undefined ? clip(b.name, 40) : v ? v.name : '';
    const phone = b.phone !== undefined ? normPhone(b.phone) : v ? v.phone : '';
    if (!name) throw new HttpError('validation', 422, { message: '이름을 넣어 주세요.' });
    if (!/^\d{8,12}$/.test(phone)) throw new HttpError('validation', 422, { message: '휴대폰 번호를 확인해 주세요.' });
    const company = b.company !== undefined ? clip(b.company, 60) || null : v ? v.company : null;
    const note = b.note !== undefined ? clip(b.note, 300) || null : v ? v.note : null;
    const status = b.status !== undefined ? (b.status === 'off' ? 'off' : 'active') : v ? v.status : 'active';
    const same = await DB.prepare(`SELECT id FROM share_viewers WHERE link_id = ?1 AND phone = ?2 AND id != ?3`).bind(l.id, phone, v ? v.id : 0).first();
    if (same) throw new HttpError('validation', 422, { message: '같은 번호의 열람자가 이미 있습니다.' });
    let id;
    if (v) {
      await DB.prepare(`UPDATE share_viewers SET name = ?1, company = ?2, phone = ?3, last4 = ?4, note = ?5, status = ?6, updated_at = ?7 WHERE id = ?8`)
        .bind(name, company, phone, phone.slice(-4), note, status, now, v.id).run();
      id = v.id;
      if (status === 'off' || phone !== v.phone) await DB.prepare(`DELETE FROM share_sessions WHERE viewer_id = ?1`).bind(v.id).run();
    } else {
      const r = await DB.prepare(`INSERT INTO share_viewers (link_id, partner_id, name, company, phone, last4, status, note, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,'active',?7,?8,?8)`)
        .bind(l.id, toId(b.partner_id) || null, name, company, phone, phone.slice(-4), note, now).run();
      id = r.meta.last_row_id;
    }
    await upsertContact(DB, { phone, name, company, source: 'viewer' });
    const dup = await DB.prepare(`SELECT COUNT(*) n FROM share_viewers WHERE link_id = ?1 AND last4 = ?2 AND status = 'active' AND id != ?3`).bind(l.id, phone.slice(-4), id).first();
    await touch(DB, l.id);
    return json({ ok: true, id, last4: phone.slice(-4), dup: dup.n });
  }
  if (a === 'viewer_delete') {
    const v = await DB.prepare(`SELECT * FROM share_viewers WHERE id = ?1`).bind(toId(b.viewer_id) || 0).first();
    if (!v) throw new HttpError('not_found', 404);
    await DB.batch([
      DB.prepare(`DELETE FROM share_sessions WHERE viewer_id = ?1`).bind(v.id),
      DB.prepare(`DELETE FROM share_notes WHERE viewer_id = ?1`).bind(v.id),
      DB.prepare(`DELETE FROM share_views WHERE viewer_id = ?1`).bind(v.id),
      DB.prepare(`DELETE FROM share_viewers WHERE id = ?1`).bind(v.id),
    ]);
    return json({ ok: true });
  }

  if (a === 'reply' || a === 'notice') {
    const l = await linkById(DB, b.id);
    const body = clip(b.body, 2000);
    if (!body) throw new HttpError('validation', 422, { message: '내용을 넣어 주세요.' });
    if (a === 'reply') {
      const thread = clip(b.thread, 120);
      const has = await DB.prepare(`SELECT id FROM share_msgs WHERE link_id = ?1 AND thread = ?2 LIMIT 1`).bind(l.id, thread).first();
      const vt = /^v:\d+$/.test(thread) ? await DB.prepare(`SELECT id FROM share_viewers WHERE id = ?1 AND link_id = ?2`).bind(+thread.slice(2), l.id).first() : null;
      if (!has && !vt) throw new HttpError('not_found', 404);
      await DB.prepare(`INSERT INTO share_msgs (link_id, viewer_id, thread, author, kind, body, created_at) VALUES (?1,NULL,?2,'admin','reply',?3,?4)`).bind(l.id, thread, body, now).run();
      await DB.prepare(`UPDATE share_msgs SET done_at = ?1 WHERE link_id = ?2 AND thread = ?3 AND author = 'viewer' AND done_at IS NULL`).bind(now, l.id, thread).run();
    } else {
      await DB.prepare(`INSERT INTO share_msgs (link_id, viewer_id, thread, author, kind, body, created_at) VALUES (?1,NULL,NULL,'admin','notice',?2,?3)`).bind(l.id, body, now).run();
    }
    await touch(DB, l.id);
    return json({ ok: true });
  }
  if (a === 'msg_done' || a === 'msg_delete') {
    const m = await DB.prepare(`SELECT * FROM share_msgs WHERE id = ?1`).bind(toId(b.msg_id) || 0).first();
    if (!m) throw new HttpError('not_found', 404);
    if (a === 'msg_done') await DB.prepare(`UPDATE share_msgs SET done_at = ?1 WHERE id = ?2`).bind(b.done ? now : null, m.id).run();
    else {
      if (m.author !== 'admin') throw new HttpError('forbidden', 403, { message: '공백이 쓴 글만 지울 수 있습니다.' });
      await DB.prepare(`DELETE FROM share_msgs WHERE id = ?1`).bind(m.id).run();
    }
    return json({ ok: true });
  }

  if (a === 'file_update') {
    const f = await DB.prepare(`SELECT * FROM share_files WHERE id = ?1`).bind(toId(b.file_id) || 0).first();
    if (!f) throw new HttpError('not_found', 404);
    await DB.prepare(`UPDATE share_files SET kind = ?1, title = ?2, caption = ?3 WHERE id = ?4`)
      .bind(FILE_KINDS.includes(b.kind) ? b.kind : f.kind, b.title !== undefined ? clip(b.title, 60) || null : f.title, b.caption !== undefined ? clip(b.caption, 300) || null : f.caption, f.id).run();
    await touch(DB, f.link_id);
    return json({ ok: true });
  }
  if (a === 'file_order') {
    const l = await linkById(DB, b.id);
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(toId).filter(Boolean).slice(0, 100);
    if (ids.length) await DB.batch(ids.map((fid, i) => DB.prepare(`UPDATE share_files SET sort = ?1 WHERE id = ?2 AND link_id = ?3`).bind(i, fid, l.id)));
    return json({ ok: true });
  }
  if (a === 'file_delete') {
    const f = await DB.prepare(`SELECT * FROM share_files WHERE id = ?1`).bind(toId(b.file_id) || 0).first();
    if (!f) throw new HttpError('not_found', 404);
    await deleteFileChunks(env, f.id, 'sfile');
    await DB.prepare(`DELETE FROM share_files WHERE id = ?1`).bind(f.id).run();
    await touch(DB, f.link_id);
    return json({ ok: true });
  }
  if (a === 'file_import') {
    const l = await linkById(DB, b.id);
    const pf = await DB.prepare(`SELECT * FROM project_files WHERE id = ?1 AND project_id = ?2`).bind(toId(b.pfile_id) || 0, l.project_id || 0).first();
    if (!pf || !IMG.test(pf.mime || '')) throw new HttpError('not_found', 404, { message: '가져올 수 있는 사진이 아닙니다.' });
    const kind = FILE_KINDS.includes(b.kind) ? b.kind : pf.category === 'drawing' ? 'plan' : 'photo';
    const mx = await DB.prepare(`SELECT COALESCE(MAX(sort), -1) + 1 s FROM share_files WHERE link_id = ?1`).bind(l.id).first();
    const r = await DB.prepare(`INSERT INTO share_files (link_id, kind, title, caption, name, mime, size, chunks, sort, created_at) VALUES (?1,?2,?3,NULL,?4,?5,?6,?7,?8,?9)`)
      .bind(l.id, kind, null, pf.name, pf.mime, pf.size, pf.chunks || 0, mx.s, now).run();
    const id = r.meta.last_row_id;
    await DB.prepare(`INSERT INTO sfile_chunks (file_id, idx, data) SELECT ?1, idx, data FROM pfile_chunks WHERE file_id = ?2`).bind(id, pf.id).run();
    await touch(DB, l.id);
    return json({ ok: true, id });
  }

  if (a === 'import') {
    const l = await linkById(DB, b.id);
    const B = b.bundle && typeof b.bundle === 'object' ? b.bundle : null;
    if (!B || B.kind !== 'gongbaek-share') throw new HttpError('validation', 422, { message: '공유 링크 꾸러미 파일이 아닙니다.' });
    const sets = ['updated_at = ?1'], vals = [now];
    if (B.content) { sets.push(`content = ?${vals.length + 1}`); vals.push(JSON.stringify({ ...DEFAULT_TITLES, ...cleanContent(B.content) })); }
    if (B.contact) { sets.push(`contact = ?${vals.length + 1}`); vals.push(JSON.stringify(cleanContact(B.contact))); }
    if (B.title) { sets.push(`title = ?${vals.length + 1}`); vals.push(clip(B.title, 80)); }
    await DB.prepare(`UPDATE share_links SET ${sets.join(', ')} WHERE id = ?${vals.length + 1}`).bind(...vals, l.id).run();
    let files = 0, viewers = 0;
    const mx = await DB.prepare(`SELECT COALESCE(MAX(sort), -1) + 1 s FROM share_files WHERE link_id = ?1`).bind(l.id).first();
    let sort = mx.s;
    for (const f of (Array.isArray(B.files) ? B.files : []).slice(0, 30)) {
      if (!IMG.test(f.mime || '') || !f.data) continue;
      const bytes = b64Bytes(f.data);
      if (!bytes.length || bytes.length > MAX_FILE_BYTES) continue;
      const r = await DB.prepare(`INSERT INTO share_files (link_id, kind, title, caption, name, mime, size, chunks, sort, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,0,?8,?9)`)
        .bind(l.id, FILE_KINDS.includes(f.kind) ? f.kind : 'photo', clip(f.title, 60) || null, clip(f.caption, 300) || null, clip(f.name, 120) || 'image', f.mime, bytes.length, sort++, now).run();
      const fid = r.meta.last_row_id;
      const chunks = await saveFile(env, fid, bytes, 'sfile');
      await DB.prepare(`UPDATE share_files SET chunks = ?1 WHERE id = ?2`).bind(chunks, fid).run();
      files++;
    }
    for (const v of (Array.isArray(B.viewers) ? B.viewers : []).slice(0, 50)) {
      const phone = normPhone(v.phone), name = clip(v.name, 40);
      if (!name || !/^\d{8,12}$/.test(phone)) continue;
      if (await DB.prepare(`SELECT id FROM share_viewers WHERE link_id = ?1 AND phone = ?2`).bind(l.id, phone).first()) continue;
      await DB.prepare(`INSERT INTO share_viewers (link_id, name, company, phone, last4, status, note, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,'active',?6,?7,?7)`)
        .bind(l.id, name, clip(v.company, 60) || null, phone, phone.slice(-4), clip(v.note, 300) || null, now).run();
      await upsertContact(DB, { phone, name, company: v.company, role: v.role, source: 'viewer' });
      viewers++;
    }
    return json({ ok: true, files, viewers });
  }

  if (a === 'req_approve' || a === 'req_reject' || a === 'req_delete') {
    const r = await DB.prepare(`SELECT * FROM share_requests WHERE id = ?1`).bind(toId(b.request_id) || 0).first();
    if (!r) throw new HttpError('not_found', 404);
    if (a === 'req_delete') { await DB.prepare(`DELETE FROM share_requests WHERE id = ?1`).bind(r.id).run(); return json({ ok: true }); }
    if (a === 'req_reject') {
      await DB.prepare(`UPDATE share_requests SET status = 'rejected', reason = ?1, decided_at = ?2, decided_by = ?3 WHERE id = ?4`).bind(clip(b.reason, 300) || null, now, admin.name || 'admin', r.id).run();
      return json({ ok: true });
    }
    // 승인: 열람자로 등록 (이미 있으면 다시 열람 가능으로)
    const note = ['열람 신청 승인', r.role].filter(Boolean).join(' · ');
    const ex = await DB.prepare(`SELECT * FROM share_viewers WHERE link_id = ?1 AND phone = ?2`).bind(r.link_id, r.phone).first();
    let vid;
    if (ex) {
      await DB.prepare(`UPDATE share_viewers SET status = 'active', name = ?1, company = ?2, note = COALESCE(note, ?3), updated_at = ?4 WHERE id = ?5`).bind(r.name, r.company, note, now, ex.id).run();
      vid = ex.id;
    } else {
      const ins = await DB.prepare(`INSERT INTO share_viewers (link_id, name, company, phone, last4, status, note, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,'active',?6,?7,?7)`)
        .bind(r.link_id, r.name, r.company, r.phone, r.phone.slice(-4), note, now).run();
      vid = ins.meta.last_row_id;
    }
    await DB.prepare(`UPDATE share_requests SET status = 'approved', viewer_id = ?1, decided_at = ?2, decided_by = ?3 WHERE id = ?4`).bind(vid, now, admin.name || 'admin', r.id).run();
    await upsertContact(DB, { phone: r.phone, name: r.name, company: r.company, role: r.role, source: 'request' });
    const dup = await DB.prepare(`SELECT COUNT(*) n FROM share_viewers WHERE link_id = ?1 AND last4 = ?2 AND status = 'active' AND id != ?3`).bind(r.link_id, r.phone.slice(-4), vid).first();
    await touch(DB, r.link_id);
    return json({ ok: true, viewer_id: vid, last4: r.phone.slice(-4), dup: dup.n });
  }

  if (a === 'regen') {
    const l = await linkById(DB, b.id);
    const code = await uniqueCode(DB);
    await DB.prepare(`UPDATE share_links SET code = ?1, updated_at = ?2 WHERE id = ?3`).bind(code, now, l.id).run();
    await DB.prepare(`DELETE FROM share_sessions WHERE link_id = ?1`).bind(l.id).run();
    return json({ ok: true, code });
  }
  if (a === 'delete') {
    const l = await linkById(DB, b.id);
    const { results: fs = [] } = await DB.prepare(`SELECT id FROM share_files WHERE link_id = ?1`).bind(l.id).all();
    for (const f of fs) await deleteFileChunks(env, f.id, 'sfile');
    await DB.batch(['share_files', 'share_sessions', 'share_viewers', 'share_views', 'share_msgs', 'share_notes', 'share_attempts']
      .map(t => DB.prepare(`DELETE FROM ${t} WHERE link_id = ?1`).bind(l.id)).concat([DB.prepare(`DELETE FROM share_links WHERE id = ?1`).bind(l.id)]));
    return json({ ok: true });
  }
  throw new HttpError('bad_action', 400);
});
