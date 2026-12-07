/**
 * GET /api/partners/public — 홈페이지 '함께 운영하는 파트너'에 보일 이름 (로그인 없이)
 *
 * 제휴 파트너 대장에서 상태가 '제휴 확정'이고, 관리자가 '홈페이지 공개 허용'을 켠 곳만 돌려줍니다.
 * 후보·연락 중·협의 중인 곳, 공개를 켜지 않은 확정 파트너는 이름도 건수도 나가지 않습니다.
 * 내보내는 값은 공개용 이름과 넓은 분류(참여 형태)뿐입니다. 연락처·조건·메모는 넣지 않습니다.
 */
import { json, hasDb } from '../../../lib/server.js';
import { cdb } from '../../../lib/center.js';
import { TRACKS, PUBLIC_FIELD } from '../../../lib/retail.js';

export async function onRequestGet({ env }) {
  const headers = { 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' };
  if (!hasDb(env)) return json({ ok: true, items: [] }, 200, headers);
  try {
    const DB = await cdb(env);
    const { results = [] } = await DB.prepare(`SELECT name, public_name, public_note, deal, track FROM retail_partners
      WHERE status = 'confirmed' AND show_public = 1 ORDER BY COALESCE(confirmed_at, created_at) LIMIT 60`).all();
    const items = results.map(r => ({
      name: String(r.public_name || r.name || '').slice(0, 80),
      field: PUBLIC_FIELD(r.deal),
      track: (TRACKS[r.track] || {}).label || '',
      note: r.public_note ? String(r.public_note).slice(0, 200) : '',
    })).filter(x => x.name);
    return json({ ok: true, items }, 200, headers);
  } catch (_) {
    return json({ ok: true, items: [] }, 200, headers);
  }
}
