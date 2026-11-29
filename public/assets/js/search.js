/* 사이트 검색 — /search-index.json 을 받아 브라우저에서 찾습니다. (서버로 검색어를 보내지 않습니다) */
(function () {
  var form = document.getElementById('search-form'), input = document.getElementById('q');
  var list = document.getElementById('search-results'), status = document.getElementById('search-status'), suggest = document.getElementById('search-suggest');
  if (!form || !input) return;
  var INDEX = null, loading = null;

  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function load() {
    if (INDEX) return Promise.resolve(INDEX);
    if (!loading) loading = fetch('/search-index.json', { credentials: 'omit' }).then(function (r) { return r.json(); }).then(function (j) {
      INDEX = j.map(function (d) { return { d: d, t: norm(d.t), s: norm(d.s), x: norm(d.x), tc: norm(d.t).replace(/ /g, '') }; });
      return INDEX;
    });
    return loading;
  }
  function mark(text, words) {
    var ws = words.filter(Boolean).map(function (w) { return esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); });
    var out = esc(text);
    if (!ws.length) return out;
    return out.replace(new RegExp('(' + ws.join('|') + ')', 'gi'), '<mark>$1</mark>');
  }
  function search(q) {
    var words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    var joined = words.join('');
    var res = [];
    INDEX.forEach(function (e) {
      var score = 0, hit = 0;
      words.forEach(function (w) {
        var s = 0;
        if (e.t.indexOf(w) > -1) s += 10;
        if (e.s.indexOf(w) > -1) s += 4;
        if (e.x.indexOf(w) > -1) s += 2;
        if (s) hit++;
        score += s;
      });
      if (words.length > 1 && e.tc.indexOf(joined) > -1) score += 12;
      if (hit === words.length) score += 6 * words.length; else if (words.length > 1) score = hit ? score * 0.4 : 0;
      if (e.d.k === '가이드') score *= 1.15;
      if (score > 0) res.push({ e: e, score: score });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    return res.slice(0, 30).map(function (r) { return r.e.d; });
  }
  function render(q) {
    q = (q || '').trim();
    if (!q) { list.innerHTML = ''; status.textContent = ''; suggest.hidden = false; return; }
    status.textContent = '찾는 중입니다…';
    load().then(function () {
      var words = norm(q).split(' ').filter(Boolean), rows = search(q);
      suggest.hidden = rows.length > 0;
      status.textContent = rows.length ? '‘' + q + '’ 검색 결과 ' + rows.length + '건' : '‘' + q + '’에 맞는 내용을 찾지 못했습니다. 다른 낱말로 찾아보시거나 아래 주제를 눌러 보세요.';
      list.innerHTML = rows.map(function (d) {
        return '<li><a href="' + esc(d.u) + '"><span class="kind">' + esc(d.k) + '</span><b>' + mark(d.t, words) + '</b><p>' + mark(d.s, words) + '</p></a></li>';
      }).join('');
    }).catch(function () { status.textContent = '검색 자료를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.'; });
  }
  var timer = null;
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { render(input.value); }, 180); });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var q = input.value.trim();
    try { history.replaceState(null, '', q ? '/search?q=' + encodeURIComponent(q) : '/search'); } catch (e) {}
    render(q);
  });
  var q0 = new URLSearchParams(location.search).get('q') || '';
  if (q0) { input.value = q0; render(q0); }
})();
