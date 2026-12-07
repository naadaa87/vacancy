/* 공백 관리자 — 제휴 파트너 대장 (#/retail, #/retail/:id, #/retail-mail)
 * 공실을 채울 리테일·운영 파트너를 후보 단계부터 제휴 확정까지 관리합니다.
 * 이 화면의 업체 정보는 관리자에게만 보입니다. 홈페이지에는 '제휴 확정 + 홈페이지 공개 허용'인 곳만 이름이 나갑니다. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kstDate(iso) { if (!iso) return ''; return new Date(new Date(iso).getTime() + 9 * 36e5).toISOString().slice(0, 10); }
  function kstTime(iso) { if (!iso) return ''; return new Date(new Date(iso).getTime() + 9 * 36e5).toISOString().slice(0, 16).replace('T', ' '); }
  function today() { return new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10); }
  function plusDays(n) { return new Date(Date.now() + 9 * 36e5 + n * 864e5).toISOString().slice(0, 10); }
  function ago(iso) { if (!iso) return ''; var d = Math.floor((Date.parse(today() + 'T00:00:00Z') - Date.parse(kstDate(iso) + 'T00:00:00Z')) / 864e5); return d <= 0 ? '오늘' : d === 1 ? '어제' : d + '일 전'; }
  function split(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }
  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }
  function linkify(s) { return nl(s).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'); }

  var TRACK = { install: '설치·수익배분형', tenant: '입점·운영형' };
  var TRACK_NOTE = {
    install: '공백은 공간과 최소 정비만 준비하고, 파트너가 장비·상품·콘텐츠를 들여와 운영한 뒤 매출을 나눕니다.',
    tenant: '공백이 임대인과 조건을 정리한 공간에 파트너가 임차 또는 수익배분으로 들어와 직접 운영합니다.',
  };
  var DEAL = { equip: '장비 설치·수익배분', popup: '팝업·기간 운영', program: '클래스·행사 프로그램', channel: '대관·예약 채널', supply: '상품 공급·위탁판매', lease: '임차 입점', franchise: '점주·가맹 연결', consign: '위탁·공동 운영' };
  var DEAL_TRACK = { equip: 'install', popup: 'install', program: 'install', channel: 'install', supply: 'install', lease: 'tenant', franchise: 'tenant', consign: 'tenant' };
  var ST = { prospect: '후보', contacted: '연락함', talking: '협의 중', confirmed: '제휴 확정', hold: '보류', declined: '거절', optout: '연락 거부', excluded: '제외' };
  var ST_FLOW = ['prospect', 'contacted', 'talking', 'confirmed'];
  var REGIONS = ['수도권', '경상', '충청', '전라', '강원', '제주', '전국', '해외'];
  var FLOORS = ['1층', '지하', '상층', '로비·공용부', '옥상·주차·외부', '건물·다층'];
  var GRADE = { A: '계약 형태 공개', B: '운영·제휴 경로 확인', C: '별도 제안 대상' };
  var LOGK = { mail: '메일(직접)', call: '통화', form: '문의 폼 접수', dm: 'SNS·DM', meet: '미팅·방문', reply: '회신 받음', note: '메모' };
  var AUTOK = { sent: '제안 메일 발송', status: '상태 변경', import: '불러오기', link: '연결' };
  var SPACE_HINT = '(지역과 층, 면적을 적어 주세요)';

  var H = null, view = null;
  function st(s) { return '<span class="st rp-st-' + esc(s) + '">' + esc(ST[s] || s) + '</span>'; }
  function dealChip(d) { return d ? '<span class="pj-chip rp-deal rp-t-' + (DEAL_TRACK[d] || '') + '">' + esc(DEAL[d] || d) + '</span>' : ''; }
  function grade(g) { return g ? '<span class="rp-grade g-' + esc(g) + '" title="' + esc(GRADE[g] || '') + '">' + esc(g) + '</span>' : ''; }
  function star(p) { return p ? '<span class="rp-star" title="우선 제안 대상">★</span>' : ''; }
  function chips(s) { return split(s).map(function (x) { return '<span class="rp-tag">' + esc(x) + '</span>'; }).join(''); }
  function opts(map, sel, first) { return (first ? '<option value="">' + first + '</option>' : '') + Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join(''); }
  function listOpts(list, sel, first) { return (first ? '<option value="">' + first + '</option>' : '') + list.map(function (k) { return '<option' + (k === sel ? ' selected' : '') + '>' + esc(k) + '</option>'; }).join(''); }
  function back() { return '<a class="back" href="#/retail">← 제휴 파트너 대장</a>'; }

  /* ================= 목록 ================= */
  var STATE = { status: '', track: '', deal: '', category: '', region: '', floor: '', grade: '', prio: false, email: false, due: false, q: '', page: 1 };
  var SEL = [];
  var LAST = [];
  function list(v, h) {
    view = v; H = h; H.setTitle('제휴 파트너 대장');
    var p = H.qs(); Object.keys(p).forEach(function (k) { if (k in STATE) STATE[k] = (k === 'prio' || k === 'email' || k === 'due') ? p[k] === '1' : p[k]; });
    STATE.page = 1; SEL = [];
    view.innerHTML = '<div class="v-head"><div><h1>제휴 파트너 대장</h1><p>공실을 채울 운영사·브랜드·장비 업체를 후보 단계부터 제휴 확정까지 관리합니다. 이 목록은 관리자 화면에서만 열리고, 임대인 화면과 홈페이지에는 나가지 않습니다. 홈페이지에는 <b>제휴 확정</b>이면서 <b>홈페이지 공개</b>를 켠 곳만 이름이 보입니다.</p></div>' +
      '<div class="acts"><a class="btn btn-outline btn-sm" href="#/retail-mail">제안 문안</a><button type="button" class="btn btn-outline btn-sm" id="rp-imp-open">불러오기</button><a class="btn btn-outline btn-sm" id="rp-csv" href="#">엑셀(CSV)</a><a class="btn btn-primary btn-sm" href="#/retail/new">새 파트너</a></div></div>' +
      '<form class="card kb-imp" id="rp-imp" hidden><h2>제휴 파트너 불러오기 <small>공백 제휴 파트너 JSON 파일</small></h2><p class="muted-s">조사 엑셀을 정리한 파일(gongbaek-partners-*.json)을 고르면 업체 단위로 들어갑니다. 이미 있는 업체는 조사 정보만 새 내용으로 바뀌고, 상태·연락 기록·메모·담당은 그대로 둡니다. 여기서 직접 고친 업체의 조사 정보도 그대로 둡니다.</p>' +
        '<div class="field"><input type="file" name="file" accept=".json,application/json" required></div><label class="pj-mini"><input type="checkbox" name="overwrite"> 직접 고친 업체도 파일 내용으로 덮어쓰기</label>' +
        '<div class="fl-foot"><button class="btn btn-ink btn-sm">불러오기</button><span class="muted-s" id="rp-imp-st"></span></div></form>' +
      '<div class="rp-tracks" id="rp-tracks"></div>' +
      '<div class="pills" id="rp-st"></div>' +
      '<div class="fbar rp-fbar"><input type="search" id="rp-q" placeholder="업체·업종·지역·메모·이메일 검색" value="' + esc(STATE.q) + '">' +
        '<select id="rp-deal" aria-label="참여 형태">' + opts(DEAL, STATE.deal, '참여 형태 전체') + '</select>' +
        '<select id="rp-cat" aria-label="분야"><option value="">분야 전체</option></select>' +
        '<select id="rp-region" aria-label="권역">' + listOpts(REGIONS, STATE.region, '권역 전체') + '</select>' +
        '<select id="rp-floor" aria-label="층·공간">' + listOpts(FLOORS, STATE.floor, '층·공간 전체') + '</select>' +
        '<select id="rp-grade" aria-label="근거 등급">' + opts({ A: 'A 계약 형태 공개', B: 'B 제휴 경로 확인', C: 'C 별도 제안' }, STATE.grade, '근거 등급 전체') + '</select>' +
        '<label class="pj-mini"><input type="checkbox" id="rp-prio"' + (STATE.prio ? ' checked' : '') + '> ★ 우선 제안</label>' +
        '<label class="pj-mini"><input type="checkbox" id="rp-email"' + (STATE.email ? ' checked' : '') + '> 이메일 있음</label></div>' +
      '<div id="rp-list"><p class="muted-s">불러오는 중…</p></div><div id="rp-sel"></div><div id="rp-bulk-mail"></div>';

    function query() {
      var a = [];
      ['status', 'track', 'deal', 'category', 'region', 'floor', 'grade', 'q'].forEach(function (k) { if (STATE[k]) a.push(k + '=' + encodeURIComponent(STATE[k])); });
      ['prio', 'email', 'due'].forEach(function (k) { if (STATE[k]) a.push(k + '=1'); });
      return a.join('&');
    }
    function load() {
      var q = query();
      history.replaceState(null, '', '#/retail' + (q ? '?' + q : ''));
      $('#rp-csv').href = '/api/admin/retail?format=csv' + (q ? '&' + q : '');
      H.get('/api/admin/retail' + (q ? '?' + q : '')).then(function (j) {
        if (!j.ok) { $('#rp-list').innerHTML = '<p class="muted-s">' + H.errText(j) + '</p>'; return; }
        LAST = j.items;
        var c = j.counts, cs = c.status || {}, open = 0, all = 0;
        Object.keys(cs).forEach(function (k) { all += cs[k]; if (['excluded', 'optout', 'declined'].indexOf(k) < 0) open += cs[k]; });
        var tr = c.track || {};
        $('#rp-tracks').innerHTML = [['', '전체', open, '진행 중인 후보와 파트너 전체']].concat(Object.keys(TRACK).map(function (k) { return [k, TRACK[k], tr[k] || 0, TRACK_NOTE[k]]; })).map(function (x) {
          return '<button type="button" data-t="' + x[0] + '" aria-pressed="' + (STATE.track === x[0]) + '"><b>' + x[1] + '<span>' + x[2] + '</span></b><small>' + x[3] + '</small></button>';
        }).join('');
        var pills = [['', '진행 중', open]].concat(Object.keys(ST).map(function (k) { return [k, ST[k], cs[k] || 0]; })).concat([['all', '전체', all]]);
        $('#rp-st').innerHTML = pills.map(function (x) { return '<button type="button" data-s="' + x[0] + '" aria-pressed="' + (!STATE.due && STATE.status === x[0]) + '">' + x[1] + '<span class="c">' + x[2] + '</span></button>'; }).join('') +
          '<button type="button" data-due="1" class="rp-due-pill" aria-pressed="' + STATE.due + '">후속 연락 기한<span class="c">' + (c.due || 0) + '</span></button>';
        var cat = $('#rp-cat'); cat.innerHTML = '<option value="">분야 전체</option>' + j.categories.map(function (x) { return '<option value="' + esc(x.k) + '"' + (x.k === STATE.category ? ' selected' : '') + '>' + esc(x.k) + ' (' + x.n + ')</option>'; }).join('');
        if (!all) {
          $('#rp-list').innerHTML = '<div class="pj-empty">아직 등록된 제휴 파트너가 없습니다. 위의 <b>불러오기</b>에서 공백 제휴 파트너 파일(gongbaek-partners-*.json)을 고르면 조사한 업체가 한 번에 들어옵니다. 공개 홈페이지 저장소에는 이 명단을 두지 않습니다.</div>';
          $('#rp-imp').hidden = false; return;
        }
        render();
      });
    }
    function render() {
      var n = STATE.page * 100, items = LAST.slice(0, n), td = today();
      var rows = items.map(function (r) {
        var due = r.next_due ? H.dueTag(r.next_due, td) : '';
        return '<tr data-id="' + r.id + '"><td class="chk"><input type="checkbox" value="' + r.id + '"' + (SEL.indexOf(r.id) > -1 ? ' checked' : '') + ' aria-label="선택"></td>' +
          '<td>' + star(r.priority) + '<b>' + esc(r.name) + '</b><div class="age">' + esc(r.ext_key) + (r.operator && r.operator !== r.name ? ' · ' + esc(r.operator) : '') + '</div></td>' +
          '<td>' + dealChip(r.deal) + '</td><td>' + esc(r.category || '') + '<div class="age">' + esc(r.service || '') + '</div></td>' +
          '<td class="nw">' + esc(split(r.regions).join(' · ') || '-') + '</td><td>' + (r.floors ? chips(r.floors) : '<span class="age">-</span>') + '</td>' +
          '<td class="nw">' + grade(r.grade) + '</td><td class="nw">' + st(r.status) + (r.show_public ? ' <span class="pj-chip aud-all" title="홈페이지에 이름 공개 중">공개</span>' : '') + '</td>' +
          '<td class="nw">' + (r.last_contact_at ? '<div>' + ago(r.last_contact_at) + (r.contacts > 1 ? ' · ' + r.contacts + '회' : '') + '</div>' : '') + (due || (r.last_contact_at ? '' : '<span class="age">연락 전</span>')) +
          (r.emails ? '' : '<div class="age">이메일 없음</div>') + '</td></tr>';
      });
      $('#rp-list').innerHTML = '<p class="muted-s rp-count">' + LAST.length + '곳' + (LAST.length > n ? ' 중 ' + n + '곳 표시' : '') + '</p>' +
        '<div class="tbl-wrap"><table class="tbl rp-tbl"><thead><tr><th class="chk"><input type="checkbox" id="rp-all" aria-label="보이는 업체 모두 선택"></th><th>업체</th><th>참여 형태</th><th>분야·업종</th><th>권역</th><th>추천 층·공간</th><th>등급</th><th>상태</th><th>연락</th></tr></thead><tbody>' +
        (rows.length ? rows.join('') : '<tr class="empty-row"><td colspan="9">조건에 맞는 업체가 없습니다. 필터를 줄여 보세요.</td></tr>') + '</tbody></table></div>' +
        (LAST.length > n ? '<p style="text-align:center;margin-top:12px"><button type="button" class="btn btn-outline btn-sm" id="rp-more">100곳 더 보기</button></p>' : '');
      var more = $('#rp-more'); if (more) more.onclick = function () { STATE.page++; render(); };
      $('#rp-all').onchange = function (e) { $$('#rp-list tbody input[type=checkbox]').forEach(function (c) { c.checked = e.target.checked; toggle(+c.value, c.checked); }); selbar(); };
      selbar();
    }
    function toggle(id, on) { var i = SEL.indexOf(id); if (on && i < 0) SEL.push(id); if (!on && i > -1) SEL.splice(i, 1); }
    function selbar() {
      var box = $('#rp-sel');
      if (!SEL.length) { box.innerHTML = ''; return; }
      var withMail = LAST.filter(function (r) { return SEL.indexOf(r.id) > -1 && r.emails; }).length;
      box.innerHTML = '<div class="selbar rp-selbar"><span><b>' + SEL.length + '곳</b> 선택 · 이메일 있는 곳 ' + withMail + '곳</span><span class="rp-sel-acts">' +
        '<select id="rp-b-st" aria-label="상태 바꾸기"><option value="">상태 바꾸기</option>' + opts(ST) + '</select>' +
        '<input type="date" id="rp-b-due" aria-label="다음 연락일" title="다음 연락일">' +
        '<button type="button" class="btn btn-sm rp-b-apply" id="rp-b-apply">적용</button>' +
        '<button type="button" class="btn btn-primary btn-sm" id="rp-b-mail"' + (withMail ? '' : ' disabled') + '>제안 메일 보내기</button>' +
        '<button type="button" class="pj-link rp-b-clear" id="rp-b-clear">선택 해제</button></span></div>';
      $('#rp-b-clear').onclick = function () { SEL = []; render(); };
      $('#rp-b-apply').onclick = function () {
        var s = $('#rp-b-st').value, d = $('#rp-b-due').value, b = { action: 'bulk', ids: SEL };
        if (!s && !d) { H.toast('바꿀 상태나 다음 연락일을 골라 주세요.', true); return; }
        if (s) b.status = s; if (d) { b.next_due = d; b.next_action = '후속 연락'; }
        if (s && ['excluded', 'optout', 'declined'].indexOf(s) > -1 && !confirm(SEL.length + '곳을 ' + ST[s] + '(으)로 바꿀까요? 진행 중 목록에서 빠집니다.')) return;
        H.post('/api/admin/retail', b).then(function (k) { if (k.ok) { H.toast(k.updated + '곳을 바꿨습니다.'); SEL = []; load(); } else H.toast(H.errText(k), true); });
      };
      $('#rp-b-mail').onclick = function () { bulkMail(LAST.filter(function (r) { return SEL.indexOf(r.id) > -1; }), function () { SEL = []; load(); }); };
    }
    $('#rp-list').addEventListener('click', function (e) {
      if (e.target.matches('input[type=checkbox]')) { if (e.target.id !== 'rp-all') { toggle(+e.target.value, e.target.checked); selbar(); } return; }
      if (e.target.closest('td.chk')) return;
      var tr = e.target.closest('tr[data-id]'); if (tr) location.hash = '#/retail/' + tr.dataset.id;
    });
    $('#rp-tracks').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; STATE.track = b.dataset.t; STATE.page = 1; load(); };
    $('#rp-st').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; if (b.dataset.due) { STATE.due = !STATE.due; STATE.status = ''; } else { STATE.status = b.dataset.s; STATE.due = false; } STATE.page = 1; load(); };
    [['#rp-deal', 'deal'], ['#rp-cat', 'category'], ['#rp-region', 'region'], ['#rp-floor', 'floor'], ['#rp-grade', 'grade']].forEach(function (x) { $(x[0]).onchange = function (e) { STATE[x[1]] = e.target.value; STATE.page = 1; load(); }; });
    $('#rp-prio').onchange = function (e) { STATE.prio = e.target.checked; STATE.page = 1; load(); };
    $('#rp-email').onchange = function (e) { STATE.email = e.target.checked; STATE.page = 1; load(); };
    $('#rp-q').oninput = H.debounce(function (e) { STATE.q = e.target.value.trim(); STATE.page = 1; load(); }, 280);
    $('#rp-imp-open').onclick = function () { var f = $('#rp-imp'); f.hidden = !f.hidden; };
    $('#rp-imp').onsubmit = function (e) {
      e.preventDefault(); var f = e.target, file = f.file.files[0], stt = $('#rp-imp-st'); if (!file) return;
      var rd = new FileReader();
      rd.onload = function () {
        var data; try { data = JSON.parse(rd.result); } catch (er) { H.toast('JSON 파일을 읽지 못했습니다.', true); return; }
        var rows = Array.isArray(data) ? data : data.partners || [];
        if (!rows.length) { H.toast('불러올 업체가 없는 파일입니다.', true); return; }
        var size = 50, i = 0, sum = { added: 0, updated: 0, skipped: 0, kept: 0, bad: 0 }, btn = $('button', f); btn.disabled = true;
        (function next() {
          if (i >= rows.length) {
            btn.disabled = false; stt.textContent = ''; f.hidden = true;
            H.toast('불러오기를 마쳤습니다. 새 업체 ' + sum.added + ' · 바뀐 업체 ' + sum.updated + (sum.kept ? ' · 직접 고쳐서 유지 ' + sum.kept : '') + (sum.skipped ? ' · 변화 없음 ' + sum.skipped : '') + (sum.bad ? ' · 건너뜀 ' + sum.bad : ''));
            load(); return;
          }
          stt.textContent = Math.min(i + size, rows.length) + ' / ' + rows.length + '곳 올리는 중…';
          H.post('/api/admin/retail', { action: 'import', partners: rows.slice(i, i + size), overwrite: f.overwrite.checked, file: file.name }).then(function (k) {
            if (!k.ok) { btn.disabled = false; stt.textContent = ''; H.toast(H.errText(k), true); return; }
            Object.keys(sum).forEach(function (x) { sum[x] += k[x] || 0; }); i += size; next();
          });
        })();
      };
      rd.readAsText(file, 'utf-8');
    };
    load();
  }

  /* ================= 여러 곳에 제안 메일 ================= */
  function spacePicker(target) {
    // 프로젝트를 고르면 공간 요약의 첫 줄을 채웁니다 (임대인 이름·정확한 주소는 넣지 않습니다)
    return H.get('/api/center/projects').then(function (j) {
      var items = (j.ok && j.items) || [];
      if (!items.length) return '';
      var sel = '<select class="rp-proj" aria-label="프로젝트에서 공간 불러오기"><option value="">프로젝트에서 지역 불러오기</option>' + items.map(function (p) { return '<option value="' + p.id + '" data-a="' + esc(p.address || '') + '">' + esc((p.code || '') + ' ' + p.title) + '</option>'; }).join('') + '</select>';
      setTimeout(function () {
        var s = $('.rp-proj', target); if (!s) return;
        s.onchange = function () {
          var o = s.options[s.selectedIndex], a = (o && o.dataset.a) || '', area = a.split(/\s+/).slice(0, 2).join(' ');
          var ta = $('textarea[name=space]', target);
          if (s.value && ta) ta.value = (area ? area + ' 일대' : '') + ' · 층 · 면적 · 지금 상태' + (ta.value && ta.value.indexOf(SPACE_HINT) < 0 ? '\n' + ta.value : '');
          var pid = $('input[name=project_id]', target); if (pid) pid.value = s.value;
        };
      }, 0);
      return sel;
    });
  }
  function bulkMail(rows, done) {
    var box = $('#rp-bulk-mail');
    H.get('/api/admin/retail?settings=1').then(function (S) {
      if (!S.ok) { H.toast(H.errText(S), true); return; }
      var targets = rows.filter(function (r) { return r.emails && ['optout', 'excluded', 'declined'].indexOf(r.status) < 0; });
      var left = Math.max(0, S.daily_cap - S.sent_today);
      spacePicker(box).then(function (picker) {
        box.innerHTML = '<div class="card rp-compose rp-bulk" id="rp-bulk"><h2>제안 메일 보내기 <small>' + targets.length + '곳에 한 통씩 따로 보냅니다</small></h2>' +
          (S.mail ? '' : '<p class="result-box warn">메일 발송이 설정되지 않았습니다. <a href="#/settings">설정 점검</a></p>') +
          '<p class="muted-s">받는 사람마다 업체명·담당자가 바뀐 메일이 따로 나갑니다(서로 주소가 보이지 않습니다). ' + (S.gmail ? '보내는 사람은 <b>' + esc(S.sender.name) + ' &lt;' + esc(S.sender.email) + '&gt;</b>이고, 지메일 보낸편지함에 남습니다. ' : '') +
          '오늘 남은 한도 <b>' + left + '통</b>. 연락 거부·제외·거절 상태와 이메일이 없는 곳, 오늘 이미 보낸 곳은 건너뜁니다.</p>' +
          '<form class="form-v"><input type="hidden" name="project_id"><div class="pj-fgrid"><div class="field"><label>문안</label><select name="template"><option value="">업체 트랙에 맞춰 자동 선택</option>' + S.templates.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
          '<div class="field"><label>공간 불러오기</label>' + (picker || '<span class="muted-s">프로젝트가 없습니다</span>') + '</div></div>' +
          '<div class="field"><label>제안 공간 <span class="muted-s">모든 메일의 {제안 공간} 자리에 들어갑니다. 임대인 이름과 정확한 번지는 적지 마세요.</span></label><textarea name="space" rows="4" required placeholder="예: 서울 동대문구 장한평역 도보 3분 · 2층 약 99㎡ · 내부 철거 끝난 상태, 승강기 있음"></textarea></div>' +
          '<div class="fl-foot"><button class="btn btn-primary btn-sm"' + (S.mail && targets.length && left ? '' : ' disabled') + '>' + Math.min(targets.length, left) + '곳에 보내기</button> <button type="button" class="btn btn-outline btn-sm" id="rp-bm-x">닫기</button><span class="muted-s" id="rp-bm-st"></span></div></form>' +
          '<ul class="rp-bm-res" id="rp-bm-res"></ul></div>';
        box.scrollIntoView({ behavior: 'smooth' });
        $('#rp-bm-x').onclick = function () { box.innerHTML = ''; };
        $('form', box).onsubmit = function (e) {
          e.preventDefault(); var f = e.target, space = f.space.value.trim();
          if (!space) { H.toast('제안 공간을 적어 주세요.', true); return; }
          if (!confirm(Math.min(targets.length, left) + '곳에 제안 메일을 보낼까요?')) return;
          var btn = $('button', f), res = $('#rp-bm-res'), i = 0, okN = 0, skipN = 0; btn.disabled = true;
          (function next() {
            if (i >= targets.length || okN >= left) {
              $('#rp-bm-st').textContent = '';
              H.toast('보냈습니다: ' + okN + '곳' + (skipN ? ' · 건너뜀 ' + skipN + '곳' : ''));
              if (done) setTimeout(done, 1200); return;
            }
            var r = targets[i++];
            $('#rp-bm-st').textContent = i + ' / ' + targets.length + ' 보내는 중…';
            H.post('/api/admin/retail', { action: 'mail', id: r.id, template: f.template.value || '', space: space, project_id: f.project_id.value || null }).then(function (k) {
              if (k.ok) okN++; else skipN++;
              res.insertAdjacentHTML('beforeend', '<li class="' + (k.ok ? 'ok' : 'skip') + '"><b>' + esc(r.name) + '</b> ' + (k.ok ? esc(k.to) : esc(H.errText(k))) + '</li>');
              if (!k.ok && /모두 보냈습니다/.test(k.message || '')) { i = targets.length; }
              setTimeout(next, 350);
            });
          })();
        };
      });
    });
  }

  /* ================= 상세 ================= */
  function detail(v, h, id) {
    view = v; H = h;
    if (id === 'new') return createForm();
    H.setTitle('제휴 파트너');
    Promise.all([H.get('/api/admin/retail?id=' + id), H.get('/api/admin/retail?settings=1')]).then(function (rs) {
      var j = rs[0], S = rs[1];
      if (!j.ok) { view.innerHTML = back() + '<p class="muted-s">' + H.errText(j) + '</p>'; return; }
      var r = j.item, emails = split(r.emails), phones = split(r.phones), td = today();
      H.setTitle(r.name);
      var idx = ST_FLOW.indexOf(r.status);
      var steps = '<ol class="rq-steps rp-steps">' + ST_FLOW.map(function (s, i) { return '<li class="' + (idx > -1 && i < idx ? 'done' : i === idx ? 'on' : '') + '"><b>' + (i + 1) + '</b>' + ST[s] + '</li>'; }).join('') +
        (idx < 0 ? '<li class="on rp-side"><b>지금</b>' + ST[r.status] + '</li>' : '') + '</ol>';
      var links = String(r.links || '').split('\n').filter(Boolean);
      var refRows = [
        ['분야', esc(r.category || '') + (r.service ? ' · ' + esc(r.service) : '') + (r.role ? ' <span class="age">(' + esc(r.role) + ')</span>' : '')],
        ['활동 거점', esc(r.base || '')], ['권역', chips(r.regions) || '<span class="age">미확인</span>'], ['추천 층', chips(r.floors) || '<span class="age">-</span>'],
        ['추천 공간', nl(r.space_fit || '') + (r.first_space ? '<div class="age">첫 제안 공간: ' + esc(r.first_space) + '</div>' : '')],
        ['거래 방식', nl(r.terms || '')], ['비용 검토', nl(r.cost_note || '')], ['확인한 사실', nl(r.facts || '')], ['공백 제안 방향', nl(r.proposal || '')],
        ['첫 연락 확인', nl([r.priority_note, r.check_items].filter(Boolean).join('\n'))], ['업종 내 순위', esc(r.rank_note || '')],
        ['본사·한국 경로', esc([r.country, r.kr_route].filter(Boolean).join(' · '))], ['근거 범위', nl(r.evidence_scope || '')], ['발굴', esc([r.batch, r.src_ids].filter(Boolean).join(' · '))],
      ].filter(function (x) { return x[1]; });

      view.innerHTML = back() + '<div class="v-head"><div><h1>' + star(r.priority) + esc(r.name) + '</h1>' +
        '<p class="rp-head-meta"><span class="pj-code">' + esc(r.ext_key || '') + '</span> ' + dealChip(r.deal) + ' <span class="pj-chip kind">' + esc(TRACK[r.track] || '') + '</span> ' + grade(r.grade) +
        (r.operator && r.operator !== r.name ? ' <span class="age">운영 ' + esc(r.operator) + '</span>' : '') + (r.edited ? ' <span class="age">· 직접 고친 업체</span>' : '') + '</p></div>' +
        '<div class="acts"><a class="btn btn-primary btn-sm" href="#rp-compose" id="rp-go-mail">제안 메일 쓰기</a><button type="button" class="btn btn-outline btn-sm" id="rp-to-rq">파트너 수요(RQ)로 등록</button></div></div>' + steps +
        '<div class="grid2"><div>' +
          // 진행
          '<form class="card form-v" id="rp-work"><h2>진행 <small>' + (r.last_contact_at ? '최근 연락 ' + kstDate(r.last_contact_at) + ' · ' + (r.contacts || 0) + '회' : '아직 연락 전') + (r.replied_at ? ' · 회신 ' + kstDate(r.replied_at) : '') + '</small></h2>' +
            '<div class="pj-fgrid"><div class="field"><label>상태</label><select name="status">' + opts(ST, r.status) + '</select></div>' +
            '<div class="field"><label>담당</label><input type="text" name="owner" value="' + esc(r.owner || '') + '" placeholder="예: 최시준"></div>' +
            '<div class="field"><label>다음 조치</label><input type="text" name="next_action" value="' + esc(r.next_action || '') + '" placeholder="예: 회신 확인, 조건표 받기"></div>' +
            '<div class="field"><label>기한 ' + (r.next_due ? H.dueTag(r.next_due, td) : '') + '</label><input type="date" name="next_due" value="' + esc(r.next_due || '') + '"><div class="rp-quick">' +
              [['오늘', 0], ['3일 뒤', 3], ['1주 뒤', 7], ['2주 뒤', 14]].map(function (x) { return '<button type="button" data-d="' + x[1] + '">' + x[0] + '</button>'; }).join('') + '<button type="button" data-d="">비우기</button></div></div>' +
            '<div class="field"><label>담당자 이름 <span class="muted-s">메일의 {담당자}에 들어갑니다</span></label><input type="text" name="contact_name" value="' + esc(r.contact_name || '') + '" placeholder="모르면 비워 두세요 (담당자님)"></div>' +
            '<div class="field"><label>태그</label><input type="text" name="tags" value="' + esc(r.tags || '') + '" placeholder="쉼표로 나눔"></div></div>' +
            '<div class="field"><label>메모</label><textarea name="memo" rows="3">' + esc(r.memo || '') + '</textarea></div>' +
            '<label class="pj-switch"><input type="checkbox" name="priority"' + (r.priority ? ' checked' : '') + '><span>★ 우선 제안 대상</span></label>' +
            '<button class="btn btn-ink btn-sm">저장</button></form>' +
          // 연락 기록
          '<div class="card"><h2>연락 기록 <small>' + j.logs.length + '건</small></h2>' +
            '<form class="note-form form-v" id="rp-log"><div class="rp-kinds">' + Object.keys(LOGK).map(function (k, i) { return '<label><input type="radio" name="kind" value="' + k + '"' + (i === 0 ? ' checked' : '') + '><span>' + LOGK[k] + '</span></label>'; }).join('') + '</div>' +
              '<textarea name="body" rows="3" placeholder="누구와 어떤 이야기를 했는지, 받은 조건, 다음에 확인할 것"></textarea>' +
              '<div class="note-row"><select name="status" aria-label="상태도 함께 바꾸기"><option value="">상태는 그대로 (' + ST[r.status] + ')</option>' + Object.keys(ST).filter(function (k) { return k !== r.status; }).map(function (k) { return '<option value="' + k + '">상태도 바꾸기 → ' + ST[k] + '</option>'; }).join('') + '</select>' +
              '<input type="text" name="next_action" placeholder="다음 조치 (선택)"><input type="date" name="next_due" aria-label="다음 조치 기한"><button class="btn btn-ink btn-sm">기록 남기기</button></div>' +
              '<p class="hint">통화·메일·문의 폼·DM·미팅을 남기면 연락 횟수가 올라가고, 후보였다면 연락함으로 바뀝니다. 회신 받음을 남기면 협의 중으로 바뀝니다.</p></form>' +
            '<ul class="timeline-a rp-tl">' + (j.logs.length ? j.logs.map(function (l) {
              var label = l.auto ? AUTOK[l.kind] || l.kind : LOGK[l.kind] || l.kind;
              return '<li class="k-' + (l.kind === 'sent' || l.kind === 'mail' ? 'email' : l.kind === 'status' ? 'stage' : l.kind === 'reply' ? 'doc' : 'note') + '" data-log="' + l.id + '"><div class="meta"><b>' + esc(label) + '</b> · ' + kstTime(l.created_at) + (l.author ? ' · ' + esc(l.author) : '') + (l.edited_at ? ' · 수정됨' : '') +
                (l.project_code ? ' · <a href="#/project/' + l.project_id + '">' + esc(l.project_code) + '</a>' : '') + (l.auto ? '' : ' <button type="button" class="pj-link rp-log-del" data-id="' + l.id + '">지우기</button>') + '</div>' +
                (l.subject ? '<div class="rp-subj">' + esc(l.subject) + (l.to_addr ? ' <span class="age">→ ' + esc(l.to_addr) + '</span>' : '') + '</div>' : '') +
                (l.body ? (l.kind === 'sent' ? '<details><summary>보낸 본문 보기</summary><div class="body">' + esc(l.body) + '</div></details>' : '<div class="body">' + esc(l.body) + '</div>') : '') + '</li>';
            }).join('') : '<li class="k-note"><div class="body muted-s">아직 기록이 없습니다.</div></li>') + '</ul></div>' +
          // 제안 메일
          '<div class="card rp-compose" id="rp-compose"><h2>제안 메일 <small>' + (S.ok ? '오늘 ' + S.sent_today + ' / ' + S.daily_cap + '통 발송' : '') + '</small></h2><div id="rp-compose-in"><p class="muted-s">문안을 불러오는 중…</p></div></div>' +
        '</div><div>' +
          // 연락처
          '<div class="card"><h2>연락처</h2><dl class="dl">' +
            (r.contact ? '<dt>연락 경로</dt><dd>' + linkify(r.contact) + '</dd>' : '') +
            '<dt>이메일</dt><dd>' + (emails.length ? emails.map(function (e) { return '<a href="mailto:' + esc(e) + '">' + esc(e) + '</a>'; }).join('<br>') : '<span class="age">없음 — 문의 페이지나 전화로 연락</span>') + '</dd>' +
            (phones.length ? '<dt>전화</dt><dd>' + phones.map(function (p) { return '<a href="tel:' + esc(p.replace(/[^\d+]/g, '')) + '">' + esc(p) + '</a>'; }).join('<br>') + '</dd>' : '') +
            (r.sns ? '<dt>SNS</dt><dd>' + esc(r.sns) + '</dd>' : '') +
            (r.inquiry_url ? '<dt>문의 페이지</dt><dd><a href="' + esc(r.inquiry_url) + '" target="_blank" rel="noopener noreferrer">열기 ↗</a></dd>' : '') +
            (links.length ? '<dt>참고 링크</dt><dd>' + links.map(function (u) { var host = u.replace(/^https?:\/\//, '').split('/')[0]; return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(host) + ' ↗</a>'; }).join('<br>') + '</dd>' : '') +
          '</dl><button type="button" class="pj-link" id="rp-ct-edit" style="margin-top:12px">연락처 고치기</button>' +
          '<form class="form-v" id="rp-ct-form" hidden style="margin-top:12px"><div class="field"><label>이메일 <span class="muted-s">쉼표로 나눔. 첫 주소로 제안 메일이 갑니다</span></label><input type="text" name="emails" value="' + esc(emails.join(', ')) + '"></div>' +
            '<div class="field"><label>전화</label><input type="text" name="phones" value="' + esc(phones.join(', ')) + '"></div><div class="field"><label>연락 경로</label><input type="text" name="contact" value="' + esc(r.contact || '') + '"></div>' +
            '<div class="field"><label>문의 페이지</label><input type="url" name="inquiry_url" value="' + esc(r.inquiry_url || '') + '"></div><div class="field"><label>SNS</label><input type="text" name="sns" value="' + esc(r.sns || '') + '"></div>' +
            '<button class="btn btn-ink btn-sm">저장</button></form></div>' +
          // 조사 내용
          '<div class="card"><h2>조사 내용 <small><button type="button" class="pj-link" id="rp-ref-edit">고치기</button></small></h2><dl class="dl rp-dl" id="rp-ref-view">' + refRows.map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + x[1] + '</dd>'; }).join('') + '</dl><div id="rp-ref-form"></div></div>' +
          // 연결
          '<div class="card"><h2>연결</h2><ul class="mini-list">' +
            (j.requests.length ? j.requests.map(function (q) { return '<li><a href="#/request/' + q.id + '">' + esc(q.code) + ' 파트너 수요</a><span>' + esc(q.kstage) + ' · 매칭 ' + q.matches + '</span></li>'; }).join('') : '<li><span class="muted-s">파트너 수요(RQ) 없음 — 회신으로 출점 조건을 받으면 등록해 프로젝트 후보 매칭에 씁니다.</span></li>') +
            (j.partner ? '<li><a href="#/partner/' + j.partner.id + '">임대인센터 파트너 · ' + esc(j.partner.name) + '</a><span>' + esc(j.partner.email) + '</span></li>' : '<li><span class="muted-s">임대인센터 파트너 연결 없음</span><button type="button" class="pj-link" id="rp-to-pt">임대인센터 파트너로 올리기</button></li>') +
            (r.inquiry_id ? '<li><a href="#/inquiry/' + r.inquiry_id + '">홈페이지 등록 문의 #' + r.inquiry_id + '</a><span>먼저 연락해 온 곳</span></li>' : '') + '</ul></div>' +
          // 홈페이지 공개
          '<form class="card form-v rp-public" id="rp-pub"><h2>홈페이지 공개</h2>' +
            (r.status === 'confirmed'
              ? '<p class="muted-s">파트너가 이름 공개에 동의한 경우에만 켜 주세요. 켜면 홈페이지 파트너 페이지의 ‘함께 운영하는 파트너’에 이름과 넓은 분류(' + esc(DEAL[r.deal] || '') + ')만 보입니다. 연락처·조건·메모는 나가지 않습니다.</p>' +
                '<label class="pj-switch"><input type="checkbox" name="show_public"' + (r.show_public ? ' checked' : '') + '><span>홈페이지에 이름 공개</span></label>' +
                '<div class="field"><label>공개 이름</label><input type="text" name="public_name" value="' + esc(r.public_name || '') + '" placeholder="' + esc(r.name) + '"></div>' +
                '<div class="field"><label>한 줄 소개 <span class="muted-s">선택</span></label><input type="text" name="public_note" maxlength="200" value="' + esc(r.public_note || '') + '"></div><button class="btn btn-ink btn-sm">저장</button>'
              : '<p class="muted-s rp-lock">제휴 확정 전에는 켤 수 없습니다. 후보·연락·협의 중인 업체는 홈페이지와 임대인센터 어디에도 이름이 나가지 않습니다.</p>') + '</form>' +
          '<p style="margin-top:14px"><button type="button" class="pj-link danger" id="rp-del">이 업체 삭제</button></p>' +
        '</div></div>';

      var reload = function () { detail(view, H, id); };
      // 진행 저장
      var W = $('#rp-work');
      $$('.rp-quick button', W).forEach(function (b) { b.onclick = function () { W.next_due.value = b.dataset.d === '' ? '' : plusDays(+b.dataset.d); }; });
      W.onsubmit = function (e) {
        e.preventDefault(); var E = W.elements;
        var b = { action: 'save', id: r.id, status: E.status.value, owner: E.owner.value, next_action: E.next_action.value, next_due: E.next_due.value, contact_name: E.contact_name.value, tags: E.tags.value, memo: E.memo.value, priority: E.priority.checked };
        if (b.status === 'optout' && r.status !== 'optout' && !confirm('연락 거부로 바꾸면 이 업체에는 제안 메일을 보낼 수 없습니다. 바꿀까요?')) return;
        H.post('/api/admin/retail', b).then(function (k) { if (k.ok) { H.toast('저장했습니다.'); reload(); } else H.toast(H.errText(k), true); });
      };
      // 연락 기록
      var L = $('#rp-log');
      L.onsubmit = function (e) {
        e.preventDefault(); var E = L.elements, kind = $('input[name=kind]:checked', L).value;
        if (!E.body.value.trim() && kind === 'note') { H.toast('기록할 내용을 적어 주세요.', true); return; }
        var b = { action: 'log', id: r.id, kind: kind, body: E.body.value, status: E.status.value };
        if (E.next_action.value || E.next_due.value) { b.next_action = E.next_action.value; b.next_due = E.next_due.value; }
        H.post('/api/admin/retail', b).then(function (k) { if (k.ok) { H.toast('기록했습니다.'); reload(); } else H.toast(H.errText(k), true); });
      };
      L.body.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) L.requestSubmit(); });
      $$('.rp-log-del').forEach(function (b) { b.onclick = function () { if (confirm('이 기록을 지울까요?')) H.post('/api/admin/retail', { action: 'log_delete', log_id: b.dataset.id }).then(function (k) { if (k.ok) reload(); else H.toast(H.errText(k), true); }); }; });
      // 연락처
      $('#rp-ct-edit').onclick = function () { var f = $('#rp-ct-form'); f.hidden = !f.hidden; };
      $('#rp-ct-form').onsubmit = function (e) {
        e.preventDefault(); var E = e.target.elements;
        H.post('/api/admin/retail', { action: 'save', id: r.id, emails: E.emails.value, phones: E.phones.value, contact: E.contact.value, inquiry_url: E.inquiry_url.value, sns: E.sns.value }).then(function (k) { if (k.ok) { H.toast('저장했습니다.'); reload(); } else H.toast(H.errText(k), true); });
      };
      // 조사 내용 고치기
      $('#rp-ref-edit').onclick = function () {
        var box = $('#rp-ref-form');
        if (box.innerHTML) { box.innerHTML = ''; $('#rp-ref-view').hidden = false; return; }
        $('#rp-ref-view').hidden = true;
        box.innerHTML = refForm(r) + '<button class="btn btn-ink btn-sm" form="rp-ref-f">저장</button> <button type="button" class="btn btn-outline btn-sm" id="rp-ref-x">취소</button>';
        $('#rp-ref-x').onclick = function () { box.innerHTML = ''; $('#rp-ref-view').hidden = false; };
        $('#rp-ref-f').onsubmit = function (e) {
          e.preventDefault(); var b = refBody(e.target); b.action = 'save'; b.id = r.id;
          H.post('/api/admin/retail', b).then(function (k) { if (k.ok) { H.toast('저장했습니다. 다음에 파일을 다시 불러와도 고친 내용은 유지됩니다.'); reload(); } else H.toast(H.errText(k), true); });
        };
      };
      // 연결
      $('#rp-to-rq').onclick = function () {
        H.post('/api/admin/retail', { action: 'to_request', id: r.id }).then(function (k) {
          if (!k.ok) { H.toast(H.errText(k), true); return; }
          H.toast(k.existed ? '이미 등록된 수요가 있습니다.' : k.code + ' 수요로 등록했습니다. 받은 조건을 채워 주세요.'); location.hash = '#/request/' + k.id;
        });
      };
      var tp = $('#rp-to-pt'); if (tp) tp.onclick = function () {
        var em = prompt('임대인센터에 초대할 담당자 이메일', emails[0] || ''); if (!em) return;
        H.post('/api/admin/retail', { action: 'to_partner', id: r.id, email: em }).then(function (k) { if (k.ok) { H.toast('임대인센터 파트너 명단에 올렸습니다. 파트너 화면에서 안내 메일을 보낼 수 있습니다.'); reload(); } else H.toast(H.errText(k), true); });
      };
      // 홈페이지 공개
      var P = $('#rp-pub');
      P.onsubmit = function (e) {
        e.preventDefault(); if (r.status !== 'confirmed') return; var E = P.elements;
        if (E.show_public.checked && !r.show_public && !confirm('홈페이지 파트너 페이지에 이 업체 이름이 공개됩니다. 파트너가 동의했나요?')) return;
        H.post('/api/admin/retail', { action: 'save', id: r.id, show_public: E.show_public.checked, public_name: E.public_name.value, public_note: E.public_note.value }).then(function (k) { if (k.ok) { H.toast('저장했습니다.'); reload(); } else H.toast(H.errText(k), true); });
      };
      $('#rp-del').onclick = function () { if (confirm(r.name + '을(를) 대장에서 지울까요? 연락 기록도 함께 지워집니다. 다시 연락하지 않을 곳이면 삭제 대신 ‘제외’나 ‘연락 거부’로 두는 편이 좋습니다.')) H.post('/api/admin/retail', { action: 'delete', id: r.id }).then(function (k) { if (k.ok) { H.toast('삭제했습니다.'); location.hash = '#/retail'; } else H.toast(H.errText(k), true); }); };
      $('#rp-go-mail').onclick = function (e) { e.preventDefault(); $('#rp-compose').scrollIntoView({ behavior: 'smooth' }); };
      if (S.ok) composer(r, S, emails); else $('#rp-compose-in').innerHTML = '<p class="muted-s">' + H.errText(S) + '</p>';
    });
  }

  function composer(r, S, emails) {
    var box = $('#rp-compose-in');
    var blocked = r.status === 'optout' ? '연락 거부 상태라 보낼 수 없습니다.' : ['excluded', 'declined'].indexOf(r.status) > -1 ? ST[r.status] + ' 상태입니다. 다시 연락하려면 상태를 먼저 바꿔 주세요.' : '';
    var tplDefault = (S.templates.filter(function (t) { return t.track === r.track; })[0] || S.templates[0]).id;
    if (r.last_contact_at && S.templates.some(function (t) { return t.id === 'follow'; })) tplDefault = 'follow';
    spacePicker(box.parentNode).then(function (picker) {
      box.innerHTML = (blocked ? '<p class="result-box warn" style="margin:0 0 12px">' + esc(blocked) + '</p>' : '') +
        (S.mail ? '' : '<p class="result-box warn" style="margin:0 0 12px">메일 발송이 설정되지 않았습니다. <a href="#/settings">설정 점검</a></p>') +
        (emails.length ? '' : '<p class="result-box warn" style="margin:0 0 12px">등록된 이메일이 없습니다. 아래 문안을 복사해 ' + (r.inquiry_url ? '<a href="' + esc(r.inquiry_url) + '" target="_blank" rel="noopener noreferrer">문의 페이지</a>' : '문의 페이지') + '나 DM으로 보내고, 보낸 뒤 연락 기록에 ‘문의 폼 접수’나 ‘SNS·DM’으로 남겨 주세요.</p>') +
        '<form class="form-v" id="rp-mail-f"><input type="hidden" name="project_id"><div class="pj-fgrid"><div class="field"><label>문안</label><select name="template">' + S.templates.map(function (t) { return '<option value="' + esc(t.id) + '"' + (t.id === tplDefault ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</select></div>' +
        '<div class="field"><label>받는 사람</label>' + (emails.length > 1 ? '<select name="to">' + emails.map(function (e) { return '<option>' + esc(e) + '</option>'; }).join('') + '</select>' : '<input type="email" name="to" value="' + esc(emails[0] || '') + '" placeholder="이메일 주소">') + '</div></div>' +
        '<div class="field"><label>제안 공간 ' + (picker ? '<span class="rp-inline">' + picker + '</span>' : '') + '</label><textarea name="space" rows="3" placeholder="예: 서울 동대문구 장한평역 도보 3분 · 2층 약 99㎡ · 내부 철거 끝난 상태, 승강기 있음"></textarea></div>' +
        '<p><button type="button" class="btn btn-outline btn-sm" id="rp-mk">문안 만들기</button> <span class="muted-s">업체명·담당자·제안 공간을 넣은 문안을 만듭니다. 만든 뒤 자유롭게 고쳐서 보내세요.</span></p>' +
        '<div id="rp-draft" hidden><div class="field"><label>제목</label><input type="text" name="subject"></div><div class="field"><label>본문</label><textarea name="body" rows="16"></textarea></div>' +
        '<div class="fl-foot"><button class="btn btn-primary btn-sm"' + (blocked || !S.mail ? ' disabled' : '') + '>보내기</button> <button type="button" class="btn btn-outline btn-sm" id="rp-copy">문안 복사</button>' +
        (r.inquiry_url ? ' <a class="btn btn-outline btn-sm" href="' + esc(r.inquiry_url) + '" target="_blank" rel="noopener noreferrer">문의 페이지 열기</a>' : '') + '</div></div></form>';
      var F = $('#rp-mail-f');
      function make() {
        H.post('/api/admin/retail', { action: 'preview', id: r.id, template: F.template.value, space: F.space.value.trim() }).then(function (k) {
          if (!k.ok) { H.toast(H.errText(k), true); return; }
          F.subject.value = k.subject; F.body.value = k.body; $('#rp-draft').hidden = false;
        });
      }
      $('#rp-mk').onclick = make;
      F.template.onchange = function () { if (!$('#rp-draft').hidden && !confirm('지금 고친 문안 대신 고른 문안으로 다시 만들까요?')) return; make(); };
      $('#rp-copy').onclick = function () {
        var t = '제목: ' + F.subject.value + '\n\n' + F.body.value;
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { H.toast('문안을 복사했습니다.'); }, function () { F.body.select(); document.execCommand('copy'); H.toast('본문을 복사했습니다.'); });
      };
      F.onsubmit = function (e) {
        e.preventDefault();
        if (F.body.value.indexOf(SPACE_HINT) > -1) { H.toast('본문의 제안 공간 자리를 채워 주세요.', true); F.body.focus(); return; }
        if (!F.to.value) { H.toast('받는 사람 이메일을 넣어 주세요.', true); return; }
        if (!confirm(F.to.value + '(으)로 보낼까요?')) return;
        var btn = $('button.btn-primary', F); btn.disabled = true;
        H.post('/api/admin/retail', { action: 'mail', id: r.id, to: F.to.value, subject: F.subject.value, body: F.body.value, space: F.space.value, project_id: F.project_id.value || null }).then(function (k) {
          btn.disabled = false;
          if (k.ok) { H.toast('보냈습니다' + (k.via === 'gmail' ? ' (지메일)' : '') + '. 5일 뒤 회신 확인이 기한으로 잡혔습니다.'); detail(view, H, String(r.id)); }
          else if (k.error_code === 'sent_today' && confirm('오늘 이미 제안 메일을 보낸 업체입니다. 그래도 보낼까요?')) {
            H.post('/api/admin/retail', { action: 'mail', id: r.id, to: F.to.value, subject: F.subject.value, body: F.body.value, project_id: F.project_id.value || null, force: true }).then(function (k2) { if (k2.ok) { H.toast('보냈습니다.'); detail(view, H, String(r.id)); } else H.toast(H.errText(k2), true); });
          } else H.toast(H.errText(k), true);
        });
      };
    });
  }

  /* ---------- 조사 정보 입력 칸 (새로 만들기·고치기 공통) ---------- */
  function refForm(r) {
    var f = function (name, label, val, type, hint) { return '<div class="field' + (type === 't' ? ' full' : '') + '"><label>' + label + (hint ? ' <span class="muted-s">' + hint + '</span>' : '') + '</label>' + (type === 't' ? '<textarea name="' + name + '" rows="3">' + esc(val || '') + '</textarea>' : '<input type="' + (type || 'text') + '" name="' + name + '" value="' + esc(val == null ? '' : val) + '">') + '</div>'; };
    var checks = function (name, list, sel) { var s = split(sel); return '<div class="pj-checks">' + list.map(function (x) { return '<label><input type="checkbox" name="' + name + '" value="' + esc(x) + '"' + (s.indexOf(x) > -1 ? ' checked' : '') + '> ' + esc(x) + '</label>'; }).join('') + '</div>'; };
    return '<form class="form-v" id="rp-ref-f"><div class="pj-fgrid">' + f('name', '업체·브랜드명', r.name) + f('operator', '운영사·법인', r.operator) +
      '<div class="field"><label>참여 형태 <span class="muted-s">트랙이 함께 정해집니다</span></label><select name="deal">' + Object.keys(DEAL).map(function (k) { return '<option value="' + k + '"' + (k === r.deal ? ' selected' : '') + '>' + DEAL[k] + ' — ' + TRACK[DEAL_TRACK[k]] + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>근거 등급</label><select name="grade"><option value="">없음</option>' + opts({ A: 'A 계약 형태 공개', B: 'B 운영·제휴 경로 확인', C: 'C 별도 제안 대상' }, r.grade) + '</select></div>' +
      f('category', '분야', r.category) + f('service', '업종·서비스', r.service) + f('base', '활동 거점', r.base) + f('rank_note', '업종 내 순위', r.rank_note) + '</div>' +
      '<div class="field"><label>권역</label>' + checks('regions', REGIONS, r.regions) + '</div><div class="field"><label>추천 층·공간</label>' + checks('floors', FLOORS, r.floors) + '</div>' +
      f('space_fit', '추천 공간', r.space_fit, 't') + f('terms', '거래 방식', r.terms, 't') + f('cost_note', '비용 검토', r.cost_note, 't') + f('facts', '확인한 사실', r.facts, 't') +
      f('proposal', '공백 제안 방향', r.proposal, 't') + f('check_items', '첫 연락에서 확인할 것', r.check_items, 't') + f('links', '참고 링크', String(r.links || ''), 't', '한 줄에 하나') + '</form>';
  }
  function refBody(form) {
    var E = form.elements, b = {};
    ['name', 'operator', 'deal', 'grade', 'category', 'service', 'base', 'rank_note', 'space_fit', 'terms', 'cost_note', 'facts', 'proposal', 'check_items', 'links'].forEach(function (k) { if (E[k]) b[k] = E[k].value; });
    b.regions = $$('input[name=regions]:checked', form).map(function (c) { return c.value; });
    b.floors = $$('input[name=floors]:checked', form).map(function (c) { return c.value; });
    return b;
  }
  function createForm() {
    H.setTitle('새 제휴 파트너');
    view.innerHTML = back() + '<div class="v-head"><div><h1>새 제휴 파트너</h1><p>조사 파일에 없던 업체를 직접 올립니다. 소개받은 곳, 먼저 연락해 온 곳, 현장에서 알게 된 곳을 여기서 등록하세요.</p></div></div>' +
      '<div class="grid2"><div class="card">' + refForm({ deal: 'equip' }) + '</div><div><form class="card form-v" id="rp-new-w"><h2>연락처와 진행</h2>' +
        '<div class="field"><label>이메일</label><input type="text" name="emails" placeholder="쉼표로 나눔"></div><div class="field"><label>전화</label><input type="text" name="phones"></div>' +
        '<div class="field"><label>담당자 이름</label><input type="text" name="contact_name"></div><div class="field"><label>연락 경로</label><input type="text" name="contact" placeholder="예: 제휴 문의 폼, 인스타 DM, 지인 소개"></div>' +
        '<div class="field"><label>문의 페이지</label><input type="url" name="inquiry_url" placeholder="https://"></div>' +
        '<div class="field"><label>상태</label><select name="status">' + opts(ST, 'prospect') + '</select></div><div class="field"><label>메모</label><textarea name="memo" rows="3"></textarea></div>' +
        '<label class="pj-switch"><input type="checkbox" name="priority"><span>★ 우선 제안 대상</span></label><button class="btn btn-primary btn-block">등록</button></form></div></div>';
    $('#rp-new-w').onsubmit = function (e) {
      e.preventDefault(); var b = refBody($('#rp-ref-f')), E = e.target.elements;
      ['emails', 'phones', 'contact_name', 'contact', 'inquiry_url', 'status', 'memo'].forEach(function (k) { b[k] = E[k].value; }); b.priority = E.priority.checked; b.action = 'save';
      if (!b.name) { H.toast('업체·브랜드명을 입력해 주세요.', true); return; }
      H.post('/api/admin/retail', b).then(function (k) { if (k.ok) { H.toast(k.key + ' 등록했습니다.'); location.hash = '#/retail/' + k.id; } else H.toast(H.errText(k), true); });
    };
  }

  /* ================= 제안 문안 ================= */
  function mail(v, h) {
    view = v; H = h; H.setTitle('제안 문안');
    H.get('/api/admin/retail?settings=1').then(function (S) {
      if (!S.ok) { view.innerHTML = '<p class="muted-s">' + H.errText(S) + '</p>'; return; }
      var T = S.templates.map(function (t) { return { id: t.id, name: t.name, track: t.track || '', subject: t.subject, body: t.body }; });
      function card(t, i) {
        return '<div class="card rp-tpl" data-i="' + i + '"><div class="pj-fgrid"><div class="field"><label>문안 이름</label><input type="text" name="name" value="' + esc(t.name) + '"></div>' +
          '<div class="field"><label>기본으로 쓸 트랙</label><select name="track"><option value="">트랙 상관없음</option>' + opts(TRACK, t.track) + '</select></div></div>' +
          '<div class="field"><label>제목</label><input type="text" name="subject" value="' + esc(t.subject) + '"></div><div class="field"><label>본문</label><textarea name="body" rows="14">' + esc(t.body) + '</textarea></div>' +
          '<button type="button" class="pj-link danger rp-tpl-del">이 문안 지우기</button></div>';
      }
      function draw() {
        view.innerHTML = '<a class="back" href="#/retail">← 제휴 파트너 대장</a><div class="v-head"><div><h1>제안 문안</h1><p>제휴 파트너에게 보내는 첫 제안과 후속 연락 문안입니다. 업체마다 이름과 담당자, 제안 공간이 바뀐 메일이 한 통씩 따로 나갑니다.</p></div>' +
          '<div class="acts"><button type="button" class="btn btn-outline btn-sm" id="rp-tpl-reset">기본 문안으로 되돌리기</button><button type="button" class="btn btn-primary btn-sm" id="rp-tpl-save">저장</button></div></div>' +
          '<div class="grid2"><div id="rp-tpls">' + T.map(card).join('') + '<p><button type="button" class="btn btn-outline btn-sm" id="rp-tpl-add">문안 추가</button></p></div><div>' +
            '<div class="card"><h2>넣을 수 있는 값</h2><dl class="dl"><dt>{업체명}</dt><dd>업체·브랜드 이름 (운영사 / 브랜드 꼴이면 브랜드)</dd><dt>{담당자}</dt><dd>담당자 이름을 넣어 두면 “홍길동님”, 없으면 “담당자님”</dd><dt>{업종}</dt><dd>업종·서비스</dd><dt>{제안 공간}</dt><dd>보낼 때 적는 공간 설명</dd><dt>{서명}</dt><dd>아래 서명</dd></dl></div>' +
            '<form class="card form-v" id="rp-sig"><h2>서명과 발송 한도</h2><div class="field"><label>서명</label><textarea name="signature" rows="8">' + esc(S.signature) + '</textarea></div>' +
              '<div class="field"><label>하루 최대 발송 <span class="muted-s">제안 메일만 셉니다. 오늘 ' + S.sent_today + '통 보냄</span></label><input type="number" name="daily_cap" min="1" max="300" value="' + S.daily_cap + '"></div>' +
              '<p class="muted-s">' + (S.gmail ? '보내는 사람: <b>' + esc(S.sender.name) + ' &lt;' + esc(S.sender.email) + '&gt;</b> — 지메일 보낸편지함에 남고, 회신도 이 주소로 옵니다. 지메일은 하루 약 500통이 한도입니다.' : '지메일 발송이 아직 설정되지 않아 Resend(noreply)로 나가고, 회신 주소는 문의 알림 주소로 잡힙니다. 업체 제안은 지메일 발송을 켜 두는 편이 회신율이 좋습니다. <a href="#/settings">설정 점검</a>') + '</p>' +
              '<p class="muted-s">처음 연락하는 업체에는 광고 문구보다 공간과 조건을 구체적으로 적어 주세요. 서명 끝의 “더 받지 않으시려면 회신” 문장은 지우지 않는 것을 권합니다. 거절 회신이 오면 상태를 <b>연락 거부</b>로 바꾸면 이후 발송이 막힙니다.</p></form>' +
          '</div></div>';
        $('#rp-tpl-add').onclick = function () { collect(); T.push({ id: 't' + Date.now().toString(36), name: '새 문안', track: '', subject: '[공백] {업체명} ', body: '안녕하세요, {업체명} {담당자}.\n\n{제안 공간}\n\n{서명}' }); draw(); };
        $$('.rp-tpl-del').forEach(function (b) { b.onclick = function () { collect(); var i = +b.closest('.rp-tpl').dataset.i; if (T.length < 2) { H.toast('문안은 하나 이상 있어야 합니다.', true); return; } if (confirm('이 문안을 지울까요? 저장을 눌러야 반영됩니다.')) { T.splice(i, 1); draw(); } }; });
        $('#rp-tpl-save').onclick = function () {
          collect(); var sf = $('#rp-sig').elements;
          if (T.some(function (t) { return !t.subject.trim() || !t.body.trim(); })) { H.toast('제목과 본문이 비어 있는 문안이 있습니다.', true); return; }
          H.post('/api/admin/retail', { action: 'settings', templates: T, signature: sf.signature.value, daily_cap: sf.daily_cap.value }).then(function (k) { if (k.ok) H.toast('저장했습니다.'); else H.toast(H.errText(k), true); });
        };
        $('#rp-tpl-reset').onclick = function () {
          if (!confirm('문안과 서명을 처음 기본값으로 되돌릴까요?')) return;
          H.post('/api/admin/retail', { action: 'settings', reset: true, daily_cap: $('#rp-sig').elements.daily_cap.value }).then(function (k) { if (k.ok) { H.toast('기본 문안으로 되돌렸습니다.'); mail(view, H); } else H.toast(H.errText(k), true); });
        };
      }
      function collect() { $$('.rp-tpl').forEach(function (c) { var t = T[+c.dataset.i], E = c.querySelectorAll('input,select,textarea'); Array.prototype.forEach.call(E, function (el) { if (el.name) t[el.name] = el.value; }); }); }
      draw();
    });
  }

  window.GBRetail = { list: list, detail: detail, mail: mail };
})();
