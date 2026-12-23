# 한글뷰어 Liberation Sans 글꼴 소스 (v0.2.0~v0.2.6)

이 묶음은 설치 파일이 아니라 라이선스 소스만 담는다. 공개 위치는 별도 소스 전용 페이지(`https://www.ssakkimchi.com/sources/viewer/`)이며 앱 다운로드·업데이트 경로가 아니다.

## 파일

- `liberation-1.7-fonts-b72da688058b451a9aef8baf0fc1d4ddc49060e5.tar.gz` — 2,946,383바이트, SHA-256 `ad2a32a3b44777dd08ae0b5479fa7d7febfcf93d1cc17deb69a731db07eac941`.
  - liberationfonts/liberation-1.7-fonts 커밋 `b72da688058b451a9aef8baf0fc1d4ddc49060e5`의 공식 tar.gz.
  - FontForge SFD 원본 16개, 빌드 스크립트(`scripts/`, `Makefile`), 라이선스(`COPYING`, `License.txt`) 포함. TTF 실행 파일은 들어 있지 않다.
- `presetShapeDefinitions.xml` — 538,972바이트, SHA-256 `eaff19f4405b3be6822428c96ef46cc685499217366fd58e5e63a5a24739f02f`.
  - `@silurus/ooxml@0.91.2`에 컴파일된 도형 프리셋 원문(LibreOffice/core 커밋 `500a70ba19d9c1207fd9121531950e55a70fd940`). MPL-2.0, 전문은 `MPL-2.0.txt`. 보충 자료.
- `LIBERATION_FONTS_LICENSE.txt` — 다음 빌드와 소스 페이지에 쓸 고지 초안(기존 문구에서 소스 위치만 소스 전용 페이지로 바꿈; 라이선스 전문은 그대로).
- `TTF-SHA256SUMS.txt` — 뷰어가 번들한 LiberationSans TTF 4개의 SHA-256.
- `SOURCES-MANIFEST.tsv` — 버전 v0.2.0~v0.2.6별 PDF.js 버전·TTF 해시·과거 고지/소스 상태.
- `INSTALLER-VERIFICATION.tsv` — 로컬에 있던 실제 배포 설치 파일(v0.2.2·v0.2.4)의 app.asar에서 TTF 4개를 꺼내 해시가 같은지 확인한 기록.
- `SHA256SUMS.txt` — 이 폴더 파일의 SHA-256(자기 자신 제외).

## 대응 근거

1. v0.2.0은 `package-lock.json`의 `pdfjs-dist@6.1.200`, v0.2.1~v0.2.6은 `pdfjs-dist@6.3.289`로 고정되어 있다. 내려받은 npm tar의 SHA-512가 두 태그의 lock `integrity`와 일치했다.
2. v0.2.0~v0.2.6 모든 태그의 `scripts/copy-pdfjs-assets.mjs`가 `pdfjs-dist/standard_fonts`를 빌드의 public 폴더로 복사한다(`standard_fonts` 복사 확인).
3. 6.1.200과 6.3.289 tar에서 꺼낸 `LiberationSans-{Bold,BoldItalic,Italic,Regular}.ttf` 4개는 버전 사이 해시가 모두 같고, SHA-256은 `TTF-SHA256SUMS.txt`와 같다.
4. 소스 tar 안 `src/LiberationSans-*.sfd` 4개의 헤더는 `Version: 1.07.4`, `Copyright (c) 2007 Red Hat, Inc. ...`, 각 TTF의 이름/저작권과 일치한다. TTF에도 `Version 1.07.4`가 들어 있다.
5. 이 소스 tar의 파일명·크기·SHA-256은 뷰어 `scripts/compliance-lib.mjs`의 `LIBERATION` 상수(릴리스 workflow가 요구하는 값)와 정확히 같다.
6. 로컬의 실제 배포 설치 파일 v0.2.2(98,440,005바이트, SHA-256 `af64e69d…`)와 v0.2.4(109,918,639바이트, SHA-256 `32577ea8…`)를 실행하지 않고 7-Zip·asar로 읽기 추출했다. 두 설치본의 `resources/app.asar` 안 `out/renderer/pdfjs/standard_fonts`에 든 LiberationSans TTF 4개 해시가 위 TTF 해시와 4개 모두 일치했다. 나머지 버전 설치는 로컬에 없어 package-lock·copy 스크립트·동일 TTF 해시로 확인했다(`INSTALLER-VERIFICATION.tsv`).
7. Fedora의 1.07.4 tar는 커밋보다 앞선 판이라 대체 자료로 쓰지 않았다. FontForge로 다시 빌드해 TTF 바이트를 대조하지는 않았으므로, 이 묶음의 대응 근거는 위 버전·저작권·해시·원문 소스·실제 설치본 TTF 추출 확인까지다.

## 버전별 과거 상태

- v0.2.0: PDF.js standard_fonts를 빌드에 복사했지만 태그에 `THIRD_PARTY_NOTICES.txt`·`LEGAL_REVIEW.md`가 없고 소스 고지·자산이 없었다.
- v0.2.1·v0.2.2: 고지와 미해결 검토 항목은 있으나 별도 소스 자산이 없었다.
- v0.2.3~v0.2.6: release workflow가 같은 소스 tar를 자산으로 올리게 되어 있었지만, 공개 릴리스 API가 0이고 자산 URL이 404라 실제로는 비공개 초안에만 있었다. 이 페이지가 v0.2.0~v0.2.6 전체를 함께 덮는다.
