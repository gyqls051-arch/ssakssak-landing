// POST /api/report — 사용자가 직접 확인한 문제 신고만 받는다.
// IP 는 저장하지 않는다. 반복 전송 제한에는 날짜와 비밀 값으로 섞은 HMAC 만 짧게 메모리에 둔다.
const crypto = require('node:crypto');
const {
  KIND_IDS,
  LIMITS,
  EMAIL_PATTERN,
  isValidApp,
  isValidKind,
  isValidVersion,
} = require('./_lib/report-config');
const { maskSensitiveText, normalizePlainText, normalizeSingleLine, textLength } = require('./_lib/report-text');
const {
  createDefaultStore,
  hasUsableStorageConfig,
  reportAppSlot,
  reportReceiptId,
  utcHourParts,
} = require('./_lib/report-store');

const BODY_LIMIT = LIMITS.jsonBytes;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MEMORY_MS = 60 * 60 * 1000;
const RATE_WINDOW_COUNT = 5;
const RATE_HOUR_COUNT = 12;
const RATE_MAX_KEYS = 5000;
const rateStateKey = '__ssakReportRateStateV2';
const memoryStoreKey = '__ssakReportMemoryStoreV1';

if (!globalThis[rateStateKey]) globalThis[rateStateKey] = new Map();

class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

function header(req, name) {
  const headers = req.headers || {};
  return headers[name] || headers[name.toLowerCase()] || '';
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  for (const [name, value] of Object.entries(extraHeaders)) res.setHeader(name, value);
  res.end(body);
}

async function readJsonBody(req, limit) {
  const length = Number(header(req, 'content-length') || 0);
  if (length && length > limit) throw new HttpError(413, 'too_large', 'JSON 본문은 8KB 이하여야 합니다.');

  const chunks = [];
  let size = 0;
  let tooLargeError = null;
  let ended = false;
  await new Promise((resolve, reject) => {
    req.on('data', (chunk) => {
      if (tooLargeError) return;
      const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += part.length;
      if (size > limit) {
        tooLargeError = new HttpError(413, 'too_large', 'JSON 본문은 8KB 이하여야 합니다.');
        reject(tooLargeError);
        return;
      }
      chunks.push(part);
    });
    req.on('end', () => {
      ended = true;
      if (!tooLargeError) resolve();
    });
    req.on('aborted', () => {
      if (!ended && !tooLargeError) reject(new HttpError(400, 'bad_request', '요청 본문을 끝까지 읽지 못했습니다.'));
    });
    req.on('error', reject);
  });
  const text = Buffer.concat(chunks).toString('utf8');

  if (Buffer.byteLength(text, 'utf8') > limit) throw new HttpError(413, 'too_large', 'JSON 본문은 8KB 이하여야 합니다.');
  try {
    return JSON.parse(text);
  } catch (_e) {
    throw new HttpError(400, 'invalid_json', '올바른 JSON 이 아닙니다.');
  }
}

function isJsonRequest(req) {
  const type = String(header(req, 'content-type')).split(';', 1)[0].trim().toLowerCase();
  return type === 'application/json';
}

function isCrossSiteRequest(req) {
  const fetchSite = String(header(req, 'sec-fetch-site')).toLowerCase();
  if (fetchSite && fetchSite !== 'same-origin') return true;

  const host = String(header(req, 'host')).toLowerCase();
  const origin = String(header(req, 'origin'));
  if (origin) {
    if (origin === 'null') return true;
    try {
      const url = new URL(origin);
      if (!['http:', 'https:'].includes(url.protocol)) return true;
      if (host && url.host.toLowerCase() !== host) return true;
    } catch (_e) {
      return true;
    }
    return false;
  }

  const referer = String(header(req, 'referer'));
  if (referer) {
    try {
      const url = new URL(referer);
      if (host && url.host.toLowerCase() !== host) return true;
    } catch (_e) {
      return true;
    }
  }
  return false;
}

function stringField(input, key, max, required) {
  const value = input[key];
  if (value === undefined) {
    if (required) return '';
    return '';
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, 'bad_type', key + ' 칸은 문자열이어야 합니다.');
  }
  if (textLength(value) > max) {
    throw new HttpError(400, 'value_too_long', key + ' 칸이 너무 깁니다.');
  }
  return value;
}

