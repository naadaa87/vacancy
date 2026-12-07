/**
 * POST /api/contact — 접수 (세 가지 양식)
 *   form=owner  : 건물주 공간 검토 요청 (/contact)       목표·지역·관계·회신 수단 하나
 *   form=tenant : 출점·운영 조건 등록 (/partners/apply)  회사·참여 방식·희망 권역·조건
 *   form=refer  : 공간·프로젝트 소개 (/partners/refer)   소개 주체·건물주 참여 의사·공개 가능 범위
 *   form 없음   : 예전 문의 양식 (캐시된 페이지 호환)
 * 저장이 먼저입니다. 저장에 성공해야 접수번호를 돌려주고, 알림 메일이 실패해도 접수는 유지합니다(진행 기록에 실패를 남김).
 * client_key 가 같으면 같은 접수로 봅니다 (응답이 끊겨 다시 보내도 한 건).
 * 설정(Cloudflare Pages > Settings): D1 바인딩 DB, 메일(RESEND_API_KEY 또는 Gmail). 둘 다 없으면 화면에서 '이메일로 보내기'로 대체 안내합니다.
 */
import { json, fail, esc, clip, isEmail, nowIso, hasDb, db, currentUser, sendMail, sendPersonalMail, mailConfigured, mailLayout, siteOrigin, LABEL, addNote } from '../../lib/server.js';

const RECEIPT_CHARS = 'ACDEFGHJKLMNPQRTUVWXY3479';
function receiptNo(kind) {
  const d = new Date(Date.now() + 9 * 36e5).toISOString().slice(2, 10).replace(/-/g, '');
  const a = new Uint8Array(4); crypto.getRandomValues(a);
  return `${kind === 'owner' ? 'Q' : 'P'}-${d}-${[...a].map(x => RECEIPT_CHARS[x % RECEIPT_CHARS.length]).join('')}`;
}
const digits = s => String(s || '').replace(/\D/g, '');

