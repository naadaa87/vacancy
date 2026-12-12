/**
 * 공유 링크에서 하는 일 (4자리 확인을 마친 기기)
 * POST /api/share/act { code, action, ... }
 *   view               — 열람 시작 (30분 안에 다시 열면 같은 열람으로 이어 붙임) → { view_id }
 *   ping {view_id}     — 보고 있는 동안 30초마다 (머문 시간)
 *   zoom|map {view_id} — 사진 확대, 지도 열기 횟수
 *   send {level, floors[], requests[], why[], body} — 관심 표시·문의를 공백에 보내기 (관리자에게 메일). 층 카드의 '문의하기'도 floors 한 개로 이 액션을 씁니다
 *   entry {floor, name, phone, body} — 층별 입점 신청 (이름·브랜드, 연락처, 신청 내용 → 관리자에게 메일)
 *   memo {body}        — 내 메모 저장 (공백은 볼 수 없음)
 *   logout             — 이 기기에서 닫기
 * 관리자 미리보기에서는 아무것도 기록하지 않습니다.
 */
import { handle, readJson, json, HttpError, nowIso, clip } from '../../../lib/server.js';
import { shareCtx, threadOf, cookieName, LEVELS, REQUESTS, WHY, mailAdmin, viewerLabel, toId } from '../../../lib/share.js';
import { normPhone } from '../../../lib/center.js';

