/* Standalone vacancy arithmetic for the property owner. No requests or persistent state. */
(() => {
  'use strict';

  const sample = {period:12, empty:3, rent:300, offer:270, fixed:50, extra:20};
  const fresh = {period:12, empty:0, rent:'', offer:'', fixed:0, extra:0};
  const fmt = new Intl.NumberFormat('ko-KR',{maximumFractionDigits:2});
  // Use integer hundreds of won. 0.01만원 = 100원.
  const num = x => (x<0?'−':'')+fmt.format(Math.abs(x)/100);
  const money = x => x===0?'0원':num(x)+'만 원';

  function validate(raw) {
    const v={}, errors={};
    for (const key of Object.keys(sample)) {
      const s=String(raw[key] ?? '').trim();
      const period=key==='period';
      if (period || key==='empty') {
        const min=period?1:0, max=period?120:v.period ?? 120;
        if (!/^[0-9]+$/.test(s) || +s<min || +s>max) errors[key]=min+'~'+max+'개월로 입력해 주세요.';
        else v[key]=+s;
      } else {
        if (!s) {errors[key]='금액을 입력해 주세요.';continue}
        if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{0,2})?$/.test(s)) {
          errors[key]='0 이상의 숫자로 소수 둘째 자리까지만 입력하세요.';
          continue;
        }
        const [whole,decimal='']=s.replace(/,/g,'').split('.');
        const n=(+whole)*100+Number(decimal.padEnd(2,'0'));
        if (n>99999999) errors[key]='월 금액은 100억 원 미만으로 입력하세요.';
        else v[key]=n;
      }
    }
    if (v.offer>v.rent) errors.offer='희망 월세 이하로 입력해 주세요.';
    return {v,errors};
  }

  function compare({period,empty,rent,offer,fixed,extra}) {
    const occupied=period-empty;
    const base=period*fixed;
    const onlyEmpty=empty*extra;
    const cash=empty*fixed+onlyEmpty;
    const missed=empty*rent;
    const nowIncome=period*offer, laterIncome=occupied*rent;
    const now=nowIncome-base, later=laterIncome-base-onlyEmpty;
    return {occupied,base,onlyEmpty,cash,missed,nowIncome,laterIncome,now,later,
      gap:now-later,discount:period*(rent-offer)};
  }

  const printIcon='<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65"><path d="M6 8V3h12v5M6 18H3V8h18v10h-3M6 14h12v7H6zM17 11h1"/></svg>';
  const lockIcon='<svg width="15" height="15" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/></svg>';

  function input(key,title,desc=''){
    const months=key==='period'||key==='empty',unit=months?'개월':'만 원';
    return `<div class="gbc-field">
      <label for="gbc-${key}">${title}<span class="gbc-sr"> (${unit})</span></label>
      <div class="gbc-control"><input type="text" id="gbc-${key}" data-field="${key}" value="${sample[key]}" inputmode="${months?'numeric':'decimal'}" autocomplete="off" spellcheck="false" aria-describedby="gbc-error-${key}${desc?' gbc-tip-'+key:''}" required><span aria-hidden="true">${unit}</span></div>
      <small id="gbc-error-${key}" class="gbc-err" hidden></small>
      ${desc?`<small class="gbc-tip" id="gbc-tip-${key}">${desc}</small>`:''}
    </div>`;
  }
  function bars(x){
    // Both rows share a signed scale. A deficit extends to the left of zero.
    const min=Math.min(x.now,x.later,0),max=Math.max(x.now,x.later,0);
    const extent=max-min||1,zero=100*(-min)/extent;
    const row=(label,n)=>`<div class="gbc-bar">
      <div><span>${label}</span><b>${money(n)}</b></div>
      <div class="gbc-track" aria-hidden="true"><i style="left:${Math.min(zero,100*(n-min)/extent)}%;width:${100*Math.abs(n)/extent}%"></i><em style="left:${zero}%"></em></div>
    </div>`;
    return '<div class="gbc-bars">'+row('지금 임대',x.now)+row('기다린 뒤 임대',x.later)+(min<0?'<small>세로선은 0원입니다. 왼쪽으로 뻗은 막대는 지출이 월세 수입보다 큰 경우입니다.</small>':'')+'</div>';
  }

  function headline(x) {
    if (x.gap===0) return '두 조건의 금액이 같습니다.';
    const better=x.gap>0?'지금 임대하면':'기다린 뒤 임대하면';
    const diff=money(Math.abs(x.gap));
    return better+(Math.max(x.now,x.later)<=0?' 적자가 '+diff+' 적습니다.':' '+diff+' 더 남습니다.');
  }

  function details(v,x,example){
    const row=(caption,left,right)=>`<tr><th scope="row">${caption}</th><td>${left}</td><td>${right}</td></tr>`;
    return `<p class="gbc-paper">공백 · ${example?'예시 계산':'입력 조건'} · 비교 기간 ${v.period}개월 · 공실 ${v.empty}개월<br>희망 월세 ${money(v.rent)} · 바로 임대할 월세 ${money(v.offer)} · 월 고정비 ${money(v.fixed)} · 공실 때만 내는 월 비용 ${money(v.extra)}</p>
    <div class="gbc-hero">
      <div class="gbc-stamp">${v.period}개월간 월세 수입에서 지출을 뺀 금액</div>
      <h3>${headline(x)}</h3>
      ${bars(x)}
    </div>
    <div class="gbc-breakdown">
      <div class="gbc-horizontal"><h3>같은 기간으로 비교하기</h3><span>단위 · 만 원</span></div>
      <table><caption class="gbc-sr">앞으로 ${v.period}개월간 두 임대 조건에 따른 수입과 지출, 단위 만 원</caption>
        <thead><tr><th scope="col">항목</th><th scope="col">지금 임대</th><th scope="col">기다린 뒤 임대</th></tr></thead>
        <tbody>
        ${row('월세 받는 기간',v.period+'개월',x.occupied+'개월')}
        ${row('월세 수입',num(x.nowIncome),num(x.laterIncome))}
        ${row('고정비',num(x.base),num(x.base))}
        ${row('공실 때만 드는 비용','0',num(x.onlyEmpty))}
        </tbody><tfoot>${row('지출을 뺀 금액',num(x.now),num(x.later))}</tfoot>
      </table>
      <p>매달 내는 고정비는 두 조건에 똑같이 반영했습니다. ${x.discount===0?'두 조건의 월세가 같습니다.':'지금 임대하면 희망 월세보다 매달 '+money(v.rent-v.offer)+', '+v.period+'개월간 총 '+money(x.discount)+'을 덜 받습니다.'}</p>
    </div>
    <div class="gbc-vacancy">
      <h3>공실 ${v.empty}개월 동안의 부담</h3>
      <dl>
        <div><dt>실제로 나가는 돈</dt><dd>${money(x.cash)}</dd><dd>고정비 ${money(v.fixed*v.empty)}과 공실 때만 드는 비용 ${money(x.onlyEmpty)}의 합계입니다.</dd></div>
        <div><dt>받지 못한 월세 추정액</dt><dd>${money(x.missed)}</dd><dd>희망 월세 ${money(v.rent)}을 ${v.empty}개월간 받았다고 가정한 금액입니다. 실제 지출에 더하지 않았습니다.</dd></div>
      </dl>
    </div>`;
  }

  function mountCost(container) {
    container.innerHTML=`<div class="gbc wrap bottom">
      <div class="gbc-lead"><div class="kicker">Vacancy Cost</div><h1>공실 비용 비교</h1>
        <p>월세를 낮춰 지금 임대할까요, 희망 월세를 받을 때까지 기다릴까요?<br>같은 기간에 들어올 월세와 내야 할 비용을 비교해 보세요.</p></div>
      <div class="gbc-grid">
        <section class="gbc-conditions" aria-labelledby="gbc-entry">
          <div class="gbc-horizontal"><h2 id="gbc-entry">임대 조건</h2><div class="gbc-buttons"><button type="button" data-load>예시 불러오기</button><button type="button" data-clear>초기화</button></div></div>
          <p class="gbc-sample" data-example>예시 금액이 들어 있습니다. 내 조건에 맞게 바꿔 보세요.</p>
          <p class="gbc-sample" data-custom hidden>예상 금액을 만 원 단위로 입력하세요. 비용이 없으면 0을 넣어 주세요.</p>
          <div class="gbc-period"><div class="gbc-duo">${input('period','비교 기간')}${input('empty','예상 공실 기간')}</div>
            <input id="gbc-slider" type="range" min="0" max="12" step="1" value="3" aria-label="향후 예상 공실 기간 조절">
            <div class="gbc-ends"><span>0개월</span><span data-edge>12개월</span></div>
            <p class="gbc-tip">이미 비어 있던 기간은 제외하고, 오늘부터 기다릴 개월 수만 입력하세요.</p>
          </div>
          <div class="gbc-duo gbc-rents">${input('rent','희망 월세')}${input('offer','바로 임대할 월세')}</div>
          <div class="gbc-expenses">
            ${input('fixed','임대 후에도 내는 월 고정비','대출 이자, 보험료 등 임대 여부와 관계없이 매달 건물주가 내는 금액입니다.')}
            ${input('extra','공실 때만 내는 월 비용','입주 후 임차인이 부담하는 관리비 등입니다. 위 고정비와 중복해서 넣지 마세요.')}
          </div>
          <div class="gbc-privacy">${lockIcon} 입력값은 이 화면에서만 계산하며 저장하거나 전송하지 않습니다.</div>
          <button type="button" class="btn gbc-jump" data-jump>비교 결과 보기</button>
        </section>
        <section class="gbc-results" aria-labelledby="gbc-heading">
          <div class="gbc-horizontal"><h2 id="gbc-heading" tabindex="-1">비교 결과</h2><button type="button" class="gbc-print" data-print>${printIcon}결과 인쇄</button></div>
          <p class="gbc-sr" data-live role="status" aria-atomic="true"></p>
          <div data-results></div>
        </section>
      </div>
      <div class="gbc-notes">
        <h2>계산 전제</h2>
        <div>
          <p>지금 임대하는 경우 첫 달부터 조정한 월세를 받습니다. 기다리는 경우에는 공실 기간이 끝난 다음 달부터 희망 월세를 받습니다. 두 경우 모두 비교 기간이 끝날 때까지 월세와 월 비용이 그대로 유지된다고 봅니다.</p>
          <p>입력한 비용만 반영합니다. 보증금 운용 효과, 세금, 수선비, 중개보수, 무상 임대 기간과 월세 연체 등은 따로 계산하지 않습니다. 실제 계약 가능성이나 수익률을 예측하는 자료가 아닙니다.</p>
          <a href="/insights/vacancy-holding-cost">공실이 길어질 때 점검할 비용 읽기</a>
        </div>
      </div>
      <div class="gbc-next">
        <h2>임대 조건 외에 무엇을 더 살펴볼까요?</h2>
        <div class="actions"><a class="btn" href="/assessment">공간 사전진단</a><a class="btn outline" href="/contact">공간 검토 요청</a></div>
      </div>
    </div>`;

    const root=container.querySelector('.gbc'), get=s=>root.querySelector(s);
    const inputs=Object.fromEntries(Object.keys(sample).map(key=>[key,get('#gbc-'+key)]));
    const slider=get('#gbc-slider'), live=get('[data-live]'), output=get('[data-results]');
    const read=()=>Object.fromEntries(Object.entries(inputs).map(([key,el])=>[key,el.value]));
    const setExample=on=>{get('[data-example]').hidden=!on;get('[data-custom]').hidden=on;};
    let errorField=null;
    function render(){
      const {v,errors}=validate(read());
      errorField=null;
      for (const [key,el] of Object.entries(inputs)){
        const msg=errors[key],label=get('#gbc-error-'+key);
        label.hidden=!msg;
        label.textContent=msg||'';
        el.setAttribute('aria-invalid',String(Boolean(msg)));
        if (msg && !errorField) errorField=el;
      }
      slider.disabled=!!errors.period;
      slider.max=String(v.period??120);
      slider.value=String(v.empty??Math.min(v.period??120,Math.max(0,Number(inputs.empty.value)||0)));
      slider.setAttribute('aria-valuetext',slider.value+'개월');
      slider.style.setProperty('--fill',100*Number(slider.value)/Number(slider.max)+'%');
      get('[data-edge]').textContent=errors.period?'기간 확인':v.period+'개월';
      get('[data-print]').disabled=!!errorField;
      get('[data-jump]').textContent=errorField?'입력 항목 확인':'비교 결과 보기';
      if(errorField){
        live.textContent='입력 항목을 확인하세요. '+Object.values(errors)[0];
        output.innerHTML='<div class="gbc-incomplete"><h3>임대 조건을 확인해 주세요.</h3><p>입력란의 안내에 따라 숫자를 입력하면 두 조건의 비교 결과가 나타납니다.</p></div>';
        return;
      }
      const x=compare(v);
      output.innerHTML=details(v,x,!get('[data-example]').hidden);
      live.textContent=v.period+'개월 합계. '+headline(x)+' 공실 지출 '+money(x.cash)+'. 가정한 월세 '+money(x.missed)+'.';
    }
    function restore(values){
      for(const [key,el] of Object.entries(inputs))el.value=String(values[key]);
      setExample(values===sample);
      render();
    }
    root.addEventListener('input',e=>{
      if(e.target===slider) inputs.empty.value=slider.value;
      else if(!e.target.matches('[data-field]'))return;
      setExample(false);render();
    });
    get('[data-load]').onclick=()=>restore(sample);
    get('[data-clear]').onclick=()=>{restore(fresh);inputs.rent.focus()};
    get('[data-jump]').onclick=()=>{
      const target=errorField||get('#gbc-heading');
      target.focus({preventScroll:true});
      target.scrollIntoView({block:errorField?'center':'start'});
    };
    get('[data-print]').onclick=()=>{if(!errorField)window.print()};
    render();
  }
  window.mountCost=mountCost;
})();

window.mountCost(document.getElementById('gb-cost'));