// 양식별 입력 정리와 검사. 돌려주는 값: { d(공통 칸), extra(양식 전용), fields(오류 칸) }
function shape(form, body) {
  const g = (k, n = 300) => clip(body[k], n);
  const fields = [];
  const reply = g('reply_via', 10) === 'phone' ? 'phone' : 'email';
  const d = { name: g('name', 80), phone: g('phone', 40), email: g('email', 120), message: g('message', 4000), agree: g('agree', 5), marketing: g('marketing', 5), source: g('source', 200), page: g('page', 300) };
  if (!d.name) fields.push('name');
  if (reply === 'email' ? !isEmail(d.email) : digits(d.phone).length < 9) fields.push(reply);
  if (d.email && !isEmail(d.email)) fields.push('email');
  if (d.phone && digits(d.phone).length < 9) fields.push('phone');
  if (d.agree !== 'yes') fields.push('agree');
  d.reply_via = reply;
  let extra = {};
  if (form === 'owner') {
    d.goal = LABEL.goal[g('goal', 20)] ? g('goal', 20) : '';
    d.relation = LABEL.relation[g('relation', 20)] ? g('relation', 20) : '';
    d.type = d.goal || 'undecided';
    d.role = d.relation === 'owner' ? 'owner' : d.relation === 'agent' ? 'agent' : 'other';
    const region = g('region', 80), detail = g('address_detail', 200);
    d.address = [region, detail].filter(Boolean).join(' ');
    d.floor_area = [g('floor', 40), g('area', 40)].filter(Boolean).join(' · ');
    d.status = g('space_state', 300);
    d.conditions = [g('timeline', 100) && '목표 시기: ' + g('timeline', 100), g('tried', 300) && '해본 일: ' + g('tried', 300)].filter(Boolean).join(' / ');
    if (!d.goal) fields.push('goal');
    if (!d.relation) fields.push('relation');
    if (!region) fields.push('region');
    extra = { region, address_detail: detail, floor: g('floor', 40), area: g('area', 40), space_state: g('space_state', 300), timeline: g('timeline', 100), tried: g('tried', 300) };
  } else if (form === 'tenant') {
    d.type = 'tenant';
    d.role = LABEL.role[g('role', 20)] ? g('role', 20) : 'operator';
    const org = g('org', 120);
    d.address = g('regions', 300);
    d.floor_area = [g('area_min', 20), g('area_max', 20)].some(Boolean) ? `${g('area_min', 20) || '?'}~${g('area_max', 20) || '?'}㎡` : '';
    d.status = g('concept', 300);
    const dealPref = LABEL.deal_pref[g('deal_pref', 20)] ? g('deal_pref', 20) : '';
    d.conditions = [dealPref && '희망 방식: ' + LABEL.deal_pref[dealPref], g('essentials', 600), g('cost_share', 300) && '비용 분담: ' + g('cost_share', 300)].filter(Boolean).join(' / ');
    if (!org) fields.push('org');
    if (!LABEL.mode[g('mode', 20)]) fields.push('mode');
    if (!d.address) fields.push('regions');
    extra = { org, contact: d.name, mode: g('mode', 20), concept: g('concept', 300), regions: g('regions', 300), space_types: g('space_types', 300), area_min: g('area_min', 20), area_max: g('area_max', 20),
      start: g('start', 100), essentials: g('essentials', 1000), cost_share: g('cost_share', 500), links: g('links', 1000),
      deal_pref: dealPref, deal_pref_label: dealPref ? LABEL.deal_pref[dealPref] : '' };
  } else if (form === 'refer') {
    d.type = 'partner';
    d.role = LABEL.role[g('role', 20)] ? g('role', 20) : 'broker';
    d.relation = LABEL.relation[g('relation', 20)] ? g('relation', 20) : '';
    d.address = g('region', 200);
    d.floor_area = g('space_summary', 200);
    d.status = g('owner_will', 60);
    d.conditions = g('share_scope', 300);
    if (!d.relation) fields.push('relation');
    if (!d.address) fields.push('region');
    if (!g('owner_will', 60)) fields.push('owner_will');
    extra = { org: g('org', 120), region: d.address, space_summary: d.floor_area, owner_will: g('owner_will', 60), share_scope: d.conditions };
  } else {
    // 예전 양식
    for (const k of ['role', 'type', 'address', 'floor_area', 'status', 'conditions']) d[k] = g(k);
    if (!d.type) fields.push('type');
    if (!d.address) fields.push('address');
    if (!d.message) fields.push('message');
    if (!isEmail(d.email)) fields.push('email');
    if (digits(d.phone).length < 9) fields.push('phone');
  }
  return { d, extra, fields: [...new Set(fields)] };
}