const pickList = (v, list) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(x => list.includes(x)))];

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const ctx = await shareCtx(env, request, b.code);
  const { DB, link, viewer, preview } = ctx;
  if (b.action === 'logout') {
    const clear = `${cookieName(link.code)}=; Path=/; SameSite=Lax; HttpOnly; Max-Age=0`;
    if (viewer) await DB.prepare(`DELETE FROM share_sessions WHERE link_id = ?1 AND viewer_id = ?2`).bind(link.id, viewer.id).run();
    return json({ ok: true }, 200, { 'Set-Cookie': clear });
  }
  if (preview || !viewer) return json({ ok: true, preview: true });
  const now = nowIso();

  if (b.action === 'view') {
    const recent = await DB.prepare(`SELECT id FROM share_views WHERE viewer_id = ?1 AND link_id = ?2 AND last_at > ?3 ORDER BY id DESC LIMIT 1`)
      .bind(viewer.id, link.id, new Date(Date.now() - 30 * 60e3).toISOString()).first();
    let id;
    if (recent) { id = recent.id; await DB.prepare(`UPDATE share_views SET last_at = ?1 WHERE id = ?2`).bind(now, id).run(); }
    else {
      const r = await DB.prepare(`INSERT INTO share_views (link_id, viewer_id, started_at, last_at, ua) VALUES (?1,?2,?3,?3,?4)`).bind(link.id, viewer.id, now, clip(request.headers.get('User-Agent'), 200)).run();
      id = r.meta.last_row_id;
      await DB.prepare(`UPDATE share_viewers SET views = COALESCE(views, 0) + 1 WHERE id = ?1`).bind(viewer.id).run();
    }
    await DB.prepare(`UPDATE share_viewers SET last_at = ?1 WHERE id = ?2`).bind(now, viewer.id).run();
    return json({ ok: true, view_id: id });
  }
  if (b.action === 'ping' || b.action === 'zoom' || b.action === 'map') {
    const v = await DB.prepare(`SELECT id, started_at FROM share_views WHERE id = ?1 AND viewer_id = ?2`).bind(toId(b.view_id) || 0, viewer.id).first();
    if (!v) return json({ ok: true });
    if (Date.now() - new Date(v.started_at).getTime() > 6 * 36e5) return json({ ok: true });
    const col = b.action === 'zoom' ? ', zooms = zooms + 1' : b.action === 'map' ? ', maps = maps + 1' : '';
    await DB.prepare(`UPDATE share_views SET last_at = ?1${col} WHERE id = ?2`).bind(now, v.id).run();
    await DB.prepare(`UPDATE share_viewers SET last_at = ?1 WHERE id = ?2`).bind(now, viewer.id).run();
    return json({ ok: true });
  }
  if (b.action === 'send') {
    const level = LEVELS.includes(b.level) ? b.level : '';
    const floors = (Array.isArray(b.floors) ? b.floors : []).map(x => clip(x, 12)).filter(Boolean).slice(0, 20);
    const requests = pickList(b.requests, REQUESTS);
    const why = level === '이번엔 패스' ? pickList(b.why, WHY) : [];
    const body = clip(b.body, 2000);
    if (!level && !floors.length && !requests.length && !body) throw new HttpError('validation', 422, { message: '관심 정도나 요청, 내용 가운데 하나는 골라 주세요.' });
    const day = new Date(Date.now() - 864e5).toISOString();
    const cnt = await DB.prepare(`SELECT COUNT(*) n FROM share_msgs WHERE viewer_id = ?1 AND author = 'viewer' AND created_at > ?2`).bind(viewer.id, day).first();
    if (cnt.n >= 20) throw new HttpError('too_many', 429, { message: '오늘 보낼 수 있는 횟수를 넘었습니다. 전화로 연락해 주세요.' });
    const meta = { level, floors, requests, why };
    const r = await DB.prepare(`INSERT INTO share_msgs (link_id, viewer_id, thread, author, kind, body, meta, created_at) VALUES (?1,?2,?3,'viewer','message',?4,?5,?6)`)
      .bind(link.id, viewer.id, threadOf(viewer), body, JSON.stringify(meta), now).run();
    if (level) await DB.prepare(`UPDATE share_viewers SET level = ?1, level_at = ?2 WHERE id = ?3`).bind(level, now, viewer.id).run();
    await mailAdmin(env, request, link, level === '적극 검토' || requests.includes('현장 답사') ? '공유 링크 문의 (우선 확인)' : '공유 링크 문의', [
      `${viewerLabel(viewer)} 님 (${viewer.phone})`,
      level ? '관심도: ' + level : '', floors.length ? '관심 층: ' + floors.join(', ') : '', why.length ? '맞지 않는 점: ' + why.join(', ') : '',
      requests.length ? '요청: ' + requests.join(', ') : '', body ? '내용: ' + body : '',
    ]);
    return json({ ok: true, id: r.meta.last_row_id, at: now });
  }
  if (b.action === 'entry') {
    const floor = clip(b.floor, 12);
    const name = clip(b.name, 60);
    const phone = normPhone(b.phone);
    const body = clip(b.body, 2000);
    if (!name) throw new HttpError('validation', 422, { message: '이름 또는 브랜드를 적어 주세요.' });
    if (!/^0\d{8,10}$/.test(phone)) throw new HttpError('validation', 422, { message: '연락처를 확인해 주세요.' });
    if (!body) throw new HttpError('validation', 422, { message: '신청 내용을 적어 주세요.' });
    const day = new Date(Date.now() - 864e5).toISOString();
    const cnt = await DB.prepare(`SELECT COUNT(*) n FROM share_msgs WHERE viewer_id = ?1 AND author = 'viewer' AND created_at > ?2`).bind(viewer.id, day).first();
    if (cnt.n >= 20) throw new HttpError('too_many', 429, { message: '오늘 보낼 수 있는 횟수를 넘었습니다. 전화로 연락해 주세요.' });
    const meta = { entry: true, floors: floor ? [floor] : [], brand: name, phone };
    const r = await DB.prepare(`INSERT INTO share_msgs (link_id, viewer_id, thread, author, kind, body, meta, created_at) VALUES (?1,?2,?3,'viewer','entry',?4,?5,?6)`)
      .bind(link.id, viewer.id, threadOf(viewer), body, JSON.stringify(meta), now).run();
    // 입점 신청은 가장 적극적인 반응으로 봅니다
    await DB.prepare(`UPDATE share_viewers SET level = '적극 검토', level_at = ?1 WHERE id = ?2`).bind(now, viewer.id).run();
    await mailAdmin(env, request, link, '공유 링크 입점 신청 (우선 확인)', [
      `${viewerLabel(viewer)} 님 (${viewer.phone})`,
      floor ? '신청 층: ' + floor : '', '이름·브랜드: ' + name, '연락처: ' + phone, '신청 내용: ' + body,
    ]);
    return json({ ok: true, id: r.meta.last_row_id, at: now, meta });
  }
  if (b.action === 'memo') {
    const body = clip(b.body, 4000);
    await DB.prepare(`INSERT INTO share_notes (link_id, viewer_id, body, updated_at) VALUES (?1,?2,?3,?4)
      ON CONFLICT (link_id, viewer_id) DO UPDATE SET body = excluded.body, updated_at = excluded.updated_at`).bind(link.id, viewer.id, body, now).run();
    return json({ ok: true, at: now });
  }
  throw new HttpError('bad_action', 400);
});
