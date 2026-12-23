(() => {
  'use strict';
  const base = new URL('../', document.currentScript.src);
  const initial = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  // 두벌식으로 입력한 영문은 'ㅗ제'(hwp)처럼 음절로 합쳐질 수도 있다.
  const sounds = [initial,'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ','ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
  const codes = ['r r s e e f a q q t t d w w c z x v g','k o i o j p u p h hk ho hl y n nj np nl b m ml l','r r rt s sw sg e f fr fa fq ft fx fv fg a q qt t t d w c z x v g'];
  const keyboard = new Map();
  sounds.forEach((letters,i)=>{
    const row=codes[i].split(' ');
    [...letters].forEach((letter,j)=>{
      keyboard.set(letter,row[j]);
      keyboard.set(String.fromCharCode([0x1100,0x1161,0x11a8][i]+j),row[j]);
    });
  });
  const typedKeys = q => [...q.normalize('NFD')].map(c=>keyboard.get(c)||c).join('');
  const clean = value => value.toLowerCase().replace(/[^a-z0-9ㄱ-ㅎㅏ-ㅣ가-힣]/g, '');
  const initials = value => value.replace(/[가-힣]/g,c=>initial[Math.floor((c.charCodeAt(0)-44032)/588)]);
  const items = ssakCatalog.map(([id,name,desc,group,aliases,art,next]) => ({
    id,name,desc,group,art,next:next.split(' ').filter(Boolean),
    href:new URL(id==='domino'?'domino/index.html':id+'.html',base).href,
    words:[name,id,...aliases.split(' ')].map(clean),
    text:clean(desc),short:initials(clean(name))
  }));
  // 한글을 영문 자판으로 친 검색어(gksrmf → 한글)와 견줄 글쇠
  for (const item of items) item.keys=[...item.words,item.short].filter(w=>/[ㄱ-ㅎㅏ-ㅣ가-힣]/.test(w)).map(typedKeys);
  const byId = id => items.find(i=>i.id===id);
  const popular = ['hwp-pdf','pdf','heic','salary','dday'].map(byId);
  function find(value) {
    const q=clean(value);
    if (!q) return [];
    const consonants=/^[ㄱ-ㅎ]+$/.test(q);
    const alt=typedKeys(q);
    function score(item) {
      if (item.words.includes(q)) return 100;
      if (consonants && item.short.startsWith(q)) return 95;
      if (alt!==q && item.words.includes(alt)) return 90;
      if (item.words.some(w=>w.startsWith(q))) return 80;
      if (item.words.some(w=>w.includes(q))) return 60;
      if (consonants && item.short.includes(q)) return 55;
      if (item.text.includes(q)) return 40;
      if (alt!==q && alt.length>=2 && item.words.some(w=>w.includes(alt))) return 20;
      return 0;
    }
    const keyScore=item=>item.keys.includes(q)?3:item.keys.some(k=>k.startsWith(q))?2:
      q.length>2&&item.keys.some(k=>k.includes(q))?1:0;
    const rank=by=>items.map(item=>({item,rank:by(item)})).filter(x=>x.rank)
      .sort((a,b)=>b.rank-a.rank).map(x=>x.item);
    const found=rank(score);
    // 적은 그대로 맞는 것이 없을 때만 글쇠로 찾아 영문 검색 결과에 섞이지 않게 한다
    return found.length||q.length<2||!/^[a-z0-9]*[a-z][a-z0-9]*$/.test(q)?found:rank(keyScore);
  }

  function el(tag,cls,text) {
    const e=document.createElement(tag);
    if(cls) e.className=cls;
    if(text) e.textContent=text;
    return e;
  }
  function drawing(path) {
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'), line=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    line.setAttribute('d',path);
    svg.append(line);
    return svg;
  }
  function icon(item) {
    const mark=el('span','find-icon group-'+item.group);
    mark.setAttribute('aria-hidden','true');
    if (item.art.startsWith('M')) mark.append(drawing(item.art));
    else {
      const img=el('img');
      img.src=new URL('brand/cast/'+item.art+'.svg',base).href;
      img.alt='';
      mark.classList.add('cast-'+item.art);
      mark.append(img);
    }
    return mark;
  }
  function link(item) {
    const row=el('a','find-row'),label=el('span','find-copy');
    row.href=item.href;
    label.append(el('b','',item.name),el('small','',item.desc));
    row.append(icon(item),label,el('span','find-kind',item.group==='app'?'프로그램':'바로 쓰기'));
    return row;
  }
  const glass=()=>drawing('M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5');
  function button(title,art) {
    const btn=el('button','find-button');
    btn.type='button';
    btn.setAttribute('aria-label',title);
    btn.append(art);
    return btn;
  }
  function finder(modal) {
    const root=el('div','finder'), bar=el('div','find-bar'), input=el('input');
    const panel=el('div','find-results'), list=el('div','find-list'), status=el('div','find-status');
    list.id=modal?'find-modal-list':'find-page-list';
    list.setAttribute('role','listbox');
    list.setAttribute('aria-label','검색 결과');
    status.setAttribute('role','status');
    input.type='search';
    input.setAttribute('autocorrect','off');
    input.setAttribute('autocapitalize','none');
    input.placeholder='도구나 프로그램 검색';
    input.maxLength=100;
    input.autocomplete='off';
    input.spellcheck=false;
    for(const [name,v] of Object.entries({role:'combobox','aria-label':'웹 도구와 프로그램 검색','aria-autocomplete':'list','aria-expanded':'false','aria-controls':list.id,'enterkeyhint':'search'})) input.setAttribute(name,v);
    const clear=button('검색어 지우기',drawing('M6 6l12 12M18 6 6 18'));
    clear.hidden=true;
    bar.append(glass(),input,clear);
    panel.append(status,list);
    root.append(bar,panel);
    panel.hidden=true;
    let active=-1, composing=false, last=null;
    function select(index) {
      if(active>=0) list.children[active].setAttribute('aria-selected','false');
      active=index;
      if(active===-1){input.removeAttribute('aria-activedescendant');return;}
      const row=list.children[active];
      row.setAttribute('aria-selected','true');
      input.setAttribute('aria-activedescendant',row.id);
      row.scrollIntoView({block:'nearest'});
    }
    function hide() {
      select(-1);
      panel.hidden=true;
      input.setAttribute('aria-expanded','false');
      last=null;
    }
    function render() {
      if(composing || last===input.value) return;
      last=input.value;
      clear.hidden=!last;
      if(!modal && !last.trim()) {hide();return;}
      const found=find(last);
      select(-1);
      panel.hidden=false;
      input.setAttribute('aria-expanded','true');
      status.textContent=found.length?'검색 결과 '+found.length+'개':
        (last.trim()?'일치하는 결과가 없어요. 자주 쓰는 도구를 살펴보세요.':'자주 쓰는 도구');
      list.replaceChildren(...(found.length?found:popular).map((item,i)=>{
        const row=link(item);
        row.id=list.id+'-'+i;
        row.tabIndex=-1;
        row.setAttribute('role','option');
        row.setAttribute('aria-selected','false');
        return row;
      }));
      list.scrollTop=0;
    }
    input.addEventListener('compositionstart',()=>{composing=true;});
    input.addEventListener('compositionend',()=>{composing=false;render();});
    input.addEventListener('input',e=>{if(!e.isComposing) render();});
    input.addEventListener('focus',render);
    // 스크롤 막대와 결과를 눌러도 입력란의 초점은 유지한다.
    list.addEventListener('mousedown',e=>e.preventDefault());
    input.addEventListener('click',render);
    clear.addEventListener('click',()=>{input.value='';render();input.focus();});
    input.addEventListener('keydown',e=>{
      e.stopPropagation();
      if(e.isComposing || composing || e.keyCode===229) return;
      if(e.key==='Escape'){
        e.preventDefault();
        if(modal) dialog.close(); else hide();
      } else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        render();
        if(panel.hidden) return;
        const count=list.children.length;
        select(e.key==='ArrowDown'?(active+1)%count:active<=0?count-1:active-1);
      } else if(e.key==='Enter' && !e.repeat) {
        e.preventDefault();
        render();
        if(!panel.hidden && (active>=0||find(input.value).length)) list.children[Math.max(0,active)].click();
      }
    });
    if(!modal){
      root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget))hide();});
      document.addEventListener('pointerdown',e=>{if(!root.contains(e.target))hide();});
    }
    return {root,input,render,hide};
  }

  const nav=document.querySelector('.nav-links,.panel-top');
  if(!nav)return;
  const open=button('검색 열기',glass());
  open.setAttribute('aria-haspopup','dialog');
  open.setAttribute('aria-keyshortcuts','/');
  nav.insertBefore(open,nav.querySelector('.theme-btn'));
  const dialog=el('dialog','find-dialog');
  dialog.setAttribute('aria-label','웹 도구와 프로그램 검색');
  const close=button('검색 닫기',drawing('M6 6l12 12M18 6 6 18'));
  close.addEventListener('click',()=>dialog.close());
  const box=finder(true);
  const heading=el('div','find-heading');
  heading.append(el('strong','','무엇을 찾으세요?'),close);
  dialog.append(heading,box.root);
  document.body.append(dialog);
  function show(value='') {
    document.querySelectorAll('.dd.open,.nav-cats.open').forEach(x=>x.classList.remove('open'));
    document.querySelectorAll('.dd-btn,.nav-menu').forEach(x=>x.setAttribute('aria-expanded','false'));
    box.input.value=value.slice(0,100);
    dialog.showModal();
    box.input.focus();
    box.render();
  }
  dialog.addEventListener('close',()=>{box.input.value='';box.hide();});
  dialog.addEventListener('click',e=>{
    const b=dialog.getBoundingClientRect();
    if(e.target!==dialog)return;
    if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close();
  });
  open.addEventListener('click',()=>show());
  document.addEventListener('keydown',e=>{
    if (e.key!=='/'||e.defaultPrevented||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||
        document.fullscreenElement||e.target.isContentEditable||e.target.closest('input,textarea,select,[role="textbox"],#kbd,dialog')||
        document.querySelector('dialog[open],.shot-lb.open'))return;
    e.preventDefault();
    e.stopPropagation();
    show();
  },true);
  document.addEventListener('ssak-query',e=>show(e.detail),{once:true});
  // 검색엔진이 읽는 원래 설명을 보존하고 입력 영역을 먼저 보여 준다.
  const tool=document.querySelector('main>.tool');
  const current=byId(location.pathname.split('/').pop().replace(/\.html$/,''));
  if(tool && current){
    const hero=document.querySelector('main>.prod-hero');
    const details=el('div','tool-details');
    details.append(hero.querySelector('.pen'),hero.querySelector('.desc'));
    hero.querySelector('h1').after(el('p','tool-summary',current.desc));
    hero.append(icon(current));
    const next=el('section','related-tools');
    next.append(el('h2','','이어서 쓰기 좋은 도구'));
    for(const id of current.next) next.append(link(byId(id)));
    tool.after(details,next);
  }
  const dir=document.querySelector('.directory'), archive=document.querySelector('.archive .page-head');
  if(dir||archive){
    const inline=finder(false);
    if(dir)dir.querySelector('h2').after(inline.root);
    else archive.after(inline.root);
  }
  // 데이터 순서대로 각 분류 안에서만 정렬한다.
  document.querySelectorAll('.tool-names,.tool-list').forEach(group=>{
    const links=new Map([...group.querySelectorAll('a')].map(a=>[a.href,a]));
    for(const item of items) if(links.has(item.href)) group.append(links.get(item.href));
  });
  document.querySelectorAll('.tool-names a,.tool-list a.prog').forEach(a=>{
    const item=items.find(x=>x.href===a.href);
    if(!item)return;
    a.prepend(icon(item));
    if(a.closest('.tool-names'))a.querySelector('small').textContent=item.desc;
  });
})();
