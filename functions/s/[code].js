/**
 * 파트너 공유 링크 주소: https://vacancy.co.kr/s/코드
 * 같은 화면(share.html)을 보여 주고, 화면이 주소의 코드로 내용을 불러옵니다.
 * 검색엔진 수집·주소 전달(Referer)·캐시를 막습니다.
 */
export async function onRequestGet({ request, env, params }) {
  const code = String(params.code || '').toLowerCase();
  if (!/^[a-z2-9]{6,16}$/.test(code)) return new Response('Not found', { status: 404 });
  const res = await env.ASSETS.fetch(new Request(new URL('/share', request.url), request));
  const h = new Headers(res.headers);
  h.set('Cache-Control', 'no-store');
  h.set('X-Robots-Tag', 'noindex, nofollow');
  h.set('Referrer-Policy', 'no-referrer');
  return new Response(res.body, { status: res.status, headers: h });
}
