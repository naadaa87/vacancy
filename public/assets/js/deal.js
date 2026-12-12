/* 공백 임대인센터 — 협의·수익배분 탭 (조건표 · 협의 기록 · 월 정산)
 * project.js 가 이 파일의 GBDeal.tab(el, X) 를 불러 씁니다. 관리자 화면의 전체 현황은 GBDeal.list(view, opt).
 * 계산식(calc·simulate)은 서버의 lib/deal.js 와 같습니다. 한쪽을 고치면 다른 쪽도 고칩니다.
 * 이 내용은 파트너 공유 링크(/s/코드)에는 나오지 않습니다. */
(function () {
  'use strict';
  var PARTY = ['landlord', 'operator', 'investor', 'gb'];
  var PL = { landlord: '임대인', operator: '운영사', investor: '투자자', gb: '공백(기획·관리)' };
  var ST = { draft: '초안', nego: '협의 중', agreed: '합의 완료', closed: '종료' };
  var ST_CLS = { draft: '', nego: 'warn', agreed: 'aud-all', closed: 'kind' };
  var MODE = { none: '없음', fixed: '월 고정액(원)', sales: '매출의 %', pool: '배분 재원의 %', rest: '나머지 전부' };
  var METHOD = { rate: '매출의 %', per: '건당(원)', fixed: '월 정액(원)', actual: '실비(예상 월액)' };
  var CAPEX = { '': '선택', F1: '임대인 전액', F2: '외부 투자자 전액', F3: '임대인·투자자 분담', F4: '보증금 연계 대응투자', F5: '운영사 선투자 후 렌트프리' };
  var FORM = { '': '선택', A: 'A 임차유치형', B: 'B 마스터리스형', C: 'C 위탁운영형', D: 'D 자문형' };
  var SHORT = { '': '선택', carry: '다음 달로 이월해 차감', operator: '운영사가 부담', share: '배분 비율대로 분담' };
  var NKIND = { meeting: '미팅', call: '통화', message: '메시지·메일', internal: '내부 정리' };
  var RECOVER = { none: '회수 구분 없음', investor: '투자자', landlord: '임대인', operator: '운영사' };
  var VAT = { '': '선택', excl: '부가세 뺀 금액 기준', incl: '부가세 포함 금액 기준' };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }
  function won(n) { return n == null || n === '' || isNaN(n) ? '-' : Math.round(n).toLocaleString('ko-KR') + '원'; }
  function num(n) { return n == null || n === '' ? '' : Number(n).toLocaleString('ko-KR'); }
  function pctOf(a, b) { return b ? (Math.round(a / b * 1000) / 10) + '%' : '-'; }
  function toNum(v) { if (v == null || v === '') return null; var n = Number(String(v).replace(/[^\d.-]/g, '')); return isFinite(n) ? n : null; }
  function opts(map, cur) { return Object.keys(map).map(function (k) { return '<option value="' + esc(k) + '"' + (String(cur == null ? '' : cur) === k ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join(''); }
  function chip(t, c) { return '<span class="pj-chip' + (c ? ' ' + c : '') + '">' + esc(t) + '</span>'; }
  function today() { return new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); }

  /* ---------- 계산 (lib/deal.js 와 같은 식) ---------- */
  function recoverAmount(d) {
    var r = d.recover || {};
    if (!r.party || r.party === 'none') return 0;
    if (r.amount != null) return r.amount;
    return (d.capex && d.capex[r.party]) || 0;
  }
  function calc(d, sales, count, phase, actuals) {
    sales = Math.max(0, Math.round(Number(sales) || 0)); count = Math.max(0, Number(count) || 0);
    var after = phase === 'after';
    var ded = (d.deductions || []).map(function (x, i) {
      var a = 0, v = Number(x.value) || 0;
      if (x.method === 'rate') a = sales * v / 100;
      else if (x.method === 'per') a = count * v;
      else if (x.method === 'fixed') a = v;
      else a = actuals && actuals[i] != null && actuals[i] !== '' ? Number(actuals[i]) || 0 : v;
      return { name: x.name, method: x.method, to: x.to, amount: Math.round(a) };
    });
    var dedTotal = ded.reduce(function (s, x) { return s + x.amount; }, 0);
    var dedGb = ded.filter(function (x) { return x.to === 'gb'; }).reduce(function (s, x) { return s + x.amount; }, 0);
    var pool = sales - dedTotal, parties = {}, sum = 0, restKey = null;
    PARTY.forEach(function (k) {
      var p = (d.parties || {})[k]; if (!p || p.mode === 'none') return;
      if (p.mode === 'rest') { restKey = k; return; }
      var v = after && p.after != null ? p.after : (p.before != null ? p.before : 0);
      var a = p.mode === 'fixed' ? v : p.mode === 'sales' ? sales * v / 100 : Math.max(0, pool) * v / 100;
      if (p.min != null && a < p.min) a = p.min;
      a = Math.round(a); parties[k] = a; sum += a;
    });
    if (restKey) { parties[restKey] = pool - sum; sum = pool; }
    return { sales: sales, count: count, phase: after ? 'after' : 'before', deductions: ded, ded_total: dedTotal, ded_gb: dedGb, ded_ext: dedTotal - dedGb, pool: pool, parties: parties, sum: sum, gap: pool - sum };
  }
  function simulate(d) {
    var sm = d.sim || {}, price = sm.price || 0, amount = recoverAmount(d), rp = (d.recover || {}).party;
    return (sm.sales || []).filter(function (s) { return s != null && s !== ''; }).map(function (s) {
      var count = price ? s / price : 0, b = calc(d, s, count, 'before'), a = calc(d, s, count, 'after');
      var per = rp && rp !== 'none' ? b.parties[rp] || 0 : 0;
      return { sales: s, count: Math.round(count * 10) / 10, before: b, after: a, months: amount && per > 0 ? Math.ceil(amount / per) : null };
    });
  }
  function blank() {
    var P = {}; PARTY.forEach(function (k) { P[k] = { mode: 'none', before: null, after: null, min: null }; });
    return { item: '', operator: 'gb', operator_name: '', form: '', vat: '', capex: { mode: '', total: null, landlord: null, investor: null, operator: null, deposit: null, actual: null, note: '' },
      recover: { party: 'none', amount: null, months: null }, deductions: [], parties: P, shortfall: '', term: { start: '', months: null, min_months: null },
      sale: { planned: 0, when: '', note: '' }, sim: { sales: [], price: null }, memo: '', internal: { baseline: null, memo: '' } };
  }

  /* ---------- 읽기 전용 조건표 (임대인·파트너 화면, 관리자 미리보기) ---------- */
  function partyTerm(p) {
    if (!p || p.mode === 'none') return '';
    if (p.mode === 'rest') return '공제와 다른 주체의 몫을 뺀 나머지';
    var u = p.mode === 'fixed' ? function (v) { return won(v); } : function (v) { return (v == null ? '-' : v + '%'); };
    var base = p.mode === 'fixed' ? '월 ' : p.mode === 'sales' ? '매출의 ' : '배분 재원의 ';
    var t = base + u(p.before) + (p.after != null && p.after !== p.before ? ' → 회수 후 ' + u(p.after) : '');
    if (p.min != null) t += ' (최저 ' + won(p.min) + ')';
    return t;
  }
  function simTable(d, sims) {
    if (!sims.length) return '<p class="muted-s">월 매출 가정을 넣으면 주체별 금액이 계산됩니다.</p>';
    var keys = PARTY.filter(function (k) { return d.parties[k] && d.parties[k].mode !== 'none'; });
    var mid = Math.floor((sims.length - 1) / 2);
    var th = sims.map(function (s, i) { return '<th class="num' + (i === mid ? ' on' : '') + '">' + esc(sims.length === 5 ? ['높음', '조금 높음', '기준', '조금 낮음', '낮음'][i] : (i + 1) + '안') + '</th>'; }).join('');
    function row(label, fn, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th>' + label + '</th>' + sims.map(function (s, i) { return '<td class="num' + (i === mid ? ' on' : '') + '">' + fn(s) + '</td>'; }).join('') + '</tr>'; }
    var ba = function (b, a) { return b === a ? won(b) : won(b) + '<span class="dl-after">→ ' + won(a) + '</span>'; };
    var h = '<div class="tbl-wrap flat"><table class="tbl dl-sim"><thead><tr><th>월 기준</th>' + th + '</tr></thead><tbody>';
    h += row('매출', function (s) { return '<b>' + won(s.sales) + '</b>'; });
    if ((d.sim || {}).price) h += row('이용 건수', function (s) { return num(s.count) + '건'; }, 'sub');
    h += row('공제 합계', function (s) { return won(s.before.ded_total) + '<span class="dl-after">' + pctOf(s.before.ded_total, s.sales) + '</span>'; });
    h += row('배분 재원', function (s) { return '<b>' + won(s.before.pool) + '</b>'; }, 'pool');
    keys.forEach(function (k) { h += row(esc(PL[k]), function (s) { var b = s.before.parties[k], a = s.after.parties[k]; return '<span class="' + (b < 0 ? 'neg' : '') + '">' + ba(b, a) + '</span>'; }); });
    if (sims.some(function (s) { return s.before.ded_gb; })) h += row('공백 실행 대가<span class="dl-after">공제 안</span>', function (s) { return won(s.before.ded_gb); }, 'sub');
    if (sims.some(function (s) { return s.months; })) h += row('회수 기간', function (s) { return s.months ? s.months + '개월' : '-'; }, 'sub');
    return h + '</tbody></table></div><p class="muted-s">화살표 뒤 금액은 시설비 회수가 끝난 뒤의 금액입니다. 가정한 매출에 조건표의 산식을 적용한 값이며, 실제 매출을 약속하는 숫자가 아닙니다.</p>';
  }
  function dedTable(d) {
    if (!d.deductions.length) return '<p class="muted-s">공제 항목이 없습니다.</p>';
    return '<div class="tbl-wrap flat"><table class="tbl"><thead><tr><th>항목</th><th>방식</th><th class="num">값</th><th>받는 곳</th></tr></thead><tbody>' + d.deductions.map(function (x) {
      return '<tr><td>' + esc(x.name) + (x.note ? '<div class="age">' + esc(x.note) + '</div>' : '') + '</td><td>' + esc(METHOD[x.method]) + '</td><td class="num">' + (x.method === 'rate' ? (x.value == null ? '-' : x.value + '%') : won(x.value)) + '</td><td>' + (x.to === 'gb' ? '공백' : '외부 지급') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  }
  function kv(rows) { return '<dl class="dl-kv">' + rows.filter(function (r) { return r && r[1] !== '' && r[1] != null; }).map(function (r) { return '<div><dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>'; }
  function sheet(v) {
    var d = v.data, cx = d.capex, keys = PARTY.filter(function (k) { return d.parties[k] && d.parties[k].mode !== 'none'; });
    var h = '<div class="card dl-sheet"><h2>' + esc(v.title) + ' ' + chip(ST[v.status], ST_CLS[v.status]) + ' <small>' + esc(v.scope || '') + (v.version > 1 ? ' · ' + v.version + '판' : '') + '</small></h2>';
    h += kv([['업종·아이템', esc(d.item)], ['운영', d.operator === 'partner' ? '운영 파트너' : '공백 직접 운영'], ['계약 형태', d.form ? esc(FORM[d.form]) : ''],
      ['계약 기간', d.term.months ? d.term.months + '개월' + (d.term.min_months ? ' (최소 운영 ' + d.term.min_months + '개월)' : '') : ''], ['시작 예정', esc(d.term.start)], ['금액 기준', d.vat ? esc(VAT[d.vat]) : '']]);
    h += '<h3>시설비</h3>' + kv([['조달 방식', cx.mode ? esc(CAPEX[cx.mode]) : ''], ['총액(예상)', cx.total != null ? won(cx.total) : ''], ['실제 집행액', cx.actual != null ? won(cx.actual) : ''],
      ['임대인 부담', cx.landlord ? won(cx.landlord) : ''], ['투자자 부담', cx.investor ? won(cx.investor) : ''], ['운영사 부담', cx.operator ? won(cx.operator) : ''], ['보증금', cx.deposit ? won(cx.deposit) : ''],
      ['회수 기준', d.recover.party !== 'none' ? esc(RECOVER[d.recover.party]) + ' 몫 누적 ' + won(v.recover_amount) + '에 닿은 다음 달부터 회수 후 비율' : ''], ['비고', nl(cx.note)]]);
    h += '<h3>공제 항목 <small>매출에서 먼저 빼는 항목</small></h3>' + dedTable(d);
    h += '<h3>주체별 몫 <small>배분 재원 = 매출 − 공제</small></h3><div class="tbl-wrap flat"><table class="tbl"><tbody>' + keys.map(function (k) { return '<tr><th>' + esc(PL[k]) + '</th><td>' + esc(partyTerm(d.parties[k])) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    h += '<h3>매출 가정별 금액</h3>' + simTable(d, v.sim || simulate(d));
    var etc = kv([['배분 재원이 모자라는 달', d.shortfall ? esc(SHORT[d.shortfall]) : ''], ['매각 계획', d.sale.planned ? '있음' + (d.sale.when ? ' · ' + esc(d.sale.when) : '') : ''], ['매각 관련', nl(d.sale.note)], ['특약·비고', nl(d.memo)]]);
    if (etc !== '<dl class="dl-kv"></dl>') h += '<h3>그 밖의 조건</h3>' + etc;
    return h + '</div>';
  }
  function settleRows(list, admin) {
    return list.map(function (s) {
      var r = s.result || {}, P = r.parties || {};
      return '<tr><td class="nw"><b>' + esc(s.month) + '</b> ' + (admin ? chip(s.status === 'shared' ? '공유됨' : '작성 중', s.status === 'shared' ? 'aud-all' : '') : '') + '<div class="age">' + (s.phase === 'after' ? '회수 후 비율' : '회수 전 비율') + '</div></td><td class="num">' + won(s.sales) + '</td><td class="num">' + won(r.ded_total) + '</td><td class="num"><b>' + won(r.pool) + '</b></td>' +
        PARTY.map(function (k) { return P[k] != null ? '<td class="num">' + esc(PL[k]) + ' ' + won(P[k]) + '</td>' : ''; }).join('') +
        (admin ? '<td class="nw"><button type="button" class="pj-link" data-sedit="' + s.id + '">고치기</button><button type="button" class="pj-link danger" data-sdel="' + s.id + '">삭제</button></td>' : '') + '</tr>' +
        (s.memo ? '<tr class="pj-note-row"><td colspan="9">' + esc(s.memo) + '</td></tr>' : '');
    }).join('');
  }
  function recoverBar(v, list) {
    var rp = v.data.recover.party, amt = v.recover_amount; if (!amt || rp === 'none') return '';
    var got = list.reduce(function (s, x) { return s + ((((x.result || {}).parties || {})[rp]) || 0); }, 0), p = Math.min(100, Math.round(got / amt * 100));
    return '<div class="dl-recover"><div class="dl-bar"><i style="width:' + p + '%"></i></div><p>' + esc(RECOVER[rp]) + ' 누적 회수 <b>' + won(got) + '</b> / 기준 ' + won(amt) + ' (' + p + '%)' + (got >= amt ? ' · 회수 완료, 다음 정산부터 회수 후 비율' : '') + '</p></div>';
  }

  /* ---------- 탭 ---------- */
  function tab(el, X) {
    var S = null, cur = null, W = null, dirty = false, noteEdit = null, settleEdit = null;
    var V = X.V(), admin = X.isAdmin() && !X.ro();
    var as = V.preview ? (X.isLandlord() ? 'landlord' : 'm:' + V.member_id) : null;
    function api(body) { body.project_id = X.id; if (as) body.as = as; return X.api('/api/center/deal', body); }
    function load(keep) { return api({ action: 'get' }).then(function (j) { if (!j.ok) { el.innerHTML = '<div class="pj-empty">내용을 불러오지 못했습니다.</div>'; return; } S = j; if (!S.deals.some(function (d) { return d.id === cur; })) cur = S.deals.length ? S.deals[0].id : null; W = null; dirty = false; render(); }); }
    function deal() { return S.deals.filter(function (d) { return d.id === cur; })[0] || null; }
    el.innerHTML = '<p class="muted-s">불러오는 중…</p>';

    function render() { if (S.role === 'admin' && !X.ro()) adminView(); else guestView(); }

    /* 임대인·파트너 */
    function guestView() {
      if (!S.deals.length) { el.innerHTML = '<div class="pj-empty">공유된 조건표가 아직 없습니다.</div>'; return; }
      el.innerHTML = '<p class="dl-lead">공백과 협의한 수익배분 조건입니다. 내용이 맞는지 확인하시고, 다른 점이 있으면 소통 탭이나 전화로 알려 주세요.</p>' + S.deals.map(function (v) {
        var st = S.settles.filter(function (s) { return s.deal_id === v.id; });
        return sheet(v) + '<div class="dl-ack">' + (v.acked_at ? '<span class="muted-s">' + esc(X.day(v.acked_at)) + '에 확인하셨습니다.</span>' : (X.ro() ? '<span class="muted-s">확인 버튼이 이 자리에 보입니다.</span>' : '<button type="button" class="btn btn-ink btn-sm" data-ack="' + v.id + '">내용을 확인했습니다</button>')) + '</div>' +
          (st.length ? '<div class="card"><h2>월 정산</h2>' + recoverBar(v, st) + '<div class="tbl-wrap flat"><table class="tbl dl-set"><thead><tr><th>월</th><th class="num">매출</th><th class="num">공제</th><th class="num">배분 재원</th><th colspan="4">주체별 배분</th></tr></thead><tbody>' + settleRows(st, false) + '</tbody></table></div></div>' : '');
      }).join('');
      $$('[data-ack]', el).forEach(function (b) { b.onclick = function () { api({ action: 'ack', id: +b.dataset.ack }).then(function (j) { if (j.ok) { X.toast('확인 표시를 남겼습니다.'); load(true); } }); }; });
    }

    /* 관리자 */
    function adminView() {
      var v = deal();
      if (v && !W) W = JSON.parse(JSON.stringify(v.data));
      var h = '<p class="dl-lead">임대인과 협의한 내용을 적고, 수익배분 조건을 표로 정리해 공유합니다. <b>파트너 공유 링크(/s/코드)에는 나오지 않습니다.</b> 임대인과, 입점이 확정되어 직접 고른 파트너에게만 보입니다.</p>';
      h += '<div class="dl-cols"><div class="dl-main">';
      // 조건표 고르기
      h += '<div class="dl-pick">' + S.deals.map(function (d) { return '<button type="button" class="' + (d.id === cur ? 'on' : '') + '" data-pick="' + d.id + '"><b>' + esc(d.title) + '</b><span>' + esc(d.scope || '') + ' ' + esc(ST[d.status]) + (d.share_landlord || d.share_members.length ? ' · 공유 중' : '') + '</span></button>'; }).join('') +
        '<button type="button" class="add" data-new="space">+ 조건표 만들기<span>공간대여형 기준안으로 시작</span></button><button type="button" class="add" data-new="blank">+ 빈 표<span>항목을 직접 채움</span></button></div>';
      if (v) h += editor(v); else h += '<div class="pj-empty">아직 조건표가 없습니다. 미팅에서 들은 내용을 오른쪽 협의 기록에 먼저 적어 두고, 시설비와 배분 이야기가 나오면 조건표를 만드세요.</div>';
      h += '</div><aside class="dl-side">' + notesCard() + '</aside></div>';
      el.innerHTML = h;
      wire(v);
    }

    function inp(path, val, type, ph, extra) {
      var isNum = type === 'won' || type === 'int' || type === 'pct';
      return '<input type="' + (type === 'date' ? 'date' : 'text') + '" data-k="' + path + '" data-t="' + type + '" value="' + esc(isNum && type !== 'pct' ? num(val) : (val == null ? '' : val)) + '"' + (isNum ? ' inputmode="' + (type === 'pct' ? 'decimal' : 'numeric') + '" class="num"' : '') + (ph ? ' placeholder="' + esc(ph) + '"' : '') + (extra || '') + '>';
    }
    function fld(label, html, cls, hint) { return '<div class="field' + (cls ? ' ' + cls : '') + '"><label>' + label + (hint ? ' <span class="muted-s">' + hint + '</span>' : '') + '</label>' + html + '</div>'; }
    function dedRows() {
      return W.deductions.map(function (x, i) {
        return '<tr><td><input type="text" data-d="' + i + '.name" value="' + esc(x.name) + '" placeholder="항목"></td><td><select data-d="' + i + '.method">' + opts(METHOD, x.method) + '</select></td>' +
          '<td><input type="text" class="num" inputmode="decimal" data-d="' + i + '.value" value="' + esc(x.method === 'rate' ? (x.value == null ? '' : x.value) : num(x.value)) + '" placeholder="' + (x.method === 'rate' ? '%' : '원') + '"></td>' +
          '<td><select data-d="' + i + '.to"><option value="ext"' + (x.to !== 'gb' ? ' selected' : '') + '>외부 지급</option><option value="gb"' + (x.to === 'gb' ? ' selected' : '') + '>공백</option></select></td>' +
          '<td><button type="button" class="pj-link danger" data-ddel="' + i + '" aria-label="' + esc(x.name || '항목') + ' 삭제">삭제</button></td></tr>';
      }).join('') || '<tr class="empty-row"><td colspan="5">공제 항목이 없습니다. 아래에서 추가하세요.</td></tr>';
    }
    function partyRows() {
      return PARTY.map(function (k) {
        var p = W.parties[k], t = p.mode === 'fixed' ? 'won' : 'pct', off = p.mode === 'none' || p.mode === 'rest';
        return '<tr><th>' + esc(PL[k]) + '</th><td><select data-k="parties.' + k + '.mode" data-t="str" data-rerender="party">' + opts(MODE, p.mode) + '</select></td>' +
          '<td>' + (off ? '<span class="muted-s">' + (p.mode === 'rest' ? '자동 계산' : '-') + '</span>' : inp('parties.' + k + '.before', p.before, t, t === 'won' ? '원' : '%')) + '</td>' +
          '<td>' + (off ? '' : inp('parties.' + k + '.after', p.after, t, '같으면 비움')) + '</td>' +
          '<td>' + (off || p.mode === 'fixed' ? '' : inp('parties.' + k + '.min', p.min, 'won', '없으면 비움')) + '</td></tr>';
      }).join('');
    }
    function editor(v) {
      var d = W, sales = (d.sim.sales || []).slice(); while (sales.length < 5) sales.push(null);
      var h = '<form class="card form-v dl-form" id="dl-form" autocomplete="off"><h2>조건표 <small>' + (v.version > 1 ? v.version + '판 · ' : '') + '고친 뒤 아래 저장을 눌러야 반영됩니다</small></h2>';
      h += '<div class="pj-fgrid">' + fld('제목', '<input type="text" name="title" value="' + esc(v.title) + '" maxlength="80">') + fld('범위', '<input type="text" name="scope" value="' + esc(v.scope) + '" placeholder="예: 3~4층, 지하 1층 전체" maxlength="80">') +
        fld('상태', '<select name="status">' + opts(ST, v.status) + '</select>') + '</div>';
      h += '<h3>1. 무엇을, 누가 운영하나</h3><div class="pj-fgrid">' + fld('업종·아이템', inp('item', d.item, 'str', '예: 파티룸 + 무인 프린트')) +
        fld('운영 주체', '<select data-k="operator" data-t="str"><option value="gb"' + (d.operator !== 'partner' ? ' selected' : '') + '>공백 직접 운영</option><option value="partner"' + (d.operator === 'partner' ? ' selected' : '') + '>파트너 운영</option></select>') +
        fld('운영 파트너', inp('operator_name', d.operator_name, 'str', '파트너 운영일 때'), '', '임대인에게는 보이지 않음') + fld('계약 형태', '<select data-k="form" data-t="str">' + opts(FORM, d.form) + '</select>') + fld('금액 기준', '<select data-k="vat" data-t="str">' + opts(VAT, d.vat) + '</select>') + '</div>';
      h += '<h3>2. 시설비는 누가 내나</h3><div class="pj-fgrid">' + fld('조달 방식', '<select data-k="capex.mode" data-t="str">' + opts(CAPEX, d.capex.mode) + '</select>') + fld('총액(예상, 원)', inp('capex.total', d.capex.total, 'won')) +
        fld('임대인 부담(원)', inp('capex.landlord', d.capex.landlord, 'won')) + fld('투자자 부담(원)', inp('capex.investor', d.capex.investor, 'won')) + fld('운영사 부담(원)', inp('capex.operator', d.capex.operator, 'won')) +
        fld('보증금(원)', inp('capex.deposit', d.capex.deposit, 'won', '보증금 연계일 때')) + fld('실제 집행액(원)', inp('capex.actual', d.capex.actual, 'won', '공사 뒤 확정')) +
        fld('먼저 회수하는 주체', '<select data-k="recover.party" data-t="str">' + opts(RECOVER, d.recover.party) + '</select>') + fld('회수 기준 금액(원)', inp('recover.amount', d.recover.amount, 'won', '비우면 그 주체의 부담액')) + '</div>' +
        fld('시설비 비고', inp('capex.note', d.capex.note, 'str', '공사 범위, 발주 주체, 시설 소유, 종료 때 처리 등'));
      h += '<h3>3. 매출에서 먼저 빼는 항목 <small>공제</small></h3><div class="tbl-wrap flat"><table class="tbl dl-ded"><thead><tr><th>항목</th><th>방식</th><th class="num">값</th><th>받는 곳</th><th></th></tr></thead><tbody id="dl-ded">' + dedRows() + '</tbody></table></div>' +
        '<p class="dl-acts"><button type="button" class="pj-link" id="dl-dadd">+ 항목 추가</button><button type="button" class="pj-link" id="dl-dpreset">기준안 항목 불러오기</button></p>';
      h += '<h3>4. 남은 돈을 어떻게 나누나 <small>배분 재원 = 매출 − 공제</small></h3><div class="tbl-wrap flat"><table class="tbl dl-party"><thead><tr><th>주체</th><th>방식</th><th class="num">회수 전</th><th class="num">회수 후</th><th class="num">최저보장(원)</th></tr></thead><tbody id="dl-party">' + partyRows() + '</tbody></table></div>' +
        '<p class="muted-s">고정액과 비율을 섞어 쓸 때는 한 주체를 ‘나머지 전부’로 두세요. 보통 운영사가 나머지를 받습니다. 최저보장을 넣으면 계산한 금액이 그보다 작을 때 최저보장액을 받습니다.</p>';
      h += '<h3>5. 매출 가정 <small>다섯 단계로 넣으면 아래 표가 바로 계산됩니다</small></h3><div class="dl-sales">' + sales.map(function (s, i) { return fld(['높음', '조금 높음', '기준', '조금 낮음', '낮음'][i], inp('sim.sales.' + i, s, 'won', '월 매출(원)')); }).join('') + fld('평균 객단가(원)', inp('sim.price', d.sim.price, 'won', '건당 공제 계산용')) + '</div>';
      h += '<div id="dl-live"></div>';
      h += '<h3>6. 기간과 그 밖의 조건</h3><div class="pj-fgrid">' + fld('계약 기간(개월)', inp('term.months', d.term.months, 'int')) + fld('최소 운영(개월)', inp('term.min_months', d.term.min_months, 'int')) + fld('시작 예정일', inp('term.start', d.term.start, 'date')) +
        fld('배분 재원이 모자라는 달', '<select data-k="shortfall" data-t="str">' + opts(SHORT, d.shortfall) + '</select>') + '</div>' +
        '<label class="pj-switch"><input type="checkbox" data-k="sale.planned" data-t="bool"' + (d.sale.planned ? ' checked' : '') + '><span>매각 계획이 있는 건물</span></label>' +
        '<div class="pj-fgrid">' + fld('매각 시점', inp('sale.when', d.sale.when, 'str', '예: 운영 12개월 뒤')) + '</div>' + fld('매각 관련 약정', '<textarea data-k="sale.note" data-t="str" rows="2" placeholder="임대료 설정 근거, 용역·성과보수 약정, 매수인에게 공개할 범위">' + esc(d.sale.note) + '</textarea>') +
        fld('특약·비고', '<textarea data-k="memo" data-t="str" rows="3" placeholder="임대인·파트너에게도 보이는 메모">' + esc(d.memo) + '</textarea>', '', '공유됨');
      h += '<div class="dl-internal"><h3>내부 메모 <small>관리자만 봅니다</small></h3><div class="pj-fgrid">' + fld('임대인 기대 임대료(월, 원)', inp('internal.baseline', d.internal.baseline, 'won', '공실 전 임대료·호가 기준')) + '</div>' +
        fld('협상 메모', '<textarea data-k="internal.memo" data-t="str" rows="2" placeholder="양보할 수 있는 선, 확인할 것">' + esc(d.internal.memo) + '</textarea>') + '</div>';
      h += '<div class="pj-form-foot"><span><button type="button" class="pj-link" id="dl-copy">다른 안으로 복사</button><button type="button" class="pj-link danger" id="dl-del">삭제</button></span><button class="btn btn-ink">조건표 저장</button></div></form>';
      // 공개 범위
      var acks = v.acks || {};
      h += '<form class="card form-v" id="dl-share"><h2>공개 범위 <small>고른 사람에게만 임대인센터에서 보입니다</small></h2>' +
        '<label class="pj-switch"><input type="checkbox" name="landlord"' + (v.share_landlord ? ' checked' : '') + (S.landlord_access ? '' : ' disabled') + '><span>임대인에게 공유' + (acks.l ? ' · ' + esc(X.day(acks.l)) + ' 확인함' : '') + (S.landlord_access ? '' : ' (임대인이 연결되지 않았거나 접근이 꺼져 있습니다)') + '</span></label>' +
        (S.members.length ? '<p class="muted-s" style="margin:10px 0 4px">입점이 확정된 파트너만 고르세요. 고르지 않은 파트너에게는 이 탭 자체가 보이지 않습니다.</p>' + S.members.map(function (m) {
          return '<label class="pj-switch" style="margin-top:0"><input type="checkbox" name="m" value="' + m.id + '"' + (v.share_members.indexOf(m.id) > -1 ? ' checked' : '') + '><span>' + esc(m.name + (m.company ? ' · ' + m.company : '')) + ' <span class="muted-s">' + esc(m.alias) + '</span>' + (acks['m:' + m.id] ? ' · ' + esc(X.day(acks['m:' + m.id])) + ' 확인함' : '') + '</span></label>';
        }).join('') : '<p class="muted-s">참여자 탭에 등록된 파트너가 없습니다. 입점이 확정된 파트너를 참여자로 등록하면 여기서 공개할 수 있습니다.</p>') +
        '<label class="pj-switch"><input type="checkbox" name="notify"><span>새로 공유받는 사람에게 메일로도 알리기</span></label>' +
        '<div class="pj-form-foot"><a class="pj-link" href="#/project/' + X.id + '?as=landlord&tab=deal">임대인에게 보이는 화면 미리보기</a><button class="btn btn-sm">공개 범위 저장</button></div></form>';
      h += settleCard(v);
      return h;
    }
    function settleCard(v) {
      var list = S.settles.filter(function (s) { return s.deal_id === v.id; }), e = settleEdit ? list.filter(function (s) { return s.id === settleEdit; })[0] : null;
      var act = v.data.deductions.map(function (x, i) { return { x: x, i: i }; }).filter(function (o) { return o.x.method === 'actual'; });
      var m = new Date(Date.now() + 9 * 36e5); m.setUTCMonth(m.getUTCMonth() - 1); var lastMonth = m.toISOString().slice(0, 7);
      return '<div class="card"><h2>월 정산 <small>매출과 건수를 넣으면 저장된 조건표대로 계산합니다</small></h2>' + recoverBar(v, list) +
        (list.length ? '<div class="tbl-wrap flat"><table class="tbl dl-set"><thead><tr><th>월</th><th class="num">매출</th><th class="num">공제</th><th class="num">배분 재원</th><th colspan="4">주체별 배분</th><th></th></tr></thead><tbody>' + settleRows(list, true) + '</tbody></table></div>' : '<p class="muted-s">아직 정산한 달이 없습니다. 오픈 뒤 매달 한 번 입력합니다.</p>') +
        '<form class="form-v dl-settle" id="dl-settle"><div class="pj-fgrid">' + fld('정산 월', '<input type="month" name="month" value="' + esc(e ? e.month : lastMonth) + '" required>') + fld('매출(원)', '<input type="text" class="num" inputmode="numeric" name="sales" value="' + esc(e ? num(e.sales) : '') + '" required>') +
        fld('이용 건수', '<input type="text" class="num" inputmode="decimal" name="count" value="' + esc(e && e.count != null ? e.count : '') + '">') +
        act.map(function (o) { return fld(esc(o.x.name) + '(실비, 원)', '<input type="text" class="num" inputmode="numeric" data-act="' + o.i + '" value="' + esc(e && e.actuals && e.actuals[o.i] != null ? num(e.actuals[o.i]) : '') + '" placeholder="' + esc(num(o.x.value)) + '">'); }).join('') + '</div>' +
        fld('메모', '<input type="text" name="memo" value="' + esc(e ? e.memo : '') + '" placeholder="계획과 달라진 점, 특이 사항">') +
        '<label class="pj-switch"><input type="checkbox" name="shared"' + (e && e.status === 'shared' ? ' checked' : '') + '><span>조건표를 공유받은 임대인·파트너에게 이 달 정산을 보이기</span></label><label class="pj-switch" style="margin-top:0"><input type="checkbox" name="notify"><span>메일로도 알리기</span></label>' +
        '<div class="pj-form-foot"><span class="muted-s">' + (dirty ? '조건표에 저장하지 않은 수정이 있습니다. 정산은 저장된 조건표로 계산합니다.' : '지난 달 정산은 조건표가 바뀌어도 그대로 둡니다. 다시 계산하려면 그 달을 고쳐 저장하세요.') + '</span><button class="btn btn-sm">' + (e ? '고쳐서 저장' : '계산해 저장') + '</button></div></form></div>';
    }
    function notesCard() {
      var e = noteEdit ? S.notes.filter(function (n) { return n.id === noteEdit; })[0] : null;
      var h = '<form class="card form-v" id="dl-note"><h2>협의 기록 <small>관리자만 봅니다</small></h2><div class="pj-fgrid">' + fld('날짜', '<input type="date" name="date" value="' + esc(e ? e.date : today()) + '">') + fld('방식', '<select name="kind">' + opts(NKIND, e ? e.kind : 'meeting') + '</select>') + '</div>' +
        fld('상대·참석', '<input type="text" name="who" value="' + esc(e ? e.who || '' : '') + '" placeholder="예: 임대인, 관리소장">') +
        fld('협의 내용', '<textarea name="summary" rows="3" placeholder="들은 내용과 오간 이야기">' + esc(e ? e.summary || '' : '') + '</textarea>') +
        fld('합의한 것', '<textarea name="agreed" rows="2" placeholder="한 줄에 하나씩">' + esc(e ? e.agreed || '' : '') + '</textarea>') +
        fld('남은 쟁점', '<textarea name="open" rows="2" placeholder="아직 정하지 못한 것">' + esc(e ? e.open || '' : '') + '</textarea>') +
        fld('다음 할 일', '<textarea name="next" rows="2" placeholder="누가, 언제까지">' + esc(e ? e.next || '' : '') + '</textarea>') +
        '<div class="pj-form-foot">' + (e ? '<button type="button" class="pj-link" id="dl-ncancel">취소</button>' : '<span></span>') + '<button class="btn btn-sm">' + (e ? '고쳐서 저장' : '기록 남기기') + '</button></div></form>';
      h += '<div class="dl-notes">' + (S.notes.length ? S.notes.map(function (n) {
        var part = function (label, t, cls) { return t ? '<div class="' + cls + '"><b>' + label + '</b><p>' + nl(t) + '</p></div>' : ''; };
        return '<article class="dl-note"><header><b>' + esc(n.date || '') + '</b> ' + chip(NKIND[n.kind] || '미팅', 'kind') + (n.who ? '<span>' + esc(n.who) + '</span>' : '') + '<span class="acts"><button type="button" class="pj-link" data-nedit="' + n.id + '">고치기</button><button type="button" class="pj-link danger" data-ndel="' + n.id + '">삭제</button></span></header>' +
          (n.summary ? '<p>' + nl(n.summary) + '</p>' : '') + part('합의', n.agreed, 'ok') + part('남은 쟁점', n.open, 'open') + part('다음 할 일', n.next, 'next') + '</article>';
      }).join('') : '<p class="muted-s">미팅이나 통화가 끝나면 바로 적어 두세요. 조건표를 만들 때 근거가 됩니다.</p>') + '</div>';
      return h;
    }

    function live(v) {
      var box = $('#dl-live', el); if (!box) return;
      var d = W, sims = simulate(d), warn = [];
      var on = PARTY.filter(function (k) { return d.parties[k].mode !== 'none'; });
      if (on.length && !on.some(function (k) { return d.parties[k].mode === 'rest'; }) && !on.every(function (k) { return d.parties[k].mode === 'pool'; })) warn.push('‘나머지 전부’를 받는 주체가 없습니다. 남거나 모자라는 금액이 생길 수 있습니다.');
      if (on.length && on.every(function (k) { return d.parties[k].mode === 'pool'; })) { var t = on.reduce(function (s, k) { return s + (d.parties[k].before || 0); }, 0); if (Math.abs(t - 100) > 0.01) warn.push('회수 전 비율의 합이 ' + (Math.round(t * 100) / 100) + '%입니다. 100%가 되어야 합니다.'); }
      var cx = d.capex, parts = (cx.landlord || 0) + (cx.investor || 0) + (cx.operator || 0);
      if (cx.total != null && parts && parts !== cx.total) warn.push('시설비 부담액의 합(' + won(parts) + ')이 총액(' + won(cx.total) + ')과 다릅니다.');
      if (sims.length) { var low = sims.reduce(function (m, x) { return x.sales < m.sales ? x : m; }, sims[0]); PARTY.forEach(function (k) { if (low.before.parties[k] < 0) warn.push('가장 낮은 매출에서 ' + PL[k] + ' 몫이 0보다 작습니다(' + won(low.before.parties[k]) + '). 고정 약정을 줄이거나 최저보장 + 초과 배분으로 바꿔 보세요.'); }); }
      var mid = sims.length ? sims[Math.floor((sims.length - 1) / 2)] : null, base = d.internal.baseline;
      if (mid && base && mid.before.parties.landlord != null && mid.before.parties.landlord < base) warn.push('기준 매출에서 임대인 몫(' + won(mid.before.parties.landlord) + ')이 기대 임대료(' + won(base) + ')보다 작습니다.');
      if (d.sale.planned && !String(d.sale.note || '').trim()) warn.push('매각 계획이 있는 건입니다. 임대료와 묶인 약정과 매수인 공개 범위를 ‘매각 관련 약정’에 적어 두세요.');
      var gb = mid ? mid.before.ded_gb + (d.operator === 'gb' ? (mid.before.parties.operator || 0) : 0) + (mid.before.parties.gb || 0) : 0;
      box.innerHTML = '<div class="dl-result"><h3>계산 결과</h3>' + simTable(d, sims) +
        (mid ? '<p class="dl-gb">기준 매출에서 공백이 받는 합계(회수 전): <b>' + won(gb) + '</b> · 매출의 ' + pctOf(gb, mid.sales) + ' <span class="muted-s">공제 안의 실행 대가' + (d.operator === 'gb' ? ' + 운영사 몫' : '') + (d.parties.gb.mode !== 'none' ? ' + 기획·관리 몫' : '') + '</span></p>' : '') +
        (warn.length ? '<ul class="dl-warn">' + warn.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' : '') + '</div>';
    }
    function setPath(o, path, val) { var ks = path.split('.'); for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[ks[i]]; } o[ks[ks.length - 1]] = val; }
    function readVal(i) { var t = i.dataset.t; if (t === 'bool') return i.checked ? 1 : 0; if (t === 'str' || t === 'date') return i.value; var n = toNum(i.value); return n == null ? null : (t === 'pct' ? n : Math.round(n)); }

    function wire(v) {
      $$('[data-pick]', el).forEach(function (b) { b.onclick = function () { if (dirty && !confirm('저장하지 않은 수정이 있습니다. 다른 조건표로 옮길까요?')) return; cur = +b.dataset.pick; W = null; dirty = false; settleEdit = null; render(); }; });
      $$('[data-new]', el).forEach(function (b) { b.onclick = function () {
        if (dirty && !confirm('저장하지 않은 수정이 있습니다. 새 조건표를 만들까요?')) return;
        var d = blank(), pre = (S.presets || {})[b.dataset.new];
        if (pre) d.deductions = JSON.parse(JSON.stringify(pre.deductions));
        if (b.dataset.new === 'space') { d.parties.landlord.mode = 'pool'; d.parties.operator.mode = 'rest'; }
        api({ action: 'save', title: '수익배분 조건표' + (S.deals.length ? ' ' + (S.deals.length + 1) : ''), status: 'draft', data: d }).then(function (j) { if (j.ok) { cur = j.id; X.toast('조건표를 만들었습니다. 내용을 채운 뒤 저장하세요.'); load(true); } });
      }; });
      // 협의 기록
      var nf = $('#dl-note', el);
      if (nf) nf.onsubmit = function (e) { e.preventDefault(); var E = nf.elements; api({ action: 'note_save', id: noteEdit, deal_id: cur, date: E.date.value, kind: E.kind.value, who: E.who.value, summary: E.summary.value, agreed: E.agreed.value, open: E.open.value, next: E.next.value }).then(function (j) { if (j.ok) { noteEdit = null; X.toast('협의 기록을 남겼습니다.'); reloadKeep(); } }); };
      var nc = $('#dl-ncancel', el); if (nc) nc.onclick = function () { noteEdit = null; render(); };
      $$('[data-nedit]', el).forEach(function (b) { b.onclick = function () { noteEdit = +b.dataset.nedit; render(); var f = $('#dl-note', el); if (f) f.scrollIntoView({ block: 'nearest' }); }; });
      $$('[data-ndel]', el).forEach(function (b) { b.onclick = function () { if (!confirm('이 협의 기록을 지울까요?')) return; api({ action: 'note_delete', id: +b.dataset.ndel }).then(function (j) { if (j.ok) reloadKeep(); }); }; });
      if (!v) return;
      var f = $('#dl-form', el);
      function bind() {
        $$('[data-k]', f).forEach(function (i) {
          var h = function () { setPath(W, i.dataset.k, readVal(i)); dirty = true; if (i.dataset.rerender === 'party') { $('#dl-party', el).innerHTML = partyRows(); bind(); } live(v); };
          i.oninput = h; i.onchange = h;
          if (i.dataset.t === 'won' || i.dataset.t === 'int') i.onblur = function () { var n = toNum(i.value); i.value = n == null ? '' : num(Math.round(n)); };
        });
        $$('[data-d]', f).forEach(function (i) {
          var p = i.dataset.d.split('.'), idx = +p[0], key = p[1];
          var h = function () { var x = W.deductions[idx]; if (key === 'value') x.value = toNum(i.value); else x[key] = i.value; dirty = true; if (key === 'method') { $('#dl-ded', el).innerHTML = dedRows(); bind(); } live(v); };
          i.oninput = h; i.onchange = h;
        });
        $$('[data-ddel]', f).forEach(function (b) { b.onclick = function () { W.deductions.splice(+b.dataset.ddel, 1); dirty = true; $('#dl-ded', el).innerHTML = dedRows(); bind(); live(v); }; });
      }
      bind(); live(v);
      $('#dl-dadd', el).onclick = function () { if (W.deductions.length >= 24) return X.toast('공제 항목은 24개까지 넣을 수 있습니다.', true); W.deductions.push({ name: '', method: 'rate', value: null, to: 'ext', note: '' }); dirty = true; $('#dl-ded', el).innerHTML = dedRows(); bind(); var r = $$('#dl-ded input[type=text]', el); if (r.length) r[r.length - 2].focus(); };
      $('#dl-dpreset', el).onclick = function () { if (W.deductions.length && !confirm('지금 공제 항목을 기준안 항목으로 바꿀까요?')) return; W.deductions = JSON.parse(JSON.stringify(((S.presets || {}).space || {}).deductions || [])); dirty = true; $('#dl-ded', el).innerHTML = dedRows(); bind(); live(v); };
      f.onsubmit = function (e) {
        e.preventDefault();
        var d = JSON.parse(JSON.stringify(W)); d.deductions = d.deductions.filter(function (x) { return String(x.name || '').trim(); });
        var shared = v.share_landlord || v.share_members.length;
        if (shared && !confirm('공유 중인 조건표입니다. 내용이 바뀌면 판이 올라가고, 받은 사람의 확인 표시가 지워집니다. 저장할까요?')) return;
        api({ action: 'save', id: v.id, title: f.elements.title.value, scope: f.elements.scope.value, status: f.elements.status.value, data: d }).then(function (j) { if (j.ok) { X.toast(j.bumped ? '저장했습니다. 판이 올라갔습니다. 받은 분들께 다시 확인을 부탁드리세요.' : '저장했습니다.'); reloadKeep(true); } });
      };
      $('#dl-copy', el).onclick = function () { if (dirty && !confirm('저장하지 않은 수정은 복사본에 들어가지 않습니다. 계속할까요?')) return; api({ action: 'copy', id: v.id }).then(function (j) { if (j.ok) { cur = j.id; X.toast('다른 안으로 복사했습니다.'); load(true); } }); };
      $('#dl-del', el).onclick = function () { if (!confirm("'" + v.title + "' 조건표와 이 조건표의 월 정산을 모두 지울까요? 되돌릴 수 없습니다.")) return; api({ action: 'delete', id: v.id }).then(function (j) { if (j.ok) { cur = null; X.toast('지웠습니다.'); reloadKeep(true); } }); };
      var sf = $('#dl-share', el);
      sf.onsubmit = function (e) {
        e.preventDefault();
        var ms = $$('input[name=m]:checked', sf).map(function (i) { return +i.value; }), ll = sf.elements.landlord.checked;
        if (dirty && !confirm('조건표에 저장하지 않은 수정이 있습니다. 공유되는 것은 마지막으로 저장한 내용입니다. 계속할까요?')) return;
        var add = ms.filter(function (id) { return v.share_members.indexOf(id) < 0; });
        if ((add.length || (ll && !v.share_landlord)) && !confirm((ll && !v.share_landlord ? '임대인' : '') + (ll && !v.share_landlord && add.length ? '과 ' : '') + (add.length ? '파트너 ' + add.length + '명' : '') + '에게 이 조건표를 새로 공개합니다. 시설비, 공제 항목, 주체별 몫이 모두 보입니다. 공개할까요?')) return;
        api({ action: 'share', id: v.id, landlord: ll, members: ms, notify: sf.elements.notify.checked }).then(function (j) { if (j.ok) { X.toast('공개 범위를 저장했습니다.' + (j.mailed ? ' 메일 ' + j.mailed + '통 발송' : '')); X.load(true); } });
      };
      var tf = $('#dl-settle', el);
      tf.onsubmit = function (e) {
        e.preventDefault(); var E = tf.elements, acts = {};
        $$('[data-act]', tf).forEach(function (i) { if (i.value !== '') acts[i.dataset.act] = toNum(i.value); });
        api({ action: 'settle_save', deal_id: v.id, month: E.month.value, sales: toNum(E.sales.value), count: toNum(E.count.value), actuals: acts, memo: E.memo.value, status: E.shared.checked ? 'shared' : 'draft', notify: E.notify.checked }).then(function (j) { if (j.ok) { settleEdit = null; X.toast('정산을 저장했습니다. ' + (j.phase === 'after' ? '회수 후' : '회수 전') + ' 비율을 적용했습니다.' + (j.mailed ? ' 메일 ' + j.mailed + '통 발송' : '')); reloadKeep(); } });
      };
      $$('input.num', tf).forEach(function (i) { if (i.name !== 'count') i.onblur = function () { var n = toNum(i.value); i.value = n == null ? '' : num(Math.round(n)); }; });
      $$('[data-sedit]', el).forEach(function (b) { b.onclick = function () { settleEdit = +b.dataset.sedit; render(); var x = $('#dl-settle', el); if (x) x.scrollIntoView({ block: 'center' }); }; });
      $$('[data-sdel]', el).forEach(function (b) { b.onclick = function () { if (!confirm('이 달 정산을 지울까요?')) return; api({ action: 'settle_delete', id: +b.dataset.sdel }).then(function (j) { if (j.ok) reloadKeep(); }); }; });
    }
    // 조건표를 고치는 중이면 그 내용을 지키면서 기록·정산만 새로 받습니다
    function reloadKeep(force) {
      if (force || !dirty) return load(true);
      var keepW = W, y = window.scrollY;
      return api({ action: 'get' }).then(function (j) { if (!j.ok) return; S = j; W = keepW; dirty = true; render(); window.scrollTo(0, y); });
    }
    load(false);
  }

  /* ---------- 관리자: 전체 현황 ---------- */
  function list(view, opt) {
    view.innerHTML = '<div class="v-head"><div><h1>협의·배분</h1><p>프로젝트마다 임대인과 협의 중인 수익배분 조건을 한눈에 봅니다. 파트너 공유 링크에는 나오지 않는 내부 자료입니다.</p></div></div><p class="muted-s">불러오는 중…</p>';
    fetch('/api/admin/deals', { credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) { view.innerHTML = '<p class="muted-s">불러오지 못했습니다.</p>'; return; }
      var short = function (p) { if (!p) return ''; if (p.mode === 'rest') return '나머지'; var u = p.mode === 'fixed' ? won : function (v) { return v + '%'; }; return (p.mode === 'sales' ? '매출 ' : p.mode === 'pool' ? '재원 ' : '월 ') + u(p.before) + (p.after != null && p.after !== p.before ? '→' + u(p.after) : ''); };
      var cnt = function (s) { return j.items.filter(function (x) { return x.status === s; }).length; };
      var h = '<div class="v-head"><div><h1>협의·배분</h1><p>프로젝트마다 임대인과 협의 중인 수익배분 조건을 한눈에 봅니다. 파트너 공유 링크에는 나오지 않는 내부 자료입니다.</p></div></div>' +
        '<div class="kpis"><div class="kpi"><div class="l">협의 중</div><div class="v sm">' + cnt('nego') + '건</div></div><div class="kpi"><div class="l">합의 완료</div><div class="v sm">' + cnt('agreed') + '건</div></div><div class="kpi"><div class="l">초안</div><div class="v sm">' + cnt('draft') + '건</div></div><div class="kpi"><div class="l">조건표가 없는 진행 프로젝트</div><div class="v sm">' + j.empty.length + '건</div></div></div>';
      h += '<div class="card"><h2>조건표</h2><div class="tbl-wrap flat"><table class="tbl"><thead><tr><th>프로젝트</th><th>조건표</th><th>상태</th><th>시설비</th><th>임대인 몫</th><th class="num">기준 매출의 임대인 금액</th><th>공개</th><th>최근 협의</th><th>남은 쟁점</th></tr></thead><tbody>' +
        (j.items.length ? j.items.map(function (x) {
          return '<tr><td><a href="#/project/' + x.project_id + '?tab=deal"><b>' + esc(x.ptitle) + '</b></a><div class="age">' + esc(x.pcode || '') + '</div></td><td>' + esc(x.title) + '<div class="age">' + esc([x.scope, x.item].filter(Boolean).join(' · ')) + '</div></td><td>' + chip(ST[x.status], ST_CLS[x.status]) + (x.sale ? ' ' + chip('매각 계획', 'warn') : '') + '</td>' +
            '<td>' + esc(CAPEX[x.capex_mode] && x.capex_mode ? CAPEX[x.capex_mode] : '-') + (x.capex_total != null ? '<div class="age">' + won(x.capex_total) + '</div>' : '') + '</td><td>' + esc(short(x.parties.landlord) || '-') + '</td>' +
            '<td class="num">' + (x.mid && x.mid.parties.landlord != null ? won(x.mid.parties.landlord) + '<div class="age">매출 ' + won(x.mid.sales) + (x.mid.months ? ' · 회수 ' + x.mid.months + '개월' : '') + '</div>' : '-') + '</td>' +
            '<td>' + (x.share_landlord ? '임대인' : '') + (x.share_landlord && x.share_members ? ' · ' : '') + (x.share_members ? '파트너 ' + x.share_members + '명' : '') + (!x.share_landlord && !x.share_members ? '<span class="muted-s">내부</span>' : '') + (x.acked ? '<div class="age">확인 ' + x.acked + '명</div>' : '') + '</td>' +
            '<td class="nw">' + esc(x.last_note || '-') + (x.settles ? '<div class="age">정산 ' + x.settles + '개월 (~' + esc(x.last_settle) + ')</div>' : '') + '</td><td>' + esc(String(x.open || '').slice(0, 80)) + '</td></tr>';
        }).join('') : '<tr class="empty-row"><td colspan="9">아직 만든 조건표가 없습니다. 프로젝트의 ‘협의·배분’ 탭에서 만듭니다.</td></tr>') + '</tbody></table></div></div>';
      if (j.empty.length) h += '<div class="card"><h2>조건표가 없는 진행 프로젝트 <small>미팅 뒤 협의 기록부터 남기세요</small></h2><ul class="mini-list">' + j.empty.map(function (p) { return '<li><a href="#/project/' + p.id + '?tab=deal">' + esc(p.title) + '</a> <span class="muted-s">' + esc(p.code || '') + (p.last_note ? ' · 최근 협의 ' + esc(p.last_note) : '') + '</span></li>'; }).join('') + '</ul></div>';
      view.innerHTML = h;
    }).catch(function () { view.innerHTML = '<p class="muted-s">불러오지 못했습니다.</p>'; });
  }

  window.GBDeal = { tab: tab, list: list, calc: calc, simulate: simulate, recoverAmount: recoverAmount };
})();
