/**
 * 협의·수익배분 — 프로젝트(건물)마다 임대인과 협의한 조건을 정리하고, 정해 준 사람에게만 공유합니다.
 * 공실개발 흐름의 4단계(시설비 투자 체크·수익률 배분 협의)부터 8단계(수익배분)까지 쓰는 기록입니다.
 *
 * - 조건표(project_deals): 운영 주체, 시설비 부담, 공제 항목, 주체별 몫(회수 전·후), 계약 기간, 매각 계획
 * - 협의 기록(project_deal_notes): 미팅·통화에서 합의한 것, 남은 쟁점, 다음 할 일 — 관리자만 봅니다
 * - 월 정산(project_deal_settles): 매출·건수를 넣으면 조건표대로 공제와 배분을 계산해 남깁니다
 *
 * 보이는 범위: 관리자는 전부. 임대인은 '임대인에게 공유'를 켠 조건표만. 파트너는 조건표마다 지정한 사람만.
 * 파트너 공유 링크(/s/코드)에는 어떤 경우에도 싣지 않습니다.
 *
 * 이 파일의 계산(calc·simulate)은 화면(public/assets/js/deal.js)에도 같은 식으로 들어 있습니다. 한쪽을 고치면 다른 쪽도 고칩니다.
 */

export const DEAL_STATUS = ['draft', 'nego', 'agreed', 'closed'];
export const DEAL_STATUS_LABEL = { draft: '초안', nego: '협의 중', agreed: '합의 완료', closed: '종료' };
export const PARTY_KEYS = ['landlord', 'operator', 'investor', 'gb'];
export const PARTY_LABEL = { landlord: '임대인', operator: '운영사', investor: '투자자', gb: '공백(기획·관리)' };
export const PARTY_MODES = ['none', 'fixed', 'sales', 'pool', 'rest'];
export const DED_METHODS = ['rate', 'per', 'fixed', 'actual'];
export const CAPEX_MODES = ['', 'F1', 'F2', 'F3', 'F4', 'F5'];
export const FORMS = ['', 'A', 'B', 'C', 'D'];
export const SHORTFALL = ['', 'carry', 'operator', 'share'];
export const NOTE_KINDS = ['meeting', 'call', 'message', 'internal'];
export const MAX_DEDUCTIONS = 24;

