// 문제 신고 본문을 평문으로 다듬고 경로·연락처·토큰을 가리는 서버 쪽 규칙.
// 브라우저도 같은 의도로 한 번 가리고, 서버가 저장 전에 다시 한 번 가린다.
const FILE_EXTENSIONS = '(?:7z|avi|bmp|csv|dll|doc|docx|exe|flac|gif|hwp|hwpx|jpeg|jpg|json|log|m4a|mkv|mov|mp3|mp4|msi|ogg|pdf|png|ppt|pptx|rar|srt|tar|txt|wav|webm|webp|xls|xlsx|zip|aep|ai|bat|cfg|html|ini|js|lnk|mogrt|prproj|psd|py|tmp|ts)';
const FILE_NAME_RE = new RegExp(
  '(^|[^\\w\\/.-])([\\w가-힣ㄱ-ㅎㅏ-ㅣ ().+~@-]{1,100}?\\.' + FILE_EXTENSIONS + ')(?![\\w가-힣])',
  'gi'
);
const EMAIL_MASK_RE = /(^|[^\p{L}\p{N}])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}\p{N}]{2,}/gu;

function textLength(value) {
  return Array.from(String(value)).length;
}

function truncateChars(value, max) {
  return Array.from(String(value)).slice(0, max).join('');
}

function normalizePlainText(value, max) {
  if (typeof value !== 'string') return '';
  let s = value.replace(/\r\n?/g, '\n');
  if (typeof s.normalize === 'function') s = s.normalize('NFC');
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  s = s.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '');
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/\n[ \t]+/g, '\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  return truncateChars(s.trim(), max);
}

function normalizeSingleLine(value, max) {
  if (typeof value !== 'string') return '';
  let s = normalizePlainText(value, max);
  s = s.replace(/\s+/g, ' ').trim();
  return truncateChars(s, max);
}

// 경로는 시작부터 끝까지 한 번에 가린다. 확장자 뒤에 경로 구분자가 더 없으면 거기서 끝내고,
// 그 밖에는 공백이 든 폴더명일 수 있으므로 줄(또는 큰따옴표) 끝까지 더 가린다.
function pathEnd(piece, bodyStart) {
  // 뒤 문장의 https 주소와 TCP/IP 같은 대문자 약어는 경로 구분자로 세지 않는다.
  const ordinary = /(?<![^\s])(?:https?:\/\/[^\s\\]+|[A-Z]{1,4}\/[A-Z]{1,4}(?![A-Za-z0-9_.\\/]))/g;
  const extension = new RegExp('\\.' + FILE_EXTENSIONS + '(?![A-Za-z0-9_]|\\.[A-Za-z0-9])', 'gi');
  let match;
  extension.lastIndex = bodyStart;
  while ((match = extension.exec(piece))) {
    if (!/[\\/]/.test(piece.slice(extension.lastIndex).replace(ordinary, ''))) return extension.lastIndex;
  }
  return bodyStart + piece.slice(bodyStart).replace(/[\s.,;:!?)\]}'’]+$/, '').length;
}

function maskPathsInPiece(piece) {
  const startRe = /(?<![A-Za-z0-9])[A-Za-z]:[\\/]|(?<![A-Za-z0-9_\\])\\\\(?=[^\\\s])|(?<!(?:https?|ftp|wss?):|[A-Za-z0-9_\/])\/\/(?=[^\/\s]+\/)|(?<![^\s'(=\[])\/(?:home|Users)\//g;
  let out = '';
  let from = 0;
  let match;
  while ((match = startRe.exec(piece))) {
    out += piece.slice(from, match.index) + '[경로 가림]';
    from = pathEnd(piece, startRe.lastIndex);
    startRe.lastIndex = from;
  }
  return out + piece.slice(from);
}

function maskSensitiveText(value) {
  if (typeof value !== 'string' || !value) return '';

  let s = value;

  // 이메일과 URL 안의 로그인 값·민감한 질의 값.
  s = s.replace(/\b((?:https?|ftp):\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[로그인 값 가림]@');
  s = s.replace(EMAIL_MASK_RE, '$1[이메일 가림]');
  s = s.replace(/([?&](?:access_token|api_key|apikey|auth|auth_token|client_secret|code|id_token|key|password|passwd|pwd|refresh_token|session|sessionid|sid|sig|signature|state|token)=)(?!\[값 가림\])[^\s&#]+/gi, '$1[값 가림]');

  // 전화번호. 국제형, 휴대폰, 지역 번호 순으로 가린다.
  s = s.replace(/(^|\D)\+\d{1,3}(?:[ -]\d{1,4}){2,4}(?!\d)/g, '$1[전화번호 가림]');
  s = s.replace(/(^|\D)01[016789][ -]?\d{3,4}[ -]?\d{4}(?!\d)/g, '$1[전화번호 가림]');
  s = s.replace(/(^|\D)0\d{1,2}[ -]?\d{3,4}[ -]?\d{4}(?!\d)/g, '$1[전화번호 가림]');

  // Windows·UNC·홈 폴더 경로. 큰따옴표와 줄바꿈은 경로 이름에 못 쓰므로 거기서 끊는다.
  s = s.split(/(["“”\r\n])/).map(maskPathsInPiece).join('');

  // 흔한 파일 이름은 내용 없이도 개인정보가 될 수 있으므로 확장자까지 포함해 가린다.
  s = s.replace(FILE_NAME_RE, '$1[파일 이름 가림]');

  // 토큰처럼 보이는 값. 긴 해시·세션 값도 진단값보다 사생활 위험이 크므로 가린다.
  s = s.replace(/\bBearer\s+[^\s,;]+/gi, '[토큰 가림]');
  s = s.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, '[토큰 가림]');
  s = s.replace(/\b(?:sk|pk|xox[baprs]|ghp|gho|ghu|github_pat|ya29|AIza|AKIA|ASIA)[A-Za-z0-9_-]{8,}\b/g, '[토큰 가림]');
  s = s.replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[토큰 가림]');

  return s;
}

module.exports = {
  maskSensitiveText,
  normalizePlainText,
  normalizeSingleLine,
  textLength,
  truncateChars,
};
