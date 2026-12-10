/**
 * 열람 신청 (링크를 받았지만 열람자로 등록되지 않은 분)
 * POST /api/share/apply { code, name, company, role, phone, message, agree }
 * → 관리자에게 메일·배지 알림, 관리자가 승인하면 그 번호 뒤 4자리로 열 수 있습니다.
 * 같은 기기에서 하루 5건까지. 이미 등록된 번호인지 여부는 알려 주지 않습니다.
 */
import { handle, readJson, json, HttpError, nowIso, clip } from '../../../lib/server.js';
import { normPhone } from '../../../lib/center.js';
import { sdb, findLink, linkState, ipOf, mailAdmin, upsertContact, linkRegion, parseJson } from '../../../lib/share.js';

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  const DB = await sdb(env);
  const link = await findLink(DB, b.code);
  const st = linkState(link);
  if (st !== 'active') throw new HttpError(st, st === 'paused' ? 423 : 410);
  const name = clip(b.name, 40), company = clip(b.company, 60), role = clip(b.role, 40), message = clip(b.message, 1000);
  const phone = normPhone(b.phone);
  if (!name) throw new HttpError('validation', 422, { message: '이름을 적어 주세요.' });
  if (!company) throw new HttpError('validation', 422, { message: '소속(회사·브랜드)을 적어 주세요.' });
  if (!role) throw new HttpError('validation', 422, { message: '역할을 골라 주세요.' });
  if (!/^01\d{8,9}$/.test(phone)) throw new HttpError('validation', 422, { message: '휴대폰 번호를 확인해 주세요. 승인되면 이 번호 뒤 4자리로 엽니다.' });
  if (!b.agree) throw new HttpError('agree_required', 422, { message: '개인정보 수집·이용에 동의해 주세요.' });

  const ip = ipOf(request), now = nowIso();
  const day = new Date(Date.now() - 864e5).toISOString();
  const cnt = await DB.prepare(`SELECT COUNT(*) n FROM share_requests WHERE link_id = ?1 AND ip = ?2 AND created_at > ?3`).bind(link.id, ip, day).first();
  if (cnt.n >= 5) throw new HttpError('too_many', 429, { message: '오늘 신청할 수 있는 횟수를 넘었습니다. 링크를 보내 준 담당자에게 연락해 주세요.' });

  const pending = await DB.prepare(`SELECT id FROM share_requests WHERE link_id = ?1 AND phone = ?2 AND status = 'pending'`).bind(link.id, phone).first();
  if (pending) {
    await DB.prepare(`UPDATE share_requests SET name = ?1, company = ?2, role = ?3, message = ?4, ip = ?5, created_at = ?6 WHERE id = ?7`)
      .bind(name, company, role, message || null, ip, now, pending.id).run();
  } else {
    await DB.prepare(`INSERT INTO share_requests (link_id, name, company, role, phone, message, status, ip, created_at) VALUES (?1,?2,?3,?4,?5,?6,'pending',?7,?8)`)
      .bind(link.id, name, company, role, phone, message || null, ip, now).run();
  }
  await upsertContact(DB, { phone, name, company, role, source: 'request' });
  if (!pending) {
    const already = await DB.prepare(`SELECT status FROM share_viewers WHERE link_id = ?1 AND phone = ?2`).bind(link.id, phone).first();
    await mailAdmin(env, request, link, '공유 링크 열람 신청', [
      `${name} · ${company} (${role})`, `연락처: ${phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3')}`,
      message ? '문의: ' + message : '', already ? `※ 이미 열람자로 등록된 번호입니다 (${already.status === 'active' ? '열람 가능' : '중지'}).` : '',
      '관리자 화면의 ‘열람 신청’에서 승인하면 이 번호 뒤 4자리로 열 수 있습니다.',
    ]);
  }
  return json({ ok: true, region: linkRegion(parseJson(link.content, {})) });
});
