/* Public UI enhancements. Navigation uses the site's real multi-page URLs. */
(()=>{
'use strict';
const qs=(s,c=document)=>c.querySelector(s), all=(s,c=document)=>Array.from(c.querySelectorAll(s));
const main=qs('main'), modal=qs('#viewer'), path=()=>location.hash.slice(1)||'home';
function mountHero(){
  const h=qs('.hero'),slider=qs('#handle'),line=qs('.divline');
  let pos=50,active=0,drag=false,used=false;
  function set(x,animate=false){
    pos=Math.round(Math.min(100,Math.max(0,x)));h.classList.toggle('ease',animate);
    h.style.setProperty('--split',pos+'%');slider.setAttribute('aria-valuenow',pos);slider.setAttribute('aria-valuetext',`전환 예시 ${100-pos}%`);
    h.classList.toggle('reveal',drag || pos<47 || pos>77);
    h.classList.toggle('edge',pos<15||pos>85);
    h.classList.toggle('full-before',pos>85);
  }
  function move(e){
    const r=h.getBoundingClientRect();
    set((e.clientX-r.left)/r.width*100);
  }
  function start(e){
    if(e.pointerType==='mouse'&&e.button!==0)return;
    if(drag)return;
    drag=true;used=false;slider.setPointerCapture(e.pointerId);h.classList.add('sliding');
  }
  line.addEventListener('pointerdown',e=>{if(!e.target.closest('button'))start(e)});
  slider.addEventListener('pointermove',e=>{if(drag){used=true;move(e)}});
  slider.addEventListener('lostpointercapture',()=>{if(!drag)return;drag=false;h.classList.remove('sliding');set(!used?(pos===50?0:50):pos,true)});
  slider.addEventListener('keydown',e=>{const a={ArrowLeft:pos-5,ArrowDown:pos-5,ArrowRight:pos+5,ArrowUp:pos+5,Home:0,End:100,Enter:50,' ':50};if(e.key in a){e.preventDefault();set(a[e.key],true)}});
  qs('.resetHero').onclick=()=>set(50,true);all('[data-side]').forEach(b=>b.onclick=()=>set(+b.dataset.side?0:100,true));
  all('[data-hero]').forEach(btn=>btn.onclick=()=>{
    active=(active+Number(btn.dataset.hero)+3)%3;
    all('.afterpic').forEach((img,i)=>img.classList.toggle('current',active===i));
    qs('.pageno').textContent='0'+(active+1);qs('.rail i').style.transform=`translateX(${active*100}%)`;
    qs('.caption b').textContent=presets[active][1];
    if(pos>75)set(50,true)
  })
}

const menu=qs('#menu'),mobile=qs('#mobile');
function showMenu(on){
 mobile.hidden=!on;menu.setAttribute('aria-expanded',String(on));menu.setAttribute('aria-label',on?'메뉴 닫기':'메뉴 열기');
}
menu.addEventListener('click',()=>showMenu(mobile.hidden));
mobile.addEventListener('click',e=>{if(e.target.closest('a'))showMenu(false)});
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!mobile.hidden){showMenu(false);menu.focus()}});
window.addEventListener('pageshow',()=>showMenu(false));
matchMedia('(min-width:1041px)').addEventListener('change',e=>{if(e.matches)showMenu(false)});
qs('#topback').onclick=()=>{window.scrollTo(0,0);qs('#mast .brand').focus({preventScroll:true})};
const presets=[['lounge','프라이빗 다이닝'],['office','공유 오피스'],['coffee','카페']];
if(qs('#handle')&&qs('.h-images'))mountHero();
const bar=qs('.relatedBar .wrap');
function align(){
 if(!bar)return;
 const b=qs('[aria-current]',bar);if(!b)return;
 const rect=b.getBoundingClientRect(),box=bar.getBoundingClientRect();
 if(rect.left<box.left+7||rect.right>box.right-7)bar.scrollLeft+=rect.left+rect.width/2-box.left-box.width/2;
}
function press(list,b){list.forEach(el=>el.setAttribute('aria-pressed',String(b===el)))}
function bind(selector,handler){
 const buttons=all(selector);
 buttons.forEach((b,i)=>b.addEventListener('click',()=>{press(buttons,b);handler(i,b)}));
 return buttons
}
function switchTo(selector,key){const dest=qs(selector),src=document.getElementById(key);if(dest&&src)dest.replaceChildren(src.content.cloneNode(true))}
bind('[data-block]',i=>switchTo('#blockLive','block-'+i));
bind('[data-dem]',i=>switchTo('.demandDetail','demand-'+i));
bind('[data-chart]',i=>switchTo('#chart','chart-'+i));
bind('[data-level]',i=>{switchTo('#f-result','floor-'+i);switchTo('#f-visual','photo-'+i)});
if(qs('#concern')){
 const el=qs('#concern'),mq=matchMedia('(max-width:760px)');
 const move=()=>mq.matches?qs('[data-pain][aria-pressed=true]').after(el):qs('.pain-grid').append(el);
 bind('[data-pain]',(i,b)=>{switchTo('#concern','pain-'+i);move();if(mq.matches)b.scrollIntoView({block:'start'})});
 move();mq.addEventListener('change',move);
}
const stories=all('.pressStory');
const issueBtns=bind('[data-issue]',(i,b)=>stories.forEach(row=>{row.hidden=i!==0&&qs('b',row).textContent!==b.dataset.issue}));
const stages=bind('[data-phase]',i=>switchTo('#phase','stage-'+i));
if(stages.length)qs('#phase').addEventListener('click',e=>{
 const b=e.target.closest('[data-change]');if(!b)return;
 const current=stages.findIndex(el=>el.getAttribute('aria-pressed')==='true');
 const next=stages[current+Number(b.dataset.change)];if(!next)return;
 next.click();next.focus({preventScroll:true});qs('.workflow').scrollIntoView();
});
if(qs('.reportpaper'))qs('[data-print]').onclick=()=>window.print();
const groups=[[],['cafe','dining'],['party-hongdae','party-gyeongju'],['salon','billiard'],['studio','study'],['stay']];
bind('#projects-filter [data-filter]',(i,b)=>all('#projects .casecard').forEach(card=>{card.hidden=i!==0&&!groups[i].includes(card.dataset.key)}));
const records=bind('#record-filters [data-tags]',(idx,b)=>{
 const values=b.dataset.tags.split(',');
 let any=false;all('#case-list details').forEach(row=>{
 row.hidden=idx!==0&&!values.some(v=>row.dataset.tags.split(',').includes(v));row.open=!row.hidden&&!any;if(row.open)any=true;
 })
});
if(modal){
 modal.addEventListener('click',e=>{if(e.target===modal)modal.close()});
 all('[data-large]').forEach(b=>b.onclick=()=>{
 const picture=qs('img',b).cloneNode(true),box=document.createElement('div'),title=document.createElement('h2'),close=document.createElement('button');
 box.className='modaltop';title.id='viewtitle';title.textContent=picture.alt;picture.src=b.dataset.large;
 close.type='button';close.setAttribute('aria-label','닫기');close.textContent='×';close.onclick=()=>modal.close();
 box.append(title,close);modal.replaceChildren(box,picture);modal.showModal();
 });
}
function deepLink(){
 const hash=location.hash.slice(1);
 const row=document.getElementById(hash);
 if(location.pathname.replace(/\.html$/,'')==='/cases'&&bar){
  const op=hash.startsWith('case-');const links=all('a',bar);
  links.slice(0,2).forEach((a,i)=>{if(i===Number(op))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
 }
 align();
 if(!row||!qs('main')?.contains(row))return;
 if(row.matches('.pressStory[hidden]'))issueBtns[0].click();
 if(row.matches('#case-list details[hidden]'))records[0].click();
 if(row.matches('details'))row.open=true;
 if(row.matches('details,.pressStory,#before-after,#case-list,.term,.faq-group,#quick-check'))
 requestAnimationFrame(()=>row.scrollIntoView({block:'start'}));
}
deepLink();window.addEventListener('hashchange',deepLink);document.fonts?.ready.then(align);
if(qs('#search')&&qs('#matches')){
 const input=qs('#search'),list=all('#matches>a'),norm=s=>s.replace(/\s/g,'').toLowerCase();
 const catButtons=bind('.filters [data-cat]',(i,b)=>{
  const url=new URL(location.href);
  if(!i)url.searchParams.delete('c');else url.searchParams.set('c',b.dataset.cat);
  history.replaceState(history.state,'',url);update();
 });
 const pref=new URLSearchParams(location.search).get('c');
 const picked=catButtons.find(a=>a.dataset.cat===pref);if(picked)press(catButtons,picked);
 function update(){
  const cat=catButtons.find(b=>b.getAttribute('aria-pressed')==='true')?.dataset.cat,q=norm(input.value);
  let hits=0;
  list.forEach(a=>{a.hidden=!(cat==='전체'||cat===a.dataset.type)||!norm(a.textContent+a.dataset.keywords).includes(q);if(!a.hidden)hits++});
  qs('#hits').textContent='총 '+hits+'편';qs('#noHits').hidden=hits>0;
  qs('.allSearch').href='/search'+(input.value.trim()?'?q='+encodeURIComponent(input.value.trim()):'')
 }
 input.addEventListener('input',update);qs('#reset').onclick=()=>{input.value='';catButtons[0].click();input.focus()};update();
}

})();
