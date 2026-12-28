// 문제 신고 대상 앱과 오류 종류의 서버 쪽 단일 원본.
// 브라우저 report.html 과 docs/report-link.md 도 이 값을 따라야 한다.
const APPS = Object.freeze([
  ['video-downloader', '싹싹다운로더'],
  ['chrome-downloader', '싹싹김치 크롬 비디오 다운로드'],
  ['player', '싹싹플레이어'],
  ['compressor', '싹싹압축기'],
  ['chord-analyzer', '싹싹곡분석'],
  ['hangeul-viewer', '싹싹뷰어'],
  ['capture', '싹싹캡처'],
  ['window-split', '싹싹창분할'],
  ['macro', '싹싹매크로'],
  ['blackhole', '싹싹김치 블랙홀'],
  ['web-tools', '싹싹김치 웹 도구/홈페이지'],
]);

const KINDS = Object.freeze([
  ['crash', '앱이 꺼지거나 멈춤'],
  ['install', '설치 문제'],
  ['launch', '실행 문제'],
  ['update', '업데이트 문제'],
  ['download', '다운로드 문제'],
  ['network', '인터넷 연결 문제'],
  ['file-access', '파일을 읽거나 저장하지 못함'],
  ['permission', '권한 문제'],
  ['playback', '재생 문제'],
  ['conversion', '변환 문제'],
  ['capture', '캡처/녹화 문제'],
  ['input', '입력/매크로 문제'],
  ['other', '기타'],
]);

const LIMITS = Object.freeze({
  jsonBytes: 8192,
  app: 40,
  version: 40,
  os: 80,
  kind: 40,
  what: 1500,
  error: 1500,
  contact: 120,
  fragmentTotal: 1600,
  fragmentError: 600,
  elapsedMinMs: 1200,
  elapsedMaxMs: 2 * 60 * 60 * 1000,
  retentionDays: 175,
  hourlySlots: 24,
  appHourlyReports: 3,
  appDailyReports: 20,
  dailyReports: 100,
  rateSecretMinLength: 32,
});

const VERSION_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
const UNKNOWN_VERSION = '모름';
const APP_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;

const APP_IDS = new Set(APPS.map(([id]) => id));
const KIND_IDS = new Set(KINDS.map(([id]) => id));

function isValidApp(id) {
  return typeof id === 'string' && id.length <= LIMITS.app && APP_ID_PATTERN.test(id) && APP_IDS.has(id);
}

function isValidKind(id) {
  return typeof id === 'string' && id.length <= LIMITS.kind && KIND_IDS.has(id);
}

function isValidVersion(version) {
  return typeof version === 'string' && version.length <= LIMITS.version && (version === UNKNOWN_VERSION || VERSION_PATTERN.test(version));
}

module.exports = {
  APPS,
  KINDS,
  LIMITS,
  APP_IDS,
  KIND_IDS,
  VERSION_PATTERN,
  UNKNOWN_VERSION,
  APP_ID_PATTERN,
  EMAIL_PATTERN,
  isValidApp,
  isValidKind,
  isValidVersion,
};
