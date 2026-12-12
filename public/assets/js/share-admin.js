/* 파트너 공유 링크 관리 (관리자 /admin #/shares · #/share/:id · 프로젝트의 '공유 링크' 탭)
 * 링크 주소: vacancy.co.kr/s/코드 — 등록한 열람자의 휴대폰 번호 뒤 4자리로 열립니다. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kst(iso) { return new Date(new Date(iso).getTime() + 9 * 36e5).toISOString(); }
  function dt(iso) { return iso ? kst(iso).replace('T', ' ').slice(0, 16) : ''; }
  function day(iso) { return iso ? kst(iso).slice(0, 10) : ''; }
  function ago(iso) { if (!iso) return '-'; var h = (Date.now() - new Date(iso).getTime()) / 36e5; if (h < 1) return '방금'; if (h < 24) return Math.floor(h) + '시간 전'; if (h < 24 * 30) return Math.floor(h / 24) + '일 전'; return day(iso); }
  function dur(s) { s = Math.round(s || 0); if (s < 60) return s ? s + '초' : '-'; var m = Math.round(s / 60); return m < 60 ? m + '분' : Math.floor(m / 60) + '시간 ' + (m % 60) + '분'; }
  function size(n) { return !n ? '' : n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB'; }
  function req(method, path, body, isForm) {
    var o = { method: method, credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (body !== undefined) { if (isForm) o.body = body; else { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); } }
    return fetch(path, o).then(function (r) { return r.json().catch(function () { return { ok: false, error: r.status === 404 ? 'not_found' : 'server_error' }; }).then(function (j) { j._status = r.status; return j; }); })
      .catch(function () { return { ok: false, error: 'server_error' }; });
  }
  var ERR = { not_found: '찾을 수 없습니다.', validation: '입력값을 확인해 주세요.', forbidden: '권한이 없습니다.', file_too_large: '파일은 10MB 이하만 올릴 수 있습니다.', server_error: '일시적인 오류가 생겼습니다.' };
  function errText(j) { return (j && (j.message || ERR[j.error])) || ERR.server_error; }
  var H = { toast: function (m) { alert(m); } };
  function toast(m, bad) { H.toast(m, bad); }
  function post(body) { return req('POST', '/api/admin/shares', body).then(function (j) { if (!j.ok) toast(errText(j), true); return j; }); }
  var origin = location.origin.indexOf('localhost') > -1 || location.origin.indexOf('127.0.0.1') > -1 ? location.origin : 'https://vacancy.co.kr';
  var urlOf = function (code) { return origin + '/s/' + code; };
  var ST = { active: '공유 중', paused: '일시 중지', closed: '종료' };
  function stChip(l, today) {
    var exp = l.expires && today && l.expires < today;
    var cls = l.status === 'active' && !exp ? 'st-contract' : l.status === 'paused' ? 'st-review' : '';
    return '<span class="st ' + cls + '">' + (exp && l.status !== 'closed' ? '기간 끝남' : ST[l.status] || l.status) + '</span>';
  }
  function copy(text, done) {
    var ok = function () { toast(done || '복사했습니다.'); };
    try { navigator.clipboard.writeText(text).then(ok, function () { fallback(); }); } catch (e) { fallback(); }
    function fallback() { var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); ok(); } catch (e) { prompt('복사해 주세요', text); } t.remove(); }
  }
  // 미리보기와 같은 규칙: 지역 칸이 비면 주소에서 시·구만
  function regionOf(c) {
    if (c && c.region) return c.region;
    var t = String((c && c.address) || '').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(Boolean), out = [], i = 0, sido = false;
    var SD = { '서울특별시': '서울', '경기도': '경기', '부산광역시': '부산', '인천광역시': '인천', '대구광역시': '대구', '대전광역시': '대전', '광주광역시': '광주', '울산광역시': '울산', '제주특별자치도': '제주' };
    if (t.length && (SD[t[0]] || /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)/.test(t[0]))) { out.push(SD[t[0]] || t[0].replace(/(특별시|광역시|특별자치시|특별자치도|도)$/, '')); i = 1; sido = true; }
    for (; i < t.length && out.length < 3; i++) { if (/(시|군|구)$/.test(t[i]) && !/\d/.test(t[i])) { out.push(t[i]); if (/구$|군$/.test(t[i])) break; } else break; }
    return out.length > (sido ? 1 : 0) ? out.join(' ') : '';
  }
  function kakaoText(l, c, name) {
    var head = (c && c.headline) || l.title, rg = regionOf(c);
    return '[공백] ' + (name ? name + '님, ' : '') + (rg ? rg + ' ' : '') + head + ' 공간 정보를 공유드립니다.\n링크에서 휴대폰 번호 뒤 4자리를 넣으시면 사진·도면·층별 현황을 보실 수 있습니다.\n' + urlOf(l.code) +
      (l.expires ? '\n(' + l.expires.slice(5).replace('-', '월 ') + '일까지 열람 가능 · 외부 전달은 삼가 부탁드립니다)' : '\n(외부 전달은 삼가 부탁드립니다)');
  }

  /* ---------- 목록 ---------- */
  function rowsHtml(items, today, showProject) {
    if (!items.length) return '<tr class="empty-row"><td colspan="' + (showProject ? 7 : 6) + '">아직 만든 공유 링크가 없습니다.</td></tr>';
    return items.map(function (x) {
      return '<tr data-id="' + x.id + '"><td><b>' + esc(x.title) + '</b><div class="age">vacancy.co.kr/s/' + esc(x.code) + '</div></td>' +
        (showProject ? '<td class="nw">' + (x.pcode ? '<span class="pj-code">' + esc(x.pcode) + '</span>' : '<span class="age">프로젝트 없음</span>') + '</td>' : '') +
        '<td class="nw">' + stChip(x, today) + (x.expires ? '<div class="age">~' + esc(x.expires) + '</div>' : '') + '</td>' +
        '<td class="num">' + x.opened + ' / ' + x.viewers + '명<div class="age">' + x.views + '회 열람</div></td>' +
        '<td class="num">' + (x.hot ? '<b>' + x.hot + '</b>' : '-') + '</td>' +
        '<td class="num">' + (x.open_msgs ? '<span class="st st-new">' + x.open_msgs + '건</span>' : '-') + (x.pending ? '<div class="age">신청 ' + x.pending + '건</div>' : '') + '</td>' +
        '<td class="nw">' + ago(x.last_at) + '</td></tr>';
    }).join('');
  }
  var HEAD = function (showProject) { return '<thead><tr><th>공유 링크</th>' + (showProject ? '<th>프로젝트</th>' : '') + '<th>상태</th><th class="num">열어 본 사람</th><th class="num">적극 검토</th><th class="num">답변 대기</th><th>최근 열람</th></tr></thead>'; };

  function list(view, helpers) {
    H = helpers || H;
    view.innerHTML = '<p class="muted-s">불러오는 중…</p>';
    Promise.all([req('GET', '/api/admin/shares'), req('GET', '/api/center/projects')]).then(function (rs) {
      var j = rs[0], P = rs[1].ok ? rs[1].items : [];
      if (!j.ok) { view.innerHTML = '<p class="muted-s">' + esc(errText(j)) + '</p>'; return; }
      view.innerHTML = '<div class="v-head"><div><h1>공유 링크</h1><p>임대인센터 프로젝트의 공간 정보를 주요 파트너에게 링크로 보여 줍니다. 주소는 공개돼도 괜찮고, 등록한 분의 휴대폰 번호 뒤 4자리를 넣어야 열립니다.</p></div><div class="acts"><a class="btn btn-outline btn-sm" href="#/share-people?tab=requests">열람 신청' + (j.items.reduce(function (a, x) { return a + (x.pending || 0); }, 0) ? ' ' + j.items.reduce(function (a, x) { return a + (x.pending || 0); }, 0) + '건' : '') + '</a><a class="btn btn-outline btn-sm" href="#/share-people">공유 파트너 DB</a><button type="button" class="btn btn-primary btn-sm" id="sh-new">새 공유 링크</button></div></div>' +
        '<form class="card form-v" id="sh-form" hidden style="margin-bottom:14px"><h2>새 공유 링크</h2><div class="pj-fgrid"><div class="field"><label>프로젝트</label><select name="project_id"><option value="">프로젝트 없이 만들기</option>' +
        P.map(function (p) { return '<option value="' + p.id + '">' + esc((p.code || '') + ' ' + p.title) + '</option>'; }).join('') + '</select></div><div class="field"><label>링크 제목 <span class="muted-s">(관리용, 비우면 건물 이름으로)</span></label><input type="text" name="title" maxlength="80"></div></div>' +
        '<p class="muted-s" style="margin-bottom:12px">프로젝트를 고르면 주소·층별 임대 현황으로 첫 내용을 채웁니다. 임대인 정보·가격·내부 메모는 가져오지 않습니다.</p><button class="btn btn-ink btn-sm">만들기</button></form>' +
        '<div class="tbl-wrap"><table class="tbl">' + HEAD(true) + '<tbody id="sh-body">' + rowsHtml(j.items, j.today, true) + '</tbody></table></div>';
      $('#sh-new').onclick = function () { var f = $('#sh-form'); f.hidden = !f.hidden; };
      $('#sh-form').onsubmit = function (e) { e.preventDefault(); var E = e.target.elements; post({ action: 'create', project_id: E.project_id.value || null, title: E.title.value }).then(function (k) { if (k.ok) { toast('만들었습니다. 열람자를 등록해 주세요.'); location.hash = '#/share/' + k.id + '?tab=viewers'; } }); };
      $$('#sh-body tr[data-id]').forEach(function (tr) { tr.onclick = function () { location.hash = '#/share/' + tr.dataset.id; }; });
    });
  }

  /* ---------- 프로젝트 탭 ---------- */
  function projectTab(el, X) {
    H = { toast: X.toast };
    var P = X.D().project;
    el.innerHTML = '<p class="muted-s">불러오는 중…</p>';
    req('GET', '/api/admin/shares?project_id=' + P.id).then(function (j) {
      if (!j.ok) { el.innerHTML = '<p class="muted-s">' + esc(errText(j)) + '</p>'; return; }
      el.innerHTML = '<section class="pj-sec"><div class="pj-sec-h" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px"><div><h2 class="pj-h2" style="margin:0">공유 링크</h2><p class="muted-s">이 프로젝트의 공간 정보를 파트너에게 보여 주는 링크입니다. 등록한 분의 휴대폰 번호 뒤 4자리로 열리고, 누가 언제 봤는지와 문의가 여기 모입니다.</p></div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="shp-new">새 공유 링크 만들기</button></div>' +
        '<div class="tbl-wrap"><table class="tbl">' + HEAD(false) + '<tbody id="shp-body">' + rowsHtml(j.items, j.today, false) + '</tbody></table></div></section>';
      $('#shp-new').onclick = function () { post({ action: 'create', project_id: P.id }).then(function (k) { if (k.ok) { toast('만들었습니다. 열람자를 등록해 주세요.'); location.hash = '#/share/' + k.id + '?tab=viewers'; } }); };
      $$('#shp-body tr[data-id]').forEach(function (tr) { tr.onclick = function () { location.hash = '#/share/' + tr.dataset.id; }; });
    });
  }

  /* ---------- 열람 신청 카드 (링크 상세·파트너 DB 공용) ---------- */
  var RQ = { pending: ['승인 대기', 'st-new'], approved: ['승인함', 'st-contract'], rejected: ['거절함', ''] };
  function fmtPhone(p) { return String(p || '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3'); }
  function approveSms(r, code) { return 'sms:' + r.phone + '?&body=' + encodeURIComponent('[공백] ' + r.name + '님, 공간 정보 열람 신청이 승인되었습니다.\n아래 링크에서 휴대폰 번호 뒤 4자리(' + r.phone.slice(-4) + ')를 넣으시면 보실 수 있습니다.\n' + urlOf(code)); }
  function reqCard(r, l, actions, showLink) {
    var st = RQ[r.status] || [r.status, ''];
    var code = l ? l.code : r.lcode;
    return '<div class="shx-req' + (r.status === 'pending' ? ' wait' : '') + '" data-rid="' + r.id + '"><div class="shx-th-h"><b>' + esc(r.name) + ' <span class="age">' + esc(r.company || '') + (r.role ? ' · ' + esc(r.role) : '') + '</span></b><span class="st ' + st[1] + '">' + st[0] + '</span></div>' +
      (showLink ? '<p class="age">링크: <a href="#/share/' + r.link_id + '?tab=requests">' + esc((r.pcode ? r.pcode + ' ' : '') + (r.ltitle || '')) + '</a></p>' : '') +
      '<p class="shx-meta">' + esc(fmtPhone(r.phone)) + ' · 뒤 4자리 ' + esc(r.phone.slice(-4)) + ' · 신청 ' + dt(r.created_at) + (r.vstatus ? ' · <span class="age">이미 열람자(' + (r.vstatus === 'active' ? '열람 가능' : '중지') + ')</span>' : '') + '</p>' +
      (r.message ? '<p class="shx-body">' + esc(r.message) + '</p>' : '') +
      (r.status === 'rejected' && r.reason ? '<p class="age">거절 사유: ' + esc(r.reason) + '</p>' : '') +
      (r.decided_at ? '<p class="age">' + (r.status === 'approved' ? '승인' : '처리') + ' ' + dt(r.decided_at) + '</p>' : '') +
      '<div class="shx-reply-a">' +
      (actions && r.status === 'pending' ? '<button type="button" class="btn btn-ink btn-sm" data-ra="approve">승인하고 열람자로 등록</button><button type="button" class="btn btn-outline btn-sm" data-ra="reject">거절</button>' : '') +
      (r.status === 'approved' ? '<a class="btn btn-outline btn-sm" href="' + esc(approveSms(r, code)) + '">문자로 승인 알리기</a><button type="button" class="btn btn-outline btn-sm" data-ra="copy">승인 안내문 복사</button>' : '') +
      (r.status !== 'pending' ? '<button type="button" class="btn-link" data-ra="delete">기록 지우기</button>' : '') + '</div></div>';
  }
  function wireReq(el, reload, list) {
    $$('[data-ra]', el).forEach(function (b) {
      b.onclick = function () {
        var box = b.closest('[data-rid]'), id = +box.dataset.rid, act = b.dataset.ra;
        if (act === 'copy') {
          var r = (list || (window.__shxReqs || [])).filter(function (x) { return x.id === id; })[0];
          var code = r && (r.lcode || (window.__shxCode));
          if (r) copy('[공백] ' + r.name + '님, 공간 정보 열람 신청이 승인되었습니다.\n아래 링크에서 휴대폰 번호 뒤 4자리(' + r.phone.slice(-4) + ')를 넣으시면 보실 수 있습니다.\n' + urlOf(code), '승인 안내문을 복사했습니다.');
          return;
        }
        if (act === 'reject') { var why = prompt('거절 사유를 적어 두세요 (선택, 신청자에게는 보이지 않습니다)', ''); if (why === null) return; post({ action: 'req_reject', request_id: id, reason: why }).then(function (k) { if (k.ok) { toast('거절로 처리했습니다.'); reload(); } }); return; }
        if (act === 'delete') { if (!confirm('이 신청 기록을 지울까요?')) return; post({ action: 'req_delete', request_id: id }).then(function (k) { if (k.ok) reload(); }); return; }
        b.disabled = true;
        post({ action: 'req_approve', request_id: id }).then(function (k) { b.disabled = false; if (k.ok) { toast('승인했습니다. 뒤 4자리 ' + k.last4 + '로 열 수 있습니다.' + (k.dup ? ' 같은 4자리가 ' + k.dup + '명 더 있어 열 때 이름을 고르게 됩니다.' : '') + ' 문자로 알려 주세요.'); reload(); } });
      };
    });
  }

  /* ---------- 공유 파트너 DB (#/share-people) ---------- */
  var LV = { '적극 검토': 'st-new', '검토 중': 'st-review' };
  function people(view, helpers, tab0) {
    H = helpers || H;
    var tab = tab0 === 'requests' ? 'requests' : 'people', P = null, Rq = null, open = null, q = '', roleF = '';
    function load() {
      return Promise.all([req('GET', '/api/admin/share-people'), req('GET', '/api/admin/share-people?requests=1')]).then(function (rs) {
        if (!rs[0].ok) { view.innerHTML = '<p class="muted-s">' + esc(errText(rs[0])) + '</p>'; return; }
        P = rs[0]; Rq = rs[1].ok ? rs[1].items : []; window.__shxReqs = Rq; draw();
      });
    }
    function csv() {
      var rows = [['이름', '소속', '역할', '휴대폰', '받은 링크', '열어 본 링크', '열람 횟수', '최근 관심도', '보낸 의견', '열람 신청', '최근 열람', '처음 등록', '태그', '메모']];
      P.items.forEach(function (c) { rows.push([c.name, c.company, c.role, fmtPhone(c.phone), c.links, c.opened, c.views, c.level, c.msgs, c.reqs, c.last_view ? dt(c.last_view) : '', dt(c.created_at), c.tags, c.memo]); });
      var text = '\ufeff' + rows.map(function (r) { return r.map(function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','); }).join('\r\n');
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = '공유파트너DB_' + day(new Date().toISOString()) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    }
    function draw() {
      var pend = Rq.filter(function (r) { return r.status === 'pending'; }).length;
      var items = P.items.filter(function (c) { var t = [c.name, c.company, c.role, c.phone, c.tags, c.memo].join(' ').toLowerCase(); return (!q || t.indexOf(q.toLowerCase()) > -1) && (!roleF || c.role === roleF); });
      var h = '<a class="back" href="#/shares">← 공유 링크</a><div class="v-head"><div><h1>공유 파트너 DB</h1><p>공유 링크의 열람자와 열람 신청자를 휴대폰 번호 기준으로 한 사람씩 모았습니다. 누가 어떤 공간을 받아 봤고 어떻게 반응했는지 한곳에서 봅니다.</p></div><div class="acts"><button type="button" class="btn btn-outline btn-sm" id="pp-csv">CSV 내려받기</button></div></div>' +
        '<div class="pills" id="pp-tabs"><button type="button" data-t="requests" aria-pressed="' + (tab === 'requests') + '">열람 신청' + (pend ? '<span class="c">' + pend + '</span>' : '') + '</button><button type="button" data-t="people" aria-pressed="' + (tab === 'people') + '">파트너 목록<span class="c">' + P.items.length + '</span></button></div><div id="pp-body"></div>';
      view.innerHTML = h;
      $('#pp-csv').onclick = csv;
      $('#pp-tabs').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; tab = b.dataset.t; history.replaceState(null, '', '#/share-people' + (tab === 'requests' ? '?tab=requests' : '')); draw(); };
      var body = $('#pp-body');
      if (tab === 'requests') {
        var pp = Rq.filter(function (r) { return r.status === 'pending'; }), dd = Rq.filter(function (r) { return r.status !== 'pending'; }).slice(0, 100);
        body.innerHTML = '<div class="card"><h2>승인 대기 <small>' + pp.length + '건 · 모든 링크</small></h2>' + (pp.length ? pp.map(function (r) { return reqCard(r, null, true, true); }).join('') : '<p class="muted-s">대기 중인 신청이 없습니다.</p>') + '</div>' +
          (dd.length ? '<div class="card"><h2>최근 처리한 신청</h2>' + dd.map(function (r) { return reqCard(r, null, false, true); }).join('') + '</div>' : '');
        wireReq(body, load, Rq);
        return;
      }
      body.innerHTML = '<div class="card" style="padding:12px 16px"><div class="shx-filter"><input type="search" id="pp-q" placeholder="이름·소속·번호·태그·메모 검색" value="' + esc(q) + '"><select id="pp-role"><option value="">모든 역할</option>' + P.roles.map(function (r) { return '<option' + (r === roleF ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select><span class="muted-s">' + items.length + '명</span></div></div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>이름·소속</th><th>역할</th><th>휴대폰</th><th class="num">받은 링크</th><th class="num">열람</th><th>최근 관심도</th><th class="num">의견</th><th>최근 열람</th></tr></thead><tbody>' +
        (items.length ? items.map(function (c) {
          return '<tr data-cid="' + c.id + '"><td><b>' + esc(c.name || '-') + '</b>' + (c.company ? '<div class="age">' + esc(c.company) + '</div>' : '') + (c.pending ? ' <span class="st st-new">신청 대기</span>' : '') + (c.tags ? '<div class="age">#' + esc(c.tags) + '</div>' : '') + '</td>' +
            '<td class="nw">' + esc(c.role || '-') + '</td><td class="nw">' + esc(fmtPhone(c.phone)) + '</td><td class="num">' + c.opened + ' / ' + c.links + '</td><td class="num">' + (c.views || 0) + '회</td>' +
            '<td class="nw">' + (c.level ? '<span class="st ' + (LV[c.level] || '') + '">' + esc(c.level) + '</span>' : '-') + '</td><td class="num">' + (c.msgs || '-') + '</td><td class="nw">' + (c.last_view ? ago(c.last_view) : '<span class="age">-</span>') + '</td></tr>' +
            (open === c.id ? '<tr class="shx-open"><td colspan="8" id="pp-detail"><p class="muted-s">불러오는 중…</p></td></tr>' : '');
        }).join('') : '<tr class="empty-row"><td colspan="8">아직 모인 파트너가 없습니다. 링크에 열람자를 등록하거나 열람 신청이 들어오면 여기에 쌓입니다.</td></tr>') + '</tbody></table></div>';
      var qi = $('#pp-q'); qi.oninput = function () { q = qi.value; var pos = qi.selectionStart; draw(); var n = $('#pp-q'); n.focus(); n.setSelectionRange(pos, pos); };
      $('#pp-role').onchange = function (e) { roleF = e.target.value; draw(); };
      $$('tr[data-cid]', body).forEach(function (tr) { tr.onclick = function () { open = open === +tr.dataset.cid ? null : +tr.dataset.cid; draw(); }; });
      if (open) detailRow(open);
    }
    function detailRow(id) {
      req('GET', '/api/admin/share-people?id=' + id).then(function (j) {
        var el = $('#pp-detail'); if (!el) return;
        if (!j.ok) { el.innerHTML = '<p class="muted-s">' + esc(errText(j)) + '</p>'; return; }
        var c = j.contact;
        el.innerHTML = '<div class="grid2"><div><h3 class="shx-h3">받은 공유 링크</h3>' + (j.links.length ? '<ul class="mini-list">' + j.links.map(function (v) { return '<li><span><a href="#/share/' + v.link_id + '">' + esc((v.pcode ? v.pcode + ' ' : '') + v.ltitle) + '</a><br><span class="age">' + (v.status === 'active' ? '열람 가능' : '중지') + ' · ' + (v.first_at ? (v.views || 0) + '회 · ' + dur(v.secs) + ' · 최근 ' + ago(v.last_at) : '아직 안 열어 봄') + (v.level ? ' · ' + esc(v.level) : '') + '</span></span></li>'; }).join('') + '</ul>' : '<p class="muted-s">아직 열람자로 등록된 링크가 없습니다.</p>') +
          (j.msgs.length ? '<h3 class="shx-h3">보낸 의견</h3><ul class="mini-list">' + j.msgs.slice(0, 10).map(function (m) { var t = []; if (m.meta) { if (m.meta.entry) t.push('입점 신청'); if (m.meta.level) t.push(m.meta.level); if (m.meta.floors && m.meta.floors.length) t.push(m.meta.floors.join(', ')); if (m.meta.requests && m.meta.requests.length) t.push(m.meta.requests.join(', ')); } return '<li><span>' + esc(m.ltitle) + ' · ' + dt(m.created_at) + '<br><span class="age">' + esc(t.join(' · ')) + (m.body ? ' ' + esc(m.body) : '') + '</span></span></li>'; }).join('') + '</ul>' : '') +
          (j.requests.length ? '<h3 class="shx-h3">열람 신청 이력</h3><ul class="mini-list">' + j.requests.map(function (r) { return '<li><span>' + esc(r.ltitle) + ' · ' + dt(r.created_at) + '<br><span class="age">' + (RQ[r.status] || [r.status])[0] + (r.message ? ' · ' + esc(r.message) : '') + '</span></span></li>'; }).join('') + '</ul>' : '') + '</div>' +
          '<form class="form-v" id="pp-form"><h3 class="shx-h3">정보·메모</h3><div class="pj-fgrid"><div class="field"><label>이름</label><input name="name" value="' + esc(c.name || '') + '"></div><div class="field"><label>소속</label><input name="company" value="' + esc(c.company || '') + '"></div>' +
          '<div class="field"><label>역할</label><select name="role"><option value="">-</option>' + j.roles.concat(c.role && j.roles.indexOf(c.role) < 0 ? [c.role] : []).map(function (r) { return '<option' + (r === c.role ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select></div><div class="field"><label>태그 <span class="muted-s">(예: 학원, 강동권)</span></label><input name="tags" value="' + esc(c.tags || '') + '"></div>' +
          '<div class="field full"><label>메모 <span class="muted-s">(관리자만)</span></label><textarea name="memo" rows="3">' + esc(c.memo || '') + '</textarea></div></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-ink btn-sm">저장</button><button type="button" class="btn-link" id="pp-del">DB에서 지우기</button></div><p class="muted-s" style="margin-top:8px">처음 등록 ' + dt(c.created_at) + ' · ' + ({ viewer: '관리자 등록', request: '열람 신청' }[c.source] || '') + '</p></form></div>';
        $('#pp-form').onsubmit = function (e) { e.preventDefault(); var E = e.target.elements; req('POST', '/api/admin/share-people', { action: 'update', id: c.id, name: E.name.value, company: E.company.value, role: E.role.value, tags: E.tags.value, memo: E.memo.value }).then(function (k) { if (k.ok) { toast('저장했습니다.'); load(); } else toast(errText(k), true); }); };
        $('#pp-del').onclick = function () { if (confirm('이 사람을 파트너 DB에서 지울까요?')) req('POST', '/api/admin/share-people', { action: 'delete', id: c.id }).then(function (k) { if (k.ok) { open = null; toast('지웠습니다.'); load(); } else toast(errText(k), true); }); };
      });
    }
    view.innerHTML = '<p class="muted-s">불러오는 중…</p>';
    load();
  }

  /* ---------- 상세 ---------- */
  var TABS = [['inbox', '반응·문의'], ['requests', '열람 신청'], ['viewers', '열람자'], ['content', '내용 편집'], ['files', '사진·도면'], ['log', '기록·설정']];
  function detail(view, id, helpers, tab0) {
    H = helpers || H;
    var tab = tab0 || 'inbox', J = null;
    function load(keep) {
      var y = window.scrollY;
      return req('GET', '/api/admin/shares?id=' + id).then(function (j) {
        if (!j.ok) { view.innerHTML = '<a class="back" href="#/shares">← 공유 링크</a><p class="muted-s">' + esc(errText(j)) + '</p>'; return; }
        J = j; draw(); if (keep) window.scrollTo(0, y);
      });
    }
    function setTab(t) { tab = t; history.replaceState(null, '', '#/share/' + id + (t !== 'inbox' ? '?tab=' + t : '')); draw(); }
    function draw() {
      var l = J.link, c = l.content, V = J.viewers, today = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
      var opened = V.filter(function (v) { return v.first_at; }).length, hot = V.filter(function (v) { return v.level === '적극 검토'; }).length;
      var waiting = J.msgs.filter(function (m) { return m.author === 'viewer' && !m.done_at; }).length, views = V.reduce(function (a, v) { return a + (v.views || 0); }, 0);
      var back = J.project ? '<a class="back" href="#/project/' + J.project.id + '?tab=share">← ' + esc((J.project.code || '') + ' ' + J.project.title) + '</a>' : '<a class="back" href="#/shares">← 공유 링크</a>';
      var h = back + '<div class="v-head"><div><h1>' + esc(l.title) + ' ' + stChip(l, today) + '</h1><p>' + (J.project ? '<a href="#/project/' + J.project.id + '">' + esc((J.project.code || '') + ' ' + J.project.title) + '</a> · ' : '') +
        (l.expires ? l.expires + '까지 열람' : '기간 제한 없음') + ' · 만든 날 ' + day(l.created_at) + '</p></div>' +
        '<div class="acts"><div class="seg" id="shx-st">' + ['active', 'paused', 'closed'].map(function (s) { return '<button type="button" data-s="' + s + '" aria-pressed="' + (l.status === s) + '">' + ST[s] + '</button>'; }).join('') + '</div></div></div>' +
        '<div class="card shx-url"><div class="shx-url-row"><code id="shx-url">' + esc(urlOf(l.code)) + '</code><button type="button" class="btn btn-outline btn-sm" id="shx-copy">주소 복사</button><button type="button" class="btn btn-outline btn-sm" id="shx-kakao">카톡 안내문 복사</button><a class="btn btn-outline btn-sm" href="/s/' + esc(l.code) + '" target="_blank" rel="noopener">미리보기 ↗</a></div>' +
        '<p class="shx-region">카톡 미리보기·입장 화면에 보이는 지역: <b>' + esc(regionOf(c) || '없음') + '</b> <span class="muted-s">(내용 편집 → 첫 화면에서 바꿀 수 있습니다)</span></p>' +
        '<p class="muted-s">주소는 공개돼도 괜찮습니다. 등록한 열람자만 휴대폰 번호 뒤 4자리로 열 수 있고, 관리자는 로그인한 상태에서 4자리 없이 미리 볼 수 있습니다.</p></div>' +
        '<div class="kpis"><div class="kpi"><div class="l">열어 본 사람</div><div class="v">' + opened + '<span style="font-size:1rem"> / ' + V.length + '명</span></div><div class="s">등록한 열람자 기준</div></div>' +
        '<div class="kpi"><div class="l">열람 횟수</div><div class="v">' + views + '</div><div class="s">30분 안에 다시 연 것은 한 번</div></div>' +
        '<div class="kpi"><div class="l">적극 검토</div><div class="v">' + hot + '</div><div class="s">마지막으로 고른 관심도 기준</div></div>' +
        '<div class="kpi"><div class="l">답변 대기</div><div class="v">' + waiting + '</div><div class="s">파트너가 보낸 의견·문의</div></div></div>' +
        '<div class="pills" id="shx-tabs">' + TABS.map(function (t) { var n = t[0] === 'inbox' ? waiting : t[0] === 'requests' ? (J.requests || []).filter(function (r) { return r.status === 'pending'; }).length : t[0] === 'viewers' ? V.length : t[0] === 'files' ? J.files.length : 0; return '<button type="button" data-t="' + t[0] + '" aria-pressed="' + (t[0] === tab) + '">' + t[1] + (n ? '<span class="c">' + n + '</span>' : '') + '</button>'; }).join('') + '</div><div id="shx-body"></div>';
      view.innerHTML = h;
      $('#shx-copy').onclick = function () { copy(urlOf(l.code), '주소를 복사했습니다.'); };
      $('#shx-kakao').onclick = function () { copy(kakaoText(l, c), '카톡 안내문을 복사했습니다.'); };
      $('#shx-st').onclick = function (e) { var b = e.target.closest('button'); if (!b || b.dataset.s === l.status) return; if (b.dataset.s === 'closed' && !confirm('공유를 종료할까요? 열어 둔 기기에서도 더 이상 볼 수 없습니다.')) return; post({ action: 'update', id: l.id, status: b.dataset.s }).then(function (k) { if (k.ok) { toast(ST[b.dataset.s] + '(으)로 바꿨습니다.'); load(true); } }); };
      $('#shx-tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) setTab(b.dataset.t); };
      var body = $('#shx-body');
      ({ inbox: inbox, requests: requests, viewers: viewers, content: content, files: files, log: logTab })[tab](body);
    }

    /* 반응·문의 */
    function metaText(m) { if (!m) return ''; var t = []; if (m.entry) { t.push('입점 신청' + (m.floors && m.floors.length ? ' ' + m.floors.join(', ') : '')); if (m.brand) t.push('이름·브랜드 ' + m.brand); if (m.phone) t.push('연락처 ' + fmtPhone(m.phone)); return t.join(' · '); } if (m.level) t.push('관심도 ' + m.level); if (m.floors && m.floors.length) t.push('층 ' + m.floors.join(', ')); if (m.why && m.why.length) t.push('맞지 않는 점 ' + m.why.join(', ')); if (m.requests && m.requests.length) t.push('요청 ' + m.requests.join(', ')); return t.join(' · '); }
    function inbox(el) {
      var l = J.link, V = J.viewers, byId = {}; V.forEach(function (v) { byId[v.id] = v; });
      var notices = J.msgs.filter(function (m) { return m.kind === 'notice'; });
      var threads = {}, order = [];
      J.msgs.slice().reverse().forEach(function (m) { if (m.kind === 'notice') return; if (!threads[m.thread]) { threads[m.thread] = []; order.push(m.thread); } threads[m.thread].push(m); });
      order.sort(function (a, b) { var la = threads[a][threads[a].length - 1].id, lb = threads[b][threads[b].length - 1].id; return lb - la; });
      var lv = function (v) { return v.level ? '<span class="st ' + (v.level === '적극 검토' ? 'st-new' : v.level === '검토 중' ? 'st-review' : '') + '">' + esc(v.level) + '</span>' : '<span class="age">-</span>'; };
      var h = '<div class="grid2"><div>';
      h += '<div class="card"><h2>열람자별 반응 <small>' + V.length + '명</small></h2>' + (V.length ? '<div class="tbl-wrap"><table class="tbl tbl-static"><thead><tr><th>열람자</th><th>관심도</th><th class="num">열람</th><th class="num">머문 시간</th><th>최근</th></tr></thead><tbody>' +
        V.map(function (v) { return '<tr><td><b>' + esc(v.name) + '</b>' + (v.company ? '<div class="age">' + esc(v.company) + '</div>' : '') + (v.status !== 'active' ? ' <span class="age">중지</span>' : '') + '</td><td class="nw">' + lv(v) + '</td><td class="num">' + (v.views || 0) + '회</td><td class="num">' + dur(v.secs) + '</td><td class="nw">' + (v.first_at ? ago(v.last_at || v.first_at) : '<span class="age">아직 안 열어 봄</span>') + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="muted-s">열람자를 먼저 등록해 주세요. <button type="button" class="btn-link" data-go="viewers">열람자 등록</button></p>') + '</div>';
      h += '<div class="card"><h2>파트너와 나눈 대화 <small>' + order.length + '건</small></h2>' + (order.length ? order.map(function (t) {
        var ms = threads[t], who = {}; ms.forEach(function (m) { if (m.viewer_id && byId[m.viewer_id]) who[m.viewer_id] = byId[m.viewer_id]; });
        var names = Object.keys(who).map(function (k) { return who[k].name; }).join(', ') || (ms[0].vname || '삭제된 열람자');
        var waiting = ms.filter(function (m) { return m.author === 'viewer' && !m.done_at; }).length;
        var firstV = who[Object.keys(who)[0]];
        var sms = firstV ? 'sms:' + firstV.phone + '?&body=' + encodeURIComponent('공백입니다. 공유드린 공간 정보 링크에 답변을 남겼습니다.\n' + urlOf(l.code)) : '';
        return '<div class="shx-thread' + (waiting ? ' wait' : '') + '"><div class="shx-th-h"><b>' + esc(names) + '</b>' + (waiting ? '<span class="st st-new">답변 대기 ' + waiting + '</span>' : '<span class="age">답변함</span>') + '</div>' +
          ms.map(function (m) {
            var meta = metaText(m.meta);
            return '<div class="shx-msg ' + (m.author === 'admin' ? 'gb' : '') + (m.kind === 'entry' ? ' entry' : '') + '"><p class="age">' + (m.author === 'admin' ? '공백' : esc((m.vname || '') + (m.vcompany ? ' · ' + m.vcompany : ''))) + ' · ' + dt(m.created_at) +
              (m.author === 'viewer' ? ' · <button type="button" class="btn-link" data-done="' + m.id + '" data-v="' + (m.done_at ? 0 : 1) + '">' + (m.done_at ? '처리 취소' : '처리 완료') + '</button>' : ' · <button type="button" class="btn-link" data-del="' + m.id + '">지우기</button>') + '</p>' +
              (m.kind === 'entry' ? '<span class="st st-new">입점 신청</span> ' : '') + (meta ? '<p class="shx-meta">' + esc(meta) + '</p>' : '') + (m.body ? '<p class="shx-body">' + esc(m.body) + '</p>' : '') + '</div>';
          }).join('') +
          '<form class="shx-reply" data-thread="' + esc(t) + '"><textarea rows="2" maxlength="2000" placeholder="답변을 쓰면 이 파트너의 화면 대화에 남습니다"></textarea><div class="shx-reply-a"><button class="btn btn-ink btn-sm">답변 남기기</button>' +
          (sms ? '<a class="btn btn-outline btn-sm" href="' + esc(sms) + '">문자로 답변 알리기</a>' : '') + '</div></form></div>';
      }).join('') : '<p class="muted-s">아직 받은 의견·문의가 없습니다. 파트너가 층별 문의·입점 신청이나 관심 정도·요청을 보내면 여기에 모이고, 관리자 메일로도 알려 드립니다.</p>') + '</div>';
      h += '</div><div>';
      h += '<form class="card form-v" id="shx-notice"><h2>공지 <small>이 링크를 받은 모든 열람자에게 보입니다</small></h2><div class="field"><textarea name="body" rows="3" maxlength="2000" style="min-height:80px" placeholder="예: 12/18(목) 오후 2~5시 현장 답사가 가능합니다. 8층 사진을 추가했습니다."></textarea></div><button class="btn btn-ink btn-sm">공지 올리기</button>' +
        (notices.length ? '<ul class="mini-list" style="margin-top:14px">' + notices.map(function (n) { return '<li><span>' + esc(n.body) + '<br><span class="age">' + dt(n.created_at) + '</span></span><button type="button" class="btn-link" data-del="' + n.id + '">지우기</button></li>'; }).join('') + '</ul>' : '') + '</form>';
      h += '<div class="card"><h2>알아 두실 것</h2><ul class="shx-notes"><li>파트너가 의견·문의를 보내면 관리자 메일로 알림이 갑니다. 처음 열어 본 때도 한 번 알려 드립니다.</li><li>답변은 파트너가 링크를 다시 열면 보입니다. 바로 알려야 하면 ‘문자로 답변 알리기’를 쓰세요.</li><li>같은 회사로 등록한 열람자끼리는 대화를 함께 봅니다. 다른 회사의 대화는 보이지 않습니다.</li><li>파트너의 ‘내 메모’는 본인만 볼 수 있고 관리자 화면에도 나오지 않습니다.</li></ul></div>';
      h += '</div></div>';
      el.innerHTML = h;
      $$('[data-go]', el).forEach(function (b) { b.onclick = function () { setTab(b.dataset.go); }; });
      $$('.shx-reply', el).forEach(function (f) { f.onsubmit = function (e) { e.preventDefault(); var t = f.querySelector('textarea').value.trim(); if (!t) return; post({ action: 'reply', id: l.id, thread: f.dataset.thread, body: t }).then(function (k) { if (k.ok) { toast('답변을 남겼습니다.'); load(true); } }); }; });
      $$('[data-done]', el).forEach(function (b) { b.onclick = function () { post({ action: 'msg_done', msg_id: +b.dataset.done, done: b.dataset.v === '1' }).then(function (k) { if (k.ok) load(true); }); }; });
      $$('[data-del]', el).forEach(function (b) { b.onclick = function () { if (confirm('이 글을 지울까요? 파트너 화면에서도 사라집니다.')) post({ action: 'msg_delete', msg_id: +b.dataset.del }).then(function (k) { if (k.ok) load(true); }); }; });
      $('#shx-notice').onsubmit = function (e) { e.preventDefault(); var t = e.target.elements.body.value.trim(); if (!t) return; post({ action: 'notice', id: l.id, body: t }).then(function (k) { if (k.ok) { toast('공지를 올렸습니다.'); load(true); } }); };
    }

    /* 열람 신청 */
    function requests(el) {
      var l = J.link, R = J.requests || []; window.__shxReqs = R; window.__shxCode = l.code;
      var pend = R.filter(function (r) { return r.status === 'pending'; }), done = R.filter(function (r) { return r.status !== 'pending'; });
      el.innerHTML = '<div class="card"><h2>승인 대기 <small>' + pend.length + '건</small></h2><p class="muted-s" style="margin-bottom:12px">링크를 받았지만 열람자로 등록되지 않은 분이 입장 화면에서 신청한 내용입니다. 승인하면 바로 열람자로 등록되어 그 번호 뒤 4자리로 열 수 있습니다. 신청자에게는 따로 알림이 가지 않으니 ‘문자로 승인 알리기’로 알려 주세요.</p>' +
        (pend.length ? pend.map(function (r) { return reqCard(r, l, true); }).join('') : '<p class="muted-s">대기 중인 신청이 없습니다.</p>') + '</div>' +
        (done.length ? '<div class="card"><h2>처리한 신청 <small>' + done.length + '건</small></h2>' + done.map(function (r) { return reqCard(r, l, false); }).join('') + '</div>' : '');
      wireReq(el, function () { load(true); });
    }

    /* 열람자 */
    function viewers(el) {
      var l = J.link, V = J.viewers, PT = J.partners || [], editing = null;
      var last4s = {}; V.forEach(function (v) { if (v.status === 'active') last4s[v.last4] = (last4s[v.last4] || 0) + 1; });
      el.innerHTML = '<div class="grid2"><div><div class="card"><h2>열람자 <small>' + V.length + '명</small></h2>' + (V.length ? '<div class="tbl-wrap"><table class="tbl tbl-static"><thead><tr><th>이름·소속</th><th>휴대폰</th><th>상태</th><th>열람</th><th></th></tr></thead><tbody>' +
        V.map(function (v) {
          return '<tr><td><b>' + esc(v.name) + '</b>' + (v.company ? '<div class="age">' + esc(v.company) + '</div>' : '') + (v.note ? '<div class="age">' + esc(v.note) + '</div>' : '') + '</td>' +
            '<td class="nw">' + esc(v.phone.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3')) + '<div class="age">뒤 4자리 <b>' + esc(v.last4) + '</b>' + (last4s[v.last4] > 1 && v.status === 'active' ? ' · 같은 번호 있음(이름 고르기)' : '') + '</div></td>' +
            '<td class="nw">' + (v.status === 'active' ? '<span class="st st-contract">열람 가능</span>' : '<span class="st">중지</span>') + (v.agreed_at ? '<div class="age">비밀유지 확인 ' + day(v.agreed_at) + '</div>' : '') + '</td>' +
            '<td class="nw">' + (v.first_at ? (v.views || 0) + '회 · ' + dur(v.secs) + '<div class="age">최근 ' + ago(v.last_at || v.first_at) + '</div>' : '<span class="age">아직 안 열어 봄</span>') + '</td>' +
            '<td class="nw"><button type="button" class="btn-link" data-kakao="' + v.id + '">안내문 복사</button> · <button type="button" class="btn-link" data-edit="' + v.id + '">수정</button> · <button type="button" class="btn-link" data-tog="' + v.id + '">' + (v.status === 'active' ? '중지' : '다시 열기') + '</button> · <button type="button" class="btn-link" data-delv="' + v.id + '">삭제</button></td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="muted-s">아직 등록한 열람자가 없습니다. 오른쪽에서 공유할 분의 이름과 휴대폰 번호를 넣어 주세요.</p>') + '</div></div>' +
        '<div><form class="card form-v" id="shx-vf"><h2 id="shx-vf-h">열람자 등록</h2>' +
        (PT.length ? '<div class="field"><label>파트너 명단에서 고르기 <span class="muted-s">(선택)</span></label><select name="pick"><option value="">직접 입력</option>' + PT.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name + (p.company ? ' · ' + p.company : '')) + '</option>'; }).join('') + '</select></div>' : '') +
        '<div class="pj-fgrid"><div class="field"><label>이름</label><input type="text" name="name" maxlength="40" required></div><div class="field"><label>소속 <span class="muted-s">(같은 회사끼리 대화 공유)</span></label><input type="text" name="company" maxlength="60"></div></div>' +
        '<div class="field"><label>휴대폰 번호</label><input type="text" name="phone" inputmode="tel" maxlength="20" placeholder="010-0000-0000" required></div>' +
        '<div class="field"><label>메모 <span class="muted-s">(관리자만)</span></label><input type="text" name="note" maxlength="300" placeholder="예: 학원 프랜차이즈 점포개발 담당"></div>' +
        '<div style="display:flex;gap:8px"><button class="btn btn-ink btn-sm" id="shx-vf-btn">등록</button><button type="button" class="btn btn-outline btn-sm" id="shx-vf-cancel" hidden>취소</button></div>' +
        '<p class="muted-s" style="margin-top:12px">등록한 번호의 뒤 4자리를 넣으면 열립니다. 번호를 바꾸거나 중지하면 그분이 열어 둔 기기도 바로 닫힙니다.</p></form></div></div>';
      var f = $('#shx-vf'), E = f.elements;
      if (E.pick) E.pick.onchange = function () { var p = PT.filter(function (x) { return String(x.id) === E.pick.value; })[0]; if (p) { E.name.value = p.name; E.company.value = p.company || ''; E.phone.value = p.phone || ''; } };
      function reset() { editing = null; f.reset(); $('#shx-vf-h').textContent = '열람자 등록'; $('#shx-vf-btn').textContent = '등록'; $('#shx-vf-cancel').hidden = true; }
      $('#shx-vf-cancel').onclick = reset;
      f.onsubmit = function (e) {
        e.preventDefault();
        var b = { name: E.name.value, company: E.company.value, phone: E.phone.value, note: E.note.value };
        if (editing) { b.action = 'viewer_update'; b.viewer_id = editing; } else { b.action = 'viewer_add'; b.id = l.id; b.partner_id = E.pick ? E.pick.value || null : null; }
        post(b).then(function (k) { if (k.ok) { toast((editing ? '고쳤습니다.' : '등록했습니다.') + ' 뒤 4자리는 ' + k.last4 + '입니다.' + (k.dup ? ' 같은 4자리가 ' + k.dup + '명 더 있어 열 때 이름을 고르게 됩니다.' : '')); load(true); } });
      };
      $$('[data-edit]', el).forEach(function (b) { b.onclick = function () { var v = V.filter(function (x) { return x.id === +b.dataset.edit; })[0]; editing = v.id; E.name.value = v.name; E.company.value = v.company || ''; E.phone.value = v.phone; E.note.value = v.note || ''; $('#shx-vf-h').textContent = v.name + ' 정보 고치기'; $('#shx-vf-btn').textContent = '저장'; $('#shx-vf-cancel').hidden = false; f.scrollIntoView({ behavior: 'smooth' }); }; });
      $$('[data-tog]', el).forEach(function (b) { b.onclick = function () { var v = V.filter(function (x) { return x.id === +b.dataset.tog; })[0]; post({ action: 'viewer_update', viewer_id: v.id, status: v.status === 'active' ? 'off' : 'active' }).then(function (k) { if (k.ok) load(true); }); }; });
      $$('[data-delv]', el).forEach(function (b) { b.onclick = function () { if (confirm('이 열람자를 지울까요? 열람 기록과 메모도 지워지고, 보낸 의견은 남습니다.')) post({ action: 'viewer_delete', viewer_id: +b.dataset.delv }).then(function (k) { if (k.ok) load(true); }); }; });
      $$('[data-kakao]', el).forEach(function (b) { b.onclick = function () { var v = V.filter(function (x) { return x.id === +b.dataset.kakao; })[0]; copy(kakaoText(l, l.content, v.name), v.name + '님께 보낼 안내문을 복사했습니다.'); }; });
    }

    /* 내용 편집 — 목록 항목은 한 줄에 하나, 칸은 | 로 나눕니다 */
    var STK = { vacant: '공실', soon: '퇴거 예정', used: '입주 중', base: '기타' }, STK_R = { '공실': 'vacant', '퇴거 예정': 'soon', '퇴거예정': 'soon', '입주 중': 'used', '입주중': 'used', '기타': 'base' };
    var TONE = { a: '주황', o: '연한', '': '' }, TONE_R = { '주황': 'a', '연한': 'o' };
    var LISTS = {
      tags: [['t', 'tone'], function (r) { return [r.t, TONE[r.tone] || '']; }, function (c) { return { t: c[0], tone: TONE_R[c[1]] || '' }; }],
      facts: [['l', 'v', 's']], stack: [['f', 't', 'st'], function (r) { return [r.f, r.t, STK[r.st] || '']; }, function (c) { return { f: c[0], t: c[1], st: STK_R[c[2]] || (c[2] ? 'base' : 'used') }; }],
      floors: [['f', 'st', 'area', 'reg', 'desc', 'check']], points: [['g', 't', 'd']], timeline: [['d', 't', 's']], specs: [['k', 'v']], checks: [['t', 'd']],
    };
    function toLines(key, arr) { var L = LISTS[key]; return (arr || []).map(function (r) { var cols = L[1] ? L[1](r) : L[0].map(function (k) { return r[k] || ''; }); while (cols.length && !cols[cols.length - 1]) cols.pop(); return cols.join(' | '); }).join('\n'); }
    function fromLines(key, text) { var L = LISTS[key]; return String(text || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean).map(function (s) { var c = s.split('|').map(function (x) { return x.trim(); }); if (L[2]) return L[2](c); var o = {}; L[0].forEach(function (k, i) { o[k] = c[i] || ''; }); return o; }); }
    var FIELDS = [
      ['첫 화면', [['region', '공유할 때 보이는 지역', 'text', '비우면 주소에서 시·구만 자동으로 씁니다 (예: 서울 동대문구)'], ['headline', '건물·공간 이름', 'text'], ['address', '주소', 'text'], ['access', '교통·접근', 'text', '예: 5호선 장한평역 도보 약 5분'], ['tags', '꼬리표', 'list', '한 줄에 하나 · 텍스트 | 주황 또는 연한\n예: 2·7·8층 공실 | 주황'], ['lede', '소개 문단', 'area'],
        ['facts', '핵심 수치 (최대 6개)', 'list', '라벨 | 값 | 보조 설명\n예: 한 층 면적 | 약 209㎡ | 코어 제외 실사용 약 170㎡ 추정']]],
      ['층별 현황 띠', [['stack_title', '제목', 'text'], ['stack', '층 띠 (위층부터)', 'list', '층 | 설명 | 공실·퇴거 예정·입주 중·기타\n예: 8F | 공실 · 2종 근생(학원) | 공실']]],
      ['입지·상권·장점', [['points_title', '제목', 'text'], ['points_lead', '안내', 'area'], ['points', '카드 (한 줄에 하나)', 'list', '구분 | 한 줄 제목 | 설명\n구분은 입지·상권·장점처럼 짧게. 예: 입지 | 장한평역 걸어서 5분 | 5호선 출구에서 큰길 따라 한 번에 닿습니다'], ['points_src', '출처·기준', 'text']]],
      ['층별 카드', [['floors_title', '제목', 'text'], ['floors_lead', '안내', 'area'], ['floors', '카드 (층마다 한 줄)', 'list', '층 | 상태 | 면적 | 용도 | 공간 특징 | 확인할 점\n사실만 적습니다(업종 추천은 넣지 않습니다). 카드마다 문의하기·입점 신청 버튼이 붙습니다.\n층 띠와 층 이름이 같으면 띠를 눌렀을 때 카드로 이동합니다'], ['floors_note', '아래 안내', 'area']]],
      ['현장 사진', [['photos_title', '제목', 'text'], ['photos_lead', '안내', 'area'], ['photos_src', '출처', 'text']]],
      ['평면도', [['plan_title', '제목', 'text'], ['plan_lead', '안내', 'area'], ['plan_notes', '도면에서 읽은 점', 'lines', '한 줄에 하나'], ['plan_src', '출처', 'text']]],
      ['위치', [['loc_title', '제목', 'text'], ['loc_lead', '안내', 'area'], ['map_query', '지도 검색어', 'text', '비우면 주소로 카카오맵·네이버지도를 엽니다'], ['loc_src', '아래 안내', 'text'],
        ['timeline_title', '주변 일정 제목', 'text'], ['timeline', '주변 일정', 'list', '날짜 | 내용 | 설명'], ['timeline_src', '일정 출처', 'text']]],
      ['건물 기본 정보', [['spec_title', '제목', 'text'], ['spec_lead', '안내', 'area'], ['specs', '항목', 'list', '항목 | 내용'], ['checks', '업종 검토 때 볼 것', 'list', '제목 | 설명'], ['spec_src', '출처', 'text']]],
      ['의견·문의', [['ask_title', '제목', 'text'], ['ask_lead', '안내', 'area']]],
      ['끝 문구', [['footer', '줄마다 한 문장', 'lines']]],
    ];
    function content(el) {
      var l = J.link, c = l.content, ct = l.contact;
      var field = function (f) {
        var k = f[0], v = c[k], type = f[2], hint = f[3] ? '<p class="muted-s shx-hint">' + esc(f[3]).replace(/\n/g, '<br>') + '</p>' : '';
        if (type === 'list') return '<div class="field full"><label>' + esc(f[1]) + '</label>' + hint + '<textarea name="' + k + '" rows="' + Math.min(12, Math.max(3, (v || []).length + 1)) + '" class="shx-mono">' + esc(toLines(k, v)) + '</textarea></div>';
        if (type === 'lines') return '<div class="field full"><label>' + esc(f[1]) + '</label>' + hint + '<textarea name="' + k + '" rows="' + Math.min(10, Math.max(3, (v || []).length + 1)) + '">' + esc((v || []).join('\n')) + '</textarea></div>';
        if (type === 'area') return '<div class="field full"><label>' + esc(f[1]) + '</label><textarea name="' + k + '" rows="2" style="min-height:64px">' + esc(v || '') + '</textarea></div>';
        return '<div class="field"><label>' + esc(f[1]) + '</label><input type="text" name="' + k + '" value="' + esc(v || '') + '"' + (f[3] ? ' placeholder="' + esc(f[3]) + '"' : '') + '></div>';
      };
      el.innerHTML = '<form class="form-v" id="shx-cf"><div class="card"><h2>링크 기본</h2><div class="pj-fgrid"><div class="field"><label>링크 제목 <span class="muted-s">(관리용)</span></label><input type="text" name="_title" maxlength="80" value="' + esc(l.title) + '"></div>' +
        '<div class="field"><label>열람 기간 <span class="muted-s">(이 날까지, 비우면 제한 없음)</span></label><input type="date" name="_expires" value="' + esc(l.expires || '') + '"></div>' +
        '<div class="field"><label>연락처 이름</label><input type="text" name="_cname" value="' + esc(ct.name || '') + '"></div><div class="field"><label>연락처 전화</label><input type="text" name="_cphone" value="' + esc(ct.phone || '') + '"></div><div class="field"><label>연락처 이메일</label><input type="text" name="_cemail" value="' + esc(ct.email || '') + '"></div><div class="field"><label>홈페이지</label><input type="text" name="_csite" value="' + esc(ct.site || '') + '"></div></div>' +
        '<div class="shx-cf-acts"><button class="btn btn-ink btn-sm">저장</button>' + (J.project ? '<button type="button" class="btn btn-outline btn-sm" id="shx-fill">프로젝트 정보로 빈칸 채우기</button>' : '') +
        '<label class="btn btn-outline btn-sm" style="cursor:pointer">꾸러미 불러오기(.json)<input type="file" id="shx-imp" accept=".json,application/json" hidden></label><a class="btn btn-outline btn-sm" href="/s/' + esc(l.code) + '" target="_blank" rel="noopener">미리보기 ↗</a></div>' +
        '<p class="muted-s">비워 둔 칸과 항목은 파트너 화면에 나오지 않습니다. 임대인 이름·연락처, 임대 조건·협의 내용, 내부 메모는 넣지 마세요. 조건은 관심 있는 파트너와 미팅에서 따로 이야기합니다.</p></div>' +
        FIELDS.map(function (g) { return '<div class="card"><h2>' + esc(g[0]) + '</h2><div class="pj-fgrid">' + g[1].map(field).join('') + '</div></div>'; }).join('') +
        '<div class="shx-sticky"><button class="btn btn-ink btn-sm">저장</button><span class="muted-s">저장하면 파트너 화면에 바로 반영됩니다.</span></div></form>';
      var f = $('#shx-cf');
      f.onsubmit = function (e) {
        e.preventDefault(); var E = f.elements, out = {};
        FIELDS.forEach(function (g) { g[1].forEach(function (x) { var k = x[0], v = E[k].value; out[k] = x[2] === 'list' ? fromLines(k, v) : x[2] === 'lines' ? v.split('\n').map(function (s) { return s.trim(); }).filter(Boolean) : v.trim(); }); });
        post({ action: 'update', id: l.id, title: E._title.value, expires: E._expires.value || '', contact: { name: E._cname.value, phone: E._cphone.value, email: E._cemail.value, site: E._csite.value }, content: out }).then(function (k) { if (k.ok) { toast('저장했습니다.'); load(true); } });
      };
      var fill = $('#shx-fill'); if (fill) fill.onclick = function () {
        post({ action: 'suggest', id: l.id }).then(function (k) {
          if (!k.ok) return; var s = k.content || {}, E = f.elements, n = 0;
          FIELDS.forEach(function (g) { g[1].forEach(function (x) { var key = x[0]; if (E[key].value.trim()) return; var v = s[key]; if (!v || (Array.isArray(v) && !v.length)) return; E[key].value = x[2] === 'list' ? toLines(key, v) : x[2] === 'lines' ? v.join('\n') : v; n++; }); });
          toast(n ? n + '칸을 채웠습니다. 확인한 뒤 저장해 주세요.' : '채울 빈칸이 없거나 프로젝트에 넣어 둔 정보가 없습니다.');
        });
      };
      $('#shx-imp').onchange = function (e) {
        var file = e.target.files[0]; if (!file) return;
        var rd = new FileReader();
        rd.onload = function () {
          var B; try { B = JSON.parse(rd.result); } catch (x) { toast('JSON 파일을 읽지 못했습니다.', true); return; }
          if (!confirm('꾸러미의 내용으로 이 링크를 바꾸고, 들어 있는 사진·열람자를 추가할까요?')) return;
          toast('불러오는 중입니다…');
          post({ action: 'import', id: l.id, bundle: B }).then(function (k) { if (k.ok) { toast('불러왔습니다. 사진 ' + k.files + '장, 열람자 ' + k.viewers + '명을 추가했습니다.'); load(true); } });
        };
        rd.readAsText(file);
      };
    }

    /* 사진·도면 */
    var KIND = { photo: '현장 사진', plan: '평면도', map: '위치 지도' };
    function resize(file, kind) {
      return new Promise(function (resolve) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { resolve(file); return; }
        var img = new Image(), url = URL.createObjectURL(file);
        img.onload = function () {
          var max = kind === 'photo' ? 1800 : 2400, w = img.naturalWidth, h = img.naturalHeight, r = Math.min(1, max / Math.max(w, h));
          if (r === 1 && file.size < 1.5 * 1048576) { URL.revokeObjectURL(url); resolve(file); return; }
          var cv = document.createElement('canvas'); cv.width = Math.round(w * r); cv.height = Math.round(h * r);
          var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
          var png = kind !== 'photo' && file.type === 'image/png';
          cv.toBlob(function (b) { URL.revokeObjectURL(url); resolve(b ? new File([b], file.name.replace(/\.\w+$/, png ? '.png' : '.jpg'), { type: png ? 'image/png' : 'image/jpeg' }) : file); }, png ? 'image/png' : 'image/jpeg', 0.85);
        };
        img.onerror = function () { URL.revokeObjectURL(url); resolve(file); };
        img.src = url;
      });
    }
    function files(el) {
      var l = J.link, F = J.files, PF = J.project_files || [];
      var src = function (f) { return '/api/share/file?code=' + encodeURIComponent(l.code) + '&id=' + f.id; };
      el.innerHTML = '<div class="grid2"><div><div class="card"><h2>올린 사진·도면 <small>' + F.length + '장</small></h2>' +
        (F.length ? '<p class="muted-s" style="margin-bottom:12px">현장 사진의 첫 장이 대표 사진으로 첫 화면에 크게 나옵니다. 순서는 ↑↓로 바꿉니다.</p><div class="shx-files">' + F.map(function (f, i) {
          return '<form class="shx-file" data-id="' + f.id + '"><img src="' + src(f) + '" alt="" loading="lazy"><div class="shx-file-f"><div class="shx-file-top"><select name="kind">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (k === f.kind ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('') + '</select>' +
            (f.kind === 'photo' && F.filter(function (x) { return x.kind === 'photo'; })[0] === f ? '<span class="st st-contract">대표 사진</span>' : '') + '<span class="age">' + size(f.size) + '</span></div>' +
            '<input type="text" name="title" maxlength="60" placeholder="제목 (예: 바닥 몰탈, 천장 노출)" value="' + esc(f.title || '') + '"><textarea name="caption" rows="2" maxlength="300" placeholder="설명">' + esc(f.caption || '') + '</textarea>' +
            '<div class="shx-file-a"><button class="btn btn-ink btn-sm">저장</button><button type="button" class="btn btn-outline btn-sm" data-mv="-1"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="btn btn-outline btn-sm" data-mv="1"' + (i < F.length - 1 ? '' : ' disabled') + '>↓</button><button type="button" class="btn-link" data-delf="1">삭제</button></div></div></form>';
        }).join('') + '</div>' : '<p class="muted-s">아직 사진이 없습니다. 오른쪽에서 올리거나 프로젝트 자료실에서 가져오세요.</p>') + '</div></div>' +
        '<div><form class="card form-v" id="shx-up"><h2>사진·도면 올리기</h2><div class="field"><label>종류</label><select name="kind"><option value="photo">현장 사진</option><option value="plan">평면도</option><option value="map">위치 지도(캡처)</option></select></div>' +
        '<div class="field"><label>제목 <span class="muted-s">(여러 장이면 모두 같은 제목)</span></label><input type="text" name="title" maxlength="60"></div><div class="field"><label>설명</label><textarea name="caption" rows="2" maxlength="300" style="min-height:60px"></textarea></div>' +
        '<div class="field"><label>파일 <span class="muted-s">JPG·PNG·WEBP, 여러 장 가능</span></label><input type="file" name="file" accept="image/jpeg,image/png,image/webp" multiple required></div>' +
        '<button class="btn btn-ink btn-sm" id="shx-up-btn">올리기</button><p class="muted-s" style="margin-top:10px">사진은 긴 변 1800px로 줄여서 올립니다. 위치 지도는 카카오맵·네이버지도 화면을 캡처해 올리면 됩니다. PDF 도면은 이미지로 저장해 올려 주세요.</p></form>' +
        (J.project ? '<div class="card"><h2>프로젝트 자료실에서 가져오기 <small>이미지 ' + PF.length + '개</small></h2>' + (PF.length ? '<ul class="mini-list">' + PF.map(function (p) { return '<li><span>' + esc(p.name) + '<br><span class="age">' + size(p.size) + ' · ' + day(p.created_at) + '</span></span><span><select data-pk="' + p.id + '"><option value="photo"' + (p.category === 'drawing' ? '' : ' selected') + '>사진</option><option value="plan"' + (p.category === 'drawing' ? ' selected' : '') + '>평면도</option><option value="map">지도</option></select> <button type="button" class="btn btn-outline btn-sm" data-imp="' + p.id + '">가져오기</button></span></li>'; }).join('') + '</ul>' : '<p class="muted-s">자료실에 올린 이미지가 없습니다.</p>') + '</div>' : '') + '</div></div>';
      $$('.shx-file', el).forEach(function (fm) {
        var fid = +fm.dataset.id;
        fm.onsubmit = function (e) { e.preventDefault(); var E = fm.elements; post({ action: 'file_update', file_id: fid, kind: E.kind.value, title: E.title.value, caption: E.caption.value }).then(function (k) { if (k.ok) { toast('저장했습니다.'); load(true); } }); };
        $$('[data-mv]', fm).forEach(function (b) { b.onclick = function () { var ids = F.map(function (x) { return x.id; }), i = ids.indexOf(fid), j2 = i + +b.dataset.mv; if (j2 < 0 || j2 >= ids.length) return; ids[i] = ids[j2]; ids[j2] = fid; post({ action: 'file_order', id: l.id, ids: ids }).then(function (k) { if (k.ok) load(true); }); }; });
        $('[data-delf]', fm).onclick = function () { if (confirm('이 사진을 지울까요?')) post({ action: 'file_delete', file_id: fid }).then(function (k) { if (k.ok) load(true); }); };
      });
      $$('[data-imp]', el).forEach(function (b) { b.onclick = function () { var kind = $('[data-pk="' + b.dataset.imp + '"]', el).value; b.disabled = true; post({ action: 'file_import', id: l.id, pfile_id: +b.dataset.imp, kind: kind }).then(function (k) { b.disabled = false; if (k.ok) { toast('가져왔습니다.'); load(true); } }); }; });
      $('#shx-up').onsubmit = function (e) {
        e.preventDefault(); var E = e.target.elements, list = Array.prototype.slice.call(E.file.files), btn = $('#shx-up-btn'), n = 0;
        if (!list.length) return;
        btn.disabled = true;
        (function next(i) {
          if (i >= list.length) { btn.disabled = false; btn.textContent = '올리기'; toast(n + '장을 올렸습니다.'); load(true); return; }
          btn.textContent = '올리는 중 ' + (i + 1) + '/' + list.length;
          resize(list[i], E.kind.value).then(function (file) {
            var fd = new FormData(); fd.append('link_id', l.id); fd.append('kind', E.kind.value); fd.append('title', E.title.value); fd.append('caption', E.caption.value); fd.append('file', file, file.name);
            req('POST', '/api/admin/share-upload', fd, true).then(function (k) { if (k.ok) n++; else toast(list[i].name + ': ' + errText(k), true); next(i + 1); });
          });
        })(0);
      };
    }

    /* 기록·설정 */
    function logTab(el) {
      var l = J.link, W = J.views, A = J.attempts;
      var ua = function (s) { s = s || ''; return /KAKAOTALK/i.test(s) ? '카카오톡' : /iPhone|iPad/.test(s) ? 'iPhone' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Macintosh/.test(s) ? 'Mac' : '기타'; };
      el.innerHTML = '<div class="grid2"><div><div class="card"><h2>열람 기록 <small>최근 ' + W.length + '건</small></h2>' + (W.length ? '<div class="tbl-wrap"><table class="tbl tbl-static"><thead><tr><th>열람자</th><th>연 시각</th><th class="num">머문 시간</th><th class="num">사진 확대</th><th class="num">지도</th><th>기기</th></tr></thead><tbody>' +
        W.map(function (w) { var s = (new Date(w.last_at) - new Date(w.started_at)) / 1000; return '<tr><td><b>' + esc(w.vname || '삭제된 열람자') + '</b>' + (w.vcompany ? '<div class="age">' + esc(w.vcompany) + '</div>' : '') + '</td><td class="nw">' + dt(w.started_at) + '</td><td class="num">' + dur(s) + '</td><td class="num">' + (w.zooms || '-') + '</td><td class="num">' + (w.maps || '-') + '</td><td class="nw">' + ua(w.ua) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<p class="muted-s">아직 열람 기록이 없습니다.</p>') + '</div></div>' +
        '<div><div class="card"><h2>4자리 확인 <small>최근 7일</small></h2><p>맞게 연 횟수 <b>' + (A.ok || 0) + '</b> · 틀린 횟수 <b>' + (A.fail || 0) + '</b></p><p class="muted-s" style="margin-top:8px">같은 기기에서 15분 안에 5번 틀리면 15분 잠기고, 링크 전체로 1시간에 30번 틀리면 1시간 잠기며 관리자 메일이 갑니다. 틀린 횟수가 많으면 링크가 퍼졌을 수 있습니다.</p></div>' +
        '<div class="card"><h2>링크 주소 새로 만들기</h2><p class="muted-s" style="margin-bottom:10px">지금 주소와 열어 둔 기기가 모두 끊깁니다. 링크가 외부로 퍼졌을 때 씁니다. 열람자 명단과 내용은 그대로입니다.</p><button type="button" class="btn btn-outline btn-sm" id="shx-regen">새 주소 만들기</button></div>' +
        '<div class="card"><h2>공유 링크 삭제</h2><p class="muted-s" style="margin-bottom:10px">내용·사진·열람자·대화·기록이 모두 지워집니다. 기록을 남기려면 상태를 ‘종료’로 바꾸세요.</p><button type="button" class="btn btn-outline btn-sm" id="shx-del">삭제</button></div></div></div>';
      $('#shx-regen').onclick = function () { if (confirm('주소를 새로 만들까요? 지금 주소로는 더 이상 열리지 않습니다.')) post({ action: 'regen', id: l.id }).then(function (k) { if (k.ok) { toast('새 주소: ' + urlOf(k.code)); load(true); } }); };
      $('#shx-del').onclick = function () { if (confirm('이 공유 링크를 삭제할까요? 되돌릴 수 없습니다.')) post({ action: 'delete', id: l.id }).then(function (k) { if (k.ok) { toast('삭제했습니다.'); location.hash = J.project ? '#/project/' + J.project.id + '?tab=share' : '#/shares'; } }); };
    }

    view.innerHTML = '<p class="muted-s">불러오는 중…</p>';
    load();
  }

  window.GBShareAdmin = { list: list, detail: detail, projectTab: projectTab, people: people, TABS: TABS.map(function (t) { return t[0]; }) };
})();
