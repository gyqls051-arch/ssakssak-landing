/* 한국 음력 월 시작일 표(음력 1912~2100년). lunar-javascript(js/vendor/lunar.js)는 중국 표준시(UTC+8) 기준이라
   삭(새달)이 자정 가까이면 한국 날짜와 하루, 윤달은 한 달까지 어긋난다(예: 1997년 설날은 2월 8일, 2012년 윤3월, 2017년 윤5월).
   삭과 중기의 시각을 한국 표준시(1954-03-21~1961-08-09 는 UTC+8:30, 그 밖에는 UTC+9)로 옮겨 다시 만들었다.
   2026~2028년은 js/holidays-kr.json 의 한국천문연구원 월 시작일과 모두 같다. 2051년부터는 시각 예측에 몇 분 오차가 있을 수 있다.
   한 해는 16진수 다섯 자리: 첫 자리는 윤달(0 이면 없음), 나머지는 달마다 30일이면 1인 비트(첫 달이 가장 낮은 자리). */
(function(root){
  'use strict';
  var FIRST_YEAR=1912,FIRST_DAY=Date.UTC(1912,1,18)/86400000;
  var DATA=[
    '00b2500a4b5129b00aad0056a20b6900ba971b5200d9200d2551a4d00956002b5415ad006d400da9',
    '21d9200e9260d260052700a57512b600ada006d430ea9007497169300a930052b60a5b0096d00b6a',
    '41b5400ba400b4921a9300a957152b0052d00aad5156a00db200da431d4900d4a81a9500a9600556',
    '60ab500ad5006d240ea500ea500e4a30c9600a9b715560056a00b595175200752007254164b00a4b',
    '812ab002ad0056b60b6900da900d9241b2500d25a1a4d00a56002b6615ad006d400da951d9200e92',
    '00d2630a5600a57812b600b5a006d450ec90074900693415270052b00a5b2155a0036a71b5500ba4',
    '00b4951a9300a950052d30a5d00aad915aa005d200da551d4a00d4a00a954152d0055600ab5215aa',
    '006d260ea500ea500e4a50c9600c9b0055a30ad500b69b17520075200b256164b00a4b004ab5055b',
    '0056d00b6921b5200d9271d2500d2500a4d514ad002b6005b530da900ea981d9200e9200d2660a56',
    '00a57004d6406b5006d500ec930e92006937152b0052b00a5b5155a0056a00b554174900b4981a93',
    '00a950052d60aad00ab5005aa40ba500da500d4a31a9500c957152e0055600ab5515b2006d200ea5',
    '41e4a0064a80c9700cab0055a60ad500b690075240ea500b250064b31497004ab'
  ].join('');
  var rows=[],day=FIRST_DAY;
  function push(y,m,leap){rows.push([y,m,leap,new Date(day*86400000).toISOString().slice(0,10)]);}
  for(var i=0;i<DATA.length;i+=5){
    var y=FIRST_YEAR+i/5,leapMonth=parseInt(DATA.charAt(i),16),bits=parseInt(DATA.substr(i+1,4),16),n=0;
    for(var m=1;m<=12;m++){
      for(var leap=0;leap<=(m===leapMonth?1:0);leap++){push(y,m,leap);day+=(bits>>n&1)?30:29;n++;}
    }
  }
  push(FIRST_YEAR+DATA.length/5,1,0); /* 구간 끝을 알리는 다음 달 1일 */
  /* [[음력연,음력월,윤달(0|1),'YYYY-MM-DD'],...] — SsakLunar.setTable 이 받는 모양과 같다 */
  root.SSAK_LUNAR_KR=rows;
  if(typeof module!=='undefined'&&module.exports)module.exports=rows;
})(typeof window!=='undefined'?window:globalThis);