export async function onRequestPost({ request, env }) {
  let body;
  try {
    const ct = request.headers.get('content-type') || '';
    body = ct.includes('application/json') ? await request.json() : Object.fromEntries((await request.formData()).entries());
  } catch { return fail('bad_request', 400); }
  if (body.website) return json({ ok: true }); // 허니팟

  const form = ['owner', 'tenant', 'refer'].includes(body.form) ? body.form : null;
  const { d, extra, fields } = shape(form, body);
  if (fields.length) return fail('validation', 422, { fields });
  const ckey = /^[A-Za-z0-9_-]{12,64}$/.test(String(body.client_key || '')) ? String(body.client_key) : null;

  const now = nowIso();
  const ip = request.headers.get('CF-Connecting-IP') || '';
  const ua = clip(request.headers.get('User-Agent'), 200);
  const kind = form || 'owner';

  // 1) 저장 (같은 client_key 면 이미 받은 접수를 돌려줍니다)
  let saved = false, id = null, user = null, receipt = null;
  if (hasDb(env)) {
    try {
      const DB = await db(env);
      if (ckey) {
        const ex = await DB.prepare(`SELECT id, receipt FROM inquiries WHERE client_key = ?1`).bind(ckey).first();
        if (ex) return json({ ok: true, id: ex.id, receipt: ex.receipt, saved: true, duplicate: true });
      }
      user = await currentUser(env, request);
      receipt = receiptNo(kind);
      const r = await DB.prepare(
        `INSERT INTO inquiries (created_at, user_id, name, role, phone, email, type, address, floor_area, status, conditions, message, marketing, source, page, ip, user_agent, stage,
          receipt, client_key, kind, goal, relation, reply_via, extra)
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,'new',?18,?19,?20,?21,?22,?23,?24)`
      ).bind(now, user ? user.id : null, d.name, d.role || null, d.phone || '', d.email || '', d.type, d.address || '', d.floor_area || null, d.status || null, d.conditions || null, d.message || '',
        d.marketing === 'yes' ? 1 : 0, d.source, d.page, ip, ua, receipt, ckey, kind, d.goal || null, d.relation || null, d.reply_via, Object.keys(extra).length ? JSON.stringify(extra) : null).run();
      saved = true; id = r.meta.last_row_id;
    } catch (e) {
      // 동시에 같은 키로 두 번 들어온 경우
      if (ckey && /UNIQUE/i.test(String(e && e.message))) {
        try { const ex = await (await db(env)).prepare(`SELECT id, receipt FROM inquiries WHERE client_key = ?1`).bind(ckey).first(); if (ex) return json({ ok: true, id: ex.id, receipt: ex.receipt, saved: true, duplicate: true }); } catch (_) {}
      }
      console.error('inquiry save', e);
    }
  }

  // 2) 담당자 알림 + 접수 확인 메일 (이메일을 남긴 경우)
  let mailed = false, confirmed = false;
  if (mailConfigured(env)) {
    const to = env.CONTACT_TO || 'spaceblank0100@gmail.com';
    const kindLabel = LABEL.kind[kind];
    const typeLabel = LABEL.type[d.type] || d.type;
    const rows = form === 'tenant'
      ? [['회사·브랜드', extra.org], ['담당자', d.name], ['참여 방식', LABEL.mode[extra.mode]], ['역할', LABEL.role[d.role]], ['희망 권역', extra.regions], ['공간 유형', extra.space_types], ['면적', d.floor_area],
        ['개시 희망', extra.start], ['콘셉트·업종', extra.concept], ['필수 조건', extra.essentials], ['투자·운영비 분담', extra.cost_share], ['사례 링크', extra.links]]
      : form === 'refer'
      ? [['소개하는 분', d.name + (extra.org ? ' · ' + extra.org : '')], ['역할', LABEL.role[d.role]], ['건물주와 관계', LABEL.relation[d.relation]], ['지역', d.address], ['공간 요약', extra.space_summary],
        ['건물주 참여 의사', extra.owner_will], ['공유 가능한 범위', extra.share_scope]]
      : form === 'owner'
      ? [['검토 목표', LABEL.goal[d.goal]], ['신청자', d.name + ' (' + (LABEL.relation[d.relation] || '') + ')'], ['지역', d.address], ['층·면적', d.floor_area], ['현재 상태', d.status], ['목표 시기·해본 일', d.conditions]]
      : [['이름 / 소속', d.name], ['구분', LABEL.role[d.role] || d.role], ['문의 유형', typeLabel], ['공간 주소', d.address], ['층수 · 전용면적', d.floor_area], ['현재 용도 · 상태', d.status], ['임대조건 · 공실기간 · 예산', d.conditions]];
    rows.push(['회신 수단', d.reply_via === 'phone' ? '전화' : '이메일'], ['연락처', d.phone], ['이메일', d.email], ['마케팅 수신 동의', d.marketing === 'yes' ? '예' : '아니오'],
      ['회원 여부', user ? `회원 (${user.email})` : '비회원'], ['유입 경로', d.source], ['접수 시각', now], ['접수번호', receipt || '-']);
    const table = `<table style="border-collapse:collapse">${rows.filter(r => r[1]).map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#7a8087;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0">${esc(v)}</td></tr>`).join('')}</table>`;
    mailed = await sendMail(env, {
      to, replyTo: d.email || undefined,
      subject: `[공백 ${form ? kindLabel : '문의'}] ${form === 'tenant' ? extra.org : d.name} · ${form === 'tenant' ? LABEL.mode[extra.mode] : typeLabel} · ${d.address}`,
      html: mailLayout(`새 접수 — ${form ? kindLabel : typeLabel}`, `${table}${d.message ? `<h3 style="margin:18px 0 6px">남긴 내용</h3><pre style="white-space:pre-wrap;font:inherit;background:#f4f5f3;padding:12px;border-radius:6px">${esc(d.message)}</pre>` : ''}
        ${d.email ? `<p style="color:#7a8087;font-size:12px">이 메일에 답장하면 접수자(${esc(d.email)})에게 바로 회신됩니다.</p>` : `<p style="color:#7a8087;font-size:12px">이메일 없이 전화 회신을 원했습니다: ${esc(d.phone)}</p>`}
        ${saved ? `<p><a href="${siteOrigin(env, request)}/admin#/inquiry/${id}" style="display:inline-block;background:#0b2138;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none;font-weight:600">관리자 화면에서 처리하기</a></p>` : ''}`),
      text: rows.filter(r => r[1]).map(([k, v]) => `${k}: ${v}`).join('\n') + (d.message ? '\n\n남긴 내용:\n' + d.message : ''),
    });
    if (mailed && d.email && env.SEND_CONFIRMATION !== 'off') {
      const tenant = form === 'tenant', refer = form === 'refer';
      const lead = tenant ? '보내주신 출점·운영 조건을 등록했습니다. 조건이 맞는 공간을 검토할 때 담당자가 연락드립니다. 특정 공간을 약속드리는 단계는 아니며, 공간마다 필수 조건을 확인한 뒤 제안드립니다.'
        : refer ? '소개해 주신 공간 정보를 받았습니다. 건물주의 참여 의사와 의뢰 권한을 확인한 뒤 다음 절차를 안내드리겠습니다.'
        : '보내주신 내용을 확인한 뒤 영업일 기준 2~3일 안에 1차 검토 방향을 회신드리겠습니다. 사진이나 도면이 필요하면 담당자가 제출 방법을 따로 안내드립니다.';
      confirmed = await sendPersonalMail(env, {
        to: d.email, replyTo: to,
        subject: `[공백] ${tenant ? '출점·운영 조건이 등록되었습니다' : refer ? '공간 소개를 받았습니다' : '검토 요청을 받았습니다'}`,
        html: mailLayout(tenant ? '출점·운영 조건 등록 완료' : refer ? '공간 소개를 받았습니다' : '검토 요청을 받았습니다', `<p>${esc(d.name)}님, 공백입니다.</p><p>${esc(lead)}</p>
          <p style="background:#f4f5f3;padding:12px;border-radius:6px;font-size:14px">접수번호: <b>${esc(receipt || '-')}</b><br>${tenant ? '희망 권역' : '지역'}: ${esc(d.address)}</p>
          <p style="color:#7a8087;font-size:13px">접수번호는 문의하실 때 알려 주시면 빠르게 찾을 수 있습니다. 접수번호만으로 진행 내용을 열람할 수는 없습니다.</p>`),
        text: `${d.name}님, 공백입니다.\n${lead}\n접수번호: ${receipt || '-'}`,
      });
    }
  }
  // 저장은 됐는데 알림이 안 나갔으면 진행 기록에 남겨 담당자가 직접 회신하도록 합니다
  if (saved && !mailed) { try { await addNote(env, id, 'note', '알림 메일을 보내지 못했습니다. 접수 내용을 확인하고 직접 회신해 주세요.', '시스템'); } catch (_) {} }

  if (!saved && !mailed) return fail('not_configured', 503);
  return json({ ok: true, id, receipt, saved, mailed, confirmed });
}

export const onRequestGet = () => fail('method_not_allowed', 405);
