/* HEIC 한 장을 RGBA 화소로 푼다. 코덱(libheif.js, libheif.wasm)은 따로 된 파일이라 바꿔 끼울 수 있다.
   바꾸는 방법: js/vendor/libheif-1.23.7/README.txt */
'use strict';
var CODEC='vendor/libheif-1.23.7/';
importScripts(CODEC+'libheif.js');
self.onmessage=function(e){
  libheif({locateFile:function(f){return CODEC+f;}}).then(function(codec){
    var images=new codec.HeifDecoder().decode(new Uint8Array(e.data));
    if(!images.length)throw new Error('DECODE_FAIL');
    var img=images.filter(function(i){return i.is_primary();})[0]||images[0];
    var w=img.get_width(),h=img.get_height(),out={width:w,height:h,data:new Uint8ClampedArray(w*h*4)};
    img.display(out,function(done){
      if(!done)self.postMessage({error:'DECODE_FAIL'});
      else self.postMessage({width:w,height:h,count:images.length,pixels:out.data.buffer},[out.data.buffer]);
    });
  }).catch(function(err){self.postMessage({error:String(err&&err.message||err)});});
};
