// 문제 신고 저장소 경계. api/report.js 는 저장 방법을 몰라도 되게
// 메모리 저장소(로컬 시험)와 Vercel Blob 비공개 저장소(실제)를 같은 모양으로 둔다.
const { LIMITS, isValidApp } = require('./report-config');

const DAY_MS = 24 * 60 * 60 * 1000;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function normalizePrefix(prefix) {
  const s = String(prefix || 'reports/').replace(/^\/+/, '');
  if (!/^[A-Za-z0-9][A-Za-z0-9/_-]*$/.test(s)) throw new Error('bad report prefix');
  return s.endsWith('/') ? s : s + '/';
}

function utcHourParts(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) throw new Error('bad report time');
  return {
    day: d.toISOString().slice(0, 10),
    hour: d.getUTCHours(),
  };
}

function reportReceiptId(day, hour) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Error('bad report day');
  if (!Number.isInteger(hour) || hour < 0 || hour >= LIMITS.hourlySlots) throw new Error('bad report hour');
  return day + '-' + pad2(hour);
}

function reportSlotPathname(prefix, day, hour) {
  reportReceiptId(day, hour);
  return normalizePrefix(prefix) + day + '/' + pad2(hour) + '.json';
}

function reportPathnameForTime(prefix, date) {
  const parts = utcHourParts(date);
  return {
    day: parts.day,
    hour: parts.hour,
    id: reportReceiptId(parts.day, parts.hour),
    pathname: reportSlotPathname(prefix, parts.day, parts.hour),
  };
}

// 앱마다 한 시간에 몇 자리씩 둔다: 날짜/시-앱-번호.json
function reportAppSlot(prefix, date, app, slot) {
  if (!isValidApp(app)) throw new Error('bad report app');
  if (!Number.isInteger(slot) || slot < 1 || slot > LIMITS.appHourlyReports) throw new Error('bad report slot');
  const parts = utcHourParts(date);
  const tail = '-' + app + '-' + slot;
  return {
    id: reportReceiptId(parts.day, parts.hour) + tail,
    pathname: normalizePrefix(prefix) + parts.day + '/' + pad2(parts.hour) + tail + '.json',
  };
}

