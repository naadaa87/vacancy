/* Presentation enhancement. Keep the production form, input names, receipt, consent
   and all submission/draft/validation behavior in the unmodified contact.js.
   Load as a deferred script immediately before contact.js. */
(function () {
  'use strict';
  const form = document.querySelector('#contact-form[data-intake]');
  if (!form || form.dataset.liveIntake) return;
  const kind = form.dataset.intake;
  const layout = form.closest('.contact-layout');
  const section = layout && layout.closest('.section');
  const head = form.closest('main')?.querySelector('.page-head');
  if (!section || !head || !['owner','tenant','refer'].includes(kind)) return;
  const profiles = {
    owner: ['SPACE REVIEW','공간 검토 요청',
      '빈 공간의 위치와 고민을 알려주세요. 임대 조건을 조정할지, 직접 운영할지, 매각을 준비할지 함께 살펴봅니다.',
      '1차 검토는 무료입니다. 영업일 기준 2~3일 안에 먼저 살펴볼 조건과 현장진단이 필요한지 알려드립니다.',
      [['/partners/apply','브랜드 출점·운영 조건 등록'],['/partners/refer','공간·프로젝트 소개'],['/center','진행 중인 의뢰 확인']]],
    tenant: ['BRAND PARTNERS','출점·운영 조건 등록',
      '브랜드를 열거나 상품을 선보일 공간을 찾으시나요? 희망 지역과 운영에 꼭 필요한 조건을 알려주세요.',
      '조건에 맞는 공간이 생기면 양측의 의사를 먼저 확인합니다. 등록만으로 입점이 확정되지는 않습니다.',
      [['/partners','파트너 협업 방식 보기'],['/partners/refer','공간·프로젝트 소개'],['/contact','내 공간 검토 요청']]],
    refer: ['PROJECT REFERRAL','공간·프로젝트 소개',
      '임차인을 찾는 상가나 활용 방안을 고민 중인 건물을 소개해 주세요. 소유주의 참여 의사와 공유 가능한 범위부터 확인합니다.',
      '소개하는 분의 역할과 업무 범위를 먼저 협의합니다. 소유주의 동의가 확인될 때까지 상세 검토는 보류합니다.',
      [['/partners','파트너 협업 방식 보기'],['/partners/apply','브랜드 출점·운영 조건 등록'],['/contact','내 공간 검토 요청']]]
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  const [label,title,lead,note,links] = profiles[kind];
  const intro = el('div','li-intro');
  const cross = el('nav','li-links');
  cross.setAttribute('aria-label','다른 문의와 서비스');
  links.forEach(([url,text]) => {
    const link = el('a','',text);
    link.href = url;
    cross.append(link);
  });
  intro.append(el('div','li-kicker',label),el('h1','',title),el('p','li-lead',lead),el('p','li-note',note),cross);
  form.parentElement.classList.add('li-stage');
  section.classList.add('gb-live-intake');
  layout.prepend(intro);
  const mobileLinks = cross.cloneNode(true);
  mobileLinks.classList.add('li-mobile');
  form.parentElement.after(mobileLinks);
  head.remove();
  form.dataset.liveIntake = '1';
  for (const [id,placeholder] of [['f-floor','예시 2층'],['f-area','66㎡ 또는 20평']]) {
    const field = document.getElementById(id);
    if (field) field.placeholder = placeholder;
  }

  // Native contact.js discovers its panels at startup. Convert the partner pages
  // only if that script is still to come and the expected original markup exists.
  const source = document.currentScript;
  const native = Array.from(document.scripts).find(s => s.src && /\/assets\/js\/contact\.js(?:\?|$)/.test(s.src));
  const beforeNative = source && native && native.defer && !native.async &&
    (source.compareDocumentPosition(native) & Node.DOCUMENT_POSITION_FOLLOWING);
  const headings = [...form.querySelectorAll(':scope > .cw-h')];
  const grids = [...form.querySelectorAll(':scope > .form-grid')];
  const submit = form.querySelector('#f-submit');
  const notice = form.querySelector('#form-status');
  const partLabels = kind === 'tenant' ? ['참여 방식','공간 조건','연락처','확인'] : ['소개자','공간 정보','연락처','확인'];
  const questions = kind === 'tenant'
    ? ['어떻게 함께할까요?','어떤 공간을 찾으시나요?','어디로 회신드릴까요?']
    : ['어떤 관계로 소개하시나요?','어떤 공간을 소개하시나요?','어디로 회신드릴까요?'];
  let summary;
  const canGroup = kind !== 'owner' && beforeNative && headings.length === 3 && grids.length === 3 &&
    headings.every((h,i) => h.nextElementSibling === grids[i]) && submit && notice &&
    submit.parentElement.parentElement === form;
  if (canGroup) {
    const steps = el('ol','cw-steps');
    steps.setAttribute('aria-label','입력 순서');
    partLabels.forEach((text,i) => {
      const entry = el('li',i ? '' : 'on');
      entry.dataset.go = String(i+1);
      entry.append(el('span','',String(i+1)),text);
      steps.append(entry);
    });
    form.prepend(steps);
    function navButton(text,dir) {
      const button = el('button','btn ' + (dir === 'prev' ? 'btn-outline' : 'btn-ink'),text);
      button.type = 'button';
      button.dataset[dir] = '';
      return button;
    }
    const panels = [];
    grids.forEach((grid,i) => {
      const panel = el('div','cw-panel');
      panels.push(panel);
      panel.dataset.step = String(i+1);
      panel.hidden = i !== 0;
      headings[i].textContent = questions[i];
      headings[i].before(panel);
      const nav = el('div','cw-nav');
      nav.append(i ? navButton('이전','prev') : el('span'),navButton(i === 2 ? '입력 내용 확인' : '다음','next'));
      panel.append(headings[i],grid,nav);
    });
    const receiptPanel = el('div','cw-panel cw-review');
    receiptPanel.dataset.step = '4';
    receiptPanel.hidden = true;
    summary = el('dl','li-summary');
    const nav = el('div','cw-nav');
    nav.append(navButton('고치기','prev'),submit);
    receiptPanel.append(el('h2','cw-h','보내기 전에 확인해 주세요'),summary);
    [...form.children].filter(n => n !== steps && !panels.includes(n) && n !== notice).forEach(n => {
      receiptPanel.append(n);
    });
    receiptPanel.append(nav);
    form.append(receiptPanel);
  }
  // Display the original network/validation status even if the server sent
  // the visitor back to a preceding step to correct a field.
  if (notice && form.querySelector('.cw-steps')) form.append(notice);

  function confirmValues() {
    if (!summary) return;
    const content = document.createDocumentFragment();
    form.querySelectorAll('.form-grid .field:not(.consent)').forEach(field => {
      const control = field.querySelector('input[type=radio]:checked, input:not([type=radio]):not([type=hidden]), textarea, select');
      if (!control || !control.value.trim()) return;
      const item = field.querySelector(':scope > .label, :scope > label');
      if (!item) return;
      const fieldLabel = item.cloneNode(true);
      fieldLabel.querySelectorAll('.req,.opt').forEach(n=>n.remove());
      let display = control.value;
      if (control.tagName === 'SELECT') display = control.selectedOptions[0].textContent;
      if (control.type === 'radio') display = control.closest('label').textContent;
      content.append(el('dt','',fieldLabel.textContent.trim()),el('dd','',display.trim()));
    });
    form.querySelectorAll('.consent input[type=checkbox]').forEach(box => {
      content.append(el('dt','',box.name === 'agree' ? '개인정보 수집·이용' : '소식 수신'),el('dd','',box.checked ? '동의' : '미동의'));
    });
    summary.replaceChildren(content);
  }

  const entries = [...form.querySelectorAll('.cw-steps li')];
  if (entries.length) {
    const syncSteps = function () {
      entries.forEach(item => {
        if (item.classList.contains('on')) item.setAttribute('aria-current','step');
        else item.removeAttribute('aria-current');
        const done = item.classList.contains('done');
        if (done) { item.tabIndex = 0; item.setAttribute('role','button'); }
        else { item.removeAttribute('tabindex'); item.removeAttribute('role'); }
      });
      if (entries[3]?.classList.contains('on')) confirmValues();
    };
    const observer = new MutationObserver(syncSteps);
    entries.forEach(item => {
      observer.observe(item,{attributes:true,attributeFilter:['class']});
      item.addEventListener('keydown',ev => {
        if ((ev.key === ' ' || ev.key === 'Enter') && item.classList.contains('done')) {
          ev.preventDefault();
          item.click();
        }
      });
    });
    syncSteps();
    form.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing || !e.target.matches('input[type=text],input[type=tel],input[type=email]')) return;
      const next = e.target.closest('.cw-panel')?.querySelector('[data-next]');
      if (next) { e.preventDefault(); next.click(); }
    });
  }
  // Run after contact.js has restored saved answers and handed off any assessment.
  function carryContext() {
    const params = new URLSearchParams(location.search);
    const from = params.get('from');
    function fill(name, value) {
      const field = form.elements.namedItem(name);
      if (field && !field.value && value) field.value = value;
    }
    if (kind === 'refer' && from === 'developer') {
      fill('role','developer');
      const space = form.elements.namedItem('space_summary');
      if (space) space.placeholder = '층별 면적, 미분양·미임대 호실 수, 입점 일정 등';
      fill('message','여러 호실의 층별 업종 구성과 순차 개점을 검토하고 싶습니다.');
    } else if (kind === 'owner' && from === 'situation') {
      const options = {
        upper:['3층 이상','엘리베이터가 없는 상층부의 활용 방안을 검토하고 싶습니다.'],
        new:['','한 건물에 빈 호실이 여러 개 있습니다.'],
        cost:['','월세를 조정할지 더 기다릴지 검토하고 싶습니다.'],
        basement:['지하층','지하층이 오랫동안 비어 있습니다.'],
        closed:['','폐업한 매장에서 남길 시설과 철거할 시설을 검토하고 싶습니다.'],
        ground:['1층','1층인데도 임차 문의가 없습니다.'],
        sale:['','매각 전에 빈 층을 채우고 싶습니다.']
      };
      const issue = params.get('issue');
      if (Object.prototype.hasOwnProperty.call(options,issue)) {
        fill('floor',options[issue][0]);
        fill('message',options[issue][1]);
      }
    }
  }
  if (document.readyState === 'complete') carryContext();
  else document.addEventListener('DOMContentLoaded',carryContext,{once:true});
})();
