싹싹김치 HEIC 변환기에 쓰는 코덱과 바꿔 끼우는 방법
====================================================

들어 있는 것
  libheif.js, libheif.wasm = libheif 1.23.7 + libde265 1.1.3 (둘 다 LGPL-3.0-or-later)
  고치지 않은 공식 소스를 emscripten 4.0.23 으로 빌드했습니다. build.sh 가 그때 쓴 스크립트입니다.
  libheif.js    sha256 68167b500793c01c75228c374edaad7471c46889684f338c4cc9e9c2ae0be417
  libheif.wasm  sha256 c69c495de33b14549c43fa46177ff558bd60160b0ce56ca3a7371da73314c53d

소스
  한 번에 받기(아래 두 소스 묶음, build.sh, 이 안내): https://www.ssakkimchi.com/js/vendor/libheif-1.23.7-sources.zip
  공식 배포처:
  https://github.com/strukturag/libheif/releases/download/v1.23.7/libheif-1.23.7.tar.gz
    sha256 f7483e818503ea6224c8863e4a56ac02c7089021a98472c811c12aa19faf2475
  https://github.com/strukturag/libde265/releases/download/v1.1.3/libde265-1.1.3.tar.gz
    sha256 554228bd17788c99a7e63b37ab5634722190e6e2bf60c1dcb01cef328e133905
  라이선스 전문: https://www.ssakkimchi.com/LICENSES/libheif-LGPL-3.0.txt
                 https://www.ssakkimchi.com/LICENSES/libde265-LGPL-3.0.txt
  실행에 쓰는 emscripten, musl, libc++ 의 고지: https://www.ssakkimchi.com/LICENSES/emscripten-runtime.txt

직접 빌드하기
  1. emsdk 4.0.23, cmake, ninja 를 준비합니다.
     git clone https://github.com/emscripten-core/emsdk && cd emsdk
     ./emsdk install 4.0.23 && ./emsdk activate 4.0.23 && source ./emsdk_env.sh
  2. build.sh 옆에 위의 두 소스 묶음을 두고 bash build.sh 를 실행합니다.
     Windows 에서는 Git Bash 로 실행합니다. python3 이 없거나 Microsoft Store 안내만 뜨면
     먼저 export EMSDK_PYTHON=python 을 실행합니다(python.exe 의 전체 경로를 적어도 됩니다).
     중간 파일은 임시 폴더에 새로 만든 전용 폴더에만 두고, 끝나면 그 폴더만 지웁니다.
     소스를 고쳤다면 묶음을 다시 만들고 build.sh 안의 sha256 을 새 값으로 바꿉니다.
  3. out 폴더에 libheif.js 와 libheif.wasm 이 생깁니다.

바꿔 끼우기 (고친 코덱으로 변환기를 쓰는 방법)
  변환기는 이 폴더의 두 파일을 이름으로만 불러오고, 서명이나 해시로 막지 않습니다.
  방법 1. 크롬에서 바로
    변환기 페이지에서 F12 를 누르고 Sources > Overrides 에서 빈 폴더를 고릅니다.
    그 안에 www.ssakkimchi.com/js/vendor/libheif-1.23.7/ 폴더를 만들어 새 두 파일을 넣고 새로고침합니다.
  방법 2. 내 PC 에 사본을 두고
    아래 파일을 같은 폴더 구조로 저장하고 두 파일을 바꾼 뒤, 그 폴더에서 python -m http.server 를 실행해
    http://localhost:8000/heic.html 을 엽니다.
      heic.html, ssak.css, ssak.js, js/heic-worker.js, js/vendor/libheif-1.23.7/libheif.js, libheif.wasm
  이 사용을 위해 변환기를 고치거나, 고친 코덱을 살펴보려고 분석하는 것을 막지 않습니다.

새 코덱이 갖춰야 할 것
  libheif.js 는 전역 함수 libheif(옵션) 를 두고, 부르면 Promise 로 모듈을 돌려줍니다.
  모듈의 HeifDecoder().decode(바이트) 가 이미지 목록을 주고, 각 이미지에
  get_width(), get_height(), is_primary(), display(그림, 콜백) 이 있어야 합니다.
  libheif 공식 post.js 를 넣어 빌드하면 그대로 갖춰집니다.