const str = (v, n) => String(v == null ? '' : v).replace(/\u0000/g, '').trim().slice(0, n);
const digits = v => (v == null ? '' : String(v).replace(/[^\d.-]/g, ''));
const int = v => { const t = digits(v); if (!/\d/.test(t)) return null; const n = Math.round(Number(t)); return Number.isFinite(n) ? n : null; };
const num = v => { const t = digits(v); if (!/\d/.test(t)) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
const pos = v => { const n = int(v); return n == null ? null : Math.max(0, Math.min(n, 99999999999)); };
const pct = v => { const n = num(v); return n == null ? null : Math.max(0, Math.min(Math.round(n * 100) / 100, 100)); };
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const ymd = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');

/* 기준서의 공간대여형 기준안 — 새 조건표의 출발점으로 씁니다. 건마다 값을 고쳐 확정합니다. */
export const PRESETS = {
  space: {
    label: '공간대여형 기준안',
    deductions: [
      { name: '결제수수료', method: 'rate', value: 7.5, to: 'ext' },
      { name: '시스템(서버) 수수료', method: 'rate', value: 2, to: 'gb' },
      { name: '홍보비', method: 'rate', value: 4, to: 'ext' },
      { name: '예약·CS', method: 'rate', value: 6, to: 'gb' },
      { name: '관리PM', method: 'rate', value: 8.5, to: 'gb' },
      { name: '전기·수도·통신', method: 'rate', value: 4, to: 'ext' },
      { name: '청소비', method: 'per', value: 33000, to: 'ext' },
      { name: '소모품비', method: 'per', value: 6000, to: 'ext' },
    ],
  },
  blank: { label: '빈 표', deductions: [] },
};

function cleanParty(p) {
  p = p && typeof p === 'object' ? p : {};
  const mode = oneOf(p.mode, PARTY_MODES, 'none');
  const isPct = mode === 'sales' || mode === 'pool';
  const val = v => (mode === 'none' || mode === 'rest' ? null : isPct ? pct(v) : pos(v));
  return { mode, before: val(p.before), after: val(p.after), min: mode === 'none' || mode === 'fixed' ? null : pos(p.min) };
}

/* 화면에서 온 조건표를 저장할 수 있는 모양으로 다듬습니다. 모르는 값은 버립니다. */
export function cleanDeal(d) {
  d = d && typeof d === 'object' ? d : {};
  const cx = d.capex && typeof d.capex === 'object' ? d.capex : {};
  const rc = d.recover && typeof d.recover === 'object' ? d.recover : {};
  const tm = d.term && typeof d.term === 'object' ? d.term : {};
  const sl = d.sale && typeof d.sale === 'object' ? d.sale : {};
  const sm = d.sim && typeof d.sim === 'object' ? d.sim : {};
  const it = d.internal && typeof d.internal === 'object' ? d.internal : {};
  const ps = d.parties && typeof d.parties === 'object' ? d.parties : {};
  const parties = {};
  for (const k of PARTY_KEYS) parties[k] = cleanParty(ps[k]);
  // '나머지'는 한 주체만 — 둘 이상이면 처음 것만 남깁니다
  let rest = false;
  for (const k of PARTY_KEYS) if (parties[k].mode === 'rest') { if (rest) parties[k] = { mode: 'none', before: null, after: null, min: null }; rest = true; }
  const deductions = (Array.isArray(d.deductions) ? d.deductions : []).slice(0, MAX_DEDUCTIONS).map(x => {
    x = x && typeof x === 'object' ? x : {};
    const method = oneOf(x.method, DED_METHODS, 'rate');
    return { name: str(x.name, 40), method, value: method === 'rate' ? pct(x.value) : pos(x.value), to: x.to === 'gb' ? 'gb' : 'ext', note: str(x.note, 120) };
  }).filter(x => x.name);
  const sales = (Array.isArray(sm.sales) ? sm.sales : []).slice(0, 5).map(pos).filter(v => v != null);
  return {
    item: str(d.item, 80),
    operator: d.operator === 'partner' ? 'partner' : 'gb',
    operator_name: str(d.operator_name, 60),
    form: oneOf(d.form, FORMS, ''),
    vat: oneOf(d.vat, ['', 'incl', 'excl'], ''),
    capex: { mode: oneOf(cx.mode, CAPEX_MODES, ''), total: pos(cx.total), landlord: pos(cx.landlord), investor: pos(cx.investor), operator: pos(cx.operator),
      deposit: pos(cx.deposit), actual: pos(cx.actual), note: str(cx.note, 300) },
    recover: { party: oneOf(rc.party, ['none', 'landlord', 'investor', 'operator'], 'none'), amount: pos(rc.amount), months: pos(rc.months) },
    deductions, parties,
    shortfall: oneOf(d.shortfall, SHORTFALL, ''),
    term: { start: ymd(tm.start), months: pos(tm.months), min_months: pos(tm.min_months) },
    sale: { planned: sl.planned ? 1 : 0, when: str(sl.when, 60), note: str(sl.note, 600) },
    sim: { sales, price: pos(sm.price) },
    memo: str(d.memo, 3000),
    internal: { baseline: pos(it.baseline), memo: str(it.memo, 3000) },
  };
}

/* 회수 기준 금액: 따로 적지 않았으면 회수 대상 주체가 낸 시설비 */
export function recoverAmount(d) {
  const r = d.recover || {};
  if (!r.party || r.party === 'none') return 0;
  if (r.amount != null) return r.amount;
  return (d.capex && d.capex[r.party]) || 0;
}

/**
 * 한 달치 계산.
 *  sales 매출(원), count 이용 건수, phase 'before'|'after'(시설비 회수 전·후), actuals {공제 순번: 실비 금액}
 * 순서: 공제(비율·건당·월정액·실비) → 배분 재원 → 고정액·매출 비율·재원 비율 → '나머지'
 */
export function calc(d, sales, count, phase, actuals) {
  sales = Math.max(0, Math.round(Number(sales) || 0)); count = Math.max(0, Number(count) || 0);
  const after = phase === 'after';
  const ded = (d.deductions || []).map((x, i) => {
    let a = 0; const v = Number(x.value) || 0;
    if (x.method === 'rate') a = sales * v / 100;
    else if (x.method === 'per') a = count * v;
    else if (x.method === 'fixed') a = v;
    else a = actuals && actuals[i] != null && actuals[i] !== '' ? Number(actuals[i]) || 0 : v;
    return { name: x.name, method: x.method, to: x.to, amount: Math.round(a) };
  });
  const dedTotal = ded.reduce((s, x) => s + x.amount, 0);
  const dedGb = ded.filter(x => x.to === 'gb').reduce((s, x) => s + x.amount, 0);
  const pool = sales - dedTotal;
  const parties = {}; let sum = 0, restKey = null;
  for (const k of PARTY_KEYS) {
    const p = (d.parties || {})[k]; if (!p || p.mode === 'none') continue;
    if (p.mode === 'rest') { restKey = k; continue; }
    const v = after && p.after != null ? p.after : (p.before != null ? p.before : 0);
    let a = p.mode === 'fixed' ? v : p.mode === 'sales' ? sales * v / 100 : Math.max(0, pool) * v / 100;
    if (p.min != null && a < p.min) a = p.min;
    a = Math.round(a); parties[k] = a; sum += a;
  }
  if (restKey) { parties[restKey] = pool - sum; sum = pool; }
  return { sales, count, phase: after ? 'after' : 'before', deductions: ded, ded_total: dedTotal, ded_gb: dedGb, ded_ext: dedTotal - dedGb, pool, parties, sum, gap: pool - sum };
}

/* 매출 다섯 단계 시뮬레이션 — 회수 전·후 금액과 회수 개월 */
export function simulate(d) {
  const sm = d.sim || {}; const price = sm.price || 0; const amount = recoverAmount(d); const rp = (d.recover || {}).party;
  return (sm.sales || []).map(s => {
    const count = price ? s / price : 0;
    const b = calc(d, s, count, 'before'), a = calc(d, s, count, 'after');
    const per = rp && rp !== 'none' ? b.parties[rp] || 0 : 0;
    return { sales: s, count: Math.round(count * 10) / 10, before: b, after: a, months: amount && per > 0 ? Math.ceil(amount / per) : null };
  });
}

/* 조건표에서 눈에 띄는 문제 — 저장은 막지 않고 화면에 알려 줍니다 */
export function checkDeal(d) {
  const out = [];
  const P = d.parties || {}; const on = PARTY_KEYS.filter(k => P[k] && P[k].mode !== 'none');
  if (!on.length) out.push('주체별 몫이 비어 있습니다.');
  const rest = on.some(k => P[k].mode === 'rest');
  const allPool = on.length && on.every(k => P[k].mode === 'pool');
  if (allPool) for (const ph of ['before', 'after']) {
    const t = on.reduce((s, k) => s + (ph === 'after' && P[k].after != null ? P[k].after : P[k].before || 0), 0);
    if (Math.abs(t - 100) > 0.01) out.push(`회수 ${ph === 'before' ? '전' : '후'} 비율의 합이 ${Math.round(t * 100) / 100}%입니다. 100%가 되어야 합니다.`);
  }
  if (!rest && !allPool && on.length) out.push("'나머지'를 받는 주체가 없습니다. 고정액과 비율을 섞어 쓸 때는 한 주체를 '나머지'로 두어야 남거나 모자라는 금액이 생기지 않습니다.");
  const cx = d.capex || {}; const parts = (cx.landlord || 0) + (cx.investor || 0) + (cx.operator || 0);
  if (cx.total != null && parts && parts !== cx.total) out.push(`시설비 부담액의 합(${parts.toLocaleString('ko-KR')}원)이 시설비 총액(${cx.total.toLocaleString('ko-KR')}원)과 다릅니다.`);
  const rc = d.recover || {};
  if (rc.party && rc.party !== 'none') {
    if (!recoverAmount(d)) out.push('회수 기준 금액이 없습니다. 회수 대상 주체의 시설비 부담액이나 회수 기준 금액을 적어 주세요.');
    if (!P[rc.party] || P[rc.party].mode === 'none') out.push('회수 대상 주체의 몫이 정해지지 않았습니다.');
  }
  const sims = simulate(d);
  if (sims.length) {
    const low = sims.reduce((m, x) => (x.sales < m.sales ? x : m), sims[0]);
    for (const k of PARTY_KEYS) if (low.before.parties[k] != null && low.before.parties[k] < 0) out.push(`가장 낮은 매출(${low.sales.toLocaleString('ko-KR')}원)에서 ${PARTY_LABEL[k]} 몫이 0보다 작습니다. 고정 약정을 줄이거나 최저보장+초과 배분으로 바꾸는 방법을 검토해 주세요.`);
    if (low.before.pool < 0) out.push(`가장 낮은 매출(${low.sales.toLocaleString('ko-KR')}원)에서 공제가 매출보다 큽니다.`);
  }
  if ((d.sale || {}).planned && !(d.sale.note || '').trim()) out.push('매각 계획이 있는 건입니다. 임대료와 함께 묶인 약정(용역·보전·성과보수)을 매수인에게 공개할 범위를 메모에 적어 두세요.');
  return out;
}

export const parseData = s => { try { return cleanDeal(s ? JSON.parse(s) : {}); } catch (_) { return cleanDeal({}); } };
export const memberIds = s => String(s || '').split(',').map(x => parseInt(x, 10)).filter(n => Number.isFinite(n) && n > 0);

/* 이 사람에게 이 조건표가 보이는가 */
export function canSeeDeal(ctx, row) {
  if (ctx.role === 'admin') return true;
  if (ctx.role === 'landlord') return !!row.share_landlord;
  if (ctx.role === 'partner') return memberIds(row.share_members).includes(ctx.member.id);
  return false;
}

/* 보는 사람에 맞춘 조건표. 임대인·파트너에게는 내부 메모와 임대인 기준선, 운영 파트너 이름을 뺍니다. */
export function dealView(ctx, row) {
  const data = parseData(row.data);
  const admin = ctx.role === 'admin';
  const acks = (() => { try { return JSON.parse(row.acks || '{}') || {}; } catch (_) { return {}; } })();
  const me = ctx.role === 'landlord' ? 'l' : ctx.role === 'partner' ? 'm:' + ctx.member.id : null;
  if (!admin) { delete data.internal; data.operator_name = ''; }
  const o = { id: row.id, title: row.title, scope: row.scope || '', status: row.status, version: row.version || 1, data,
    agreed_at: row.agreed_at || null, updated_at: row.updated_at, sim: simulate(data), recover_amount: recoverAmount(data) };
  if (admin) { o.share_landlord = !!row.share_landlord; o.share_members = memberIds(row.share_members); o.acks = acks; o.checks = checkDeal(data); o.created_at = row.created_at; }
  else o.acked_at = (me && acks[me]) || null;
  return o;
}

/* 월 정산: 이전 달까지 회수 대상 주체가 받은 누적액이 기준 금액에 닿았으면 '회수 후' 비율 */
export function settlePhase(d, prior) {
  const amount = recoverAmount(d);
  if (!amount) return 'before';
  return prior >= amount ? 'after' : 'before';
}
export const isMonth = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v || ''));
export const cleanActuals = (a, n) => { const o = {}; if (a && typeof a === 'object') for (let i = 0; i < n; i++) if (a[i] != null && a[i] !== '') { const v = pos(a[i]); if (v != null) o[i] = v; } return o; };
export { str as dstr, pos as dpos, ymd as dymd };
