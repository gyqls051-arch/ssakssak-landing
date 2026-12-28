// 문제 보내기 페이지. 주소 # 값은 텍스트로만 다루고, 서버로 보내기 전에
// 경로·파일 이름·이메일·토큰처럼 보이는 글자를 미리 가려 보여 준다.
(function () {
  'use strict';

  var APP_IDS = {
    'video-downloader': true,
    'chrome-downloader': true,
    'player': true,
    'compressor': true,
    'chord-analyzer': true,
    'hangeul-viewer': true,
    'capture': true,
    'window-split': true,
    'macro': true,
    'blackhole': true,
    'web-tools': true
  };
  var KIND_IDS = {
    'crash': true,
    'install': true,
    'launch': true,
    'update': true,
    'download': true,
    'network': true,
    'file-access': true,
    'permission': true,
    'playback': true,
    'conversion': true,
    'capture': true,
    'input': true,
    'other': true
  };
  var LIMITS = {
    jsonBytes: 8192,
    version: 40,
    os: 80,
    what: 1500,
    error: 1500,
    contact: 120,
    fragmentTotal: 1600,
    fragmentError: 600,
    elapsedMinMs: 1200,
    elapsedMaxMs: 2 * 60 * 60 * 1000
  };
  var startedAt = Date.now();
  var VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;
  var UNKNOWN_VERSION = '모름';
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;
  var FILE_EXTENSIONS = '(?:7z|avi|bmp|csv|dll|doc|docx|exe|flac|gif|hwp|hwpx|jpeg|jpg|json|log|m4a|mkv|mov|mp3|mp4|msi|ogg|pdf|png|ppt|pptx|rar|srt|tar|txt|wav|webm|webp|xls|xlsx|zip|aep|ai|bat|cfg|html|ini|js|lnk|mogrt|prproj|psd|py|tmp|ts)';
  var FILE_NAME_RE = new RegExp(
    '(^|[^\\w\\/.-])([\\w가-힣ㄱ-ㅎㅏ-ㅣ ().+~@-]{1,100}?\\.' + FILE_EXTENSIONS + ')(?![\\w가-힣])',
    'gi'
  );
  var EMAIL_MASK_RE = /(^|[^\p{L}\p{N}])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}\p{N}]{2,}/gu;

  var textEncoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

  function byteLength(text) {
    if (textEncoder) return textEncoder.encode(text).length;
    return unescape(encodeURIComponent(text)).length;
  }

  function truncateChars(value, max) {
    return Array.from(String(value)).slice(0, max).join('');
  }

  function normalizePlainText(value, max) {
    if (typeof value !== 'string') return '';
    var s = value.replace(/\r\n?/g, '\n');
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
    var s = normalizePlainText(value, max);
    s = s.replace(/\s+/g, ' ').trim();
    return truncateChars(s, max);
  }

  // 경로는 시작부터 끝까지 한 번에 가린다. 확장자 뒤에 경로 구분자가 더 없으면 거기서 끝내고,
  // 그 밖에는 공백이 든 폴더명일 수 있으므로 줄(또는 큰따옴표) 끝까지 더 가린다.
  function pathEnd(piece, bodyStart) {
    // 뒤 문장의 https 주소와 TCP/IP 같은 대문자 약어는 경로 구분자로 세지 않는다.
    var ordinary = /(?<![^\s])(?:https?:\/\/[^\s\\]+|[A-Z]{1,4}\/[A-Z]{1,4}(?![A-Za-z0-9_.\\/]))/g;
    var extension = new RegExp('\\.' + FILE_EXTENSIONS + '(?![A-Za-z0-9_]|\\.[A-Za-z0-9])', 'gi');
    var match;
    extension.lastIndex = bodyStart;
    while ((match = extension.exec(piece))) {
      if (!/[\\/]/.test(piece.slice(extension.lastIndex).replace(ordinary, ''))) return extension.lastIndex;
    }
    return bodyStart + piece.slice(bodyStart).replace(/[\s.,;:!?)\]}'’]+$/, '').length;
  }

  function maskPathsInPiece(piece) {
    var startRe = /(?<![A-Za-z0-9])[A-Za-z]:[\\/]|(?<![A-Za-z0-9_\\])\\\\(?=[^\\\s])|(?<!(?:https?|ftp|wss?):|[A-Za-z0-9_\/])\/\/(?=[^\/\s]+\/)|(?<![^\s'(=\[])\/(?:home|Users)\//g;
    var out = '';
    var from = 0;
    var match;
    while ((match = startRe.exec(piece))) {
      out += piece.slice(from, match.index) + '[경로 가림]';
      from = pathEnd(piece, startRe.lastIndex);
      startRe.lastIndex = from;
    }
    return out + piece.slice(from);
  }

  function maskSensitiveText(value) {
    if (typeof value !== 'string' || !value) return '';

    var s = value;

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

  function $(id) {
    return document.getElementById(id);
  }

  function validVersion(value) {
    return value === UNKNOWN_VERSION || VERSION_RE.test(value);
  }

  function selectedText(select, fallback) {
    if (!select || !select.selectedOptions || !select.selectedOptions.length) return fallback;
    return select.selectedOptions[0].textContent;
  }

  function appLabel(id) {
    if (!id) return '아직 고르지 않음';
    return selectedText($('app'), id).replace(/^싹싹김치 /, '');
  }

  function kindLabel(id) {
    if (!id) return '잘 모르겠음';
    return selectedText($('kind'), id);
  }

  function emptyMark(id, empty) {
    $(id).classList.toggle('empty', Boolean(empty));
  }

  function secondsText(ms) {
    var seconds = Math.round((ms / 1000) * 10) / 10;
    return String(seconds).replace(/\.0$/, '') + '초';
  }

  function fieldValues() {
    return {
      app: $('app').value,
      version: normalizeSingleLine($('version').value, LIMITS.version),
      os: maskSensitiveText(normalizeSingleLine($('os').value, LIMITS.os)),
      kind: $('kind').value,
      what: maskSensitiveText(normalizePlainText($('what').value, LIMITS.what)),
      error: maskSensitiveText(normalizePlainText($('errorText').value, LIMITS.error)),
      contact: normalizeSingleLine($('contact').value, LIMITS.contact)
    };
  }

  function markdownSafeBlock(text) {
    var value = String(text || '(비어 있음)');
    var longest = 0;
    value.replace(/`+/g, function (run) {
      longest = Math.max(longest, run.length);
      return run;
    });
    var fence = '`'.repeat(Math.max(3, longest + 1));
    return fence + '\n' + value + '\n' + fence;
  }

  function fallbackText(data, forPublic) {
    var head = [
      forPublic ? '싹싹김치 문제 신고(공개용)' : '싹싹김치 문제 신고',
      '앱: ' + appLabel(data.app),
      ''
    ];
    if (!forPublic) {
      return head.concat([
        '버전: ' + (data.version || UNKNOWN_VERSION),
        '윈도우: ' + (data.os || UNKNOWN_VERSION),
        '문제 종류: ' + kindLabel(data.kind),
        '',
        '무슨 일이 있었는지:',
        data.what || '(비어 있음)',
        '',
        '오류 내용:',
        data.error || '(비어 있음)',
        '',
        '연락처: ' + (data.contact || '(비어 있음)')
      ]).join('\n');
    }
    return head.concat([
      '버전:',
      markdownSafeBlock(data.version || UNKNOWN_VERSION),
      '',
      '윈도우:',
      markdownSafeBlock(data.os || UNKNOWN_VERSION),
      '',
      '문제 종류: ' + kindLabel(data.kind),
      '',
      '공개 문의에 붙여 넣기 전에 이름·전화번호·링크가 남았는지 다시 확인해 주세요.',
      '버전·윈도우와 아래 두 칸은 코드 칸으로 넣어 링크나 이미지가 바로 그려지지 않게 했습니다.',
      '',
      '무슨 일이 있었는지:',
      markdownSafeBlock(data.what),
      '',
      '오류 내용:',
      markdownSafeBlock(data.error),
      '',
      '연락처: (공개 문의에는 적지 않음)'
    ]).join('\n');
  }

  function updateCount(id, countId, max) {
    var el = $(id);
    var count = Array.from(el.value).length;
    $(countId).textContent = count + '/' + max;
  }

  function elapsedBucket() {
    return Math.max(0, Math.floor((Date.now() - startedAt) / 500) * 500);
  }

  function envelopeFor(data) {
    return {
      app: data.app,
      version: data.version,
      os: data.os,
      kind: data.kind,
      what: data.what,
      error: data.error,
      contact: data.contact,
      website: $('website').value,
      elapsedMs: elapsedBucket()
    };
  }

  function updateAppSummary() {
    var app = $('app').value;
    if (!app) {
      $('appSummaryText').textContent = '앱을 골라 주세요';
      return;
    }
    var version = normalizeSingleLine($('version').value, LIMITS.version) || UNKNOWN_VERSION;
    var os = normalizeSingleLine($('os').value, LIMITS.os) || UNKNOWN_VERSION;
    $('appSummaryText').textContent = appLabel(app) + ' · 버전 ' + version + ' · 윈도우 ' + os;
  }

  function setAppEdit(open) {
    $('appEdit').hidden = !open;
    $('editAppInfo').setAttribute('aria-expanded', open ? 'true' : 'false');
    $('editAppInfo').textContent = open ? '접기' : '고치기';
  }

  function appInfoComplete() {
    var version = normalizeSingleLine($('version').value, LIMITS.version);
    var os = normalizeSingleLine($('os').value, LIMITS.os);
    return Boolean(APP_IDS[$('app').value] && validVersion(version) && os);
  }

  function updatePreview() {
    var data = fieldValues();
    var envelope = envelopeFor(data);
    var text = JSON.stringify(envelope, null, 2);
    if ($('payloadPreview').textContent !== text) $('payloadPreview').textContent = text;

    $('pvApp').textContent = data.app ? appLabel(data.app) : '아직 고르지 않음';
    $('pvVersion').textContent = data.version || UNKNOWN_VERSION;
    $('pvOs').textContent = data.os || UNKNOWN_VERSION;
    $('pvKind').textContent = kindLabel(data.kind);
    $('pvWhat').textContent = data.what || '아직 적지 않음';
    $('pvError').textContent = data.error || '비워 둠';
    $('pvContact').textContent = data.contact || '비워 둠';
    emptyMark('pvApp', !data.app);
    emptyMark('pvWhat', !data.what);
    emptyMark('pvError', !data.error);
    emptyMark('pvContact', !data.contact);
    $('autoValues').textContent = '빈 확인 칸은 ' + (envelope.website ? '비어 있지 않고' : '비어 있고') + ', 작성 시간은 ' + secondsText(envelope.elapsedMs) + '로 함께 갑니다.';

    var bytes = byteLength(JSON.stringify(envelope));
    $('payloadBytes').textContent = bytes + '/8192바이트';
    $('payloadBytes').classList.toggle('over-limit', bytes > LIMITS.jsonBytes);
    updateCount('what', 'whatCount', LIMITS.what);
    updateCount('errorText', 'errorCount', LIMITS.error);
    updateAppSummary();
    return { data: data, envelope: envelope };
  }

  function noteInvalid(list) {
    var box = $('hashNotes');
    if (!list.length) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.hidden = false;
    box.textContent = list.join(' ');
  }

  function readHash() {
    var notes = [];
    var raw = location.hash.replace(/^#/, '');
    if (!raw) {
      noteInvalid([]);
      return;
    }
    if (raw.length > LIMITS.fragmentTotal) {
      notes.push('주소 뒤 값이 길어 ' + LIMITS.fragmentTotal + '자까지만 읽었습니다.');
      raw = raw.slice(0, LIMITS.fragmentTotal);
    }
    var params = new URLSearchParams(raw);
    if (params.get('v') !== '1') {
      notes.push('알 수 없는 주소 형식이라 값을 채우지 않았습니다.');
      noteInvalid(notes);
      return;
    }

    var app = params.get('app') || '';
    if (APP_IDS[app]) {
      $('app').value = app;
    } else if (app) {
      notes.push('앱 값이 목록에 없어 무시했습니다.');
    }

    var version = normalizeSingleLine(params.get('av') || '', LIMITS.version);
    if (validVersion(version)) {
      $('version').value = version;
    } else if (version) {
      notes.push('버전 형식이 올바르지 않아 무시했습니다.');
    }

    var os = normalizeSingleLine(params.get('os') || '', LIMITS.os);
    if (os) $('os').value = os;

    var kind = params.get('kind') || '';
    if (KIND_IDS[kind]) {
      $('kind').value = kind;
    } else if (kind) {
      notes.push('오류 종류 값이 목록에 없어 바꾸지 않았습니다.');
    }

    var err = normalizePlainText(params.get('err') || '', LIMITS.fragmentError);
    if (err) $('errorText').value = err;

    if (app || version || os || kind || err) {
      notes.unshift('주소에서 온 값을 채웠습니다. 보내기 전에 고치거나 지울 수 있습니다.');
    }
    noteInvalid(notes);
  }

  function setBox(name, visible) {
    $(name).hidden = !visible;
  }

  function setStatus(text) {
    $('statusText').textContent = text;
  }

  function offlineNow() {
    return navigator.onLine === false;
  }

  function updateOffline() {
    setBox('offlineBox', offlineNow());
  }

  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-10000px';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (_e) { ok = false; }
    area.remove();
    done(ok);
  }

  function validate(data) {
    var problems = [];
    if (!APP_IDS[data.app]) problems.push(['app', '앱을 선택해 주세요.']);
    if (!validVersion(data.version)) problems.push(['version', '버전은 1.2.3처럼 적거나, 모르면 “모름”이라고 적어 주세요.']);
    if (!data.os) problems.push(['os', '윈도우 버전을 적거나, 모르면 “모름”이라고 적어 주세요.']);
    if (!KIND_IDS[data.kind]) problems.push(['kind', '어떤 문제에 가까운지 선택해 주세요.']);
    if (!data.what) problems.push(['what', '무슨 일이 있었는지 적어 주세요. 민감한 내용만 있으면 가려진 뒤 비어 있을 수 있습니다.']);
    if (data.contact && !EMAIL_RE.test(data.contact)) problems.push(['contact', '연락처는 이메일 형식으로 적거나 비워 두세요.']);
    return problems;
  }

  function errorMessage(code) {
    var messages = {
      rate_limited: '짧은 시간에 신고가 많아 잠시 막혔습니다. 몇 분 뒤 다시 시도하거나 내용을 복사해 GitHub 문의로 보내 주세요.',
      hourly_full: '지금은 접수가 찼습니다. 다음 시간에 다시 보내거나 내용을 복사해 두세요.',
      daily_full: '오늘은 접수가 찼습니다. 내일 다시 보내거나 내용을 복사해 두세요.',
      report_disabled: '지금은 문제 신고를 받지 않습니다. 입력한 내용은 그대로이니 복사해 두었다가 나중에 다시 확인해 주세요.',
      bad_type: '보내는 값의 형식이 맞지 않습니다. 페이지를 새로 열고 다시 적어 주세요.',
      value_too_long: '칸 하나가 정해진 길이보다 깁니다. 긴 내용을 줄여 주세요.',
      storage_unavailable: '저장소에 연결하지 못했습니다. 입력한 내용은 그대로이니 다시 보내거나 복사해 GitHub 문의로 보내 주세요.',
      too_fast: '보내기까지 시간이 너무 짧아 확인이 필요합니다. 내용을 다시 확인한 뒤 보내 주세요.',
      forbidden_site: '다른 사이트에서 온 요청으로 보여 전송하지 않았습니다.',
      json_only: '전송 형식이 맞지 않습니다.',
      too_large: '내용이 너무 깁니다. 조금 줄여 주세요.',
      bad_contact: '연락처는 이메일 형식이어야 합니다.',
      bad_version: '버전은 1.2.3처럼 적거나, 모르면 “모름”이라고 적어 주세요.',
      stale_form: '페이지를 오래 열어 두어 확인 시간이 지났습니다. 내용을 복사한 뒤 페이지를 새로 열어 보내 주세요.',
      timeout: '서버 응답이 오래 걸려 중단했습니다. 입력한 내용은 그대로이니 잠시 뒤 다시 시도하거나 복사해 GitHub 문의로 보내 주세요.',
      offline: '인터넷이 연결되어 있지 않습니다. 연결 뒤 다시 보내거나, 지금 내용을 복사해 GitHub 문의로 보내 주세요.'
    };
    return messages[code] || '서버에 보내지 못했습니다. 입력한 내용은 그대로이니 다시 보내거나 복사해 GitHub 문의로 보내 주세요.';
  }

  function showFailure(code) {
    setBox('sendBox', false);
    setBox('successBox', false);
    $('failDetail').textContent = errorMessage(code);
    setBox('failBox', true);
    setStatus('전송하지 못했습니다. 입력한 내용은 남아 있습니다.');
  }

  function init() {
    var form = $('reportForm');
    if (!form) return;
    var submitButton = $('sendButton');
    var editableIds = ['app', 'version', 'os', 'kind', 'what', 'errorText', 'contact'];
    function setEditable(disabled) {
      editableIds.forEach(function (id) { $(id).disabled = disabled; });
      $('editAppInfo').disabled = disabled;
    }

    readHash();
    var completeAtOpen = appInfoComplete();
    if (!$('version').value) $('version').value = UNKNOWN_VERSION;
    if (!$('os').value) $('os').value = UNKNOWN_VERSION;
    setAppEdit(!completeAtOpen);
    $('editAppInfo').disabled = false;
    updatePreview();
    updateOffline();
    $('copyPayload').disabled = false;
    $('copyPayloadFail').disabled = false;
    submitButton.disabled = false;
    setInterval(updatePreview, 250);

    $('editAppInfo').addEventListener('click', function () {
      var open = $('appEdit').hidden;
      setAppEdit(open);
      if (open) $('app').focus();
    });

    editableIds.forEach(function (id) {
      $(id).addEventListener('input', function () {
        updatePreview();
        $('formError').hidden = true;
      });
      $(id).addEventListener('change', updatePreview);
    });

    window.addEventListener('online', updateOffline);
    window.addEventListener('offline', updateOffline);

    $('copyPayload').addEventListener('click', function () {
      var shown = updatePreview();
      copyText(fallbackText(shown.data), function (ok) {
        $('copyStatus').textContent = ok ? '복사했습니다.' : '복사하지 못했습니다. 보내는 내용을 직접 선택해 복사해 주세요.';
      });
    });
    $('copyPayloadFail').addEventListener('click', function () {
      var shown = updatePreview();
      copyText(fallbackText(shown.data, true), function (ok) {
        $('copyStatusFail').textContent = ok ? '복사했습니다.' : '복사하지 못했습니다. 보내는 내용을 직접 선택해 복사해 주세요.';
      });
    });
    $('retryButton').addEventListener('click', function () {
      if (!submitButton.disabled) sendReport();
    });

    function sendReport() {
      var shown = updatePreview();
      var data = shown.data;
      var envelope = shown.envelope;
      var problems = validate(data);
      if (problems.length) {
        if (['app', 'version', 'os', 'kind'].indexOf(problems[0][0]) !== -1) setAppEdit(true);
        $('formError').textContent = problems.map(function (p) { return p[1]; }).join(' ');
        $('formError').hidden = false;
        $(problems[0][0]).focus();
        setStatus('보내기 전에 고칠 곳이 있습니다.');
        return;
      }
      if (byteLength(JSON.stringify(envelope)) > LIMITS.jsonBytes) {
        $('formError').textContent = '내용이 너무 깁니다. 무슨 일이 있었는지와 오류 내용을 조금 줄여 주세요.';
        $('formError').hidden = false;
        $('what').focus();
        setStatus('전송 내용이 너무 깁니다.');
        return;
      }
      if (envelope.elapsedMs < LIMITS.elapsedMinMs) {
        $('formError').textContent = '내용을 조금 더 확인한 뒤 보내 주세요.';
        $('formError').hidden = false;
        setStatus('보내기 전에 내용을 확인해 주세요.');
        return;
      }
      if (offlineNow()) {
        updateOffline();
        showFailure('offline');
        $('failDetail').textContent = '인터넷이 연결되어 있지 않습니다. 연결 뒤 다시 보내거나, 지금 내용을 복사해 GitHub 문의로 보내 주세요.';
        return;
      }

      var controller = new AbortController();
      var timedOut = false;
      var timeout = setTimeout(function () {
        timedOut = true;
        controller.abort();
      }, 15000);

      submitButton.disabled = true;
      setEditable(true);
      setBox('sendBox', true);
      setBox('successBox', false);
      setBox('failBox', false);
      setStatus('보내는 중입니다.');

      fetch('/api/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(envelope),
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal
      }).then(function (response) {
        return response.text().then(function (text) {
          var body = null;
          try { body = text ? JSON.parse(text) : null; } catch (_e) { body = null; }
          if (response.status === 201 && body && body.ok) {
            $('successId').textContent = body.id || '';
            setBox('sendBox', false);
            setBox('failBox', false);
            setBox('successBox', true);
            setStatus('신고를 보냈습니다.');
            return;
          }
          showFailure(body && body.error ? body.error : 'http_' + response.status);
        });
      }).catch(function () {
        showFailure(timedOut ? 'timeout' : (offlineNow() ? 'offline' : 'network'));
      }).finally(function () {
        clearTimeout(timeout);
        submitButton.disabled = false;
        setEditable(false);
      });
    }

    submitButton.addEventListener('click', sendReport);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
    });
    form.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter') return;
      if (event.target && event.target.tagName === 'INPUT') event.preventDefault();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
