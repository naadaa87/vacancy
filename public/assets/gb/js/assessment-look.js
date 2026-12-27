/* Decorative layer for the existing public assessment. All scoring, handoff and
   tracking stay in assessment.js. This layer never sends or persists answers. */
(() => {
  'use strict';
  const form = document.getElementById('assess');
  const page = form && form.closest('main');
  const side = page && page.querySelector('.page-head .wrap');
  if (!side || form.dataset.polished) return;
  const steps = Array.from(form.querySelectorAll('.a-step'));
  const titles = ['개발 목표','공간 정보','시설과 주변 환경','예산과 운영','진단 결과'];
  const next = form.querySelector('#a-next');
  const prev = form.querySelector('#a-prev');
  const error = form.querySelector('#a-err');
  const track = form.querySelector('.assess-steps');
  if (steps.length !== titles.length || !next || !prev || !track || !error) return;
  form.dataset.polished = 'yes';
  page.classList.add('ax-screen');
  const paths = {
    rent:'M3 21h18M5 21V5l10-3v19M15 10h5v11M8.5 8v1m3-2v1m-3 4v1m3-2v1m-3 9v-4h3v4',
    operate:'M3 20h18M5 16v-3m7 3v-6m7 6V8M3.5 9.5l6-5 3.5 2.7L19 2m-4 0h4v4',
    valueup:'M2 11l9.7-8 5 4M5 9v11h7M9 20v-7h3M14 12h7v7m0-7-8 8',
    own:'M3 11v10h18V11M2 8l2-5h16l2 5c0 4-5 4-5 0 0 4-5 4-5 0 0 4-5 4-5 0 0 4-5 4-5 0zm5 0 1-5m4 5V3m5 5-1-5M7 21v-6h4v6m3-6h4v3h-4z',
    check:'M4 12l5 5L20 6',clock:'M12 6v6l4 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3'
  };
  const goals = {
    rent:['고정 임대료','매달 안정적으로 임대료를 받고 싶어요.'],
    operate:['운영 수익','공간을 운영해 수익을 높이고 싶어요.'],
    valueup:['매각 준비','매각 전에 건물 가치를 높이고 싶어요.'],
    own:['직접 창업','제 사업을 시작하고 직접 운영할 거예요.']
  };
  const icon = key => '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
  const num = n => String(n+1).padStart(2,'0');
  const index = () => steps.findIndex(el => !el.hidden);
  const heading = side.querySelector('h1');
  heading.insertAdjacentHTML('beforebegin','<div class="ax-overline" lang="en">Space assessment</div>');
  heading.textContent = '공간 사전진단';
  side.querySelector('p').innerHTML = '내 공간에 맞는 운영 방식과<br>먼저 확인할 조건을 알아보세요.';
  const nav = document.createElement('ol');
  nav.className='ax-progress';
  nav.setAttribute('aria-label','진단 순서');
  const buttons = titles.map((title,i) => {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = '<span></span>'+title;
    button.addEventListener('click', () => {
      for (let n = index()-i; n>0; n--) prev.click();
    });
    li.append(button);
    nav.append(li);
    return button;
  });
  side.append(nav);
  side.insertAdjacentHTML('beforeend','<div class="ax-local">'+icon('clock')+'약 3분<i></i>'+icon('lock')+'이 기기에서만 계산합니다.</div>');
  const label = document.createElement('div');
  label.className = 'ax-label';
  track.before(label);
  steps[0].querySelector('h2').textContent='어떤 결과를 원하시나요?';
  steps[0].querySelector('.help').textContent='가장 중요한 목표 한 가지를 골라주세요. 목표에 따라 운영 방식과 계약 조건이 달라집니다.';
  steps.forEach(step => {
    step.querySelector('h2').tabIndex=-1;
    step.querySelectorAll('.a-q').forEach(group => {
      const first = group.querySelector('input[type=radio]');
      const legend = group.querySelector('.lbl');
      if (!first || !legend) return;
      group.dataset.topic=first.name;
      legend.id='ax-title-'+first.name;
      group.setAttribute('role','radiogroup');
      group.setAttribute('aria-labelledby',legend.id);
      group.setAttribute('aria-required','true');
    });
  });
  form.querySelectorAll('input[name=goal]').forEach(input => {
    const words=goals[input.value];
    if (!words) return;
    const label = input.closest('label');
    const copy = document.createElement('span');
    copy.innerHTML = icon(input.value)+'<strong>'+words[0]+'</strong><small>'+words[1]+'</small>';
    label.replaceChildren(input,copy);
  });
  error.setAttribute('role','alert');
  const missing = group => !group.querySelector('input:checked');
  const mark = (group,invalid) => {
    if (invalid) {
      group.setAttribute('aria-invalid','true');
      group.setAttribute('aria-describedby',error.id);
    } else {
      group.removeAttribute('aria-invalid');
      group.removeAttribute('aria-describedby');
    }
  };
  function sync(focus) {
    const active = index();
    if (active < 0) return;
    label.innerHTML='<b>'+num(active)+' <span>/ 05</span></b>'+titles[active];
    buttons.forEach((button,i) => {
      button.disabled=i>=active;
      const li=button.parentNode;
      if (i===active) li.setAttribute('aria-current','step');
      else li.removeAttribute('aria-current');
      button.querySelector('span').innerHTML=i<active ? icon('check') : num(i);
    });
    form.querySelectorAll('.a-q[aria-invalid]').forEach(q => mark(q,false));
    const target=steps[active].querySelector('h2');
    if (focus) {
      target.focus({preventScroll:true});
      if (active===0) form.scrollIntoView({block:'start'});
    }
  }
  function onAdvance() {
    if (error.hidden) return;
    const groups = Array.from(steps[index()].querySelectorAll('.a-q'));
    groups.forEach(q => mark(q,missing(q)));
    const unanswered=groups.find(missing);
    if (unanswered) {
      unanswered.querySelector('input').focus({preventScroll:true});
      unanswered.scrollIntoView({block:'center'});
    }
  }
  form.addEventListener('change', e => {
    const group=e.target.closest('.a-q');
    if (group && !missing(group)) mark(group,false);
    if (!form.querySelector('.a-q[aria-invalid]')) error.hidden=true;
  });
  next.addEventListener('click', () => queueMicrotask(onAdvance));
  const watcher = new MutationObserver(() => sync(true));
  steps.forEach(step => watcher.observe(step,{attributes:true,attributeFilter:['hidden']}));
  sync(false);
})();
