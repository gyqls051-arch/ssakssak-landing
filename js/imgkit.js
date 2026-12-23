/* 싹싹김치 이미지 도구 공용 부품 — 사진 받기·읽기·저장·안내 상자. 모든 처리는 이 브라우저 안에서만 한다(외부 접속 없음). */
(function(){
"use strict";
var MAX_FILE=60*1024*1024;      /* 파일 하나 상한 */
var MAX_PIXELS=120*1000*1000;   /* 읽은 사진 가로×세로 상한(약 1억 2천만 화소) */
var MAX_SIDE=16384;             /* 새로 만드는 그림 한 변 상한 */
var MAX_AREA=100*1000*1000;     /* 새로 만드는 그림 넓이 상한 */
var TYPES=/^image\/(png|jpe?g|webp|gif|bmp)$/i, EXTS=/\.(png|jpe?g|webp|gif|bmp)$/i;
function $(id){return document.getElementById(id);}
function fmtBytes(n){return n>=1048576?(n/1048576).toFixed(n>=10485760?1:2)+'MB':Math.max(1,Math.round(n/1024))+'KB';}
function baseName(n){return String(n||'image').replace(/\.[^.]+$/,'');}
function extOf(type){return type==='image/png'?'png':type==='image/webp'?'webp':'jpg';}
function uniqueName(used,name){
  if(!used[name]){used[name]=1;return name;}
  var m=/^(.*?)(\.[^.]+)?$/.exec(name),n=used[name]+1,c;
  do{c=m[1]+'_'+(n++)+(m[2]||'');}while(used[c]);
  used[name]=n-1;used[c]=1;return c;
}
function setStatus(st,dot,msg,cls){st.textContent=msg;dot.className='dot'+(cls?' '+cls:'');}
/* 오류 상자: 무엇이·왜·다음에 할 일 — 접히는 자세한 글은 선택 */
function showErr(box,what,why,next,detail){
  box.textContent='';
  var b=document.createElement('b');b.textContent=what;box.appendChild(b);
  var p=document.createElement('p');p.textContent=(why?why+' ':'')+next;box.appendChild(p);
  if(detail){var d=document.createElement('details');var s=document.createElement('summary');s.textContent='자세히 보기';d.appendChild(s);var c=document.createElement('code');c.textContent=String(detail).slice(0,300);d.appendChild(c);box.appendChild(d);}
  box.hidden=false;
}
function hideErr(box){box.hidden=true;box.textContent='';}
function isImageFile(f){return TYPES.test(f.type)||EXTS.test(f.name);}
/* 올리기 칸·붙여넣기 연결. onFiles(그림 파일 배열, 제외한 개수, 제외 사유 목록) */
function intake(o){
  var drop=o.drop,fi=o.input;
  function go(list){
    var arr=[].slice.call(list||[]),ok=[],why=[];
    arr.forEach(function(f){
      if(/hei[cf]$/i.test(f.name)||/hei[cf]/i.test(f.type))why.push(f.name+': HEIC 는 먼저 HEIC 변환으로 JPG 로 바꿔 주세요');
      else if(!isImageFile(f))why.push(f.name+': 이미지 파일(JPG·PNG·WebP·GIF·BMP)이 아니에요');
      else if(f.size>MAX_FILE)why.push(f.name+': 60MB 가 넘어요');
      else if(f.size===0)why.push(f.name+': 빈 파일이에요');
      else ok.push(f);
    });
    o.onFiles(ok,arr.length-ok.length,why);
  }
  drop.addEventListener('click',function(){fi.click();});
  drop.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();fi.click();}});
  fi.addEventListener('change',function(){go(fi.files);fi.value='';});
  ['dragover','dragenter'].forEach(function(ev){drop.addEventListener(ev,function(e){e.preventDefault();drop.classList.add('over');});});
  ['dragleave','drop'].forEach(function(ev){drop.addEventListener(ev,function(){drop.classList.remove('over');});});
  drop.addEventListener('drop',function(e){e.preventDefault();go(e.dataTransfer&&e.dataTransfer.files);});
  document.addEventListener('paste',function(e){var f=e.clipboardData&&e.clipboardData.files;if(f&&f.length)go(f);});
}
/* 사진 읽기: 가로·세로와 화소 수를 확인하고, 너무 크거나 깨졌으면 이유가 담긴 오류를 던진다(e.code) */
function decode(file){
  return createImageBitmap(file).then(function(bm){
    if(bm.width*bm.height>MAX_PIXELS){var w=bm.width,h=bm.height;if(bm.close)bm.close();var e=new Error('TOO_BIG');e.code='TOO_BIG';e.w=w;e.h=h;throw e;}
    return bm;
  },function(){var e=new Error('BROKEN');e.code='BROKEN';throw e;});
}
function decodeMsg(e,name){
  if(e&&e.code==='TOO_BIG')return {what:name+' 을(를) 열지 못했어요',why:'사진이 너무 커요('+e.w+'×'+e.h+' 화소).',next:'1억 2천만 화소(약 11000×11000) 이하로 줄인 사진을 넣어 주세요.'};
  return {what:name+' 을(를) 열지 못했어요',why:'파일이 손상됐거나 지원하지 않는 형식이에요.',next:'다른 프로그램에서 열어 JPG 나 PNG 로 다시 저장한 뒤 넣어 주세요.'};
}
/* 한 변·넓이 상한 안으로 줄인 크기와 줄인 비율 */
function fitSize(w,h){
  var k=Math.min(1,MAX_SIDE/Math.max(w,h),Math.sqrt(MAX_AREA/(w*h)));
  return {w:Math.max(1,Math.floor(w*k)),h:Math.max(1,Math.floor(h*k)),k:k};
}
function newCanvas(w,h){
  var c=document.createElement('canvas');c.width=w;c.height=h;
  return c;
}
function freeCanvas(c){if(c){c.width=c.height=0;}}
/* 캔버스를 파일로. 브라우저가 그 형식을 못 만들면(예: 오래된 사파리 WebP) 거절한다 */
function toBlob(canvas,type,q){
  return new Promise(function(res,rej){
    try{canvas.toBlob(function(b){
      if(!b){var e=new Error('ENCODE_FAIL');e.code='ENCODE_FAIL';rej(e);return;}
      if(type&&b.type&&b.type!==type){var e2=new Error('TYPE_FAIL');e2.code='TYPE_FAIL';e2.got=b.type;rej(e2);return;}
      res(b);
    },type,q);}catch(x){var e3=new Error('ENCODE_FAIL');e3.code='ENCODE_FAIL';rej(e3);}
  });
}
function encodeMsg(e){
  if(e&&e.code==='TYPE_FAIL')return {what:'이 형식으로 저장하지 못했어요',why:'이 브라우저는 선택한 형식을 만들지 못해요.',next:'형식을 JPG 나 PNG 로 바꿔 다시 시도해 주세요.'};
  return {what:'그림을 저장 파일로 만들지 못했어요',why:'사진이 너무 크거나 브라우저 메모리가 모자란 것 같아요.',next:'더 작은 사진으로 다시 시도하거나 다른 탭을 닫고 해 보세요.'};
}
var lastSave={b:null,n:'',t:0};
function save(blob,name){
  /* 같은 결과를 1.5초 안에 또 누르면(연타) 한 번만 받는다 */
  var now=Date.now();if(lastSave.b===blob&&lastSave.n===name&&now-lastSave.t<1500)return;lastSave={b:blob,n:name,t:now};
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(a.href);},4000);
}
/* 여러 파일을 ZIP 으로 — fflate(MIT). 부품을 못 받았으면 거절 */
function zip(files,done){
  if(!window.fflate){done(new Error('NO_FFLATE'));return;}
  window.fflate.zip(files,{level:0},function(err,data){done(err,data);});
}
/* 배경이 투명한 그림을 JPG 로 저장할 때 흰색으로 깔기 */
function paintBg(ctx,w,h,color){ctx.fillStyle=color;ctx.fillRect(0,0,w,h);}
/* 파일 이름 안내용: 아주 긴 이름은 줄여 보여준다 */
window.ImgKit={
  $:$,fmtBytes:fmtBytes,baseName:baseName,extOf:extOf,uniqueName:uniqueName,setStatus:setStatus,
  showErr:showErr,hideErr:hideErr,intake:intake,decode:decode,decodeMsg:decodeMsg,fitSize:fitSize,
  newCanvas:newCanvas,freeCanvas:freeCanvas,toBlob:toBlob,encodeMsg:encodeMsg,save:save,zip:zip,paintBg:paintBg,
  MAX_FILE:MAX_FILE,MAX_PIXELS:MAX_PIXELS,MAX_SIDE:MAX_SIDE,MAX_AREA:MAX_AREA
};
})();
