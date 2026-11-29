/**
 * 검색엔진에 바뀐 주소 알리기 (IndexNow) — 관리자
 * POST /api/admin/indexnow {}                          사이트맵의 모든 주소를 보냅니다.
 * POST /api/admin/indexnow {urls:['https://vacancy.co.kr/…']}  고른 주소만 보냅니다.
 *
 * IndexNow 는 네이버·Bing·Yandex 등이 함께 쓰는 규약으로, 한 곳에 보내면 참여 검색엔진이 서로 공유합니다.
 * 그래서 네이버에 먼저 보내고, 실패했을 때만 공용 주소(api.indexnow.org)로 한 번 더 보냅니다.
 * 구글은 IndexNow 를 쓰지 않으므로 서치 콘솔에 등록한 사이트맵으로 알립니다.
 * 키 파일(/{KEY}.txt)은 빌드할 때 public/ 에 만들어집니다. KEY 는 tools/data.py 의 indexnow_key 와 같아야 합니다.
 */
import { handle, json, requireAdmin, readJson } from '../../../lib/server.js';

const KEY = 'd73fbc9b4b782d8320d165ec87b701ae';
const HOST = 'vacancy.co.kr';
const ORIGIN = 'https://' + HOST;
const ENDPOINTS = [
  ['네이버', 'https://searchadvisor.naver.com/indexnow'],
  ['IndexNow 공용', 'https://api.indexnow.org/indexnow'],
];

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readJson(request);
  await requireAdmin(env, request);

  let urls = Array.isArray(b && b.urls) ? b.urls.filter((u) => typeof u === 'string' && u.startsWith(ORIGIN + '/')) : [];
  if (!urls.length) {
    // 사이트맵에서 주소 읽기 (정적 파일)
    const res = await env.ASSETS.fetch(new Request(new URL('/sitemap.xml', request.url)));
    const xml = res.ok ? await res.text() : '';
    urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => u.startsWith(ORIGIN + '/'));
  }
  urls = [...new Set(urls)].slice(0, 1000);
  if (!urls.length) return json({ ok: false, error: 'no_urls' }, 400);

  // 실제 주소(vacancy.co.kr)에서만 보냅니다. 미리보기·시험 환경에서는 보낼 목록만 확인합니다.
  if (new URL(request.url).hostname !== HOST) return json({ ok: true, dry: true, count: urls.length, results: [] });

  const body = JSON.stringify({ host: HOST, key: KEY, keyLocation: ORIGIN + '/' + KEY + '.txt', urlList: urls });
  const results = [];
  for (const [name, endpoint] of ENDPOINTS) {
    let status = 0;
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body });
      status = r.status;
    } catch (e) { /* 연결 실패 → 다음 주소로 */ }
    const ok = status === 200 || status === 202;
    results.push({ name, status, ok });
    if (ok) break;
  }
  return json({ ok: results.some((r) => r.ok), count: urls.length, results });
});
