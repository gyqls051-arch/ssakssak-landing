'use strict';
// 기능 확인 공용 부품: 브라우저 열기, 받은 파일 열어 보기, 결과 모으기
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { chromium } = require('playwright');
const { serve } = require('./serve.js');

const FIX = path.join(__dirname, 'fixtures');
const REPO = path.resolve(__dirname, '..', '..');

/* 받은 ZIP 을 중앙 목록부터 읽는다: {이름: 내용} */
function unzip(buf) {
  let end = buf.length - 22;
  while (buf.readUInt32LE(end) !== 0x06054b50) end -= 1;
  const out = {};
  let at = buf.readUInt32LE(end + 16);
  for (let i = buf.readUInt16LE(end + 10); i > 0; i -= 1) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50);
    const [method, size, nameLen, extra, note, local] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)];
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(from, from + size);
    const data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    assert.equal(zlib.crc32(data), buf.readUInt32LE(at + 16), name + ' CRC');
    out[name] = data;
    at += 46 + nameLen + extra + note;
  }
  return out;
}

const near = (a, b, by = 24) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= by);

async function start({ root, label, channel }) {
  const site = await serve(root, REPO);
  const browser = await chromium.launch({ channel, headless: false });
  const context = await browser.newContext({ acceptDownloads: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', viewport: { width: 1280, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: site.base });
  const work = path.join(os.tmpdir(), `싹싹 확인 ${label} ${channel} ${process.pid}`);
  fs.mkdirSync(work, { recursive: true });
  const results = [];
  const lab = await context.newPage();
  await lab.goto(site.base + '/__lab/');
  await lab.addScriptTag({ url: '/__lab/vendor/pdf.min.js' });
  await lab.evaluate(() => { pdfjsLib.GlobalWorkerOptions.workerSrc = '/__lab/vendor/pdf.worker.min.js'; });

  const kit = {
    site, root, label, channel, browser, context, lab, work, results, near, unzip,
    /* 검사 하나. 돌려준 글자가 근거로 남는다 */
    async check(name, fn) {
      const t = Date.now();
      let page;
      try {
        const note = await fn(async (file) => { page = await kit.open(file); return page; });
        if (page && page.problems.length) throw new Error('콘솔 오류: ' + page.problems.join(' | '));
        results.push({ name, ok: true, note });
        console.log(`PASS  ${name}  (${((Date.now() - t) / 1000).toFixed(1)}s)  ${note}`);
      } catch (e) {
        const st = page && !page.isClosed() ? await page.evaluate(() => [...document.querySelectorAll('[id^=st],.err-box,[id$=Err],[id^=err]')].map((x) => x.textContent.trim()).filter(Boolean).join(' / ')).catch(() => '') : '';
        const why = String((e && e.message) || e).replace(/\s+/g, ' ').slice(0, 700);
        results.push({ name, ok: false, note: why });
        console.log(`FAIL  ${name}  (${((Date.now() - t) / 1000).toFixed(1)}s)  ${why}${st ? '  [화면: ' + st.slice(0, 300) + ']' : ''}`);
      } finally {
        if (page && !page.isClosed()) await page.close();
      }
    },
    /* 페이지를 새 저장소로 연다. 콘솔 오류와 안 받아진 파일을 모은다 */
    async open(file, ctx = context) {
      const page = await ctx.newPage();
      page.setDefaultTimeout(30000);
      page.problems = [];
      page.on('console', (m) => { if (m.type() === 'error') page.problems.push(m.text().slice(0, 300)); });
      page.on('pageerror', (e) => page.problems.push('예외: ' + String(e).slice(0, 300)));
      page.on('response', (r) => { if (r.status() >= 400) page.problems.push(r.status() + ' ' + r.url()); });
      await page.goto(site.base + '/' + file, { waitUntil: 'load' });
      await page.evaluate(() => localStorage.clear());
      await page.reload({ waitUntil: 'load' });
      await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' }); // 밀리는 동안 누르면 단추를 빗나간다
      return page;
    },
    text: (page, sel) => page.locator(sel).innerText(),
    until: (page, sel, re, timeout = 60000) => page.waitForFunction(([s, r]) => { const e = document.querySelector(s); return e && new RegExp(r).test(e.textContent); }, [sel, re.source], { timeout }),
    /* 누르고 받은 파일: {name, data} */
    async save(page, act, timeout = 60000) {
      const [d] = await Promise.all([page.waitForEvent('download', { timeout }), act()]);
      const name = d.suggestedFilename();
      const to = path.join(work, '받은 파일', name);
      await d.saveAs(to);
      return { name, path: to, data: fs.readFileSync(to) };
    },
    /* 한글 폴더 안에 입력 파일을 놓고 그 길을 돌려준다 */
    put(name, data) {
      const to = path.join(work, '넣을 파일', name);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, data);
      return to;
    },
    fixture: (from, name) => kit.put(name || from, fs.readFileSync(path.join(FIX, from))),
    /* 그림을 새로 열어 크기와 점 색을 본다. points 는 0~1 비율 */
    image(data, type, points = []) {
      return lab.evaluate(async ([b64, t, pts]) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const bm = await createImageBitmap(new Blob([bytes], { type: t }));
        const cv = new OffscreenCanvas(bm.width, bm.height), c = cv.getContext('2d');
        c.drawImage(bm, 0, 0);
        return { w: bm.width, h: bm.height, px: pts.map(([x, y]) => [...c.getImageData(Math.min(bm.width - 1, Math.floor(x * bm.width)), Math.min(bm.height - 1, Math.floor(y * bm.height)), 1, 1).data]) };
      }, [data.toString('base64'), type, points]);
    },
    /* PDF 를 PDF.js 로 열어 쪽마다 크기·글자·(원하면) 점 색을 본다 */
    pdf(data, points = []) {
      return lab.evaluate(async ([b64, pts]) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const doc = await pdfjsLib.getDocument({ data: bytes, isEvalSupported: false }).promise, out = [];
        for (let i = 1; i <= doc.numPages; i += 1) {
          const p = await doc.getPage(i), vp = p.getViewport({ scale: 1 }), t = await p.getTextContent();
          const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
          const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
          if (i <= 8) await p.render({ canvasContext: c, viewport: vp }).promise;
          const all = c.getImageData(0, 0, cv.width, cv.height).data; let ink = 0;
          for (let k = 0; k < all.length; k += 4) if (all[k] + all[k + 1] + all[k + 2] < 500) ink += 1;
          out.push({ w: Math.round(vp.width), h: Math.round(vp.height), rotate: p.rotate, text: t.items.map((x) => x.str).join(''), ink,
            px: pts.map(([x, y]) => [...c.getImageData(Math.floor(x * (cv.width - 1)), Math.floor(y * (cv.height - 1)), 1, 1).data]) });
        }
        return out;
      }, [data.toString('base64'), points]);
    },
    /* 검사용 그림을 그린다. draw 는 (c, w, h) 를 받는 함수 글 */
    async paint(w, h, draw, type = 'image/png', q = 0.95) {
      const b64 = await lab.evaluate(async ([W, H, src, t, quality]) => {
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const c = cv.getContext('2d');
        (0, eval)('(' + src + ')')(c, W, H);
        return cv.toDataURL(t, quality).split(',')[1];
      }, [w, h, draw.toString(), type, q]);
      return Buffer.from(b64, 'base64');
    },
    async stop() { await browser.close(); site.server.close(); },
  };
  return kit;
}

/* 네 칸을 다른 색으로 칠한 그림(방향·자리 확인용)과 사진처럼 무거운 그림 */
const QUADS = [[220, 40, 40], [40, 180, 60], [40, 80, 220], [240, 220, 40]];
const CORNERS = [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]];
function drawQuads(c, w, h) {
  [[220, 40, 40], [40, 180, 60], [40, 80, 220], [240, 220, 40]].forEach((q, i) => { c.fillStyle = `rgb(${q})`; c.fillRect((i % 2) * w / 2, (i >> 1) * h / 2, w / 2, h / 2); });
}
function drawPhoto(c, w, h) {
  const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#2a5'); g.addColorStop(1, '#c62');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < w * h / 90; i += 1) { c.fillStyle = `rgba(${r() * 255 | 0},${r() * 255 | 0},${r() * 255 | 0},.5)`; c.fillRect(r() * w, r() * h, 3 + r() * 9, 3 + r() * 9); }
}

module.exports = { start, assert, QUADS, CORNERS, drawQuads, drawPhoto, near, REPO, FIX };
