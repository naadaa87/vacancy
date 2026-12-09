/* 프로젝트 진행 — 다섯 단계와 지금 단계 카드·핵심 할 일(기본 화면), 단계 세부 관리·문서 양식·진단 기록·후보 매칭(세부·심화)
 * project.js 가 화면 문맥(X)을 넘겨주고, 서버는 보는 사람 권한에 맞춰 거른 데이터(D.flow)를 내려줍니다. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var S = {}; // 프로젝트별 화면 상태 {gateSel, docId, rqs}
  function st(X) { var k = X.id; return S[k] || (S[k] = { gateSel: null, docId: null, rqs: null, newDoc: null }); }
  function F(X) { return X.D().flow || { defs: { gates: [], cust: [], forms: {}, form_status: {} }, forms: [], gate_progress: {}, ball: { landlord: {}, flags: [] } }; }
  function gates(X) { return F(X).defs.gates || []; }
  function gateById(X, id) { return gates(X).filter(function (g) { return g.id === id; })[0] || null; }
  function curGate(X) { var P = X.D().project; return gateById(X, P.gate) || gates(X)[0] || { id: 'G0', name: '', cust: '', sub: '', items: [] }; }
  function gi(id) { return parseInt(String(id || 'G0').slice(1), 10) || 0; }
  function off(P) { return P.stage === 'hold' || P.stage === 'dropped'; }
  function md(d) { return d ? (+d.slice(5, 7)) + '월 ' + (+d.slice(8, 10)) + '일' : ''; }
  function daysSince(iso, today) { if (!iso) return null; return Math.max(0, Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z')) / 864e5)); }
  function owners(X, withNone) {
    var D = X.D(), o = withNone ? [['', '정하지 않음']] : [];
    o.push(['gb', '공백']);
    if (D.landlord || (X.isAdmin() && D.project.landlord_id)) o.push(['l', X.isAdmin() && D.landlord ? '임대인 ' + D.landlord.name : '임대인']);
    D.members.filter(function (m) { return m.status === undefined || m.status === 'active'; }).forEach(function (m) { o.push(['m:' + m.id, X.isAdmin() ? m.alias + ' · ' + m.name : m.label]); });
    return o;
  }
  function optList(list, cur) { return list.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === cur ? ' selected' : '') + '>' + X_esc(x[1]) + '</option>'; }).join(''); }
  var X_esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ======================================================================
     다섯 단계 — 임대인·파트너·관리자가 같이 보는 기본 표시
     (G0~G8은 이 아래의 세부 단계. 관리자 '단계 세부 관리'에서만 다룹니다)
     ====================================================================== */
  function steps(X) { return F(X).defs.steps || []; }
  function stepIdx(X, g) { var i = -1; steps(X).forEach(function (s, k) { if (s.gates.indexOf(g.id) > -1) i = k; }); return i; }
  function stepLabel(X, g) { var s = steps(X)[stepIdx(X, g)]; return s ? s.label : (g.cust || ''); }
  function subPos(X, g) { var s = steps(X)[stepIdx(X, g)]; return s && s.gates.length > 1 ? (s.gates.indexOf(g.id) + 1) + '/' + s.gates.length : ''; }
  function gn(X, id) { var g = gateById(X, id); return g ? stepLabel(X, g) : ''; }
  function gateLabel(X, g) { return stepLabel(X, g) + ' · ' + g.name; }

  function rail(X) {
    var D = X.D(), P = D.project, esc = X.esc, o = off(P), g = curGate(X), ss = steps(X), idx = stepIdx(X, g), fin = P.stage === 'done';
    var canMove = X.isAdmin() && !X.ro(), L = X.isLandlord();
    var html = '<div class="pj-steps-wrap"><ol class="pj-steps pj-steps5' + (o ? ' off' : '') + '" aria-label="진행 단계">' + ss.map(function (s, i) {
      var cls = fin || i < idx ? 'done' : i === idx ? 'on' : '';
      return '<li class="' + cls + '">' + (canMove ? '<button type="button" data-step="' + s.id + '" title="' + esc(s.note) + '">' + esc(s.label) + '</button>' : '<span title="' + esc(s.note) + '">' + esc(s.label) + '</span>') + '</li>';
    }).join('') + '</ol>';
    if (o) html += X.chip(P.stage === 'hold' ? (L ? '잠시 멈춤' : '보류') : (L ? '종료' : '중단'), 'warn');
    else if (fin) html += X.chip('종료', 'aud-all');
    html += '</div>';
    if (!L && o) html += '<p class="pj-hold-line">' + esc(P.hold_reason || '') + (P.hold_owner ? ' · 담당 ' + esc(P.hold_owner) : '') + (P.hold_until ? ' · 다음 확인 ' + esc(P.hold_until) : '') + '</p>';
    return html;
  }
  function wireRail(root, X) {
    $$('[data-step]', root).forEach(function (b) { b.onclick = function () {
      var s = steps(X).filter(function (x) { return x.id === b.dataset.step; })[0], g = curGate(X), gs = gates(X);
      // 지금 단계를 누르면 다음 세부 단계, 다른 단계를 누르면 그 단계의 첫 세부 단계를 옮길 곳으로 제안합니다
      st(X).moveGate = s.gates.indexOf(g.id) > -1 ? gs[Math.min(gs.length - 1, gi(g.id) + 1)].id : s.gates[0];
      X.go('overview');
    }; });
  }

  /* ======================================================================
     임대인 화면 — 지금 진행 상황
     ====================================================================== */
  function landlordStatus(X) {
    var D = X.D(), P = D.project, f = F(X), esc = X.esc, g = curGate(X), o = off(P), B = f.ball || { landlord: {}, flags: [] };
    var L = B.landlord || {}, td = X.today(), idx = stepIdx(X, g);
    var turn;
    if (o && P.stage === 'hold') turn = '<div class="pj-turn turn-hold"><b>잠시 멈춘 상태입니다</b><p>' + esc(P.hold_reason || '') + (P.hold_resume ? ' 다시 진행하려면 ' + esc(P.hold_resume) : '') + '</p>' + (P.hold_until ? '<p class="muted-s">담당자가 ' + md(P.hold_until) + '에 다시 안내드립니다.</p>' : '') + '</div>';
    else if (P.stage === 'dropped') turn = '<div class="pj-turn"><b>진행을 마쳤습니다</b><p>추가로 맡기실 일은 새 문의로 남겨 주세요.</p></div>';
    else if (B.turn === 'landlord') {
      var bits = [];
      if (L.docs) bits.push('<a href="#pj-ask" data-scroll="pj-ask">보내주실 자료 ' + L.docs + '건</a>');
      if (L.approvals) bits.push('<a href="#" data-scroll="ws-approvals">확인 요청 ' + L.approvals + '건</a>');
      if (L.forms) bits.push('<a href="#" data-go="files">작성할 문서 ' + L.forms + '건</a>');
      if (L.tasks) bits.push('<a href="#" data-scroll="pj-mytasks">맡아 주실 일 ' + L.tasks + '건</a>');
      turn = '<div class="pj-turn turn-l"><b>임대인님이 확인해 주실 차례입니다</b><p>' + bits.join(' · ') + '</p></div>';
    } else if (B.turn === 'partner') turn = '<div class="pj-turn turn-p"><b>협력 파트너가 맡은 일을 진행하고 있습니다</b><p>따로 준비하실 것은 없습니다. 결과는 공백이 정리해 알려드립니다.</p></div>';
    else turn = '<div class="pj-turn turn-g"><b>지금은 공백이 진행하고 있습니다</b><p>따로 준비하실 것은 없습니다. 궁금한 점은 소통 탭에 남겨 주세요.</p></div>';
    return '<div class="card pj-now"><div class="pj-now-head"><span class="pj-now-k">지금 진행 상황</span>' + (B.flags || []).map(function (x) { return X.chip(x, 'hot'); }).join(' ') + '</div>' +
      '<h2 class="pj-now-t">' + esc(o && P.stage === 'hold' ? '잠시 멈춤' : stepLabel(X, g)) + (g.sub && !o ? ' <small>' + esc(g.sub) + '</small>' : '') + '</h2>' +
      '<p class="pj-now-note">' + esc(P.status_note || g.l_now || '') + '</p>' + turn +
      '<dl class="pj-now-meta"><dt>다음 안내</dt><dd>' + (P.next_due ? '<b' + (P.next_due < td ? ' class="late"' : '') + '>' + md(P.next_due) + '</b>까지 담당자가 안내드립니다' : '정해지면 이곳과 알림으로 알려드립니다') + '</dd>' +
        (g.l_todo && !o ? '<dt>이 단계에서 하실 일</dt><dd>' + esc(g.l_todo) + '</dd>' : '') + '</dl>' +
      '<details class="pj-stage-guide"><summary>전체 진행 순서 보기</summary><ol>' + steps(X).map(function (s, i) {
        return '<li class="' + (i === idx ? 'on' : '') + '"><b>' + esc(s.label) + '</b><span>' + esc(s.note) + '</span></li>';
      }).join('') + '</ol><p class="muted-s" style="margin-top:8px">공백은 공간과 사업 조건을 검토합니다. 임대·매매 중개가 필요하면 임대인님이 고른 등록 중개사가 직접 의뢰를 받습니다.</p></details></div>';
  }

  /* ======================================================================
     관리자·파트너 '진행' 화면 — 지금 단계 카드와 이번 단계 할 일
     ====================================================================== */
  function nowCard(X) {
    var D = X.D(), P = D.project, f = F(X), d = f.defs, esc = X.esc, g = curGate(X), B = f.ball || { landlord: {} }, L = B.landlord || {}, td = X.today(), s = st(X);
    var admin = X.isAdmin() && !X.ro(), o = off(P), gs = gates(X), next = gs[Math.min(gs.length - 1, gi(g.id) + 1)], pos = subPos(X, g);
    var days = daysSince(P.gate_at, td), lN = (L.docs || 0) + (L.tasks || 0) + (L.approvals || 0) + (L.forms || 0);
    var left = D.tasks.filter(function (t) { return t.gate === g.id && t.status !== 'done'; }).length;
    var html = '<div class="card pj-now pj-now-team"><div class="pj-now-head"><span class="pj-now-k">지금 단계</span>' + (o ? X.chip(P.stage === 'hold' ? '보류' : '중단', 'warn') : '') +
      (days != null && !o && P.stage !== 'done' ? '<span class="pj-now-days' + (days >= 21 ? ' late' : '') + '">' + days + '일째' + (days >= 21 ? ' · 오래 머무는 중' : '') + '</span>' : '') + '</div>' +
      '<h2 class="pj-now-t">' + esc(stepLabel(X, g)) + ' <small>' + esc(g.name) + (pos ? ' · ' + pos : '') + '</small></h2>' +
      (g.aim ? '<p class="pj-now-aim">' + esc(g.aim) + '</p>' : '') +
      '<div class="pj-turns"><span class="' + (lN ? 'on' : '') + '">임대인 차례 <b>' + lN + '</b></span><span class="' + (B.partner ? 'on' : '') + '">파트너 <b>' + (B.partner || 0) + '</b></span><span>공백 <b>' + (B.gongbaek || 0) + '</b></span>' + (B.late ? '<span class="late">지연 <b>' + B.late + '</b></span>' : '') + '</div>';
    if (P.stage === 'hold') html += '<div class="fl-hold"><b>보류 중</b> — ' + esc(P.hold_reason || '') + (P.hold_owner ? '<br>풀어야 할 사람: ' + esc(P.hold_owner) : '') + (P.hold_until ? '<br>다음 확인: ' + esc(P.hold_until) : '') + (P.hold_resume ? '<br>재개 조건: ' + esc(P.hold_resume) : '') + '</div>';
    if (!admin) {
      return html + '<dl class="pj-now-meta">' + (P.status_note ? '<dt>임대인 안내</dt><dd>' + esc(P.status_note) + '</dd>' : '') + (P.pm ? '<dt>담당 PM</dt><dd>' + esc(P.pm) + '</dd>' : '') +
        '<dt>다음 안내일</dt><dd>' + (P.next_due ? '<span class="' + (P.next_due < td ? 'late' : '') + '">' + esc(P.next_due) + '</span>' : '<span class="muted-s">없음</span>') + '</dd></dl></div>';
    }
    html += '<form class="an-status" id="an-status"><label for="an-note">임대인에게 보이는 안내 <span class="muted-s">비워 두면 기본 문구가 보입니다</span></label>' +
      '<div class="an-row"><input type="text" id="an-note" name="status_note" maxlength="300" value="' + esc(P.status_note || '') + '" placeholder="' + esc(g.l_now || '') + '">' +
      '<input type="date" name="next_due" title="다음 안내 예정일" aria-label="다음 안내 예정일" value="' + esc(P.next_due || '') + '"><button class="btn btn-outline btn-sm">저장</button></div>' +
      (P.next_due && P.next_due < td ? '<p class="an-late">다음 안내 예정일이 지났습니다. 안내를 보내고 날짜를 새로 정해 주세요.</p>' : '') + '</form>';
    var openMove = !!s.moveGate, target = s.moveGate || (o ? g.id : next.id); s.moveGate = null;
    html += '<div class="fl-acts">' + (o ? '<button type="button" class="btn btn-primary btn-sm" id="fl-resume">다시 진행</button>' : '') +
      (g.id !== 'G8' || o ? '<button type="button" class="btn btn-ink btn-sm" id="fl-move-open">' + (o ? '단계 옮기며 재개' : '다음으로 넘기기 → ' + esc(next.name)) + '</button>' : '') +
      (P.stage !== 'hold' ? '<button type="button" class="btn btn-outline btn-sm" id="fl-hold-open">보류</button>' : '') +
      (P.stage !== 'dropped' ? '<button type="button" class="pj-link danger" id="fl-drop">중단</button>' : '') +
      '<a class="pj-more an-detail" href="#" data-go="flow">단계 세부 관리</a></div>';
    html += '<form class="fl-box" id="fl-move"' + (openMove ? '' : ' hidden') + '><h3>단계 옮기기</h3>' +
      (left ? '<p class="fl-warn">지금 단계에 끝나지 않은 일이 ' + left + '건 있습니다. 넘어가도 남은 일과 기록은 그대로 남습니다.</p>' : '') +
      '<div class="pj-fgrid"><div class="field"><label>옮길 단계</label><select name="gate">' + gs.map(function (x) { return '<option value="' + x.id + '"' + (x.id === target ? ' selected' : '') + '>' + esc(gateLabel(X, x)) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label>다음 안내 예정일</label><input type="date" name="next_due" value="' + esc(P.next_due || '') + '"></div></div>' +
      '<div class="field"><label>임대인 안내 문구 <span class="muted-s">비우면 새 단계의 기본 문구가 보입니다</span></label><input type="text" name="status_note" maxlength="300" placeholder="예: 도면과 전기 용량을 확인하고 있습니다. 결과는 12월 14일에 안내드립니다."></div>' +
      '<label class="pj-mini"><input type="checkbox" name="seed" checked> 새 단계의 핵심 할 일 넣기</label> <label class="pj-mini"><input type="checkbox" name="notify"> 임대인·참여자에게 메일로 알리기</label>' +
      '<div class="fl-foot"><button class="btn btn-ink btn-sm">단계 옮기기</button> <button type="button" class="btn btn-outline btn-sm" data-close="fl-move">취소</button></div></form>';
    html += '<form class="fl-box" id="fl-hold" hidden><h3>보류</h3><p class="muted-s">멈추는 이유와 다시 진행할 조건은 임대인 화면에도 보입니다.</p>' +
      '<div class="field"><label>멈추는 이유 <span class="muted-s">(필수)</span></label><input type="text" name="hold_reason" maxlength="300" required placeholder="예: 피난 동선 확인이 끝나야 운영 방식을 정할 수 있습니다."></div>' +
      '<div class="pj-fgrid"><div class="field"><label>풀어야 할 사람</label><input type="text" name="hold_owner" maxlength="100" placeholder="예: 임대인 · 소방 전문가"></div><div class="field"><label>다음 확인일</label><input type="date" name="hold_until"></div></div>' +
      '<div class="field"><label>다시 진행할 조건</label><input type="text" name="hold_resume" maxlength="300" placeholder="예: 소방 검토 의견서를 받으면 다시 진행합니다."></div>' +
      '<input type="hidden" name="hold_kind" value="' + (d.hold_reasons && d.hold_reasons.reply ? 'reply' : 'etc') + '">' +
      '<label class="pj-mini"><input type="checkbox" name="notify" checked> 임대인·참여자에게 메일로 알리기</label>' +
      '<div class="fl-foot"><button class="btn btn-ink btn-sm">보류로 바꾸기</button> <button type="button" class="btn btn-outline btn-sm" data-close="fl-hold">취소</button></div></form>';
    return html + '</div>';
  }
  function wireNow(el, X) {
    var P = X.D().project;
    $$('[data-close]', el).forEach(function (b) { b.onclick = function () { $('#' + b.dataset.close, el).hidden = true; }; });
    var sf = $('#an-status', el); if (sf) sf.onsubmit = function (e) {
      e.preventDefault();
      X.api('/api/center/project', { id: P.id, action: 'status', status_note: sf.status_note.value, next_due: sf.next_due.value }).then(function (j) { if (j.ok) { X.toast('안내 문구와 다음 안내일을 저장했습니다.'); X.load(true); } });
    };
    var mo = $('#fl-move-open', el); if (mo) mo.onclick = function () { $('#fl-move', el).hidden = false; $('#fl-hold', el).hidden = true; $('#fl-move', el).scrollIntoView({ block: 'nearest' }); };
    var ho = $('#fl-hold-open', el); if (ho) ho.onclick = function () { $('#fl-hold', el).hidden = false; $('#fl-move', el).hidden = true; $('#fl-hold', el).scrollIntoView({ block: 'nearest' }); };
    var mv = $('#fl-move', el); if (mv) mv.onsubmit = function (e) {
      e.preventDefault(); var E = mv.elements;
      X.api('/api/center/project', { id: P.id, action: 'gate', gate: E.gate.value, next_due: E.next_due.value, status_note: E.status_note.value, seed: E.seed.checked, notify: E.notify.checked }).then(function (j) {
        if (j.ok) { X.toast('단계를 옮겼습니다.' + (j.seeded ? ' 핵심 할 일 ' + j.seeded + '건을 넣었습니다.' : '') + (j.mailed ? ' 메일 ' + j.mailed + '통 발송' : '')); st(X).gateSel = E.gate.value; X.load(true); }
      });
    };
    var hf = $('#fl-hold', el); if (hf) hf.onsubmit = function (e) {
      e.preventDefault(); var E = hf.elements;
      X.api('/api/center/project', { id: P.id, action: 'hold', hold_kind: E.hold_kind.value, hold_reason: E.hold_reason.value, hold_owner: E.hold_owner.value, hold_until: E.hold_until.value, hold_resume: E.hold_resume.value, notify: E.notify.checked })
        .then(function (j) { if (j.ok) { X.toast('보류로 바꿨습니다.'); X.load(true); } });
    };
    var rs = $('#fl-resume', el); if (rs) rs.onclick = function () { X.api('/api/center/project', { id: P.id, action: 'resume' }).then(function (j) { if (j.ok) { X.toast('다시 진행합니다.'); X.load(true); } }); };
    var dr = $('#fl-drop', el); if (dr) dr.onclick = function () { if (confirm('프로젝트를 중단할까요? 기록은 그대로 남고, 나중에 다시 진행할 수 있습니다.')) X.api('/api/center/project', { id: P.id, action: 'stage', stage: 'dropped' }).then(function (j) { if (j.ok) X.load(true); }); };
  }

  // 할 일 한 줄 (체크로 완료 처리)
  function taskLi(X, t, td) {
    var esc = X.esc, d = F(X).defs, can = !X.ro() && (X.isAdmin() || t.mine);
    var late = t.status !== 'done' && t.due_date && t.due_date < td;
    return '<li class="' + (t.status === 'done' ? 'is-done' : '') + '"><label class="fl-tick">' + (can ? '<input type="checkbox" data-tdone="' + t.id + '"' + (t.status === 'done' ? ' checked' : '') + ' aria-label="완료">' : '<span class="tk-st st-' + t.status + '">' + X.C.TASK_ST[t.status] + '</span>') + '</label>' +
      '<div class="fl-tb"><b>' + (t.kind === 'doc' ? X.chip('자료 요청', 'doc') : '') + esc(t.title) + '</b>' + (t.detail ? '<p>' + esc(t.detail) + '</p>' : '') +
      (t.form && d.forms[t.form] && X.isAdmin() ? '<button type="button" class="pj-link" data-fopen="' + t.form + '">양식 ' + d.forms[t.form].no + ' 열기</button>' : '') + '</div>' +
      '<span class="tk-o">' + esc(t.owner_label) + '</span><span class="tk-d' + (late ? ' late' : '') + '">' + esc(t.due_date || '') + '</span></li>';
  }
  function addForm(X, gateName) {
    return '<form class="fl-add" id="fl-add"><input type="text" name="title" maxlength="200" placeholder="' + X.esc(gateName) + ' 단계에 할 일 추가" required><select name="owner" title="담당">' + optList(owners(X), 'gb') + '</select><input type="date" name="due_date" title="기한">' +
      '<select name="kind" title="종류"><option value="task">일반</option><option value="doc">자료 요청</option></select><button class="btn btn-ink btn-sm">추가</button></form>';
  }
  function wireTasks(el, X, gateId, after) {
    var pid = X.D().project.id, done = after || function () { X.load(true); };
    $$('[data-tdone]', el).forEach(function (c) { c.onchange = function () { X.api('/api/center/tasks', { project_id: pid, action: 'update', id: +c.dataset.tdone, status: c.checked ? 'done' : 'todo' }).then(function (j) { if (j.ok) done(); }); }; });
    $$('[data-fopen]', el).forEach(function (b) { b.onclick = function () { openFormOfType(X, b.dataset.fopen); }; });
    var ad = $('#fl-add', el); if (ad) {
      ad.owner.onchange = function () { if (ad.owner.value === 'l') ad.kind.value = 'doc'; };
      ad.onsubmit = function (e) {
        e.preventDefault(); var E = ad.elements;
        X.api('/api/center/tasks', { project_id: pid, action: 'create', gate: gateId, title: E.title.value, owner: E.owner.value, due_date: E.due_date.value, kind: E.kind.value, visibility: E.owner.value === 'l' ? 'all' : 'team', notify: true })
          .then(function (j) { if (j.ok) { X.toast('추가했습니다.'); done(); } });
      };
    }
    var sc = $('#fl-seed-core', el); if (sc) sc.onclick = function () { X.api('/api/center/project', { id: pid, action: 'seed', gate: gateId, scope: 'core' }).then(function (j) { if (j.ok) { X.toast(j.added ? '핵심 할 일 ' + j.added + '건을 넣었습니다.' : '넣을 항목이 없습니다.'); done(); } }); };
  }
  function stepTasks(X) {
    var D = X.D(), g = curGate(X), td = X.today(), admin = X.isAdmin() && !X.ro(), mine = !X.isAdmin();
    var list = mine ? D.tasks.filter(function (t) { return t.mine && t.status !== 'done'; }) : D.tasks.filter(function (t) { return t.gate === g.id; });
    var done = list.filter(function (t) { return t.status === 'done'; }).length;
    var rest = D.tasks.filter(function (t) { return t.status !== 'done' && list.indexOf(t) < 0; }).length;
    var html = '<div class="card fl-check fl-step"><h2>' + (mine ? '내가 맡은 일' : '이번 단계 할 일') + ' <small>' + (mine ? list.length + '건' : done + ' / ' + list.length + ' 완료') + '</small></h2>';
    if (list.length) html += '<ul class="fl-tasks">' + list.map(function (t) { return taskLi(X, t, td); }).join('') + '</ul>';
    else html += '<p class="muted-s">' + (mine ? '지금 맡은 일이 없습니다. 새 요청이 생기면 알림으로 알려드립니다.' : '이 단계에 등록된 할 일이 없습니다.') + '</p>' + (admin ? '<p style="margin-top:10px"><button type="button" class="btn btn-outline btn-sm" id="fl-seed-core">핵심 할 일 넣기</button></p>' : '');
    if (admin) html += addForm(X, g.name);
    return html + '<p class="fl-step-foot"><a class="pj-more" href="#" data-go="tasks">할 일 전체 보기' + (rest ? ' · 다른 일 ' + rest + '건 남음' : '') + '</a></p></div>';
  }
  function wireStepTasks(el, X) { wireTasks(el, X, curGate(X).id); }

  /* ======================================================================
     단계 세부 관리 (관리자) — 세부 단계 9개의 기준·체크리스트, 담당·경로
     ====================================================================== */
  function flowTab(el, X) {
    var D = X.D(), P = D.project, f = F(X), d = f.defs, esc = X.esc, s = st(X), g = curGate(X), admin = X.isAdmin() && !X.ro(), td = X.today();
    var sel = gateById(X, s.gateSel) || g; s.gateSel = sel.id;
    var tasks = D.tasks.filter(function (t) { return t.gate === sel.id; });
    var html = '<p class="pj-tabnote">기본 화면에는 다섯 단계와 핵심 할 일만 보입니다. 여기서는 그 아래 세부 단계 9개의 기준을 보고, 필요한 항목만 골라 넣습니다. 단계 옮기기와 보류는 <a href="#" data-go="overview">진행</a> 탭에서 합니다.</p><div class="grid2 fl-grid"><div>';

    // 세부 단계별 기준과 체크리스트
    html += '<div class="card fl-check"><h2>세부 단계</h2><div class="fl-gpills">' + gates(X).map(function (x) {
      var pr = f.gate_progress[x.id] || {};
      return '<button type="button" data-gp="' + x.id + '" aria-pressed="' + (x.id === sel.id) + '" class="' + (x.id === g.id ? 'cur' : '') + '" title="' + esc(gateLabel(X, x)) + '">' + esc(x.name) + (pr.total ? '<span>' + pr.done + '/' + pr.total + '</span>' : '') + '</button>';
    }).join('') + '</div>' +
      '<h3 class="fl-gname">' + esc(gateLabel(X, sel)) + (sel.id === g.id ? ' <em>현재</em>' : '') + '</h3>' +
      '<dl class="fl-def"><dt>목표</dt><dd>' + esc(sel.aim) + '</dd><dt>남길 기록</dt><dd>' + esc(sel.record) + '</dd><dt>결정</dt><dd>' + esc(sel.decide) + '</dd><dt>회신 문서</dt><dd>' + esc(sel.out) + '</dd></dl>';
    if (tasks.length) html += '<ul class="fl-tasks">' + tasks.map(function (t) { return taskLi(X, t, td); }).join('') + '</ul>';
    else html += '<p class="muted-s">이 단계에 등록된 할 일이 없습니다.</p>';
    // 기준 항목 중 아직 넣지 않은 것 — 필요한 것만 골라 넣습니다
    var have = {}; D.tasks.forEach(function (t) { if (t.gate === sel.id) have[String(t.title).replace(/ · (파트너|임대인)$/, '')] = 1; });
    var miss = (sel.items || []).filter(function (i) { return !have[i.t]; });
    if (miss.length && admin) {
      html += '<form class="fl-miss" id="fl-pick"><p><b>세부 체크리스트</b> <span class="muted-s">이 프로젝트에 필요한 것만 골라 넣습니다</span></p><ul>' + miss.map(function (i) {
        return '<li><label><input type="checkbox" name="t" value="' + esc(i.t) + '"' + (i.core ? ' checked' : '') + '> <span>' + esc(i.t) + (i.core ? ' ' + X.chip('핵심', 'kind') : '') + ' <span class="muted-s">' + ({ gb: '공백', l: '임대인', p: '파트너' }[i.who]) + (i.vis === 'internal' ? ' · 내부' : '') + (i.form && d.forms[i.form] ? ' · 양식 ' + d.forms[i.form].no : '') + '</span></span></label></li>';
      }).join('') + '</ul><button class="btn btn-outline btn-sm">고른 항목 넣기</button> <button type="button" class="pj-link" id="fl-pick-all">모두 선택</button></form>';
    }
    if (admin) html += addForm(X, sel.name);
    html += '</div>';

    // 담당·경로·목적
    if (admin) {
      html += '<form class="card fl-status" id="fl-status"><h2>담당과 진행 경로</h2>' +
        '<div class="pj-fgrid"><div class="field"><label>담당 PM</label><input type="text" name="pm" maxlength="60" value="' + esc(P.pm || '') + '"></div>' +
        '<div class="field"><label>의뢰 목적</label><select name="purpose"><option value="">선택</option>' + Object.keys(d.purposes || {}).map(function (k) { return '<option value="' + k + '"' + (P.purpose === k ? ' selected' : '') + '>' + esc(d.purposes[k]) + '</option>'; }).join('') + '</select></div></div>' +
        '<div class="field"><label>다음 조치 <span class="muted-s">관리자만 · 프로젝트 목록과 운영 보드에 보입니다</span></label><input type="text" name="next_action" maxlength="300" value="' + esc(P.next_action || '') + '"></div>' +
        '<div class="field"><label>진행 경로 <span class="muted-s">제안 단계에서 정합니다</span></label><select name="route"><option value="">미정</option>' + Object.keys(d.routes || {}).map(function (k) { return '<option value="' + k + '"' + (P.route === k ? ' selected' : '') + '>' + esc(d.routes[k].label) + '</option>'; }).join('') + '</select></div>' +
        '<p class="muted-s fl-route-note" id="fl-route-note">' + (P.route && d.routes[P.route] ? esc(d.routes[P.route].note) : '') + '</p>' +
        '<div class="field" id="fl-broker"' + (P.route === 'lease' || P.route === 'sell' ? '' : ' hidden') + '><label>중개 인계 기록 <span class="muted-s">임대인이 고른 등록 중개사·인계일·공유 범위</span></label><input type="text" name="broker_note" maxlength="1000" value="' + esc(P.broker_note || '') + '"></div>' +
        '<div class="fl-foot"><button class="btn btn-ink btn-sm">저장</button></div></form>';
    }
    html += '</div><div>';
    // 참고 자료
    if (X.isAdmin()) {
      var kb = f.kb || [];
      html += '<div class="card fl-kb"><h2>' + esc(g.name) + ' 참고 자료 <small><a href="/admin#/kb?gate=' + g.id + '">자료실에서 더 보기</a></small></h2>' +
        (kb.length ? '<ul class="fl-kblist">' + kb.map(function (k) { return '<li><a href="/admin#/kb/' + k.id + '"><span class="kb-src s-' + k.src + '">' + ({ note: '메모', guide: '자료집', handbook: '핸드북', workbook: '워크북' }[k.src] || k.src) + '</span>' + esc(k.title) + '</a>' + (k.summary ? '<p>' + esc(String(k.summary).slice(0, 110)) + (String(k.summary).length > 110 ? '…' : '') + '</p>' : '') + '</li>'; }).join('') + '</ul>'
          : '<p class="muted-s">실무 자료실에 자료를 불러오면 단계에 맞는 사례·기준·체크리스트가 여기에 보입니다. <a href="/admin#/kb">실무 자료실</a></p>') + '</div>';
    }
    // 단계 기준 전체
    html += '<div class="card fl-guide"><h2>다섯 단계와 세부 단계</h2><ol class="fl-glist">' + gates(X).map(function (x) {
      return '<li class="' + (x.id === g.id ? 'on' : gi(x.id) < gi(g.id) ? 'done' : '') + '"><b>' + esc(gateLabel(X, x)) + '</b><span>' + esc(x.aim || '') + '</span></li>';
    }).join('') + '</ol>' + (X.isAdmin() ? '<p style="margin-top:10px"><a class="pj-more" href="/admin#/process">결정 권한·공개 수준·운영 주기까지 보기</a></p>' : '') + '</div>';
    html += '</div></div>';
    el.innerHTML = html;

    // ---- 동작 ----
    var again = function () { X.load(true); };
    $$('[data-gp]', el).forEach(function (b) { b.onclick = function () { s.gateSel = b.dataset.gp; flowTab(el, X); }; });
    $$('[data-go]', el).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); X.go(a.dataset.go); }; });
    wireTasks(el, X, sel.id, again);
    var pk = $('#fl-pick', el); if (pk) {
      $('#fl-pick-all', el).onclick = function () { $$('input[name=t]', pk).forEach(function (c) { c.checked = true; }); };
      pk.onsubmit = function (e) {
        e.preventDefault(); var titles = $$('input[name=t]:checked', pk).map(function (c) { return c.value; });
        if (!titles.length) { X.toast('넣을 항목을 골라 주세요.', true); return; }
        X.api('/api/center/project', { id: P.id, action: 'seed', gate: sel.id, scope: 'all', titles: titles }).then(function (j) { if (j.ok) { X.toast(j.added ? j.added + '건을 넣었습니다.' : '넣을 항목이 없습니다.'); again(); } });
      };
    }
    var sf = $('#fl-status', el); if (sf) {
      sf.route.onchange = function () { var r = (d.routes || {})[sf.route.value]; $('#fl-route-note', el).textContent = r ? r.note : ''; $('#fl-broker', el).hidden = !(sf.route.value === 'lease' || sf.route.value === 'sell'); };
      sf.onsubmit = function (e) {
        e.preventDefault(); var E = sf.elements;
        X.api('/api/center/project', { id: P.id, action: 'status', pm: E.pm.value, next_action: E.next_action.value, route: E.route.value, purpose: E.purpose.value, broker_note: E.broker_note.value })
          .then(function (j) { if (j.ok) { X.toast('저장했습니다.'); again(); } });
      };
    }
  }

  /* ---------- 진단 기록 탭 (관리자) ---------- */
  function diagTab(el, X) {
    el.innerHTML = '<p class="pj-tabnote">공실 원인을 깊이 볼 때 쓰는 기록입니다. 모든 프로젝트에 필요한 것은 아니고, 임대인·파트너 화면에는 보이지 않습니다. 임대인에게는 정리한 결론만 소통이나 제안서로 전합니다.</p>' + diagnosisCard(X, true);
    wireDiagnosis(el, X);
  }

  /* ---------- 진단 기록 (8축·하드게이트·해법·판정·우선순위) ---------- */
  function diagnosisCard(X, open) {
    var P = X.D().project, d = F(X).defs, esc = X.esc, G = P.diagnosis || {}, ro = X.ro();
    var A = G.axes || {}, H = G.hard || {}, PR = G.prio || {}, sol = G.solutions || [];
    var dis = ro ? ' disabled' : '';
    var sum = P.verdict ? '판정 ' + (d.verdicts || {})[P.verdict] + (P.prio ? ' · 우선순위 ' + P.prio : '') : '아직 기록 없음';
    return '<details class="card fl-diag"' + (open || !P.diagnosis ? ' open' : '') + '><summary><h2>진단 기록 <small>' + esc(sum) + (G.updated_at ? ' · ' + X.day(G.updated_at) + ' ' + esc(G.by || '') : '') + '</small></h2></summary>' +
      '<form id="fl-diag"><p class="muted-s">원인부터 봅니다. 확인한 것과 추정한 것을 나눠 적고, 사전검토까지는 금액을 넣지 않습니다.</p>' +
      '<div class="field"><label>퍼널 — 노출·문의·방문·협의·계약 중 끊기는 곳</label><input type="text" name="funnel" maxlength="600" value="' + esc(G.funnel || '') + '"' + dis + '></div>' +
      '<h3 class="fl-h3">8축 원인 진단</h3><div class="fl-axes">' + Object.keys(d.axes || {}).map(function (k) {
        var a = A[k] || {};
        return '<div class="fl-axis"><b title="' + esc(d.axes[k][1]) + '">' + esc(d.axes[k][0]) + '</b><select name="ax_g_' + k + '"' + dis + '>' + X.opts(d.axis_grades, a.g || 'unk') + '</select><select name="ax_e_' + k + '" title="근거"' + dis + '>' + X.opts(d.evidence, a.e || 'unk') + '</select>' +
          '<input type="text" name="ax_n_' + k + '" maxlength="300" value="' + esc(a.n || '') + '" placeholder="' + esc(d.axes[k][1]) + '"' + dis + '></div>';
      }).join('') + '</div>' +
      '<h3 class="fl-h3">하드게이트 10</h3><div class="fl-hard">' + Object.keys(d.hard_gates || {}).map(function (k) {
        var h = H[k] || {};
        return '<div class="fl-hg"><b>' + esc(d.hard_gates[k]) + '</b><select name="hg_s_' + k + '"' + dis + '><option value="">미확인</option>' + X.opts(d.hard_states, h.s || '') + '</select><input type="text" name="hg_n_' + k + '" maxlength="300" value="' + esc(h.n || '') + '"' + dis + '></div>';
      }).join('') + '</div>' +
      '<div class="field"><label>원인 요약 <span class="muted-s">사전검토는 후보 2개까지</span></label><textarea name="causes" rows="2" maxlength="1000"' + dis + '>' + esc(G.causes || '') + '</textarea></div>' +
      '<h3 class="fl-h3">해법 후보</h3><div class="pj-checks">' + Object.keys(d.solutions || {}).map(function (k) { return '<label><input type="checkbox" name="sol" value="' + k + '"' + (sol.indexOf(k) > -1 ? ' checked' : '') + dis + '> ' + esc(d.solutions[k]) + '</label>'; }).join('') + '</div>' +
      '<div class="pj-fgrid"><div class="field"><label>판정</label><select name="verdict"' + dis + '><option value="">미정</option>' + X.opts(d.verdicts, P.verdict || '') + '</select></div>' +
      '<div class="field"><label>의뢰 목적</label><select name="purpose"' + dis + '><option value="">선택</option>' + Object.keys(d.purposes || {}).map(function (k) { return '<option value="' + k + '"' + (P.purpose === k ? ' selected' : '') + '>' + k + ' ' + esc(d.purposes[k]) + '</option>'; }).join('') + '</select></div></div>' +
      '<h3 class="fl-h3">우선순위 <small id="fl-prio-sum"></small></h3><div class="fl-prio">' + Object.keys(d.priority || {}).map(function (k) {
        return '<label>' + esc(d.priority[k]) + '<select name="pr_' + k + '"' + dis + '><option value="0">-</option>' + [1, 2, 3].map(function (n) { return '<option value="' + n + '"' + (PR[k] === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>';
      }).join('') + '</div>' +
      '<div class="field"><label>진단 요약 <span class="muted-s">회신 초안에 옮겨 쓸 문장</span></label><textarea name="summary" rows="3" maxlength="1500"' + dis + '>' + esc(G.summary || '') + '</textarea></div>' +
      (ro ? '' : '<div class="fl-foot"><button class="btn btn-ink btn-sm">진단 기록 저장</button></div>') + '</form></details>';
  }
  function wireDiagnosis(el, X) {
    var f = $('#fl-diag', el); if (!f) return;
    var d = F(X).defs;
    function prio() {
      var t = 0, all = true; Object.keys(d.priority || {}).forEach(function (k) { var v = +f['pr_' + k].value; t += v; if (!v) all = false; });
      var g = t >= 13 ? 'A' : t >= 10 ? 'B' : t >= 7 ? 'C' : 'D';
      $('#fl-prio-sum', el).textContent = all ? t + '점 · ' + g + '등급' : (t ? t + '점 (5개 모두 매기면 등급이 나옵니다)' : '');
    }
    $$('select[name^=pr_]', f).forEach(function (s) { s.onchange = prio; }); prio();
    f.onsubmit = function (e) {
      e.preventDefault();
      var D = { axes: {}, hard: {}, prio: {}, solutions: $$('input[name=sol]:checked', f).map(function (c) { return c.value; }), funnel: f.funnel.value, causes: f.causes.value, summary: f.summary.value, verdict: f.verdict.value, purpose: f.purpose.value };
      Object.keys(d.axes).forEach(function (k) { D.axes[k] = { g: f['ax_g_' + k].value, e: f['ax_e_' + k].value, n: f['ax_n_' + k].value }; });
      Object.keys(d.hard_gates).forEach(function (k) { D.hard[k] = { s: f['hg_s_' + k].value, n: f['hg_n_' + k].value }; });
      Object.keys(d.priority).forEach(function (k) { D.prio[k] = +f['pr_' + k].value; });
      X.api('/api/center/project', { id: X.D().project.id, action: 'diagnosis', diagnosis: D }).then(function (j) { if (j.ok) { X.toast('진단 기록을 저장했습니다.' + (j.prio ? ' 우선순위 ' + j.prio + ' (' + j.total + '점)' : '')); X.load(true); } });
    };
  }

  /* ======================================================================
     문서 탭 — 양식 8종
     ====================================================================== */
  function latestByGroup(forms) {
    var g = {}, order = [];
    forms.forEach(function (f) { var k = f.group_id; if (!g[k]) { g[k] = []; order.push(k); } g[k].push(f); });
    return order.map(function (k) { var list = g[k].sort(function (a, b) { return b.version - a.version; }); return { top: list[0], all: list }; });
  }
  function statusChip(X, f) {
    var L = F(X).defs.form_status || {}, cls = { draft: '', shared: 'aud-team', review: 'hot', agreed: 'aud-all', superseded: '', void: 'warn' }[f.status] || '';
    return X.chip(X.isLandlord() && f.status === 'shared' ? '확인 가능' : L[f.status] || f.status, cls);
  }
  function openFormOfType(X, type) {
    var f = F(X), ex = latestByGroup(f.forms).filter(function (g) { return g.top.form === type && g.top.status !== 'void'; })[0];
    if (ex) { st(X).docId = ex.top.id; X.go('docs'); return; }
    if (!X.isAdmin() || X.ro()) { X.toast('아직 만들어진 문서가 없습니다.'); return; }
    var def = f.defs.forms[type];
    X.api('/api/center/forms', { project_id: X.D().project.id, action: 'create', form: type, title: def.name, gate: X.D().project.gate }).then(function (j) { if (j.ok) { st(X).docId = j.id; X.toast('양식 ' + def.no + ' 문서를 만들었습니다.'); X.load(true).then(function () { X.go('docs'); }); } });
  }
  function docRow(X, g) {
    var esc = X.esc, d = F(X).defs;
    var x = g.top, def = d.forms[x.form] || { no: '', name: '' };
    var pend = (X.D().approvals || []).filter(function (a) { return a.form_id && g.all.some(function (v) { return v.id === a.form_id; }) && a.status === 'pending'; });
    return '<li><button type="button" data-doc="' + x.id + '"><span class="fd-no">' + def.no + '</span><span class="fd-main"><b>' + esc(x.title) + (x.version > 1 ? ' <em>v' + x.version + '</em>' : '') + '</b>' +
      '<span>' + esc(def.name) + ' · ' + esc(gn(X, x.gate)) + (x.assignee_label ? ' · 작성 ' + esc(x.assignee_label) : '') + (pend.length ? ' · 확인 요청 ' + pend.length + '건' : '') + '</span></span>' +
      statusChip(X, x) + (!X.isLandlord() && x.audience ? X.chip({ internal: '공백 내부', team: '참여자', all: '임대인 공개', direct: '1:1' }[x.audience], 'aud-' + x.audience) : '') + '<span class="fd-t">' + X.ago(x.updated_at || x.created_at) + '</span></button></li>';
  }
  // 자료 탭 위쪽에 보이는 '확인·작성 문서' 묶음 — 임대인·파트너는 문서를 따로 찾지 않고 자료에서 함께 봅니다
  function docsBrief(X) {
    var groups = latestByGroup(F(X).forms).filter(function (g) { return g.top.status !== 'void'; });
    if (!groups.length) return '';
    return '<div class="card fd-brief"><h2>확인·작성 문서 <small>' + groups.length + '건</small></h2><ul class="fd-list">' + groups.map(function (g) { return docRow(X, g); }).join('') + '</ul>' +
      (X.isAdmin() ? '' : '<p class="muted-s" style="margin-top:10px">확인 요청이 온 문서는 열어서 승인하거나 수정 의견을 남겨 주세요. 문서의 확인은 진행 의사를 남기는 기록이고, 계약은 각 계약서로 따로 체결합니다.</p>') + '</div>';
  }
  function wireDocsBrief(el, X) { $$('.fd-brief [data-doc]', el).forEach(function (b) { b.onclick = function () { openDoc(X, +b.dataset.doc); }; }); }
  function docsTab(el, X) {
    var s = st(X), f = F(X);
    var doc = s.docId ? f.forms.filter(function (x) { return x.id === s.docId; })[0] : null;
    if (doc) return docDetail(el, X, doc);
    s.docId = null;
    var esc = X.esc, d = f.defs, admin = X.isAdmin() && !X.ro(), groups = latestByGroup(f.forms);
    var html = '';
    if (admin) {
      html += '<form class="card fl-newdoc" id="fd-new"><h2>새 문서 <small>필요한 양식만 골라 씁니다</small></h2><div class="fd-types">' + Object.keys(d.forms).map(function (k) {
        var x = d.forms[k];
        return '<label class="fd-type"><input type="radio" name="form" value="' + k + '"' + (k === 'F1' ? ' checked' : '') + '><span><b>' + x.no + ' ' + esc(x.name) + '</b><em>' + esc(gn(X, x.gate)) + ' 단계 · ' + ({ gb: '공백 작성', l: '임대인 작성', p: '파트너 작성' }[x.who] || '') + '</em></span></label>';
      }).join('') + '</div><div class="pj-fgrid"><div class="field"><label>문서 이름</label><input type="text" name="title" maxlength="120" placeholder="비우면 양식 이름"></div>' +
        '<div class="field"><label>작성 담당 <span class="muted-s">담당 칸을 채울 사람</span></label><select name="assignee">' + optList(owners(X, true).filter(function (o) { return o[0] !== 'gb'; }), '') + '</select></div></div>' +
        '<button class="btn btn-ink btn-sm">만들기</button> <span class="muted-s">만든 뒤 내용을 채우고 공유·확인 요청을 보냅니다.</span></form>';
    } else if (X.isLandlord()) html += '<p class="muted-s" style="margin-bottom:14px">공백이 공유한 문서입니다. 확인 요청이 온 문서는 내용을 보고 승인하거나 수정 의견을 남겨 주세요. 문서의 확인은 진행 의사를 남기는 기록이고, 계약은 각 계약서로 따로 체결합니다.</p>';
    else html += '<p class="muted-s" style="margin-bottom:14px">공유받은 문서와 작성을 맡은 문서입니다. 담당 칸을 채워 저장하면 공백에 알림이 갑니다.</p>';
    if (!groups.length) html += '<div class="pj-empty">' + (admin ? '아직 문서가 없습니다. 위에서 양식을 골라 만들어 보세요.' : '아직 공유된 문서가 없습니다.') + '</div>';
    else {
      html += '<ul class="fd-list">' + groups.map(function (g) { return docRow(X, g); }).join('') + '</ul>';
    }
    el.innerHTML = html;
    $$('[data-doc]', el).forEach(function (b) { b.onclick = function () { s.docId = +b.dataset.doc; docsTab(el, X); window.scrollTo(0, 0); }; });
    var nf = $('#fd-new', el); if (nf) nf.onsubmit = function (e) {
      e.preventDefault(); var E = nf.elements, type = (nf.querySelector('input[name=form]:checked') || {}).value;
      X.api('/api/center/forms', { project_id: X.D().project.id, action: 'create', form: type, title: E.title.value, assignee: E.assignee.value || null }).then(function (j) { if (j.ok) { s.docId = j.id; X.load(true); } });
    };
  }
  function docDetail(el, X, doc) {
    var D = X.D(), f = F(X), d = f.defs, def = d.forms[doc.form], esc = X.esc, admin = X.isAdmin() && !X.ro(), s = st(X);
    var group = f.forms.filter(function (x) { return x.group_id === doc.group_id; }).sort(function (a, b) { return b.version - a.version; });
    var aps = (D.approvals || []).filter(function (a) { return a.form_id && group.some(function (v) { return v.id === a.form_id; }); });
    var mine = aps.filter(function (a) { return a.mine && a.status === 'pending' && a.form_id === doc.id; })[0];
    var scope = doc.edit; // 'all' | 'x' | null
    var html = '<a class="back" href="#" id="fd-back">← ' + (X.isAdmin() ? '문서 목록' : '자료') + '</a><div class="card fd-doc"><div class="fd-head"><div><span class="fd-no big">양식 ' + def.no + '</span><h2>' + esc(doc.title) + (doc.version > 1 ? ' <em>v' + doc.version + '</em>' : '') + '</h2>' +
      '<p class="muted-s">' + esc(def.name) + ' · ' + esc(gn(X, doc.gate)) + (doc.assignee_label ? ' · 작성 담당 ' + esc(doc.assignee_label) : '') + (doc.agreed_at ? ' · 확정 ' + X.day(doc.agreed_at) : '') + '</p></div><div class="fd-head-r">' + statusChip(X, doc) +
      '<button type="button" class="btn btn-outline btn-sm" id="fd-print">인쇄</button></div></div>' +
      '<p class="fd-lead">' + esc(def.lead) + '</p>';
    if (mine) {
      html += '<form class="fd-respond" id="fd-respond"><b>이 문서의 확인을 요청받았습니다' + (mine.due_date ? ' · 기한 ' + esc(mine.due_date) : '') + '</b>' + (mine.detail ? '<p>' + X.nl(mine.detail) + '</p>' : '') +
        '<textarea name="response" rows="2" maxlength="2000" placeholder="수정 요청이나 보류라면 어떤 점을 바꾸면 좋을지 적어 주세요"></textarea>' +
        '<div class="fl-foot"><button type="button" class="btn btn-primary btn-sm" data-resp="approved">승인</button><button type="button" class="btn btn-outline btn-sm" data-resp="changes">수정 요청</button><button type="button" class="btn btn-outline btn-sm" data-resp="declined">보류</button></div></form>';
    }
    if (X.isAdmin() && aps.length) html += '<div class="fd-aps">' + aps.map(function (a) { return '<p>' + X.chip({ pending: '응답 대기', approved: '승인', changes: '수정 요청', declined: '보류', cancel: '취소' }[a.status] || a.status, a.status === 'approved' ? 'aud-all' : a.status === 'pending' ? 'hot' : 'warn') + ' v' + (a.version || 1) + ' → ' + esc(a.target_label || '') + (a.due_date ? ' · 기한 ' + esc(a.due_date) : '') + (a.response ? ' — ' + esc(a.response) : '') + '</p>'; }).join('') + '</div>';
    html += '<form id="fd-form" class="fd-form">' + def.sections.map(function (sec) {
      var can = scope === 'all' || (scope === 'x' && sec.by === 'x');
      return '<fieldset class="fd-sec' + (can ? ' can' : '') + '"><legend>' + esc(sec.h) + (sec.by === 'gb' ? ' <span class="muted-s">공백 작성</span>' : '') + '</legend><div class="fd-fields">' + sec.f.map(function (fl) {
        var k = fl[0], v = doc.data[k] || '', t = fl[2];
        var inp = !can ? '<div class="fd-val">' + (v ? X.nl(v) : '<span class="muted-s">—</span>') + '</div>'
          : t === 't' ? '<textarea name="' + k + '" rows="2" maxlength="2000">' + esc(v) + '</textarea>'
          : '<input type="' + (t === 'd' ? 'date' : 'text') + '" name="' + k + '" value="' + esc(v) + '"' + (t === 'n' ? ' inputmode="numeric"' : '') + ' maxlength="2000">';
        return '<div class="fd-f' + (t === 't' ? ' wide' : '') + '"><label>' + esc(fl[1]) + '</label>' + inp + '</div>';
      }).join('') + '</div></fieldset>';
    }).join('') + (scope ? '<div class="fl-foot"><button class="btn btn-ink btn-sm">저장</button>' + (scope === 'x' ? ' <span class="muted-s">저장하면 공백에 알림이 갑니다.</span>' : '') + '</div>' : '') + '</form>' +
      '<p class="fd-next"><b>다음 절차</b> ' + esc(def.next) + '</p></div>';

    if (admin) {
      var aud = { internal: '공백 내부', team: '참여자 공유', all: '임대인 포함', direct: '1:1' };
      html += '<div class="grid2"><form class="card" id="fd-share"><h2>공유 설정</h2><div class="pj-fgrid"><div class="field"><label>공개 범위</label><select name="audience">' + X.opts(aud, doc.audience || 'team') + '</select></div>' +
        '<div class="field"><label>1:1 상대</label><select name="direct_to">' + optList(owners(X, true).filter(function (o) { return o[0] !== 'gb'; }), doc.direct_to || '') + '</select></div></div>' +
        '<div class="field"><label>작성 담당</label><select name="assignee">' + optList(owners(X, true).filter(function (o) { return o[0] !== 'gb'; }), doc.assignee || '') + '</select></div>' +
        '<label class="pj-mini"><input type="checkbox" name="notify" checked> 받는 사람에게 메일로 알리기</label><div class="fl-foot"><button class="btn btn-ink btn-sm">' + (doc.status === 'draft' ? '공유하기' : '공유 설정 바꾸기') + '</button></div>' +
        '<p class="muted-s">임대인에게 보이는 문서에는 파트너 이름·회사·연락처가 자동으로 가려집니다. 다른 후보의 조건이나 공백 마진은 넣지 마세요.</p></form>' +
        '<form class="card" id="fd-req"><h2>확인 요청</h2><div class="pj-fgrid"><div class="field"><label>확인받을 사람</label><select name="target">' + optList(owners(X).filter(function (o) { return o[0] !== 'gb'; }), 'l') + '</select></div>' +
        '<div class="field"><label>기한</label><input type="date" name="due_date"></div></div><div class="field"><label>요청 내용</label><textarea name="detail" rows="2" maxlength="2000" placeholder="' + esc(def.next) + '"></textarea></div>' +
        '<div class="field"><label>승인 범위 <span class="muted-s">금액·범위·기한 등 이번 승인이 묶는 것</span></label><input type="text" name="scope" maxlength="1000"></div>' +
        '<div class="fl-foot"><button class="btn btn-ink btn-sm">확인 요청 보내기</button></div><p class="muted-s">승인되면 이 버전이 확정됩니다. 확정 후 바꾸려면 새 버전을 만듭니다.</p></form></div>' +
        '<div class="fd-admin-acts"><button type="button" class="btn btn-outline btn-sm" id="fd-rev">새 버전 만들기</button>' + (doc.status === 'draft' ? '<button type="button" class="pj-link danger" id="fd-del">삭제</button>' : '<button type="button" class="pj-link danger" id="fd-void">폐기</button>') + '</div>';
    }
    if (group.length > 1) html += '<div class="card"><h2>버전 기록</h2><ul class="fd-vers">' + group.map(function (v) { return '<li><button type="button" class="pj-link" data-ver="' + v.id + '">v' + v.version + '</button> ' + statusChip(X, v) + ' <span class="muted-s">' + X.day(v.updated_at || v.created_at) + '</span>' + (v.id === doc.id ? ' <b>보는 중</b>' : '') + '</li>'; }).join('') + '</ul></div>';
    // 의견
    var posts = D.posts.filter(function (p) { return p.form_id && group.some(function (v) { return v.id === p.form_id; }); });
    html += '<div class="card"><h2>의견 <small>소통 탭에도 함께 보입니다</small></h2>' + (posts.length ? '<ul class="fd-cmts">' + posts.map(function (p) { return '<li><b>' + esc(p.author) + '</b><span class="muted-s"> · ' + X.ago(p.created_at) + '</span><p>' + X.nl(String(p.body).replace(/^\[[^\]]*\]\s*/, '')) + '</p></li>'; }).join('') + '</ul>' : '<p class="muted-s">아직 의견이 없습니다.</p>') +
      (X.ro() ? '' : '<form class="fd-cmt" id="fd-cmt"><textarea name="body" rows="2" maxlength="3000" placeholder="' + (X.isAdmin() ? '이 문서에 대한 안내나 의견' : '궁금한 점이나 바꾸면 좋을 점을 남겨 주세요. 공백 담당자가 확인합니다.') + '" required></textarea><button class="btn btn-ink btn-sm">의견 남기기</button></form>') + '</div>';
    el.innerHTML = html;

    var pid = D.project.id;
    $('#fd-back', el).onclick = function (e) { e.preventDefault(); s.docId = null; if (X.isAdmin()) docsTab(el, X); else X.go('files'); };
    $('#fd-print', el).onclick = function () { printDoc(X, doc, def); };
    $$('[data-ver]', el).forEach(function (b) { b.onclick = function () { s.docId = +b.dataset.ver; docsTab(el, X); }; });
    var ff = $('#fd-form', el); if (ff && scope) ff.onsubmit = function (e) {
      e.preventDefault(); var data = {};
      $$('input,textarea', ff).forEach(function (i) { if (i.name) data[i.name] = i.value; });
      X.api('/api/center/forms', { project_id: pid, action: 'save', id: doc.id, data: data }).then(function (j) { if (j.ok) { X.toast('저장했습니다.'); X.load(true); } });
    };
    var rf = $('#fd-respond', el); if (rf) $$('[data-resp]', rf).forEach(function (b) { b.onclick = function () {
      X.api('/api/center/approvals', { project_id: pid, action: 'respond', id: mine.id, status: b.dataset.resp, response: rf.response.value }).then(function (j) { if (j.ok) { X.toast('응답을 보냈습니다.'); X.load(true); } });
    }; });
    var sh = $('#fd-share', el); if (sh) sh.onsubmit = function (e) {
      e.preventDefault(); var E = sh.elements;
      if (E.audience.value === 'direct' && !E.direct_to.value) { X.toast('1:1로 공유할 상대를 골라 주세요.', true); return; }
      X.api('/api/center/forms', { project_id: pid, action: 'share', id: doc.id, audience: E.audience.value, direct_to: E.direct_to.value, assignee: E.assignee.value || null, notify: E.notify.checked }).then(function (j) { if (j.ok) { X.toast('공유했습니다.' + (j.mailed ? ' 메일 ' + j.mailed + '통' : '')); X.load(true); } });
    };
    var rq = $('#fd-req', el); if (rq) rq.onsubmit = function (e) {
      e.preventDefault(); var E = rq.elements;
      X.api('/api/center/forms', { project_id: pid, action: 'request', id: doc.id, target: E.target.value, due_date: E.due_date.value, detail: E.detail.value, scope: E.scope.value }).then(function (j) { if (j.ok) { X.toast('확인 요청을 보냈습니다.'); X.load(true); } });
    };
    var rv = $('#fd-rev', el); if (rv) rv.onclick = function () { if (confirm('지금 내용을 복사해 새 버전을 만들까요? 이전 버전은 기록으로 남고, 응답 대기 중인 확인 요청은 취소됩니다.')) X.api('/api/center/forms', { project_id: pid, action: 'revise', id: doc.id }).then(function (j) { if (j.ok) { s.docId = j.id; X.toast('v' + j.version + '을 만들었습니다.'); X.load(true); } }); };
    var dl = $('#fd-del', el); if (dl) dl.onclick = function () { if (confirm('작성 중인 문서를 삭제할까요?')) X.api('/api/center/forms', { project_id: pid, action: 'delete', id: doc.id }).then(function (j) { if (j.ok) { s.docId = null; X.load(true); } }); };
    var vd = $('#fd-void', el); if (vd) vd.onclick = function () { if (confirm('이 문서를 폐기할까요? 기록은 남고 더 이상 고치거나 공유할 수 없습니다.')) X.api('/api/center/forms', { project_id: pid, action: 'void', id: doc.id }).then(function (j) { if (j.ok) X.load(true); }); };
    var cm = $('#fd-cmt', el); if (cm) cm.onsubmit = function (e) { e.preventDefault(); X.api('/api/center/forms', { project_id: pid, action: 'comment', id: doc.id, body: cm.body.value }).then(function (j) { if (j.ok) { X.toast('의견을 남겼습니다.'); X.load(true); } }); };
  }
  function printDoc(X, doc, def) {
    var esc = X.esc, P = X.D().project;
    var w = window.open('', '_blank'); if (!w) { X.toast('팝업이 막혀 인쇄 창을 열지 못했습니다.', true); return; }
    w.document.write('<!doctype html><html lang="ko"><meta charset="utf-8"><title>' + esc(doc.title) + '</title><style>body{font-family:Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#141619;margin:32px;font-size:13px;line-height:1.6}h1{font-size:20px;margin:4px 0}' +
      '.k{color:#c33f11;font-weight:700;font-size:12px;letter-spacing:.04em}.m{color:#7a8087;font-size:12px}table{width:100%;border-collapse:collapse;margin:10px 0 16px}th,td{border:1px solid #cfd3d0;padding:7px 9px;text-align:left;vertical-align:top}th{background:#f4f5f3;width:30%;font-weight:600}h2{font-size:14px;margin:18px 0 4px;border-left:3px solid #e5501c;padding-left:8px}.n{background:#f4f5f3;padding:10px;border-radius:6px}</style>' +
      '<p class="k">공백 · 양식 ' + def.no + '</p><h1>' + esc(doc.title) + (doc.version > 1 ? ' v' + doc.version : '') + '</h1><p class="m">' + esc(P.code || '') + ' ' + esc(P.title) + ' · ' + esc(gn(X, doc.gate)) + ' · 출력 ' + X.today() + '</p><p>' + esc(def.lead) + '</p>' +
      def.sections.map(function (s) { return '<h2>' + esc(s.h) + '</h2><table>' + s.f.map(function (f) { return '<tr><th>' + esc(f[1]) + '</th><td>' + X.nl(doc.data[f[0]] || '') + '</td></tr>'; }).join('') + '</table>'; }).join('') +
      '<p class="n"><b>다음 절차</b> ' + esc(def.next) + '</p><p class="m">문서의 확인은 진행 의사를 남기는 기록입니다. 계약의 체결과 효력은 각 계약서에 따릅니다.</p></html>');
    w.document.close(); setTimeout(function () { w.focus(); w.print(); }, 300);
  }

  /* ======================================================================
     후보 매칭 탭 (관리자)
     ====================================================================== */
  function score(d, checks, grades) {
    var ks = Object.keys(d.match_checks), c = checks || {};
    if (ks.some(function (k) { return c[k] === 'conf'; })) return { state: 'excluded', score: null };
    if (ks.some(function (k) { return c[k] !== 'pass'; })) return { state: 'hold', score: null };
    var sum = 0, miss = false;
    Object.keys(d.match_scores).forEach(function (k) { var v = +((grades || {})[k] || 0); if (!v) miss = true; sum += d.match_scores[k][1] * v / 5; });
    if (miss) return { state: 'review', score: null };
    var sc = Math.round(sum); return { state: 'review', score: sc, band: sc >= 80 ? 'priority' : sc >= 65 ? 'improve' : 'reconsider' };
  }
  function matchTab(el, X) {
    var s = st(X), f = F(X), d = f.defs, esc = X.esc, P = X.D().project, ro = X.ro();
    if (!s.rqs) { el.innerHTML = '<p class="muted-s">불러오는 중…</p>'; X.req('GET', '/api/center/matches?project_id=' + P.id).then(function (j) { s.rqs = j.ok ? j.requests : []; matchTab(el, X); }); return; }
    var all = f.matches || [], latest = {}, older = {};
    all.forEach(function (m) { if (!latest[m.request_id] || latest[m.request_id].version < m.version) latest[m.request_id] = m; });
    all.forEach(function (m) { if (latest[m.request_id] !== m) older[m.request_id] = (older[m.request_id] || 0) + 1; });
    var list = Object.keys(latest).map(function (k) { return latest[k]; }).sort(function (a, b) { return (b.score || -1) - (a.score || -1); });
    var avail = s.rqs.filter(function (r) { return !latest[r.id]; });
    var html = '<div class="card fm-intro"><h2>후보 매칭 <small>' + list.length + '건</small></h2><p class="muted-s">이 공간과 파트너 수요 하나를 짝지어 필수조건 5가지부터 봅니다. 미확인이 하나라도 있으면 점수를 비워 두고 보류, 확인된 충돌이 있으면 그 조건으로는 제외합니다. 점수는 검토 순서를 정할 뿐, 자료 공개·지출·서명은 각각 따로 승인합니다.</p>' +
      (ro ? '' : (avail.length ? '<form class="fm-add" id="fm-add"><select name="request_id" required><option value="">파트너 수요 선택</option>' + avail.map(function (r) { return '<option value="' + r.id + '">' + esc(r.code + ' ' + r.org + (r.concept ? ' · ' + r.concept : '') + (r.regions ? ' · ' + r.regions : '')) + '</option>'; }).join('') + '</select>' +
        '<input type="text" name="space" maxlength="200" placeholder="대상 호실·구역 (예: 1층 101호 42㎡)"><button class="btn btn-ink btn-sm">매칭 추가</button></form>'
        : '<p class="muted-s">추가할 수 있는 활성 수요가 없습니다. <a href="/admin#/requests">파트너 수요</a>에서 등록하세요.</p>')) + '</div>';
    html += list.map(function (m) {
      var sc = score(d, m.checks, m.grades), r = m.rq;
      return '<form class="card fm-card" data-mid="' + m.id + '"><div class="fm-head"><div><span class="pj-code">' + esc(r.code || '') + '</span><b>' + esc(r.org) + '</b> ' + X.chip((d.rq_modes || {})[r.mode] || r.mode || '', 'kind') + (m.version > 1 ? ' <em class="muted-s">v' + m.version + '</em>' : '') +
        '<p class="muted-s">' + [r.concept, r.regions, (r.area_min || r.area_max) ? (r.area_min || '?') + '~' + (r.area_max || '?') + '㎡' : '', r.budget ? '점유비 ' + r.budget : '', r.start_from ? '개시 ' + r.start_from : ''].filter(Boolean).map(esc).join(' · ') + '</p></div>' +
        '<div class="fm-score s-' + (sc.band || sc.state) + '"><b>' + (sc.score != null ? sc.score : '—') + '</b><span>' + (sc.score != null ? esc((d.score_bands || {})[sc.band] || '') : sc.state === 'excluded' ? '제외(충돌)' : sc.state === 'hold' ? '보류(미확인)' : '등급 입력 전') + '</span></div></div>' +
        '<div class="fm-checks">' + Object.keys(d.match_checks).map(function (k) {
          var v = m.checks[k] || 'unk';
          return '<div class="fm-ck"><b title="' + esc(d.match_checks[k][1]) + '">' + esc(d.match_checks[k][0]) + '</b><div class="seg">' + Object.keys(d.check_states).map(function (cs) { return '<label class="c-' + cs + '"><input type="radio" name="ck_' + k + '" value="' + cs + '"' + (v === cs ? ' checked' : '') + (ro ? ' disabled' : '') + '><span>' + esc(d.check_states[cs]) + '</span></label>'; }).join('') + '</div>' +
            '<input type="text" name="cn_' + k + '" maxlength="300" value="' + esc((m.check_notes || {})[k] || '') + '" placeholder="근거 · 날짜"' + (ro ? ' disabled' : '') + '></div>';
        }).join('') + '</div>' +
        '<div class="fm-grades">' + Object.keys(d.match_scores).map(function (k) { return '<label>' + esc(d.match_scores[k][0]) + ' <span class="muted-s">' + d.match_scores[k][1] + '</span><select name="gr_' + k + '"' + (ro ? ' disabled' : '') + '><option value="0">-</option>' + [1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '"' + (+m.grades[k] === n ? ' selected' : '') + '>' + n + '</option>'; }).join('') + '</select></label>'; }).join('') + '</div>' +
        '<div class="pj-fgrid"><div class="field"><label>상태</label><select name="status"' + (ro ? ' disabled' : '') + '>' + X.opts(d.match_status, m.status) + '</select></div><div class="field"><label>대상 호실·구역</label><input type="text" name="space" maxlength="200" value="' + esc(m.space || '') + '"' + (ro ? ' disabled' : '') + '></div>' +
        '<div class="field"><label>다음 조치</label><input type="text" name="next_action" maxlength="300" value="' + esc(m.next_action || '') + '"' + (ro ? ' disabled' : '') + '></div><div class="field"><label>기한</label><input type="date" name="next_due" value="' + esc(m.next_due || '') + '"' + (ro ? ' disabled' : '') + '></div></div>' +
        '<div class="field"><label>메모</label><textarea name="note" rows="2" maxlength="2000"' + (ro ? ' disabled' : '') + '>' + esc(m.note || '') + '</textarea></div>' +
        (ro ? '' : '<div class="fl-foot"><button class="btn btn-ink btn-sm">저장</button><button type="button" class="btn btn-outline btn-sm" data-newver>조건이 바뀌어 새 버전으로 저장</button><button type="button" class="btn btn-outline btn-sm" data-hot>삼자 조건 정리표 만들기</button>' +
          '<button type="button" class="pj-link danger" data-mdel>삭제</button>' + (older[m.request_id] ? '<span class="muted-s">이전 버전 ' + older[m.request_id] + '개 보관</span>' : '') + '</div>') + '</form>';
    }).join('');
    if (!list.length) html += '<div class="pj-empty">아직 매칭한 후보가 없습니다.</div>';
    el.innerHTML = html;
    var pid = P.id;
    var add = $('#fm-add', el); if (add) add.onsubmit = function (e) { e.preventDefault(); X.api('/api/center/matches', { project_id: pid, action: 'save', request_id: +add.request_id.value, space: add.space.value, checks: {}, grades: {} }).then(function (j) { if (j.ok) { X.toast('매칭을 추가했습니다. 필수조건부터 확인해 주세요.'); X.load(true); } }); };
    $$('.fm-card', el).forEach(function (fm) {
      var id = +fm.dataset.mid;
      function body(newVer) {
        var b = { project_id: pid, action: 'save', id: id, checks: {}, check_notes: {}, grades: {}, status: fm.status.value, space: fm.space.value, next_action: fm.next_action.value, next_due: fm.next_due.value, note: fm.note.value, new_version: !!newVer };
        Object.keys(d.match_checks).forEach(function (k) { var c = fm.querySelector('input[name=ck_' + k + ']:checked'); b.checks[k] = c ? c.value : 'unk'; b.check_notes[k] = fm['cn_' + k].value; });
        Object.keys(d.match_scores).forEach(function (k) { b.grades[k] = +fm['gr_' + k].value; });
        return b;
      }
      function live() { var b = body(); var sc = score(d, b.checks, b.grades); var box = $('.fm-score', fm); box.className = 'fm-score s-' + (sc.band || sc.state); box.innerHTML = '<b>' + (sc.score != null ? sc.score : '—') + '</b><span>' + (sc.score != null ? esc((d.score_bands || {})[sc.band] || '') : sc.state === 'excluded' ? '제외(충돌)' : sc.state === 'hold' ? '보류(미확인)' : '등급 입력 전') + '</span>'; }
      $$('input[type=radio], select[name^=gr_]', fm).forEach(function (i) { i.onchange = live; });
      fm.onsubmit = function (e) { e.preventDefault(); X.api('/api/center/matches', body(false)).then(function (j) { if (j.ok) { X.toast('저장했습니다. ' + (d.match_status[j.status] || '') + (j.score != null ? ' · ' + j.score + '점' : '')); X.load(true); } }); };
      var nv = $('[data-newver]', fm); if (nv) nv.onclick = function () { X.api('/api/center/matches', body(true)).then(function (j) { if (j.ok) { X.toast('새 버전으로 저장했습니다.'); X.load(true); } }); };
      var dl = $('[data-mdel]', fm); if (dl) dl.onclick = function () { if (confirm('이 매칭 기록을 삭제할까요?')) X.api('/api/center/matches', { project_id: pid, action: 'delete', id: id }).then(function (j) { if (j.ok) X.load(true); }); };
      var ht = $('[data-hot]', fm); if (ht) ht.onclick = function () {
        var m = list.filter(function (x) { return x.id === id; })[0];
        X.api('/api/center/forms', { project_id: pid, action: 'create', form: 'F4', title: '삼자 조건 정리표 — ' + m.rq.org, match_id: id, data: { unit: m.space || '', operator_entity: m.rq.org } }).then(function (j) { if (j.ok) { s.docId = j.id; X.load(true).then(function () { X.go('docs'); }); } });
      };
    });
  }

  function openDoc(X, id) { st(X).docId = id; X.go('docs'); }
  window.GBFlow = { openDoc: openDoc, rail: rail, wireRail: wireRail, landlordStatus: landlordStatus, nowCard: nowCard, wireNow: wireNow, stepTasks: stepTasks, wireStepTasks: wireStepTasks,
    docsBrief: docsBrief, wireDocsBrief: wireDocsBrief, tabs: { flow: flowTab, docs: docsTab, match: matchTab, diag: diagTab }, openFormOfType: openFormOfType };
})();
