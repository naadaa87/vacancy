/* 접수 양식 — 건물주 검토 요청(/contact, 단계형) · 출점·운영 조건 등록(/partners/apply) · 공간 소개(/partners/refer)
 * - 저장이 확인된 뒤에만 접수번호를 보여줍니다.
 * - 같은 입력은 같은 접수 키로 보내므로 응답이 끊겨 다시 눌러도 한 건으로 접수됩니다.
 * - 작성 중인 값은 이 탭에만 잠시 보관해, 오류가 나거나 뒤로 가도 지워지지 않습니다. */
(function () {
  'use strict';
  var form = document.getElementById('contact-form');
  if (!form) return;
  var kind = form.getAttribute('data-intake') || 'legacy';
  var $ = function (s, r) { return (r || form).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || form).querySelectorAll(s)); };
  var status = document.getElementById('form-status');
  var done = document.getElementById('form-done');
  var submit = document.getElementById('f-submit');
  var KEY = 'gb_ck_' + kind, DRAFT = 'gb_draft_' + kind;
  var store = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) {} }, del: function (k) { try { sessionStorage.removeItem(k); } catch (e) {} } };

  // 예전 링크 호환: /contact?type=tenant → 출점·운영 조건 등록, ?type=partner → 공간 소개
  var q; try { q = new URLSearchParams(location.search); } catch (e) { q = { get: function () { return null; } }; }
  if (kind === 'owner') {
    var t = q.get('type');
    if (t === 'tenant') { location.replace('/partners/apply'); return; }
    if (t === 'partner') { location.replace('/partners/refer'); return; }
  }

  function ckey() {
    var k = store.get(KEY);
    if (!k) { var a = new Uint8Array(18); (window.crypto || window.msCrypto).getRandomValues(a); k = Array.prototype.map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); store.set(KEY, k); }
    return k;
  }
  function values() { var d = {}; new FormData(form).forEach(function (v, k) { d[k] = v; }); return d; }
  function saveDraft() { var d = values(); delete d.website; delete d.agree; store.set(DRAFT, JSON.stringify(d)); }
  function restore() {
    var raw = store.get(DRAFT); if (!raw) return;
    var d; try { d = JSON.parse(raw); } catch (e) { return; }
    Object.keys(d).forEach(function (k) {
      var els = form.elements[k]; if (!els) return;
      if (els.length && els[0] && els[0].type === 'radio') { $$('input[name="' + k + '"]').forEach(function (r) { r.checked = r.value === d[k]; }); }
      else if (els.type === 'checkbox') els.checked = d[k] === els.value;
      else if (els.type !== 'hidden') els.value = d[k];
    });
  }
  restore();

  // 들어온 경로와 미리 고른 값
  var src = document.getElementById('f-source');
  if (src && !src.value) src.value = (q.get('from') || document.referrer || '').slice(0, 200);
  if (kind === 'owner') {
    var goal = q.get('goal');
    if (goal) $$('input[name=goal]').forEach(function (r) { if (r.value === goal) r.checked = true; });
    if (q.get('from') === 'assessment') {
      var s = store.get('gb_assess_summary'), msg = document.getElementById('f-msg');
      if (s && msg && !msg.value) msg.value = s + '\n\n';
    }
  }
  // 회원이면 이름·연락처 자동 입력
  if (/(?:^|;\s*)gb_li=1/.test(document.cookie)) {
    fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.user) return;
      var u = j.user, map = { 'f-name': u.name, 'f-phone': u.phone, 'f-email': u.email, 'f-org': u.company };
      Object.keys(map).forEach(function (id) { var el = document.getElementById(id); if (el && !el.value && map[id]) el.value = map[id]; });
      var note = document.getElementById('member-note');
      if (note) { note.hidden = false; note.innerHTML = '<b>' + esc(u.name) + '</b>님 회원 정보로 채웠습니다. 접수한 내용은 <a href="/account">마이페이지</a>에서 확인할 수 있습니다.'; }
    }).catch(function () {});
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // 회신 수단: 고른 쪽만 필수
  function syncReply() {
    var via = ($('input[name=reply_via]:checked') || {}).value || 'email';
    $$('[data-reply]').forEach(function (f) {
      var on = f.getAttribute('data-reply') === via, inp = $('input', f), lab = $('label', f);
      if (!inp) return;
      inp.required = on;
      if (lab) { var req = $('.req', lab), opt = $('.opt', lab); if (on && opt) opt.outerHTML = '<span class="req" aria-hidden="true">*</span>'; if (!on && req) req.outerHTML = '<span class="opt">선택</span>'; }
      if (!on) f.classList.remove('is-invalid');
    });
  }
  $$('input[name=reply_via]').forEach(function (r) { r.addEventListener('change', syncReply); });
  syncReply();

  function setInvalid(el, bad) { var f = el.closest('.field') || el.closest('.cw-panel'); if (f) f.classList.toggle('is-invalid', bad); if (el.name === 'goal') form.classList.toggle('goal-bad', bad); }
  function badOf(el) {
    if (el.type === 'radio') return !$('input[name="' + el.name + '"]:checked');
    if (el.type === 'checkbox') return !el.checked;
    var v = el.value.trim();
    if (!v) return !!el.required;
    if (el.type === 'email') return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    if (el.type === 'tel') return v.replace(/[^0-9]/g, '').length < 9;
    return false;
  }
  function validate(scope) {
    var ok = true, first = null, seen = {};
    $$('input, select, textarea', scope || form).forEach(function (el) {
      if (el.type === 'hidden' || el.name === 'website' || el.disabled) return;
      if (el.type === 'radio') { if (seen[el.name] || !el.required) return; seen[el.name] = 1; }
      else if (!el.required && !(el.value && (el.type === 'email' || el.type === 'tel'))) return;
      var bad = badOf(el); setInvalid(el, bad);
      if (bad) { ok = false; if (!first) first = el; }
    });
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } (first.closest('.field') || first).scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    return ok;
  }
  form.addEventListener('input', function (e) { if (e.target.name) { setInvalid(e.target, false); saveDraft(); } });
  form.addEventListener('change', function (e) { if (e.target.name) { setInvalid(e.target, false); saveDraft(); } if (e.target.name === 'goal') reads(); });

  /* ---------- 단계형 (건물주 검토 요청) ---------- */
  var READS = {
    develop: [['공실 상가 활용 방법과 수익모델', '/models'], ['공실개발 손익은 어떻게 계산하나', '/insights/vacancy-development-pnl'], ['공실개발 사례', '/cases']],
    lease: [['상가 공실 해결 가이드', '/guide'], ['임대료 인하와 렌트프리 비교', '/insights/rent-cut-vs-rent-free'], ['공실이 길어질 때 드는 비용', '/insights/vacancy-holding-cost']],
    sell: [['건물 매각 전에 공실부터 정리할 것', '/insights/before-selling-a-building'], ['진행 방식과 산출물', '/process']],
    undecided: [['3분 사전진단', '/assessment'], ['상가 공실 해결 가이드', '/guide']],
  };
  var LABELS = { region: '지역', address_detail: '상세 위치', floor: '층', area: '면적', space_state: '지금 상태', goal: '검토 목표', timeline: '목표 시기', tried: '해본 일', message: '남길 말',
    relation: '건물과의 관계', name: '성함', reply_via: '회신 방법', email: '이메일', phone: '연락처' };
  var NICE = { goal: { develop: '공실 개발·운영', lease: '임대 조건 검토', sell: '매각 준비', undecided: '아직 미정' }, relation: { owner: '소유주 본인', agent: '관리·위임받음', other: '기타' }, reply_via: { email: '이메일', phone: '전화' } };
  var panels = $$('.cw-panel'), step = 1;
  function show(n) {
    step = n;
    panels.forEach(function (p) { p.hidden = +p.getAttribute('data-step') !== n; });
    $$('.cw-steps li').forEach(function (li) { var g = +li.getAttribute('data-go'); li.className = g < n ? 'done' : g === n ? 'on' : ''; });
    if (n === 4) summary();
    var top = form.getBoundingClientRect().top + window.scrollY - 90;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: 'smooth' });
  }
  if (panels.length) {
    $$('[data-next]').forEach(function (b) { b.addEventListener('click', function () { var p = b.closest('.cw-panel'); if (validate(p)) show(step + 1); }); });
    $$('[data-prev]').forEach(function (b) { b.addEventListener('click', function () { show(step - 1); }); });
    $$('.cw-steps li').forEach(function (li) { li.addEventListener('click', function () { var g = +li.getAttribute('data-go'); if (g < step) show(g); }); });
    reads();
  }
  function reads() {
    var box = document.getElementById('cw-reads'); if (!box) return;
    var g = ($('input[name=goal]:checked') || {}).value;
    if (!g || !READS[g]) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<b>함께 보면 좋은 글</b>' + READS[g].map(function (r) { return '<a href="' + r[1] + '" target="_blank" rel="noopener">' + esc(r[0]) + '</a>'; }).join('');
  }
  function summary() {
    var d = values(), box = document.getElementById('cw-summary'); if (!box) return;
    box.innerHTML = Object.keys(LABELS).filter(function (k) { return d[k]; }).map(function (k) { return '<dt>' + LABELS[k] + '</dt><dd>' + esc(NICE[k] ? NICE[k][d[k]] || d[k] : d[k]) + '</dd>'; }).join('');
  }

  /* ---------- 보내기 ---------- */
  function say(cls, html) { if (!status) return; status.className = 'form-status ' + cls; status.innerHTML = html; }
  var BTN = submit ? submit.textContent : '';
  var busy = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    if (status) status.className = 'form-status';
    if (!validate(form)) {
      // 단계형이면 오류가 있는 단계로 이동
      var bad = form.querySelector('.is-invalid');
      if (panels.length && bad) { var p = bad.closest('.cw-panel'); if (p) show(+p.getAttribute('data-step')); }
      say('err', '표시한 항목을 확인해 주세요.'); return;
    }
    var data = values();
    data.form = kind === 'legacy' ? undefined : kind; data.page = location.href; data.client_key = ckey();
    busy = true; if (submit) { submit.disabled = true; submit.textContent = '보내는 중…'; }
    fetch(form.getAttribute('action') || '/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json().catch(function () { return { ok: r.ok }; }).then(function (j) { j._status = r.status; return j; }); })
      .then(function (j) {
        if (j.ok && (j.receipt || j.saved || j.mailed)) {
          try { if (window.gbTrack) window.gbTrack('goal', 'contact_submit', kind + (data.goal ? ':' + data.goal : '')); } catch (er) {}
          store.del(DRAFT); store.del(KEY);
          var no = document.getElementById('rc-no'); if (no) no.textContent = j.receipt || ('#' + (j.id || '-'));
          var rp = document.getElementById('rc-reply');
          if (rp && kind === 'owner') rp.textContent = '영업일 기준 2~3일 안에 ' + (data.reply_via === 'phone' ? '전화로' : '이메일로') + ' 먼저 검토할 방향을 회신드립니다.' + (j.confirmed ? ' 접수 확인 메일도 보내드렸습니다.' : '');
          form.hidden = true; var mn = document.getElementById('member-note'); if (mn) mn.hidden = true;
          if (done) { done.hidden = false; done.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
          return;
        }
        if (j.error === 'validation' && j.fields) {
          j.fields.forEach(function (f) { var el = form.elements[f]; if (el) setInvalid(el.length ? el[0] : el, true); });
          var bad = form.querySelector('.is-invalid'); if (panels.length && bad) { var p = bad.closest('.cw-panel'); if (p) show(+p.getAttribute('data-step')); }
          say('err', '표시한 항목을 확인해 주세요.'); return;
        }
        fallback(j, data);
      })
      .catch(function () { say('err', '응답을 받지 못했습니다. 입력한 내용은 그대로 있습니다. 같은 버튼을 다시 누르셔도 한 번만 접수됩니다.'); })
      .then(function () { busy = false; if (submit) { submit.disabled = false; submit.textContent = BTN; } });
  });

  function fallback(j, d) {
    var email = (document.querySelector('.contact-aside .ct a[href^="mailto:"]') || {}).textContent || '';
    var lines = ['[' + ({ owner: '건물주 공간 검토 요청', tenant: '출점·운영 조건 등록', refer: '공간·프로젝트 소개' }[kind] || '공간 검토 요청') + ']'];
    Object.keys(d).forEach(function (k) { if (d[k] && ['website', 'agree', 'client_key', 'page', 'form', 'source'].indexOf(k) < 0) lines.push((LABELS[k] || k) + ': ' + d[k]); });
    var href = 'mailto:' + email + '?subject=' + encodeURIComponent('[공백 접수] ' + (d.org || d.name || '')) + '&body=' + encodeURIComponent(lines.join('\n'));
    var why = j && j.error === 'not_configured' ? '접수 시스템이 아직 연결되지 않았습니다.' : '접수 중 문제가 생겼습니다.';
    say('err', why + ' 아래 버튼을 누르면 작성하신 내용이 담긴 이메일을 바로 보낼 수 있습니다. <a class="btn btn-ink btn-sm" style="margin-left:8px" href="' + href + '">이메일로 보내기</a>');
  }
})();
