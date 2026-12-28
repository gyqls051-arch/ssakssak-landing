const test = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const { handleReport, _test } = require('../api/report.js');
const { MemoryReportStore, receiptIdFromPathname } = require('../api/_lib/report-store.js');

const env = { REPORT_ENABLED: '1', REPORT_RATE_SECRET: 'x'.repeat(32) };

async function send(storage, app, now) {
  const req = Readable.from([JSON.stringify({ app, version: '1.0.0', os: 'Windows 11', kind: 'other', what: '시험', elapsedMs: 5000 })]);
  req.method = 'POST';
  req.headers = { 'content-type': 'application/json' };
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = JSON.parse(body); } };
  await handleReport(req, res, { env, storage, now: new Date(now), disableRateLimit: true });
  return { status: res.statusCode, retry: res.headers['retry-after'], ...res.body };
}

test('한 앱의 자리가 차도 다른 앱 신고는 저장된다', async () => {
  const storage = new MemoryReportStore();
  const at = '2026-12-28T05:30:00Z';
  for (let n = 1; n <= 3; n++) assert.equal((await send(storage, 'player', at)).id, '2026-12-28-05-player-' + n);
  const full = await send(storage, 'player', at);
  assert.deepEqual([full.status, full.error, full.retry], [429, 'hourly_full', '1800']);
  assert.equal((await send(storage, 'video-downloader', at)).status, 201);
  assert.equal((await send(storage, 'player', '2026-12-28T06:00:00Z')).status, 201);
  for (const item of await storage.listReports()) {
    assert.equal(JSON.parse(await storage.readReport(item.pathname)).id, receiptIdFromPathname(item.pathname));
  }
});

test('동시에 와도 앱별 시간당 상한을 넘지 않는다', async () => {
  const storage = new MemoryReportStore();
  const all = await Promise.all(Array.from({ length: 8 }, () => send(storage, 'macro', '2026-12-28T05:30:00Z')));
  assert.equal(all.filter((r) => r.status === 201).length, 3);
});

test('앱별 하루 상한과 전체 하루 상한', async () => {
  const storage = new MemoryReportStore();
  const hour = (h) => '2026-12-28T' + String(h).padStart(2, '0') + ':00:00Z';
  let stored = 0;
  for (let i = 0; i < 24; i++) if ((await send(storage, 'capture', hour(i))).status === 201) stored++;
  assert.equal(stored, 20);
  assert.equal((await send(storage, 'capture', hour(23))).error, 'daily_full');
  for (const app of ['player', 'macro', 'compressor', 'web-tools', 'window-split']) {
    for (let i = 0; i < 24; i++) if ((await send(storage, app, hour(i))).status === 201) stored++;
  }
  assert.equal(stored, 100);
  assert.equal((await send(storage, 'capture', '2026-12-29T00:00:00Z')).status, 201);
});

test('예전 이름의 접수 번호도 읽는다', () => {
  assert.equal(receiptIdFromPathname('reports/2026-12-28/05.json'), '2026-12-28-05');
});

test('짧은 시간 제한은 첫 신고 한 시간 뒤에도 풀리지 않는다', () => {
  const { tooManyRequests, resetForTests } = _test;
  resetForTests();
  const allowed = [0, 58, 58, 58, 58, 58, 61, 61, 61].filter((minute) => !tooManyRequests('k', new Date(Date.UTC(2026, 11, 28, 5, minute))));
  assert.deepEqual(allowed, [0, 58, 58, 58, 58, 58]);
  assert.equal(tooManyRequests('k', new Date(Date.UTC(2026, 11, 28, 6, 9))), false);
  resetForTests();
});