// 예전 이름(날짜/시.json)도 읽는다.
function receiptIdFromPathname(pathname) {
  const match = String(pathname || '').match(/(?:^|\/)(\d{4}-\d{2}-\d{2})\/(\d{2})(?:-([a-z0-9-]+)-(\d+))?\.json$/);
  if (!match) return '';
  const hour = Number(match[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour >= LIMITS.hourlySlots) return '';
  return reportReceiptId(match[1], hour) + (match[3] ? '-' + match[3] + '-' + match[4] : '');
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function slotTakenError() {
  const error = new Error('report slot already exists');
  error.code = 'report_slot_taken';
  return error;
}

function checkReportPathname(pathname, prefix) {
  const s = String(pathname || '');
  if (!s.startsWith(prefix) || !s.endsWith('.json') || s.includes('..') || s.includes(String.fromCharCode(92)) || !/^[A-Za-z0-9/_-]+\.json$/.test(s)) {
    throw new Error('not a report pathname');
  }
  return s;
}

class MemoryReportStore {
  constructor(options = {}) {
    this.prefix = normalizePrefix(options.prefix);
    this.records = options.records || new Map();
    this.failOperations = Boolean(options.failOperations);
  }

  async _maybeFail() {
    if (this.failOperations) throw new Error('memory store configured to fail');
  }

  _checkPathname(pathname) {
    return checkReportPathname(pathname, this.prefix);
  }

  async putReport(record, pathname) {
    await this._maybeFail();
    const safe = this._checkPathname(pathname);
    if (this.records.has(safe)) throw slotTakenError();
    const uploadedAt = new Date(record.createdAt);
    this.records.set(safe, {
      pathname: safe,
      uploadedAt,
      body: JSON.stringify(record, null, 2),
    });
    return { pathname: safe };
  }

  // day('YYYY-MM-DD')를 주면 그날 것만 돌려준다.
  async listReports(day = '') {
    await this._maybeFail();
    const from = this.prefix + (day ? day + '/' : '');
    return Array.from(this.records.values()).filter((item) => item.pathname.startsWith(from)).map((item) => ({
      pathname: item.pathname,
      uploadedAt: new Date(item.uploadedAt),
    }));
  }

  async readReport(pathname) {
    await this._maybeFail();
    const item = this.records.get(this._checkPathname(pathname));
    return item ? item.body : null;
  }

  async deleteReport(pathname) {
    await this._maybeFail();
    return this.records.delete(this._checkPathname(pathname));
  }

  // 시험에서 자리를 직접 채우기 위한 얕은 문턱 없는 도구.
  async seedReport(record, pathname) {
    const safe = this._checkPathname(pathname);
    const full = clone(record);
    this.records.set(safe, {
      pathname: safe,
      uploadedAt: new Date(full.createdAt),
      body: JSON.stringify(full, null, 2),
    });
    return safe;
  }
}

class VercelBlobReportStore {
  constructor(options = {}) {
    this.prefix = normalizePrefix(options.prefix || process.env.REPORT_BLOB_PREFIX || 'reports/');
    this.retentionDays = LIMITS.retentionDays;
    this.token = options.token || '';
    this._modulePromise = null;
  }

  async _blob() {
    if (!this._modulePromise) this._modulePromise = Promise.resolve().then(() => require('@vercel/blob'));
    return this._modulePromise;
  }

  _credentials() {
    const out = {};
    if (this.token) out.token = this.token;
    return out;
  }

  _checkPathname(pathname) {
    return checkReportPathname(pathname, this.prefix);
  }

  // 저장소가 알려 준 만료 시각이 없거나 175일(다음 UTC 자정까지 허용)과 다르면 지우고 실패로 끝낸다.
  _expiryMatches(expiresAt, startedAt) {
    const at = new Date(expiresAt || '').getTime();
    const days = (at - startedAt) / DAY_MS;
    return days > this.retentionDays - 0.05 && days < this.retentionDays + 1.05;
  }

  async putReport(record, pathname) {
    const safe = this._checkPathname(pathname);
    const { put } = await this._blob();
    // SDK 는 기본으로 실패한 쓰기를 여러 번 다시 보낸다. 쓰기는 한 번만 한다.
    process.env.VERCEL_BLOB_RETRIES = '0';
    const startedAt = Date.now();
    const result = await put(safe, JSON.stringify(record, null, 2), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: 'application/json',
      ttlDays: this.retentionDays,
      ...this._credentials(),
    });
    if (!this._expiryMatches(result && result.expiresAt, startedAt)) {
      try {
        await this.deleteReport(safe);
      } catch (_e) {
        console.error('report expiry check failed and delete failed: ' + safe);
      }
      throw new Error('report expiry not confirmed');
    }
    return { pathname: safe };
  }

  async listReports(day = '') {
    const { list } = await this._blob();
    const out = [];
    let cursor;
    let hasMore = true;
    do {
      const page = await list({
        prefix: this.prefix + (day ? day + '/' : ''),
        limit: 1000,
        ...(cursor ? { cursor } : {}),
        ...this._credentials(),
      });
      for (const blob of page.blobs || []) {
        out.push({
          pathname: blob.pathname,
          uploadedAt: new Date(blob.uploadedAt || NaN),
        });
      }
      cursor = page.cursor;
      hasMore = Boolean(page.hasMore && cursor);
    } while (hasMore && out.length < 100000);
    return out;
  }

  async readReport(pathname) {
    const safe = this._checkPathname(pathname);
    const { get } = await this._blob();
    const result = await get(safe, {
      access: 'private',
      useCache: false,
      ...this._credentials(),
    });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return new Response(result.stream).text();
  }

  async deleteReport(pathname) {
    const safe = this._checkPathname(pathname);
    const { del } = await this._blob();
    await del(safe, this._credentials());
    return true;
  }
}

function hasBlobConfig(env = process.env) {
  return Boolean(env.BLOB_READ_WRITE_TOKEN || (env.BLOB_STORE_ID && env.VERCEL_OIDC_TOKEN));
}

function hasUsableStorageConfig(env = process.env) {
  try {
    normalizePrefix(env.REPORT_BLOB_PREFIX || 'reports/');
  } catch (_e) {
    return false;
  }
  const requested = String(env.REPORT_STORAGE || '').toLowerCase();
  if (requested === 'memory') return !env.VERCEL;
  if (requested && requested !== 'blob') return false;
  return hasBlobConfig(env);
}

function createDefaultStore(env = process.env) {
  const requested = String(env.REPORT_STORAGE || '').toLowerCase();
  if (requested === 'memory') {
    if (env.VERCEL) throw new Error('memory report storage is local only');
    return new MemoryReportStore({ prefix: env.REPORT_BLOB_PREFIX || 'reports/' });
  }
  if (requested && requested !== 'blob') throw new Error('unknown REPORT_STORAGE');
  return new VercelBlobReportStore({ prefix: env.REPORT_BLOB_PREFIX || 'reports/' });
}

module.exports = {
  MemoryReportStore,
  VercelBlobReportStore,
  createDefaultStore,
  hasBlobConfig,
  hasUsableStorageConfig,
  normalizePrefix,
  receiptIdFromPathname,
  reportAppSlot,
  reportPathnameForTime,
  reportReceiptId,
  reportSlotPathname,
  utcHourParts,
};
