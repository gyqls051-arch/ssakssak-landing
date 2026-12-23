#!/bin/bash
# 싹싹김치 HEIC 변환기의 코덱(libheif.js, libheif.wasm)을 공식 소스에서 만든다.
# 준비: emsdk 4.0.23 (https://github.com/emscripten-core/emsdk), cmake, ninja
#   ./emsdk install 4.0.23 && ./emsdk activate 4.0.23 && source ./emsdk_env.sh
# 사용: bash build.sh   (이 파일 옆에 두 소스 묶음이 있어야 한다. 결과는 out/)
# Windows Git Bash 에서 python3 이 없거나 스토어 안내만 뜨면: export EMSDK_PYTHON=python (또는 python.exe 의 전체 경로)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
HERE="$PWD"
OUT="${OUT:-$HERE/out}"
HEIF=libheif-1.23.7; DE265=libde265-1.1.3
sha256sum -c - <<SUMS
f7483e818503ea6224c8863e4a56ac02c7089021a98472c811c12aa19faf2475  $HEIF.tar.gz
554228bd17788c99a7e63b37ab5634722190e6e2bf60c1dcb01cef328e133905  $DE265.tar.gz
SUMS
# Windows 의 emsdk 에는 bash 용 emcc 가 없어서 파이썬 파일을 바로 부른다
: "${EMSDK:?emsdk_env.sh 를 먼저 읽어 주세요}"
PY="${EMSDK_PYTHON:-python3}"; EM="$EMSDK/upstream/emscripten"
"$PY" -c "" 2>/dev/null || { echo "파이썬을 실행하지 못했습니다: $PY (export EMSDK_PYTHON=python 처럼 정해 주세요)"; exit 1; }
emcc(){ "$PY" "$EM/emcc.py" "$@"; }
emcmake(){ "$PY" "$EM/emcmake.py" "$@"; }
emcc --version | head -1 | grep -q "4\.0\.23" || { echo "emsdk 4.0.23 이 필요합니다"; exit 1; }
# 작업 폴더는 늘 새로 만들고, 여기서 만든 그 폴더만 끝날 때 지운다. 바깥에서 준 WORK 나 이미 있는 폴더는 쓰지 않는다
WORK=""
WORK="$(mktemp -d "${TMPDIR:-/tmp}/ssak-heic.XXXXXXXX")"
[ -n "$WORK" ] && [ -d "$WORK" ] || { echo "작업 폴더를 만들지 못했습니다"; exit 1; }
trap 'cd "$HERE"; rm -rf -- "${WORK:?}"' EXIT
mkdir -p "$OUT"; OUT="$(cd "$OUT" && pwd)"; cd "$WORK"
tar xzf "$HERE/$DE265.tar.gz"; tar xzf "$HERE/$HEIF.tar.gz"
# 소스 폴더 위치가 결과에 남지 않게 한다
MAP="-ffile-prefix-map=$(pwd -W 2>/dev/null || pwd)=."

emcmake cmake -G Ninja -S $DE265 -B de265 -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DENABLE_SDL=OFF -DENABLE_DECODER=OFF -DENABLE_ENCODER=OFF -DENABLE_SHERLOCK265=OFF -DENABLE_SIMD=OFF \
  -DCMAKE_CXX_FLAGS="$MAP" -DCMAKE_C_FLAGS="$MAP" -DCMAKE_INSTALL_PREFIX="$PWD/prefix"
cmake --build de265; cmake --install de265

emcmake cmake -G Ninja -S $HEIF -B heif -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
  -DENABLE_MULTITHREADING_SUPPORT=OFF -DENABLE_PLUGIN_LOADING=OFF -DWITH_GDK_PIXBUF=OFF -DWITH_EXAMPLES=OFF -DBUILD_TESTING=OFF \
  -DLIBDE265_INCLUDE_DIR="$PWD/prefix/include" -DLIBDE265_LIBRARY="$PWD/prefix/lib/libde265.a" \
  -DCMAKE_CXX_FLAGS="$MAP" -DCMAKE_C_FLAGS="$MAP"
cmake --build heif --target heif

# 내보낼 함수: 공식 build-emscripten.sh 와 같은 규칙(heif_*, de265_*)
"$EMSDK/upstream/bin/llvm-nm" heif/libheif/libheif.a --format=just-symbols | tr -d '\r' \
  | grep "^heif_\|^de265_" | grep "[^:]$" | sort -u | sed 's/^/_/' > exports.txt
printf '_free\n_malloc\n_memcpy\n' >> exports.txt

# 공식 빌드와 다른 점: 코드를 문자열로 실행하지 않고(DYNAMIC_EXECUTION=0), wasm 을 따로 된 파일로 받는다
emcc -Wl,--whole-archive heif/libheif/libheif.a -Wl,--no-whole-archive prefix/lib/libde265.a \
  -sEXPORTED_FUNCTIONS=@exports.txt -sMODULARIZE -sEXPORT_NAME=libheif -sENVIRONMENT=web,worker \
  -sALLOW_MEMORY_GROWTH -sDYNAMIC_EXECUTION=0 -lembind --post-js $HEIF/post.js -O3 -o "$OUT/libheif.js"
cp $HEIF/COPYING "$OUT/libheif-COPYING.txt"; cp $DE265/COPYING "$OUT/libde265-COPYING.txt"
cd "$OUT"; sed -i 's/\r$//' libheif.js  # Windows 와 리눅스의 줄바꿈 차이를 없앤다
sha256sum libheif.js libheif.wasm
