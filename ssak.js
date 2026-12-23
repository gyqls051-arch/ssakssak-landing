// 싹싹김치 공용 스크립트 — 내비 드롭다운(자료실 하위 카테고리)
(function(){
  function init(){
    var dds=document.querySelectorAll('.dd');
    var cats=document.querySelector('.nav-cats'), menuBtn=document.querySelector('.nav-menu');
    var canHover=window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    // 좁은 화면에서는 분류가 '메뉴' 단추 안에 접이식으로 들어간다.
    var narrow=window.matchMedia('(max-width:860px)');

    function setOpen(dd,open){
      dd.classList.toggle('open',open);
      if(!open) dd.pinned=false;
      dd.querySelector('.dd-btn').setAttribute('aria-expanded',open?'true':'false');
    }
    function closeOthers(keep){ dds.forEach(function(dd){ if(dd!==keep) setOpen(dd,false); }); }
    function setPanel(open){
      if(!cats) return;
      cats.classList.toggle('open',open);
      menuBtn.setAttribute('aria-expanded',open?'true':'false');
      closeOthers(null);
      if(open) setOpen(dds[0],true);
    }
    function closeAll(){ setPanel(false); }

    dds.forEach(function(dd){
      var closeTimer=null;
      dd.querySelector('.dd-btn').addEventListener('click',function(e){
        var open=!dd.classList.contains('open');
        // 마우스를 올려 이미 열린 메뉴는 첫 클릭에 닫지 않고 고정한다.
        if(canHover && !narrow.matches && e.detail && !dd.pinned) open=true;
        closeOthers(dd);
        setOpen(dd,open);
        dd.pinned=open;
      });
      // 키보드로 연 메뉴는 Tab으로 벗어날 때 닫는다. 좁은 화면에서는 누르는 동안 줄이 밀리지 않게 그대로 둔다.
      dd.addEventListener('focusout',function(e){
        if(!narrow.matches && !dd.contains(e.relatedTarget)) setOpen(dd,false);
      });
      if(!canHover) return;
      dd.addEventListener('mouseenter',function(){
        if(narrow.matches) return;
        clearTimeout(closeTimer);
        closeOthers(dd);
        setOpen(dd,true);
      });
      dd.addEventListener('mouseleave',function(){
        if(narrow.matches) return;
        closeTimer=setTimeout(function(){ if(!dd.contains(document.activeElement)) setOpen(dd,false); },160);
      });
    });

    if(menuBtn){
      menuBtn.addEventListener('click',function(){ setPanel(!cats.classList.contains('open')); });
      cats.addEventListener('focusout',function(e){
        if(narrow.matches && e.relatedTarget && e.relatedTarget!==menuBtn && !cats.contains(e.relatedTarget)) closeAll();
      });
      // 같은 페이지 안으로 가는 링크를 눌러도 메뉴를 닫는다.
      cats.addEventListener('click',function(e){ if(e.target.closest('a')) closeAll(); });
      narrow.addEventListener('change',closeAll);
    }

    // 바깥 클릭으로 닫기
    document.addEventListener('click',function(e){
      if(!e.target.closest('.nav-cats,.nav-menu')) closeAll();
    });

    // ESC로 닫고 연 단추로 돌아가기
    document.addEventListener('keydown',function(e){
      if(e.key!=='Escape') return;
      var dd=document.querySelector('.dd.open'), panel=cats&&cats.classList.contains('open');
      if(!dd && !panel) return;
      var back=panel?menuBtn:dd.querySelector('.dd-btn');
      closeAll();
      back.focus();
    });

    // 제품 스크린샷 클릭 확대 라이트박스
    var triggers=document.querySelectorAll('[data-lightbox], .prod-hero-img.is-shot');
    if(triggers.length){
      var lb=document.createElement('div');
      lb.className='shot-lb';
      lb.setAttribute('role','dialog');
      lb.setAttribute('aria-modal','true');
      lb.setAttribute('aria-label','실행 화면 크게 보기');
      var box=document.createElement('div');box.className='shot-lb-box';
      var img=document.createElement('img');img.className='shot-lb-img';img.alt='';
      var bar=document.createElement('div');bar.className='shot-lb-bar';
      var cap=document.createElement('div');cap.className='shot-lb-cap';
      var closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.className='shot-lb-close';closeBtn.textContent='닫기 (ESC)';
      bar.appendChild(cap);bar.appendChild(closeBtn);
      box.appendChild(img);box.appendChild(bar);
      lb.appendChild(box);
      document.body.appendChild(lb);
      var lastEl=null, inertState=[];
      function setBgInert(on){
        if(on){
          inertState=[];
          Array.prototype.forEach.call(document.body.children,function(ch){
            if(ch===lb) return;
            inertState.push({el:ch,inert:Boolean(ch.inert),ariaHidden:ch.getAttribute('aria-hidden')});
            ch.inert=true;
            ch.setAttribute('aria-hidden','true');
          });
        }else{
          inertState.forEach(function(s){
            s.el.inert=s.inert;
            if(s.ariaHidden===null) s.el.removeAttribute('aria-hidden');
            else s.el.setAttribute('aria-hidden',s.ariaHidden);
          });
          inertState=[];
        }
      }
      function getFocusables(){
        return Array.prototype.slice.call(lb.querySelectorAll('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'));
      }
      function openLb(src,alt,caption,trigger){
        lastEl=trigger||document.activeElement;
        img.src=src;img.alt=alt||'';
        cap.textContent=caption||alt||'실행 화면';
        setBgInert(true);
        lb.classList.add('open');
        closeBtn.focus();
      }
      function closeLb(){
        if(!lb.classList.contains('open')) return;
        lb.classList.remove('open');
        img.removeAttribute('src');
        setBgInert(false);
        if(lastEl&&typeof lastEl.focus==='function'){ lastEl.focus(); }
      }
      closeBtn.addEventListener('click',closeLb);
      lb.addEventListener('click',function(e){ if(e.target===lb) closeLb(); });
      document.addEventListener('keydown',function(e){
        if(!lb.classList.contains('open')) return;
        if(e.key==='Escape'){ e.preventDefault(); closeLb(); return; }
        if(e.key==='Tab'){
          var list=getFocusables();
          if(!list.length){ e.preventDefault(); return; }
          var first=list[0], last=list[list.length-1];
          if(e.shiftKey){
            if(document.activeElement===first||!lb.contains(document.activeElement)){
              e.preventDefault(); last.focus();
            }
          }else{
            if(document.activeElement===last||!lb.contains(document.activeElement)){
              e.preventDefault(); first.focus();
            }
          }
        }
      });
      triggers.forEach(function(el){
        if(el.tagName==='IMG'){
          el.setAttribute('tabindex','0');
          el.setAttribute('role','button');
          el.addEventListener('click',function(){ openLb(el.src,el.alt,el.getAttribute('data-caption')||el.alt,el); });
          el.addEventListener('keydown',function(e){ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); openLb(el.src,el.alt,el.getAttribute('data-caption')||el.alt,el); } });
        }else{
          el.addEventListener('click',function(){
            var inner=el.querySelector('img');
            if(!inner) return;
            openLb(inner.src,inner.alt,el.getAttribute('data-caption')||inner.alt,el);
          });
        }
      });
    }
  }
  if(document.readyState==='loading'){ document.addEventListener('DOMContentLoaded',init); }
  else{ init(); }
})();
