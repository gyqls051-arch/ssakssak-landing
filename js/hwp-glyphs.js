/* 한글→PDF 빠진 글자 찾기 (hwp-pdf.html)
   변환 엔진은 등록된 글꼴 어디에도 없는 글자를 말없이 뺀다. 그래서
   1) 모든 글자를 빈 네모로 가진 글꼴(SsakMissing)을 메모리에서 만들어 맨 뒤에 등록한다.
   2) 나온 PDF 에 그 글꼴이 쓰였으면, 쓰인 글자가 곧 빠질 뻔한 글자다.
   3) 그 글자가 있는 대체 글꼴만 vendor/fonts/fallback 에서 받아 다시 변환한다.
      자주 나오는 원문자·단위·가운뎃점(COMMON)은 두 번 변환하지 않게 처음부터 넣는다.
   4) 그래도 남은 글자는 네모로 찍히고, 몇 쪽의 어떤 글자인지 돌려준다.
   글꼴 파일 말고는 아무것도 주고받지 않는다. 문서와 글자는 브라우저 안에만 있다. */
(function(root){
"use strict";
function build(name,ranges){ // ranges [[from,to],...]
  var n=1;ranges.forEach(function(r){n+=r[1]-r[0]+1;});
  function buf(len){var b=new Uint8Array(len);return {b:b,v:new DataView(b.buffer)};}
  // 네모 글리프(바깥+안쪽 윤곽)
  var out=[[40,0],[40,700],[460,700],[460,0]],inn=[[90,50],[410,50],[410,650],[90,650]]; /* 반 칸 글자 자리에도 들어가게 좁게 */
  var g=[];function s(x){g.push((x>>8)&255,x&255);}
  s(2);s(40);s(0);s(460);s(700);s(3);s(7);s(0);var i;for(i=0;i<8;i++)g.push(1);
  var pts=out.concat(inn),px=0,py=0;pts.forEach(function(p){s(p[0]-px);px=p[0];});pts.forEach(function(p){s(p[1]-py);py=p[1];});
  while(g.length%4)g.push(0);
  var gl=g.length,glyf=new Uint8Array(gl*n);for(i=0;i<n;i++)glyf.set(g,i*gl);
  var loca=buf(4*(n+1));for(i=0;i<=n;i++)loca.v.setUint32(i*4,i*gl);
  var hmtx=buf(4+2*(n-1));hmtx.v.setUint16(0,1000);hmtx.v.setInt16(2,40);for(i=1;i<n;i++)hmtx.v.setInt16(2+2*i,40);
  var cm=buf(12+16+12*ranges.length);cm.v.setUint16(2,1);cm.v.setUint16(4,3);cm.v.setUint16(6,10);cm.v.setUint32(8,12);
  cm.v.setUint16(12,12);cm.v.setUint32(16,16+12*ranges.length);cm.v.setUint32(24,ranges.length);
  var gid=1;ranges.forEach(function(r,k){var o=28+12*k;cm.v.setUint32(o,r[0]);cm.v.setUint32(o+4,r[1]);cm.v.setUint32(o+8,gid);gid+=r[1]-r[0]+1;});
  var head=buf(54);head.v.setUint32(0,0x10000);head.v.setUint32(12,0x5F0F3CF5);head.v.setUint16(16,3);head.v.setUint16(18,1000);head.v.setInt16(36,40);head.v.setInt16(40,460);head.v.setInt16(42,700);head.v.setUint16(46,8);head.v.setInt16(48,2);head.v.setInt16(50,1);
  var hhea=buf(36);hhea.v.setUint32(0,0x10000);hhea.v.setInt16(4,880);hhea.v.setInt16(6,-120);hhea.v.setUint16(10,1000);hhea.v.setInt16(12,40);hhea.v.setInt16(14,540);hhea.v.setInt16(16,460);hhea.v.setInt16(18,1);hhea.v.setUint16(34,1);
  var maxp=buf(32);maxp.v.setUint32(0,0x10000);maxp.v.setUint16(4,n);maxp.v.setUint16(6,8);maxp.v.setUint16(8,2);maxp.v.setUint16(14,2);
  var os2=buf(78);os2.v.setInt16(2,1000);os2.v.setUint16(4,400);os2.v.setUint16(6,5);os2.v.setUint16(62,0x40);os2.v.setInt16(68,880);os2.v.setInt16(70,-120);os2.v.setUint16(74,880);os2.v.setUint16(76,120);
  var post=buf(32);post.v.setUint32(0,0x30000);
  var names=[[1,name],[2,'Regular'],[4,name],[6,name]],str=[];names.forEach(function(x){x.o=str.length;for(var c=0;c<x[1].length;c++)str.push(0,x[1].charCodeAt(c));});
  var nm=buf(6+12*names.length+str.length);nm.v.setUint16(2,names.length);nm.v.setUint16(4,6+12*names.length);
  names.forEach(function(x,k){var o=6+12*k;nm.v.setUint16(o,3);nm.v.setUint16(o+2,1);nm.v.setUint16(o+4,0x409);nm.v.setUint16(o+6,x[0]);nm.v.setUint16(o+8,x[1].length*2);nm.v.setUint16(o+10,x.o);});nm.b.set(str,6+12*names.length);
  var T=[['OS/2',os2.b],['cmap',cm.b],['glyf',glyf],['head',head.b],['hhea',hhea.b],['hmtx',hmtx.b],['loca',loca.b],['maxp',maxp.b],['name',nm.b],['post',post.b]];
  var off=12+16*T.length,tot=off;T.forEach(function(t){tot+=(t[1].length+3)&~3;});
  var f=buf(tot);f.v.setUint32(0,0x10000);f.v.setUint16(4,T.length);f.v.setUint16(6,128);f.v.setUint16(8,3);f.v.setUint16(10,T.length*16-128);
  T.forEach(function(t,k){var o=12+16*k;for(var c=0;c<4;c++)f.b[o+c]=t[0].charCodeAt(c);f.v.setUint32(o+8,off);f.v.setUint32(o+12,t[1].length);f.b.set(t[1],off);off+=(t[1].length+3)&~3;});
  return f.b;
}

/* 띄어쓰기·조절 문자처럼 그릴 것이 없는 글자는 뺀다 */
var BMP=[[0x21,0x7e],[0xa1,0xac],[0xae,0x115e],[0x1161,0x167f],[0x1681,0x180a],[0x180f,0x1fff],[0x2010,0x2027],[0x2030,0x205e],
  [0x2070,0x2fff],[0x3001,0x3163],[0x3165,0xd7ff],[0xe000,0xfdff],[0xfe10,0xfefe],[0xff00,0xff9f],[0xffa1,0xffef]];
var ASTRAL=[[0x10000,0x100ff],[0x1d400,0x1d7ff],[0x1f000,0x1fbff],[0x20000,0x2ebff]];
var REST=[[0x2f800,0x2fa1f],[0x30000,0x323af],[0xf0000,0xf0fff]]; /* 0xf0000~ = 한컴 글꼴 전용 기호 */
var NAME='SsakMissing',DIR='vendor/fonts/fallback/';
var COMMON=['SsakSymbols-Regular.ttf','SsakMarks-Regular.ttf','SsakOperators-Regular.ttf'];
var probes=null,index=null,ready={}; /* ready: 이 화면에서 이미 받은 대체 글꼴 */

/* PDF 를 쪽별로 따라가 SsakMissing 글꼴로 찍힌 글자를 모은다 → {글자:[쪽,…]} */
function findMissing(pdf){
  var s='',i;
  for(i=0;i<pdf.length;i+=8192)s+=String.fromCharCode.apply(null,pdf.subarray(i,i+8192));
  var found={};
  if(s.indexOf('+'+NAME)<0)return found;
  var offs={},x=+/startxref\s+(\d+)\s+%%EOF\s*$/.exec(s)[1];
  var rows=s.slice(x,s.indexOf('trailer',x)).split('\n'),num=0;
  rows.forEach(function(r){
    var h=/^(\d+) (\d+)\s*$/.exec(r),e=/^(\d{10}) \d{5} ([nf])/.exec(r);
    if(e){if(e[2]==='n')offs[num]=+e[1];num++;}else if(h)num=+h[1];
  });
  function dict(n){var a=offs[n],b=s.indexOf('endobj',a),c=s.indexOf('stream',a);return s.slice(a,c>0&&c<b?c:b);}
  function chars(n){
    var a=s.indexOf('stream',offs[n]),t=s.slice(a,s.indexOf('endstream',a)),out=[];
    (t.match(/<[0-9A-Fa-f]+> <[0-9A-Fa-f]+>/g)||[]).forEach(function(p){
      var h=/> <(.+)>/.exec(p)[1],u='';
      for(var k=0;k+4<=h.length;k+=4)u+=String.fromCharCode(parseInt(h.substr(k,4),16));
      if(u!=='\uffff')out.push(u); /* ffff = 글꼴마다 들어 있는 0번 글리프 */
    });
    return out;
  }
  var page=0;
  (function walk(n){
    var d=dict(n);
    if(/\/Type\s*\/Pages\b/.test(d)){(/\/Kids\s*\[([^\]]*)\]/.exec(d)[1].match(/\d+(?= 0 R)/g)||[]).forEach(walk);return;}
    page++;
    var seen={},todo=[n];seen[n]=1;
    while(todo.length){
      d=dict(todo.pop()).replace(/\/Parent\s+\d+ 0 R/g,'');
      if(d.indexOf('+'+NAME)>=0){
        var m=/\/ToUnicode (\d+) 0 R/.exec(d);
        if(m)chars(m[1]).forEach(function(c){var l=found[c]=found[c]||[];if(l[l.length-1]!==page)l.push(page);});
        continue;
      }
      (d.match(/\d+(?= 0 R)/g)||[]).forEach(function(r){if(!seen[r]){seen[r]=1;todo.push(r);}});
    }
  })(+/\/Pages (\d+) 0 R/.exec(s)[1]);
  return found;
}
function covers(font,cp){return font.ranges.some(function(r){return cp>=r[0]&&cp<=r[1];});}

/* base: 문서에 쓸 글꼴(Uint8Array) 목록. fetchFont(url): 글꼴을 받아 Uint8Array 로 준다. stop(): 취소됐으면 오류를 던진다 */
function convert(engine,bytes,base,fetchFont,onStatus,stop){
  if(!probes)probes=[build(NAME,BMP),build(NAME+'B',ASTRAL),build(NAME+'C',REST)];
  function get(names){
    return Promise.all(names.filter(function(n){return !ready[n];}).map(function(n){
      return fetchFont(DIR+n).then(function(b){ready[n]=b;});
    }));
  }
  function run(){
    if(stop)stop();
    engine.clearPdfFonts();
    base.concat(Object.keys(ready).map(function(n){return ready[n];}),probes).forEach(function(f){engine.registerPdfFont(f);});
    return new Promise(function(res){setTimeout(function(){res(engine.hwpToPdf(bytes));},30);}).then(function(pdf){return {pdf:pdf,missing:findMissing(pdf)};});
  }
  return get(COMMON).catch(function(){}).then(run).then(function(first){
    var cps=[];
    Object.keys(first.missing).forEach(function(t){for(var c of t)cps.push(c.codePointAt(0));});
    if(!cps.length)return first;
    if(onStatus)onStatus();
    return (index?Promise.resolve(index):fetch(DIR+'index.json').then(function(r){
      if(!r.ok)throw new Error('index');return r.json();
    })).then(function(j){
      index=j;
      var need=j.fonts.filter(function(f){return !ready[f.file]&&cps.some(function(c){return covers(f,c);});}).map(function(f){return f.file;});
      return need.length?get(need).then(run):first;
    }).catch(function(){first.offline=true;return first;}); /* 대체 글꼴을 못 받아도 변환 결과와 빠진 글자 안내는 남긴다 */
  });
}

/* [{text,pages}] → 사람이 읽을 안내 */
function pagesText(p){
  var out=[],i,j;
  for(i=0;i<p.length;i=j+1){j=i;while(j+1<p.length&&p[j+1]===p[j]+1)j++;out.push(j>i+1?p[i]+'~'+p[j]:p.slice(i,j+1).join(', '));}
  return (out.length>6?out.slice(0,6).join(', ')+' 등 '+p.length:out.join(', '))+'쪽';
}
function describe(missing){
  var groups={},keys=Object.keys(missing);
  keys.forEach(function(t){
    var own=/[\uE000-\uF8FF]|[\uDB80-\uDBFF][\uDC00-\uDFFF]/.test(t),k=missing[t].join(',');
    var g=groups[k]=groups[k]||{pages:missing[t],chars:[],own:0};
    if(own)g.own++;else g.chars.push(t);
  });
  var lines=Object.keys(groups).map(function(k){return groups[k];}).sort(function(a,b){return a.pages[0]-b.pages[0];}).map(function(g){
    var a=[];
    if(g.chars.length)a.push(g.chars.slice(0,20).join(' ')+(g.chars.length>20?' 등 '+g.chars.length+'자':''));
    if(g.own)a.push('글꼴 전용 기호 '+g.own+'가지');
    return pagesText(g.pages)+': '+a.join(', ');
  });
  return {count:keys.length,lines:lines.length>8?lines.slice(0,8).concat('그 밖에 '+(lines.length-8)+'곳이 더 있어요'):lines};
}
var api={convert:convert,describe:describe,findMissing:findMissing,_build:build,_ranges:[BMP,ASTRAL,REST]};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.SsakGlyphs=api;
})(typeof self!=='undefined'?self:this);