function validatePayload(input, now) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HttpError(400, 'invalid_shape', 'JSON 객체여야 합니다.');
  }
  const allowed = new Set(['app', 'version', 'os', 'kind', 'what', 'error', 'contact', 'website', 'elapsedMs']);
  for (const key of Object.keys(input)) {
    if (!allowed.has(key)) throw new HttpError(400, 'unknown_field', '허용하지 않는 칸이 있습니다: ' + key);
  }

  if (input.website !== undefined) {
    if (typeof input.website !== 'string') throw new HttpError(400, 'bad_type', 'website 칸은 문자열이어야 합니다.');
    if (input.website !== '') throw new HttpError(400, 'spam_detected', '전송할 수 없습니다.');
  }

  const elapsedMs = input.elapsedMs;
  if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs)) {
    throw new HttpError(400, 'missing_elapsed', '작성 시간이 없습니다.');
  }
  if (elapsedMs < LIMITS.elapsedMinMs) {
    throw new HttpError(400, 'too_fast', '내용을 확인한 뒤 다시 보내 주세요.');
  }
  if (elapsedMs > LIMITS.elapsedMaxMs) {
    throw new HttpError(400, 'stale_form', '페이지를 새로 열고 다시 보내 주세요.');
  }

  const app = normalizeSingleLine(stringField(input, 'app', LIMITS.app, true), LIMITS.app);
  const version = normalizeSingleLine(stringField(input, 'version', LIMITS.version, true), LIMITS.version);
  const os = maskSensitiveText(normalizeSingleLine(stringField(input, 'os', LIMITS.os, true), LIMITS.os));
  const kind = normalizeSingleLine(stringField(input, 'kind', LIMITS.kind, true), LIMITS.kind);
  const contact = normalizeSingleLine(stringField(input, 'contact', LIMITS.contact, false), LIMITS.contact);
  const what = maskSensitiveText(normalizePlainText(stringField(input, 'what', LIMITS.what, true), LIMITS.what));
  const error = maskSensitiveText(normalizePlainText(stringField(input, 'error', LIMITS.error, false), LIMITS.error));

  if (!isValidApp(app)) throw new HttpError(400, 'bad_app', '허용하지 않는 앱입니다.');
  if (!isValidVersion(version)) throw new HttpError(400, 'bad_version', '버전 형식이 올바르지 않습니다. 모르면 모름으로 둘 수 있습니다.');
  if (!os) throw new HttpError(400, 'bad_os', 'Windows 버전이 없습니다. 모르면 모름으로 둘 수 있습니다.');
  if (!isValidKind(kind) || !KIND_IDS.has(kind)) throw new HttpError(400, 'bad_kind', '허용하지 않는 오류 종류입니다.');
  if (!what) throw new HttpError(400, 'bad_what', '무슨 일이 있었는지 적어 주세요.');
  if (contact && !EMAIL_PATTERN.test(contact)) throw new HttpError(400, 'bad_contact', '연락처는 이메일 형식이어야 합니다.');

  const hour = utcHourParts(now);
  return {
    schemaVersion: 2,
    id: reportReceiptId(hour.day, hour.hour),
    createdAt: now.toISOString(),
    app,
    version,
    os,
    kind,
    what,
    error,
    contact,
  };
}

function reportSwitchOn(env) {
  return ['1', 'true', 'yes', 'on'].includes(String(env.REPORT_ENABLED || '').trim().toLowerCase());
}

function reportRuntimeReady(env, hasInjectedStorage) {
  if (!reportSwitchOn(env)) return false;
  if (typeof env.REPORT_RATE_SECRET !== 'string' || env.REPORT_RATE_SECRET.length < LIMITS.rateSecretMinLength) return false;
  if (hasInjectedStorage) return true;
  return hasUsableStorageConfig(env);
}

function clientRateKey(req, now, secret) {
  const vercelForwarded = String(header(req, 'x-vercel-forwarded-for') || '').split(',')[0].trim();
  const forwarded = String(header(req, 'x-forwarded-for') || '').split(',')[0].trim();
  const realIp = String(header(req, 'x-real-ip') || '').trim();
  const ip = vercelForwarded || forwarded || realIp || 'unknown';
  const day = now.toISOString().slice(0, 10);
  return crypto.createHmac('sha256', secret + ':' + day).update(ip).digest('hex').slice(0, 32);
}

function pruneExpiredRateKeys(state, at) {
  for (const [key, bucket] of Array.from(state.entries())) {
    if (!bucket || at >= bucket.expiresAt) state.delete(key);
  }
}

function tooManyRequests(key, now) {
  const state = globalThis[rateStateKey];
  const at = now.getTime();
  pruneExpiredRateKeys(state, at);

  let bucket = state.get(key);
  if (bucket) {
    bucket.hits = bucket.hits.filter((t) => at - t < RATE_MEMORY_MS);
    if (!bucket.hits.length) {
      state.delete(key);
      bucket = null;
    }
  }
  if (!bucket) {
    if (state.size >= RATE_MAX_KEYS) state.delete(state.keys().next().value);
    bucket = { hits: [], expiresAt: at + RATE_MEMORY_MS };
  }

  const inWindow = bucket.hits.filter((t) => at - t < RATE_WINDOW_MS).length;
  if (inWindow >= RATE_WINDOW_COUNT || bucket.hits.length >= RATE_HOUR_COUNT) return true;
  bucket.hits.push(at);
  bucket.expiresAt = at + RATE_MEMORY_MS;
  state.set(key, bucket);
  return false;
}

