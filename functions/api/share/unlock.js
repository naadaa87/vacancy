/**
 * 휴대폰 번호 뒤 4자리로 열기
 * POST /api/share/unlock { code, pin, agree, viewer_id? }
 * - 같은 링크에서 같은 기기(IP)가 15분 안에 5번 틀리면 15분 잠금, 링크 전체로 1시간에 30번 틀리면 1시간 잠금
 * - 같은 4자리를 가진 열람자가 둘 이상이면 가린 이름(김*수) 중에서 고르게 합니다
 */
import { handle, readJson, json, HttpError, nowIso } from '../../../lib/server.js';
import { sdb, findLink, linkState, createViewerSession, maskName, ipOf, mailAdmin, viewerLabel } from '../../../lib/share.js';

const IP_MAX = 5, IP_MIN = 15, LINK_MAX = 30;

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const DB = await sdb(env);
  const link = await findLink(DB, b.code);
  const st = linkState(link);
  if (st !== 'active') throw new HttpError(st, st === 'paused' ? 423 : 410);
  const pin = String(b.pin || '').replace(/\D/g, '');
  if (!/^\d{4}$/.test(pin)) throw new HttpError('validation', 422, { message: '숫자 4자리를 입력해 주세요.' });
  if (!b.agree) throw new HttpError('agree_required', 422, { message: '안내 문구에 동의해 주세요.' });

  const ip = ipOf(request);
  const t15 = new Date(Date.now() - IP_MIN * 60e3).toISOString(), t60 = new Date(Date.now() - 60 * 60e3).toISOString();
  const [ipFails, linkFails] = await Promise.all([
    DB.prepare(`SELECT COUNT(*) n, MIN(at) first FROM share_attempts WHERE link_id = ?1 AND ip = ?2 AND ok = 0 AND at > ?3`).bind(link.id, ip, t15).first(),
    DB.prepare(`SELECT COUNT(*) n FROM share_attempts WHERE link_id = ?1 AND ok = 0 AND at > ?2`).bind(link.id, t60).first(),
  ]);
  if (linkFails.n >= LINK_MAX) throw new HttpError('link_locked', 429, { message: '잘못된 입력이 많아 잠시 잠갔습니다. 1시간 뒤에 다시 시도하시거나 공유해 드린 담당자에게 알려 주세요.' });
  if (ipFails.n >= IP_MAX) {
    const left = Math.max(1, Math.ceil((new Date(ipFails.first).getTime() + IP_MIN * 60e3 - Date.now()) / 60e3));
    throw new HttpError('locked_out', 429, { minutes: left, message: `${IP_MAX}번 틀려 잠시 잠겼습니다. ${left}분 뒤에 다시 시도해 주세요.` });
  }

  const { results: matches = [] } = await DB.prepare(`SELECT * FROM share_viewers WHERE link_id = ?1 AND last4 = ?2 AND status = 'active' ORDER BY id`).bind(link.id, pin).all();
  if (!matches.length) {
    await DB.prepare(`INSERT INTO share_attempts (link_id, ip, ok, at) VALUES (?1,?2,0,?3)`).bind(link.id, ip, nowIso()).run();
    if (linkFails.n + 1 === LINK_MAX) await mailAdmin(env, request, link, '공유 링크 잠김', ['한 시간 안에 잘못된 4자리 입력이 30번 들어와 링크를 1시간 잠갔습니다.', '링크가 퍼졌을 수 있으니 확인해 주세요. 필요하면 관리자 화면에서 링크 주소를 새로 만들 수 있습니다.']);
    const left = IP_MAX - ipFails.n - 1;
    throw new HttpError('wrong_pin', 401, { left, message: left > 0 ? `등록된 번호가 아닙니다. (남은 시도 ${left}번)` : `${IP_MAX}번 틀려 ${IP_MIN}분 동안 잠겼습니다.` });
  }
  let v = matches[0];
  if (matches.length > 1) {
    const pickId = +b.viewer_id || 0;
    v = matches.find(m => m.id === pickId);
    if (!v) return json({ ok: false, error: 'choose', message: '같은 번호가 여러 분 등록되어 있습니다. 본인을 골라 주세요.', choices: matches.map(m => ({ id: m.id, label: maskName(m.name) + (m.company ? ' · ' + m.company : '') })) }, 409);
  }
  const now = nowIso();
  await DB.prepare(`INSERT INTO share_attempts (link_id, ip, ok, at) VALUES (?1,?2,1,?3)`).bind(link.id, ip, now).run();
  const first = !v.first_at;
  await DB.prepare(`UPDATE share_viewers SET agreed_at = COALESCE(agreed_at, ?1), first_at = COALESCE(first_at, ?1), updated_at = ?1 WHERE id = ?2`).bind(now, v.id).run();
  const cookie = await createViewerSession(DB, request, link, v);
  // 오래된 시도 기록 정리 (7일)
  await DB.prepare(`DELETE FROM share_attempts WHERE at < ?1`).bind(new Date(Date.now() - 7 * 864e5).toISOString()).run();
  if (first) await mailAdmin(env, request, link, '공유 링크 첫 열람', [`${viewerLabel(v)} 님이 처음 열었습니다.`]);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
});
