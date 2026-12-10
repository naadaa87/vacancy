/**
 * 파트너 공유 링크 주소: https://vacancy.co.kr/s/코드
 * 같은 화면(share.html)을 보여 주고, 화면이 주소의 코드로 내용을 불러옵니다.
 * 검색엔진 수집·주소 전달(Referer)·캐시를 막습니다.
 * 카톡 미리보기·탭 제목에는 지역(시·구)만 넣습니다. 건물명·주소는 4자리를 넣은 뒤에만 보입니다.
 */
import { sdb, linkRegion, parseJson } from '../../lib/share.js';

const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function onRequestGet({ request, env, params }) {
  const code = String(params.code || '').toLowerCase();
  if (!/^[a-z2-9]{6,16}$/.test(code)) return new Response('Not found', { status: 404 });
  const res = await env.ASSETS.fetch(new Request(new URL('/share', request.url), request));
  let body = await res.text();
  try {
    const DB = await sdb(env);
    const link = await DB.prepare(`SELECT content FROM share_links WHERE code = ?1`).bind(code).first();
    const region = link ? linkRegion(parseJson(link.content, {})) : '';
    if (region) {
      const r = escHtml(region);
      body = body
        .replace('<title>공백 · 파트너 전용 공간 정보</title>', `<title>${r} 공간 정보 · 공백 파트너 전용</title>`)
        .replace('<meta property="og:title" content="공백 · 파트너 전용 공간 정보">', `<meta property="og:title" content="[${r}] 공백 · 파트너 전용 공간 정보">`)
        .replace('<meta property="og:description" content="공유받은 분의 휴대폰 번호 뒤 4자리로 열람합니다.">', `<meta property="og:description" content="${r} 공실 정보입니다. 공유받은 분의 휴대폰 번호 뒤 4자리로 열람합니다.">`);
    }
  } catch (_) { /* 지역을 못 넣어도 화면은 그대로 보여 줌 */ }
  const h = new Headers(res.headers);
  h.set('Cache-Control', 'no-store');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  h.set('Referrer-Policy', 'no-referrer');
  h.delete('Content-Length');
  return new Response(body, { status: res.status, headers: h });
}