function isSlotTakenError(error) {
  if (!error) return false;
  if (error.code === 'report_slot_taken') return true;
  if (error.name === 'BlobPreconditionFailedError') return true;
  return /already exists|precondition failed/i.test(String(error.message || ''));
}

// 그날 저장된 이름만 세어 앱별 시간·하루 상한과 전체 하루 상한을 지킨다.
// 자리 이름은 덮어쓸 수 없으므로 동시에 와도 앱별 시간당 상한은 넘지 않는다.
async function saveReportInFreeSlot(storage, record, now) {
  const prefix = storage.prefix || 'reports/';
  const day = utcHourParts(now).day;
  try {
    const names = (await storage.listReports(day)).map((item) => item.pathname);
    const ofApp = names.filter((name) => {
      const match = name.match(/\/\d{2}-([a-z0-9-]+)-\d+\.json$/);
      return match && match[1] === record.app;
    });
    if (names.length >= LIMITS.dailyReports || ofApp.length >= LIMITS.appDailyReports) return 'daily_full';

    for (let n = 1; n <= LIMITS.appHourlyReports; n++) {
      const slot = reportAppSlot(prefix, now, record.app, n);
      if (names.includes(slot.pathname)) continue;
      try {
        record.id = slot.id;
        await storage.putReport(record, slot.pathname);
        return 'stored';
      } catch (error) {
        if (!isSlotTakenError(error)) throw error;
      }
    }
  } catch (_e) {
    throw new HttpError(502, 'storage_unavailable', '신고를 저장하지 못했습니다.');
  }
  return 'hourly_full';
}

function secondsUntilNextHour(now) {
  const hourMs = 60 * 60 * 1000;
  const next = (Math.floor(now.getTime() / hourMs) + 1) * hourMs;
  return Math.max(1, Math.ceil((next - now.getTime()) / 1000));
}

function secondsUntilNextDay(now) {
  const dayMs = 24 * 60 * 60 * 1000;
  return Math.max(1, Math.ceil(((Math.floor(now.getTime() / dayMs) + 1) * dayMs - now.getTime()) / 1000));
}

function getDefaultStorage(env = process.env) {
  const requested = String(env.REPORT_STORAGE || '').toLowerCase();
  if (requested === 'memory' && !env.VERCEL) {
    if (!globalThis[memoryStoreKey]) globalThis[memoryStoreKey] = createDefaultStore(env);
    return globalThis[memoryStoreKey];
  }
  return createDefaultStore(env);
}

async function handleReport(req, res, deps = {}) {
  try {
    if ((req.method || '').toUpperCase() !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { allow: 'POST' });
      return;
    }
    if (!isJsonRequest(req)) throw new HttpError(415, 'json_only', 'application/json 만 받습니다.');
    if (isCrossSiteRequest(req)) throw new HttpError(403, 'forbidden_site', '같은 사이트에서만 보낼 수 있습니다.');

    const env = deps.env || process.env;
    if (!reportRuntimeReady(env, Boolean(deps.storage))) {
      sendJson(res, 503, { ok: false, error: 'report_disabled' });
      return;
    }

    const now = deps.now || new Date();
    if (!deps.disableRateLimit) {
      const key = clientRateKey(req, now, env.REPORT_RATE_SECRET);
      if (tooManyRequests(key, now)) {
        sendJson(res, 429, { ok: false, error: 'rate_limited' }, { 'retry-after': String(Math.ceil(RATE_WINDOW_MS / 1000)) });
        return;
      }
    }

    const body = await readJsonBody(req, BODY_LIMIT);
    const record = validatePayload(body, now);
    const storage = deps.storage || getDefaultStorage(env);
    const result = await saveReportInFreeSlot(storage, record, now);

    if (result !== 'stored') {
      const wait = result === 'daily_full' ? secondsUntilNextDay(now) : secondsUntilNextHour(now);
      sendJson(res, 429, { ok: false, error: result }, { 'retry-after': String(wait) });
      return;
    }
    sendJson(res, 201, { ok: true, id: record.id });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, { ok: false, error: error.code });
      return;
    }
    sendJson(res, 500, { ok: false, error: 'server_error' });
  }
}

async function reportHandler(req, res) {
  return handleReport(req, res);
}

function resetForTests() {
  globalThis[rateStateKey].clear();
  delete globalThis[memoryStoreKey];
}

module.exports = reportHandler;
module.exports.config = { api: { bodyParser: false } };
module.exports.handleReport = handleReport;
module.exports._test = {
  clientRateKey,
  isCrossSiteRequest,
  isSlotTakenError,
  readJsonBody,
  reportRuntimeReady,
  resetForTests,
  saveReportInFreeSlot,
  secondsUntilNextHour,
  tooManyRequests,
  validatePayload,
};
