/* 파트너 공유 링크 화면 (vacancy.co.kr/s/코드)
 * 1) 링크 상태 확인 → 2) 휴대폰 번호 뒤 4자리로 열기(서버 확인) → 3) 내용 그리기
 * 열람 기록·머문 시간, 관심 표시·문의(공백과 대화), 내 메모를 서버에 남깁니다. 관리자 미리보기에서는 남기지 않습니다. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var code = (location.pathname.match(/^\/s\/([a-z2-9]{6,16})\/?$/) || [])[1] || new URLSearchParams(location.search).get('code') || '';
  var gate = $('#gate'), gbody = $('#gate-body'), app = $('#app');
  var D = null, viewId = null, pingTimer = null, REGION = '';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }
  function kst(iso) { return new Date(new Date(iso).getTime() + 9 * 36e5).toISOString(); }
  function day(iso) { return iso ? kst(iso).slice(0, 10).replace(/-/g, '.') : ''; }
  function dtm(iso) { return iso ? kst(iso).slice(5, 16).replace('T', ' ').replace('-', '.') : ''; }
  function today() { return day(new Date().toISOString()); }
  function req(method, path, body) {
    var o = { method: method, credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(path, o).then(function (r) { return r.json().catch(function () { return { ok: false, error: r.status === 404 ? 'not_found' : 'server_error' }; }).then(function (j) { j._status = r.status; return j; }); })
      .catch(function () { return { ok: false, error: 'network' }; });
  }
  function act(action, extra, keep) {
    var b = { code: code, action: action }; for (var k in (extra || {})) b[k] = extra[k];
    if (keep) { try { fetch('/api/share/act', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); } catch (e) {} return Promise.resolve({ ok: true }); }
    return req('POST', '/api/share/act', b);
  }

  /* ---------- 입장 ---------- */
  var STATE_MSG = {
    not_found: ['링크를 찾을 수 없습니다', '주소가 바뀌었거나 잘못 입력되었을 수 있습니다. 공유해 드린 담당자에게 다시 받아 주세요.'],
    closed: ['공유가 끝난 자료입니다', '이 공간 정보는 공유를 마쳤습니다. 필요하시면 공유해 드린 담당자에게 연락해 주세요.'],
    expired: ['열람 기간이 지났습니다', '공유 기간이 끝난 자료입니다. 다시 보셔야 하면 공유해 드린 담당자에게 알려 주세요.'],
    paused: ['잠시 열람을 멈춘 자료입니다', '내용을 고치는 중이거나 잠시 공유를 멈췄습니다. 조금 뒤에 다시 열어 주세요.'],
    network: ['연결이 원활하지 않습니다', '인터넷 연결을 확인한 뒤 다시 열어 주세요.'],
  };
  function stateScreen(key) {
    var m = STATE_MSG[key] || ['잠시 문제가 생겼습니다', '조금 뒤에 다시 열어 주세요.'];
    gate.hidden = false; app.hidden = true;
    gbody.innerHTML = '<div class="g-state"><h1>' + esc(m[0]) + '</h1><p class="g-sub">' + esc(m[1]) + '</p></div>';
  }
  function pinScreen() {
    gate.hidden = false; app.hidden = true;
    gbody.innerHTML = (REGION ? '<p class="g-region">' + esc(REGION) + '</p>' : '') + '<h1' + (REGION ? ' class="has-region"' : '') + '>파트너 전용 공간 정보</h1><p class="g-sub">공유받으신 분의 휴대폰 번호 뒤 4자리를 입력해 주세요.</p>' +
      '<form id="pin-form" autocomplete="off" novalidate><label for="pin" class="sr">휴대폰 번호 뒤 4자리</label>' +
      '<input class="pin" id="pin" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="····" autocomplete="off">' +
      '<button class="btn pri" id="go" type="submit">열람하기</button><p class="g-msg" id="g-msg" role="status" aria-live="polite"></p><div class="g-choices" id="g-choices"></div></form>' +
      '<div class="g-apply"><p>열람 권한이 없으신가요?</p><button type="button" class="btn" id="to-apply">열람 신청하기</button></div>';
    var pin = $('#pin'), msg = $('#g-msg');
    pin.addEventListener('input', function () { pin.value = pin.value.replace(/\D/g, '').slice(0, 4); msg.textContent = ''; $('#g-choices').innerHTML = ''; });
    $('#pin-form').addEventListener('submit', function (e) { e.preventDefault(); unlock(null); });
    $('#to-apply').onclick = applyScreen;
    setTimeout(function () { pin.focus(); }, 50);
  }
  function unlock(viewerId) {
    var pin = $('#pin'), msg = $('#g-msg'), go = $('#go');
    if (!/^\d{4}$/.test(pin.value)) { msg.textContent = '숫자 4자리를 입력해 주세요.'; pin.focus(); return; }
    go.disabled = true; go.textContent = '확인 중…';
    req('POST', '/api/share/unlock', { code: code, pin: pin.value, viewer_id: viewerId || undefined }).then(function (j) {
      go.disabled = false; go.textContent = '열람하기';
      if (j.ok) { load(); return; }
      if (j.error === 'choose') {
        msg.textContent = j.message;
        $('#g-choices').innerHTML = (j.choices || []).map(function (c) { return '<button type="button" class="btn" data-v="' + c.id + '">' + esc(c.label) + '</button>'; }).join('');
        $$('#g-choices button').forEach(function (b) { b.onclick = function () { unlock(+b.dataset.v); }; });
        return;
      }
      if (STATE_MSG[j.error] && j.error !== 'network') { stateScreen(j.error); return; }
      msg.textContent = j.message || (j.error === 'network' ? '연결이 원활하지 않습니다. 다시 시도해 주세요.' : '확인하지 못했습니다. 다시 시도해 주세요.');
      pin.select();
    });
  }

  /* ---------- 열람 신청 (등록되지 않은 분) ---------- */
  var ROLES = ['중개사·중개법인', '리테일·입점 담당', '프랜차이즈 점포개발', '운영·위탁 파트너', '투자·자산운용', '시공·인테리어', '기타'];
  function applyScreen() {
    gate.hidden = false; app.hidden = true;
    gbody.innerHTML = (REGION ? '<p class="g-region">' + esc(REGION) + '</p>' : '') + '<h1' + (REGION ? ' class="has-region"' : '') + '>열람 신청</h1>' +
      '<p class="g-sub">공백 담당자가 확인한 뒤 승인하면, 적어 주신 휴대폰 번호 뒤 4자리로 이 자료를 보실 수 있습니다.</p>' +
      '<form id="ap-form" class="ap" novalidate>' +
      '<label for="ap-name">이름</label><input id="ap-name" maxlength="40" autocomplete="name" required>' +
      '<label for="ap-company">소속 <span>회사·브랜드</span></label><input id="ap-company" maxlength="60" autocomplete="organization" required>' +
      '<label for="ap-role">역할</label><select id="ap-role" required><option value="">골라 주세요</option>' + ROLES.map(function (r) { return '<option>' + esc(r) + '</option>'; }).join('') + '</select>' +
      '<label for="ap-phone">휴대폰 번호</label><input id="ap-phone" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="010-0000-0000" required>' +
      '<label for="ap-msg">문의 사항 <span>선택</span></label><textarea id="ap-msg" rows="3" maxlength="1000" placeholder="예: 입점을 검토하고 있습니다. 누구에게 링크를 받으셨는지도 적어 주시면 빨리 확인됩니다."></textarea>' +
      '<label class="agree"><input type="checkbox" id="ap-agree"><span>열람 신청 확인과 연락을 위해 이름·소속·역할·휴대폰 번호·문의 내용을 수집하고, 공유가 끝난 뒤 1년간 보관하는 데 동의합니다. 동의하지 않으면 신청할 수 없습니다.</span></label>' +
      '<button class="btn pri" id="ap-go" type="submit">신청 보내기</button><p class="g-msg" id="ap-msg-st" role="status" aria-live="polite"></p>' +
      '<button type="button" class="linkbtn g-back" id="ap-back">← 4자리 입력으로 돌아가기</button></form>';
    $('#ap-back').onclick = pinScreen;
    $('#ap-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var st = $('#ap-msg-st'), go = $('#ap-go');
      var b = { code: code, name: $('#ap-name').value.trim(), company: $('#ap-company').value.trim(), role: $('#ap-role').value, phone: $('#ap-phone').value, message: $('#ap-msg').value.trim(), agree: $('#ap-agree').checked };
      if (!b.name || !b.company || !b.role) { st.textContent = '이름, 소속, 역할을 채워 주세요.'; return; }
      if (!/^01\d{8,9}$/.test(b.phone.replace(/\D/g, ''))) { st.textContent = '휴대폰 번호를 확인해 주세요.'; $('#ap-phone').focus(); return; }
      if (!b.agree) { st.textContent = '개인정보 수집·이용에 동의해 주세요.'; return; }
      go.disabled = true; go.textContent = '보내는 중…';
      req('POST', '/api/share/apply', b).then(function (j) {
        go.disabled = false; go.textContent = '신청 보내기';
        if (!j.ok) { st.textContent = j.message || '보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; return; }
        gbody.innerHTML = (REGION ? '<p class="g-region">' + esc(REGION) + '</p>' : '') + '<div class="g-state' + (REGION ? ' has-region' : '') + '"><h1>열람 신청을 받았습니다</h1><p class="g-sub">' + esc(b.name) + ' 님, 공백 담당자가 확인한 뒤 승인하면 연락드리겠습니다. 승인되면 이 링크에서 휴대폰 번호 뒤 4자리(' + esc(b.phone.replace(/\D/g, '').slice(-4)) + ')를 넣어 보실 수 있습니다.</p>' +
          '<button type="button" class="btn" id="ap-done">4자리 입력 화면으로</button></div>';
        $('#ap-done').onclick = pinScreen;
      });
    });
    setTimeout(function () { $('#ap-name').focus(); }, 50);
  }

  function start() {
    if (!code) { stateScreen('not_found'); return; }
    req('GET', '/api/share/state?code=' + encodeURIComponent(code)).then(function (j) {
      if (!j.ok) { stateScreen(j.error === 'not_found' ? 'not_found' : j.error === 'network' ? 'network' : 'x'); return; }
      REGION = j.region || '';
      if (j.unlocked || j.preview) { load(); return; }
      if (j.status !== 'active') { stateScreen(j.status); return; }
      pinScreen();
    });
  }
  function load() {
    req('GET', '/api/share/content?code=' + encodeURIComponent(code)).then(function (j) {
      if (j.ok) { D = j; render(); return; }
      if (j.error === 'locked') { pinScreen(); return; }
      stateScreen(STATE_MSG[j.error] ? j.error : 'x');
    });
  }

  /* ---------- 그리기 ---------- */
  var C, F, V, wmText;
  function fileUrl(f) { return '/api/share/file?code=' + encodeURIComponent(code) + '&id=' + f.id; }
  function photo(f, cls, alt) { return '<div class="ph ' + (cls || '') + '" data-zoom="' + f.id + '"><img src="' + fileUrl(f) + '" alt="' + esc(alt || f.title || f.caption || '현장 사진') + '" loading="lazy"><span class="wm"></span></div>'; }
  function para(t, cls) { return t ? '<p class="' + cls + '">' + nl(t) + '</p>' : ''; }
  function floorsOfInterest() {
    var out = [];
    (C.floors || []).forEach(function (x) { if (out.indexOf(x.f) < 0) out.push(x.f); });
    if (!out.length) (C.stack || []).forEach(function (x) { if ((x.st === 'vacant' || x.st === 'soon') && out.indexOf(x.f) < 0) out.push(x.f); });
    return out.slice(0, 12);
  }
  // '8층'과 '8F'를 같은 층으로 봅니다 (층 띠를 누르면 같은 층 카드로 이동)
  var cardId = function (f) { return 'f-' + String(f).toUpperCase().replace(/층/g, 'F').replace(/[^0-9A-Z가-힣]/g, ''); };

  var telHref = function (p) { return 'tel:' + String(p || '').replace(/[^0-9+]/g, ''); };
  function contactBox(ct) {
    var rows = [];
    if (ct.phone) rows.push('<a class="ct" href="' + telHref(ct.phone) + '"><span>전화</span><b>' + esc(ct.phone) + '</b><small>' + esc(ct.name || '공백') + '</small></a>');
    if (ct.email) rows.push('<a class="ct" href="mailto:' + esc(ct.email) + '"><span>이메일</span><b>' + esc(ct.email) + '</b><small>주식회사 블랭크</small></a>');
    if (ct.site) rows.push('<a class="ct" href="https://' + esc(ct.site) + '" target="_blank" rel="noopener"><span>홈페이지</span><b>' + esc(ct.site) + '</b><small>공백 공실개발</small></a>');
    return rows.length ? '<div class="cts"><h3>직접 연락하실 곳</h3><div class="cts-g">' + rows.join('') + '</div></div>' : '';
  }

  /* 층 카드에서 여는 창: 문의하기 / 입점 신청 */
  function openSheet(kind, floor) {
    var sh = $('#sheet'), box = $('#sheet-in'), entry = kind === 'entry';
    var who = [V.company, V.name].filter(Boolean).join(' ');
    box.innerHTML = '<p class="sh-f">' + esc(floor) + '</p><h2 id="sheet-t">' + (entry ? '입점 신청' : '문의하기') + '</h2>' +
      '<p class="sh-s">' + (entry ? '남겨 주시면 공백 담당자가 확인하고 연락드립니다. 조건과 일정은 미팅에서 안내해 드립니다.' : '이 층에 대해 궁금한 점을 남겨 주세요. 답변은 이 화면의 대화에 남습니다.') + '</p>' +
      '<form id="sheet-form" class="ap" novalidate>' +
      (entry ? '<label for="en-name">이름 / 브랜드</label><input id="en-name" maxlength="60" value="' + esc(D.preview ? '' : who) + '" placeholder="예: 홍길동 / 브랜드명" required>' +
        '<label for="en-phone">연락처</label><input id="en-phone" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="010-0000-0000" required>' : '') +
      '<label for="en-body">' + (entry ? '신청 내용' : '문의 내용') + '</label><textarea id="en-body" rows="5" maxlength="2000" placeholder="' + (entry ? '예: 업종, 필요한 면적, 희망 입점 시기를 적어 주세요.' : '예: 층고와 전기 용량이 궁금합니다. 현장을 볼 수 있을까요?') + '" required></textarea>' +
      '<div class="sh-a"><button type="button" class="btn" id="sheet-x">닫기</button><button type="submit" class="btn pri" id="sheet-go"' + (D.preview ? ' disabled' : '') + '>' + (entry ? '입점 신청 보내기' : '문의 보내기') + '</button></div>' +
      '<p class="g-msg" id="sheet-msg" role="status" aria-live="polite">' + (D.preview ? '미리보기에서는 보낼 수 없습니다.' : '') + '</p></form>';
    sh.hidden = false; document.body.style.overflow = 'hidden';
    var close = function () { sh.hidden = true; document.body.style.overflow = ''; };
    $('#sheet-x').onclick = close;
    sh.onclick = function (e) { if (e.target === sh) close(); };
    setTimeout(function () { (entry && !$('#en-name').value ? $('#en-name') : entry ? $('#en-phone') : $('#en-body')).focus(); }, 50);
    $('#sheet-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#sheet-msg'), go = $('#sheet-go'), body = $('#en-body').value.trim();
      if (D.preview) return;
      var p, payload;
      if (entry) {
        var name = $('#en-name').value.trim(), phone = $('#en-phone').value.replace(/\D/g, '');
        if (!name) { msg.textContent = '이름 또는 브랜드를 적어 주세요.'; $('#en-name').focus(); return; }
        if (!/^0\d{8,10}$/.test(phone)) { msg.textContent = '연락처를 확인해 주세요.'; $('#en-phone').focus(); return; }
        if (!body) { msg.textContent = '신청 내용을 적어 주세요.'; $('#en-body').focus(); return; }
        payload = { floor: floor, name: name, phone: phone, body: body };
        p = act('entry', payload);
      } else {
        if (!body) { msg.textContent = '문의 내용을 적어 주세요.'; $('#en-body').focus(); return; }
        payload = { level: '', floors: [floor], requests: [], why: [], body: body };
        p = act('send', payload);
      }
      go.disabled = true; go.textContent = '보내는 중…';
      p.then(function (j) {
        if (!j.ok) { go.disabled = false; go.textContent = entry ? '입점 신청 보내기' : '문의 보내기'; msg.textContent = j.message || '보내지 못했습니다. 잠시 뒤에 다시 시도하시거나 전화로 연락해 주세요.'; return; }
        D.thread.push({ id: j.id, kind: entry ? 'entry' : 'message', mine: true, who: '나', body: body, meta: entry ? { entry: true, floors: [floor], brand: payload.name, phone: payload.phone } : payload, at: j.at });
        drawThread();
        box.innerHTML = '<p class="sh-f">' + esc(floor) + '</p><h2 id="sheet-t">' + (entry ? '입점 신청을 받았습니다' : '문의를 보냈습니다') + '</h2><p class="sh-s">' + (entry ? '공백 담당자가 확인한 뒤 적어 주신 연락처로 연락드리겠습니다.' : '확인 후 이 화면의 대화나 전화로 답변드리겠습니다.') + '</p><div class="sh-a"><button type="button" class="btn pri" id="sheet-x">확인</button></div>';
        $('#sheet-x').onclick = close; $('#sheet-x').focus();
      });
    });
  }

  function render() {
    C = D.content || {}; V = D.viewer; F = D.files || [];
    var photos = F.filter(function (f) { return f.kind === 'photo'; }), plans = F.filter(function (f) { return f.kind === 'plan'; }), maps = F.filter(function (f) { return f.kind === 'map'; });
    var hero = photos[0], rest = photos.slice(1);
    wmText = V.name + ' · ' + V.last4 + ' · 열람 ' + today();
    document.title = (C.headline || D.link.title) + ' · 공백 파트너 공유';
    var h = '';
    if (D.preview) h += '<div class="pv"><div class="wrap">관리자 미리보기입니다. 열람 기록과 메시지는 남지 않습니다. 파트너에게는 4자리를 넣은 뒤 이 화면이 보입니다.</div></div>';
    h += '<header class="top"><div class="wrap"><p class="mark">공백<i>.</i></p><p><b>' + esc(V.name) + '</b> 님께 공유 · ' + esc(day(D.link.updated_at)) + ' 기준' +
      (D.preview ? '' : '<br><button type="button" class="linkbtn" id="out">다른 번호로 보기</button>') + '</p></div></header>';

    // 첫 화면
    var stack = C.stack || [], cards = C.floors || [], cardSet = {};
    cards.forEach(function (x) { cardSet[cardId(x.f)] = 1; });
    h += '<section class="hero"><div class="wrap"><h1>' + esc(C.headline || D.link.title) + '</h1>';
    var addr = [C.address, C.access].filter(Boolean).join(' · ');
    if (addr) h += '<p class="addr">' + esc(addr) + '</p>';
    if ((C.tags || []).length) h += '<div class="tags">' + C.tags.map(function (t) { return '<span class="tag ' + esc(t.tone || '') + '">' + esc(t.t) + '</span>'; }).join('') + '</div>';
    h += para(C.lede, 'lede');
    if (hero || stack.length) {
      h += '<div class="hgrid' + (hero && stack.length ? '' : ' one') + '">';
      if (hero) h += '<figure style="margin:0">' + photo(hero, '', hero.title) + (hero.caption || hero.title ? '<figcaption class="cap">' + esc(hero.caption || hero.title) + '</figcaption>' : '') + '</figure>';
      if (stack.length) {
        h += '<div class="sect"><h3>' + esc(C.stack_title || '층별 현황') + '</h3><div class="stack">' + stack.map(function (r) {
          var id = cardId(r.f), link = (r.st === 'vacant' || r.st === 'soon') && cardSet[id];
          return '<div class="fl"><b>' + esc(r.f) + '</b>' + (link ? '<button type="button" class="bar ' + r.st + '" data-go="' + id + '">' + esc(r.t) + '</button>' : '<div class="bar ' + esc(r.st) + '">' + esc(r.t) + '</div>') + '</div>';
        }).join('') + '</div><div class="legend"><span class="lv">공실</span><span class="lo">퇴거 예정</span><span>입주 중</span></div></div>';
      }
      h += '</div>';
    }
    if ((C.facts || []).length) h += '<dl class="facts">' + C.facts.map(function (f) { return '<div><dt>' + esc(f.l) + '</dt><dd>' + esc(f.v) + (f.s ? '<small>' + esc(f.s) + '</small>' : '') + '</dd></div>'; }).join('') + '</dl>';
    h += '</div></section>';

    // 입지·상권·장점
    var pts = C.points || [];
    if (pts.length) {
      h += '<section class="band"><div class="wrap"><h2 class="h2">' + esc(C.points_title || '입지와 상권') + '</h2>' + para(C.points_lead, 'lead') + '<div class="pts">' + pts.map(function (x) {
        return '<article class="pt">' + (x.g ? '<p class="pt-g">' + esc(x.g) + '</p>' : '') + '<h3>' + esc(x.t) + '</h3>' + (x.d ? '<p>' + esc(x.d) + '</p>' : '') + '</article>';
      }).join('') + '</div>' + para(C.points_src, 'src') + '</div></section>';
    }

    // 층별 카드 — 사실만 싣고, 판단은 보는 분께 맡깁니다. 층마다 문의·입점 신청 버튼.
    if (cards.length) {
      h += '<section class="band"><div class="wrap"><h2 class="h2">' + esc(C.floors_title || '층별 공간 정보') + '</h2>' + para(C.floors_lead, 'lead') + '<div class="cards">' + cards.map(function (x) {
        var dl = [['용도', x.reg], ['공간 특징', x.desc], ['확인할 점', x.check]].filter(function (r) { return r[1]; });
        return '<article class="fc" id="' + cardId(x.f) + '"><div class="fc-h"><h3>' + esc(x.f) + '</h3>' + (x.st ? '<span class="st">' + esc(x.st) + '</span>' : '') + '</div>' + (x.area ? '<p class="area">' + esc(x.area) + '</p>' : '') +
          (dl.length ? '<dl>' + dl.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd></div>'; }).join('') + '</dl>' : '') +
          '<div class="fc-a"><button type="button" class="btn" data-ask="' + esc(x.f) + '">문의하기</button><button type="button" class="btn pri" data-entry="' + esc(x.f) + '">입점 신청</button></div></article>';
      }).join('') + '</div>' + para(C.floors_note, 'rule') + '</div></section>';
    }

    // 사진
    if (rest.length) {
      h += '<section class="band"><div class="wrap"><h2 class="h2">' + esc(C.photos_title || '현장 사진') + '</h2>' + para(C.photos_lead, 'lead') + '<div class="duo">' + rest.map(function (f) {
        return '<figure>' + photo(f) + (f.title ? '<h3>' + esc(f.title) + '</h3>' : '') + (f.caption ? '<p>' + esc(f.caption) + '</p>' : '') + '</figure>';
      }).join('') + '</div>' + para(C.photos_src, 'src') + '</div></section>';
    }

    // 평면
    if (plans.length || (C.plan_notes || []).length) {
      h += '<section class="band"><div class="wrap"><h2 class="h2">' + esc(C.plan_title || '평면도') + '</h2>' + para(C.plan_lead, 'lead') + '<div class="pgrid' + (plans.length ? '' : ' one') + '">';
      if (plans.length) h += '<div>' + plans.map(function (f) { return '<div class="plan" data-zoom="' + f.id + '"><img src="' + fileUrl(f) + '" alt="' + esc(f.title || '평면도') + '" loading="lazy"><span class="wm"></span></div>' + (f.caption ? '<p class="cap">' + esc(f.caption) + '</p>' : ''); }).join('') + '</div>';
      if ((C.plan_notes || []).length) h += '<ul class="ul">' + C.plan_notes.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>';
      h += '</div>' + para(C.plan_src, 'src') + '</div></section>';
    }

    // 위치
    var q = C.map_query || C.address;
    if (q || maps.length || (C.timeline || []).length) {
      var links = q ? '<div class="links"><a class="btn" data-map href="https://map.kakao.com/link/search/' + encodeURIComponent(q) + '" target="_blank" rel="noopener noreferrer">카카오맵에서 보기</a><a class="btn" data-map href="https://map.naver.com/p/search/' + encodeURIComponent(q) + '" target="_blank" rel="noopener noreferrer">네이버지도에서 보기</a></div>' : '';
      h += '<section class="band"><div class="wrap"><h2 class="h2">' + esc(C.loc_title || '위치') + '</h2>' + para(C.loc_lead, 'lead') + '<div class="lgrid' + ((C.timeline || []).length ? '' : ' one') + '"><div class="maps">';
      if (maps.length) h += maps.map(function (f) { return photo(f, '', f.title || '위치 지도') + (f.caption ? '<p class="cap">' + esc(f.caption) + '</p>' : ''); }).join('');
      else if (C.address) h += '<div class="addrcard"><b>' + esc(C.address) + '</b>' + (C.access ? '<span class="cap">' + esc(C.access) + '</span>' : '') + '</div>';
      h += links + para(C.loc_src, 'src') + '</div>';
      if ((C.timeline || []).length) h += '<div><h3 style="font-size:16px;margin-bottom:14px">' + esc(C.timeline_title || '주변 개발 일정') + '</h3><ul class="tl">' + C.timeline.map(function (t) { return '<li><p class="d">' + esc(t.d) + '</p><p class="t">' + esc(t.t) + '</p>' + (t.s ? '<p class="s">' + esc(t.s) + '</p>' : '') + '</li>'; }).join('') + '</ul>' + para(C.timeline_src, 'src') + '</div>';
      h += '</div></div></section>';
    }

    // 기본 정보·확인할 점
    if ((C.specs || []).length || (C.checks || []).length) {
      h += '<section class="band"><div class="wrap"><h2 class="h2">' + esc(C.spec_title || '건물 기본 정보') + '</h2>' + para(C.spec_lead, 'lead') + '<div class="spec' + ((C.specs || []).length && (C.checks || []).length ? '' : ' one') + '">';
      if ((C.specs || []).length) h += '<dl class="kv">' + C.specs.map(function (s) { return '<div><dt>' + esc(s.k) + '</dt><dd>' + esc(s.v) + '</dd></div>'; }).join('') + '</dl>';
      if ((C.checks || []).length) h += '<ul class="chk">' + C.checks.map(function (c) { return '<li><b>' + esc(c.t) + '</b>' + (c.d ? '<span>' + esc(c.d) + '</span>' : '') + '</li>'; }).join('') + '</ul>';
      h += '</div>' + para(C.spec_src, 'src') + '</div></section>';
    }

    // 의견·문의
    var fls = floorsOfInterest(), ct = D.contact || {};
    var chips = function (g, list, cls, multi) { return '<div class="chips" data-g="' + g + '"' + (multi ? ' data-m="1"' : '') + '>' + list.map(function (x) { return '<button type="button" class="chip ' + (cls || '') + '" aria-pressed="false">' + esc(x) + '</button>'; }).join('') + '</div>'; };
    h += '<section class="band" id="ask"><div class="wrap"><h2 class="h2">' + esc(C.ask_title || '검토 의견과 문의를 보내 주세요') + '</h2><p class="lead">' + esc(C.ask_lead || '고르고 보내시면 공백 담당자에게 바로 전달됩니다. 임대 조건과 일정은 관심 있으신 분께 미팅에서 따로 안내해 드립니다.') + '</p>';
    if ((D.notices || []).length) h += '<div class="notice"><b>공백 공지</b>' + D.notices.map(function (n) { return '<p>' + nl(n.body) + '<time>' + esc(dtm(n.at)) + '</time></p>'; }).join('') + '</div>';
    h += '<div class="ask"><form id="ask-form" novalidate>' +
      '<div class="grp"><p>이 공간, 어떻게 보세요?</p>' + chips('lv', ['적극 검토', '검토 중', '이번엔 패스'], 'lv') + '</div>' +
      '<div class="grp" id="why" hidden><p>어떤 점이 맞지 않으셨나요? 여러 개 고르셔도 됩니다</p>' + chips('why', ['위치', '면적', '층', '업종', '공사 부담', '시기'], '', true) + '</div>' +
      (fls.length ? '<div class="grp"><p>관심 있는 층</p>' + chips('fl', fls, '', true) + '</div>' : '') +
      '<div class="grp"><p>요청하실 것</p>' + chips('rq', ['현장 답사', '미팅 요청', '추가 사진·자료', '통화 요청'], '', true) + '</div>' +
      '<div class="grp"><p><label for="note">하실 말씀</label></p><textarea id="note" rows="4" maxlength="2000" placeholder="예: 다음 주 화·목 오후에 현장을 보고 싶습니다."></textarea></div>' +
      '<div class="acts"><button type="submit" class="btn pri" id="send"' + (D.preview ? ' disabled' : '') + '>공백에 보내기</button></div><p class="a-msg" id="a-msg" role="status" aria-live="polite"></p></form>' +
      '<div class="thread"><h3>공백과 나눈 대화</h3><div class="msgs" id="msgs"></div>' +
      '</div></div>' + contactBox(ct) + '</div></section>';

    // 메모
    h += '<section class="band memo"><div class="wrap"><div style="max-width:760px"><h2 class="h2"><label for="memo">내 메모</label></h2><p class="lead" style="margin-bottom:12px">' + esc(V.name) + ' 님만 보는 메모입니다. 공백도 볼 수 없으니 검토하면서 편하게 적어 두세요.</p>' +
      '<textarea id="memo" rows="5" maxlength="4000" placeholder="예: 현장 답사 후 본사 보고 12/15"' + (D.preview ? ' disabled' : '') + '></textarea><p class="st2" id="memo-st"></p></div></div></section>';

    // 끝
    h += '<footer class="foot"><div class="wrap"><p><b style="color:var(--ink)">' + esc(V.name) + '</b> 님께 공유한 검토용 자료입니다.</p>' +
      (C.footer || []).map(function (f) { return '<p>' + esc(f) + '</p>'; }).join('') +
      '<p class="co"><b>주식회사 블랭크</b> · 공백 공실개발</p><p>' + (ct.email ? '이메일 <a href="mailto:' + esc(ct.email) + '">' + esc(ct.email) + '</a>' : '') + (ct.email && ct.site ? ' · ' : '') + (ct.site ? '홈페이지 <a href="https://' + esc(ct.site) + '" target="_blank" rel="noopener">' + esc(ct.site) + '</a>' : '') + '</p></div></footer>';

    app.innerHTML = h; gate.hidden = true; app.hidden = false;
    $$('.wm', app).forEach(function (el) { el.textContent = wmText; });
    drawThread();
    wire();
    if (!D.preview) startView();
  }

  function metaLine(m) {
    if (!m) return '';
    var t = [];
    if (m.entry) { t.push('입점 신청' + (m.floors && m.floors.length ? ' · ' + m.floors.join(', ') : '')); if (m.brand) t.push('이름·브랜드: ' + m.brand); if (m.phone) t.push('연락처: ' + String(m.phone).replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3')); return t.join(' · '); }
    if (m.level) t.push('관심도: ' + m.level);
    if (m.floors && m.floors.length) t.push('관심 층: ' + m.floors.join(', '));
    if (m.why && m.why.length) t.push('맞지 않는 점: ' + m.why.join(', '));
    if (m.requests && m.requests.length) t.push('요청: ' + m.requests.join(', '));
    return t.join(' · ');
  }
  function drawThread() {
    var box = $('#msgs'), T = D.thread || [];
    if (!T.length) { box.innerHTML = '<p class="empty">아직 주고받은 이야기가 없습니다. 문의나 입점 신청을 보내시면 이곳에 남습니다.</p>'; return; }
    box.innerHTML = T.map(function (m) {
      var cls = m.mine ? 'me' : m.who === '공백' ? 'gb' : 'co';
      var meta = metaLine(m.meta);
      return '<div class="msg ' + cls + '"><p class="who"><b>' + esc(m.who) + '</b> · ' + esc(dtm(m.at)) + '</p>' + (meta ? '<p class="meta">' + esc(meta) + '</p>' : '') + (m.body ? '<p class="body">' + esc(m.body) + '</p>' : '') + '</div>';
    }).join('');
    box.scrollTop = box.scrollHeight;
  }

  function sel(g) { return $$('[data-g="' + g + '"] .chip[aria-pressed="true"]', app).map(function (b) { return b.textContent; }); }
  function wire() {
    var out = $('#out'); if (out) out.onclick = function () { act('logout').then(function () { location.reload(); }); };
    $$('[data-go]', app).forEach(function (b) {
      b.onclick = function () { var t = document.getElementById(b.dataset.go); if (!t) return; $$('.fc.hi', app).forEach(function (x) { x.classList.remove('hi'); }); t.classList.add('hi'); t.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    });
    $$('[data-ask]', app).forEach(function (b) { b.onclick = function () { openSheet('ask', b.dataset.ask); }; });
    $$('[data-entry]', app).forEach(function (b) { b.onclick = function () { openSheet('entry', b.dataset.entry); }; });
    // 크게 보기
    var lb = $('#lb'), lbIn = $('#lb-in'), lbImg = $('#lb-img'), lbSize = $('#lb-size');
    var closeLb = function () { lb.hidden = true; lbIn.classList.remove('big'); lbSize.textContent = '더 크게'; document.body.style.overflow = ''; };
    $$('[data-zoom]', app).forEach(function (z) {
      z.onclick = function () { var img = z.querySelector('img'); lbImg.src = img.src; lbImg.alt = img.alt; $('#lb-wm').textContent = wmText; lb.hidden = false; document.body.style.overflow = 'hidden'; if (viewId) act('zoom', { view_id: viewId }); };
    });
    lbSize.onclick = function () { var big = lbIn.classList.toggle('big'); lbSize.textContent = big ? '화면에 맞추기' : '더 크게'; };
    $('#lb-x').onclick = closeLb;
    lb.onclick = function (e) { if (e.target === lb || e.target.classList.contains('lb-body')) closeLb(); };
    document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; if (!lb.hidden) closeLb(); var sh = $('#sheet'); if (sh && !sh.hidden) { sh.hidden = true; document.body.style.overflow = ''; } });
    $$('[data-map]', app).forEach(function (a) { a.addEventListener('click', function () { if (viewId) act('map', { view_id: viewId }); }); });

    // 의견·문의
    $$('[data-g]', app).forEach(function (g) {
      g.addEventListener('click', function (e) {
        var b = e.target.closest('.chip'); if (!b) return;
        var on = b.getAttribute('aria-pressed') !== 'true';
        if (!g.dataset.m) $$('.chip', g).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
        b.setAttribute('aria-pressed', String(on));
        $('#why').hidden = sel('lv')[0] !== '이번엔 패스';
        $('#a-msg').textContent = '';
      });
    });
    $('#ask-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var amsg = $('#a-msg'), btn = $('#send');
      if (D.preview) { amsg.textContent = '미리보기에서는 보낼 수 없습니다.'; return; }
      var lv = sel('lv')[0] || '', body = $('#note').value.trim();
      var payload = { level: lv, floors: sel('fl'), requests: sel('rq'), why: lv === '이번엔 패스' ? sel('why') : [], body: body };
      if (!lv && !payload.floors.length && !payload.requests.length && !body) { amsg.textContent = '관심 정도나 요청, 하실 말씀 가운데 하나는 골라 주세요.'; return; }
      btn.disabled = true; btn.textContent = '보내는 중…';
      act('send', payload).then(function (j) {
        btn.disabled = false; btn.textContent = '공백에 보내기';
        if (!j.ok) { amsg.textContent = j.message || '보내지 못했습니다. 잠시 뒤에 다시 시도하시거나 전화로 연락해 주세요.'; return; }
        D.thread.push({ id: j.id, kind: 'message', mine: true, who: '나', body: body, meta: payload, at: j.at });
        drawThread();
        $$('[data-g] .chip', app).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); }); $('#why').hidden = true; $('#note').value = '';
        amsg.textContent = '공백에 보냈습니다. 확인 후 이 대화나 전화로 답변드리겠습니다.';
      });
    });

    // 메모
    var memo = $('#memo'), mst = $('#memo-st'), tm = 0;
    if (D.memo) { memo.value = D.memo.body || ''; if (D.memo.at) mst.textContent = '마지막 저장 ' + dtm(D.memo.at); }
    if (D.preview) mst.textContent = '미리보기에서는 메모를 쓸 수 없습니다.';
    memo.addEventListener('input', function () {
      clearTimeout(tm); mst.textContent = '저장 중…';
      tm = setTimeout(function () { act('memo', { body: memo.value }).then(function (j) { mst.textContent = j.ok ? '저장됨 ' + dtm(j.at || new Date().toISOString()) : '저장하지 못했습니다. 잠시 뒤 다시 적어 주세요.'; }); }, 800);
    });
  }

  /* ---------- 열람 기록 (머문 시간) ---------- */
  function startView() {
    act('view').then(function (j) { if (j.ok && j.view_id) viewId = j.view_id; });
    clearInterval(pingTimer);
    pingTimer = setInterval(function () { if (viewId && document.visibilityState === 'visible') act('ping', { view_id: viewId }); }, 30000);
    document.addEventListener('visibilitychange', function () { if (viewId && document.visibilityState === 'hidden') act('ping', { view_id: viewId }, true); });
  }

  start();
})();
