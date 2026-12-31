// 최시준 통합 관리자 로그인 — 표 확인 (사이트 공통 파일)
// · choisijun.com 관리자로 로그인한 사람만 /go 에서 60초짜리 표를 받을 수 있고, 여기서는 그 표가 진짜인지 확인만 합니다.
// · 이 파일에는 비밀 값이 없습니다. 확인용 공개 키는 choisijun.com 에서 받아 옵니다.
// · 표가 맞지 않거나 확인하지 못하면 false → 원래 로그인 화면이 그대로 나옵니다.
const KEY_URL = 'https://choisijun.com/api/sso/key';
const KEY_TTL = 5 * 60000;
let cached = null;   // { at, key }

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function publicKey(fresh) {
  if (!fresh && cached && Date.now() - cached.at < KEY_TTL) return cached.key;
  const r = await fetch(KEY_URL, { headers: { accept: 'application/json' }, redirect: 'manual' });
  if (!r.ok) throw new Error('sso key ' + r.status);
  const { key: jwk } = await r.json();
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  cached = { at: Date.now(), key };
  return key;
}

/** 폼으로 받은 표(ticket)가 이 사이트(aud)용이고 아직 쓸 수 있는지 */
export async function ssoTicketOk(request, aud) {
  try {
    if (request.method !== 'POST' || Number(request.headers.get('content-length') || 0) > 4000) return false;
    const ticket = String((await request.formData()).get('ticket') || '');
    const m = ticket.match(/^([\w-]{20,1000})\.([\w-]{80,100})$/);
    if (!m) return false;
    const data = JSON.parse(new TextDecoder().decode(bytes(m[1])));
    const now = Date.now();
    if (data.aud !== aud || !(data.exp > now) || data.exp > now + 120000) return false;
    const check = (key) => crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(m[2]), new TextEncoder().encode('sso.' + m[1]));
    const had = cached;
    if (await check(await publicKey(false))) return true;
    return had ? await check(await publicKey(true)) : false;   // 키가 바뀌었을 수 있으니 한 번만 새로 받아 확인
  } catch (e) { return false; }
}

/** 확인이 끝난 뒤 관리자 화면으로 보내기 (cookies 가 비면 원래 로그인 화면이 나옵니다) */
export function ssoGo(path, cookies = []) {
  const headers = new Headers({ location: path, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });
  for (const c of [].concat(cookies)) headers.append('set-cookie', c);
  return new Response(null, { status: 303, headers });
}
