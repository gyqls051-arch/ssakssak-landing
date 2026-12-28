# 싹싹김치 공식 홈페이지

무료 윈도우 프로그램과 웹 도구를 소개하고 배포하는 [www.ssakkimchi.com](https://www.ssakkimchi.com)의 소스입니다.
빌드 과정이 없는 정적 사이트이고 Vercel에 배포합니다.

## 구성

- `index.html`: 홈
- `archive.html`: 자료실. 프로그램과 웹 도구 전체 목록
- 프로그램 소개: `video-downloader.html`, `player.html`, `compressor.html`, `hangeul-viewer.html`, `capture.html`, `macro.html`, `window-split.html`, `chord-analyzer.html`
- 웹 도구: PDF, 이미지, QR, 실수령액 계산기 등. 넣은 파일은 서버로 보내지 않고 브라우저 안에서 처리합니다.
- `api/`, `report.html`: 문제 신고
- `ssak.css`, `ssak.js`, `js/`: 공용 스타일과 스크립트
- `promo.json`: 앱에 보이는 배너 설정
- `terms.html`: 이용약관

## 수정할 때

- 페이지는 HTML 파일을 직접 고칩니다. `tools/gen_pages.py`를 실행하면 완성된 페이지가 옛 내용으로 덮이니 쓰지 않습니다.
- 다운로드 단추는 각 저장소의 `releases/latest/download/` 아래 고정된 파일 이름으로 연결됩니다. 릴리스 파일 이름을 바꾸면 링크가 끊깁니다.
- 새 페이지를 더하면 자료실과 `sitemap.xml`도 같이 고칩니다.

## 라이선스

함께 넣은 라이브러리의 고지는 `THIRD_PARTY_NOTICES.txt`와 `LICENSES/`에 있습니다.
