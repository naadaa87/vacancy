/* 연락처 하이픈 — 화면 표시용 형식(GBPhone.fmt)과, 연락처 칸에 입력하는 동안 하이픈을 자동으로 넣는 동작
   예: 01012345678 → 010-1234-5678, 0212345678 → 02-1234-5678, 15881234 → 1588-1234 */
(function () {
  function digitsOf(v) {
    var s = String(v == null ? '' : v).trim(), d = s.replace(/\D/g, '');
    // +82 10 1234 5678 같은 국제 표기는 국내 표기로
    if (/^\+?\s*82/.test(s) && d.indexOf('82') === 0) d = d.slice(2).charAt(0) === '0' ? d.slice(2) : '0' + d.slice(2);
    return d;
  }
  // 완성된 번호를 하이픈 형식으로. 알 수 없는 형식(내선·해외 번호 등)은 그대로 둡니다
  function fmt(v) {
    var s = String(v == null ? '' : v).trim(); if (!s) return '';
    var d = digitsOf(s);
    if (/^02/.test(d)) {
      if (d.length === 9) return d.replace(/^(02)(\d{3})(\d{4})$/, '$1-$2-$3');
      if (d.length === 10) return d.replace(/^(02)(\d{4})(\d{4})$/, '$1-$2-$3');
    } else if (/^1[5-9]\d{6}$/.test(d)) return d.replace(/^(\d{4})(\d{4})$/, '$1-$2');
    else if (/^050\d{9}$/.test(d)) return d.replace(/^(\d{4})(\d{4})(\d{4})$/, '$1-$2-$3');
    else if (/^0\d{9,10}$/.test(d)) return d.length === 10 ? d.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3') : d.replace(/^(\d{3})(\d{4})(\d{4})$/, '$1-$2-$3');
    return s;
  }
  // 입력하는 중의 번호(끝까지 안 친 번호)
  function typing(d) {
    if (/^02/.test(d)) return d.length <= 2 ? d : d.length <= 5 ? d.slice(0, 2) + '-' + d.slice(2) : d.length <= 9 ? d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5) : d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6, 10);
    if (/^1[5-9]/.test(d)) return d.length <= 4 ? d : d.slice(0, 4) + '-' + d.slice(4, 8);
    if (/^050/.test(d) && d.length > 11) return d.slice(0, 4) + '-' + d.slice(4, 8) + '-' + d.slice(8, 12);
    if (d.length <= 3) return d;
    if (d.length <= 6) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length <= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7, 11);
  }
  function href(v) { return 'tel:' + String(v || '').replace(/[^0-9+]/g, ''); }
  function isPhoneInput(el) { return el && el.tagName === 'INPUT' && (el.type === 'tel' || el.hasAttribute('data-phone')); }

  // 숫자·하이픈·공백만 입력한 경우에만, 커서가 맨 끝에 있을 때 바로 하이픈을 넣습니다 (중간을 고칠 때는 칸을 벗어날 때 정리)
  document.addEventListener('input', function (e) {
    var el = e.target; if (!isPhoneInput(el) || e.inputType === 'deleteContentBackward') return;
    var v = el.value; if (!/^[\d\s-]*$/.test(v) || el.selectionStart !== v.length) return;
    var n = typing(v.replace(/\D/g, '')); if (n !== v) el.value = n;
  });
  document.addEventListener('blur', function (e) {
    var el = e.target; if (!isPhoneInput(el) || !el.value) return;
    var n = fmt(el.value); if (n !== el.value) el.value = n;
  }, true);

  window.GBPhone = { fmt: fmt, href: href };
})();
