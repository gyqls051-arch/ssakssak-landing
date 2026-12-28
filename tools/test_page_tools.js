'use strict';
// 도구 페이지의 스크립트를 그대로 꺼내 가짜 DOM 에서 돌린다: node --test tools/test_page_tools.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

class El {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = []; this.style = {}; this.dataset = {}; this.on = {}; this.text = ''; this.value = ''; this.clientWidth = 600;
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) { this.text = String(v); this.children = []; }
  get innerHTML() { return this.text; }
  set innerHTML(v) { this.textContent = v; }
  appendChild(c) { this.children.push(c); return c; }
  append(...c) { this.children.push(...c); }
  remove() {}
  focus() {}
  click() { this.fire('click'); }
  toBlob(done, type) { done(new Blob([JPEG], { type })); }
  setAttribute(k, v) { this[k] = v; }
  removeAttribute(k) { delete this[k]; }
  addEventListener(type, fn) { (this.on[type] = this.on[type] || []).push(fn); }
  getBoundingClientRect() { return { left: 0, top: 0 }; }
  getContext() { return { fillRect() {}, drawImage() {}, getImageData: () => ({ data: [] }) }; }
  fire(type, event = {}) {
    event.prevented = false;
    event.preventDefault = () => { event.prevented = true; };
    event.stopPropagation = () => {};
    (this.on[type] || []).forEach((fn) => fn.call(this, event));
    return event;
  }
}

class PageURL extends URL { static createObjectURL() { return 'blob:x'; } static revokeObjectURL() {} }

// 페이지의 마지막 본문 스크립트를 돌린다. extra 는 부품과 브라우저 기능의 대역이다.
function open(page, extra = {}) {
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const els = {};
  const el = (id) => els[id] || (els[id] = new El());
  const picked = {};
  const document = Object.assign(new El(), {
    body: new El('body'), documentElement: new El('html'), getElementById: el,
    createElement: (tag) => new El(tag), createElementNS: (_ns, tag) => new El(tag),
    createTextNode: (t) => Object.assign(new El('#text'), { text: String(t) }),
    querySelectorAll: () => [], querySelector: (q) => ({ value: picked[q] }),
  });
  const timers = [];
  const window = Object.assign(new El('window'), extra);
  const scope = {
    document, window, console, Blob, TextDecoder, TextEncoder, crypto: globalThis.crypto, navigator: {},
    URL: PageURL, location: { href: 'http://localhost/' },
    localStorage: { getItem: () => null, setItem() {} }, confirm: () => true,
    MutationObserver: class { observe() {} }, setTimeout: (fn) => timers.push(fn), clearTimeout() {}, ...extra,
  };
  // pdf-lib 이 배열을 instanceof 로 보므로 따로 된 vm 이 아니라 같은 자리에서 돌린다
  new Function(...Object.keys(scope), scripts[scripts.length - 1][1])(...Object.values(scope));
  return { el, picked, timers, runTimers() { timers.splice(0).forEach((fn) => fn()); } };
}

const buttons = (page) => page.el('ldStage').children[0].children.filter((c) => c.tagName === 'BUTTON');

test('사다리: 그리는 중에 새로 만들거나 비워도 앞 결과를 적지 않는다', () => {
  const page = open('ladder.html');
  page.el('ldNames').value = '가\n나\n다\n라';
  page.el('ldRes').value = '1\n2\n3\n4';
  page.el('ldStart').fire('click');
  buttons(page)[0].fire('click');
  page.el('ldStart').fire('click');
  page.runTimers();
  assert.equal(page.el('ldList').children.length, 0);
  buttons(page)[0].fire('click');
  page.runTimers();
  assert.equal(page.el('ldList').children.length, 1);
  page.el('ldStart').fire('click');
  page.el('ldAll').fire('click');
  page.el('ldReset').fire('click');
  page.runTimers();
  assert.equal(page.el('ldList').children.length, 0);
});

test('끌어 놓은 파일을 브라우저가 대신 열지 않게 막는다', () => {
  for (const name of ['heic.html', 'video-gif.html', 'exif.html', 'ocr.html', 'qr-scan.html', 'image-tools.html']) {
    const event = open(name).el('drop').fire('drop', { dataTransfer: { files: [] } });
    assert.ok(event.prevented, name);
  }
});

test('QR: UTF-8 이 아닌 한글도 읽고, 글자가 아니면 못 읽었다고 알린다', () => {
  const jsQR = require('../js/vendor/jsQR.js');
  const qrcode = require('../js/vendor/qrcode.min.js');
  // 바이트를 그대로 담은 QR 을 그려 실제 jsQR 로 읽은 결과를 페이지에 넘긴다
  function scan(bytes) {
    qrcode.stringToBytes = () => bytes;
    const qr = qrcode(0, 'M');
    qr.addData('x');
    qr.make();
    const count = qr.getModuleCount(), side = (count + 8) * 5, px = new Uint8ClampedArray(side * side * 4).fill(255);
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const r = Math.floor(y / 5) - 4, c = Math.floor(x / 5) - 4;
      if (r >= 0 && c >= 0 && r < count && c < count && qr.isDark(r, c)) px.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
    }
    const code = jsQR(px, side, side);
    assert.ok(code);
    let image;
    const page = open('qr-scan.html', { jsQR: () => code, Image: function () { image = this; this.width = this.height = 200; } });
    page.el('fi').files = [{ name: 'qr.png', type: 'image/png' }];
    page.el('fi').fire('change');
    image.onload();
    return page;
  }
  const korean = [0xb1, 0xe8, 0xc4, 0xa1, 0x20, 0x31]; // EUC-KR '김치 1'
  assert.equal(scan(korean).el('qrTxt').value, '김치 1');
  assert.equal(scan([...Buffer.from('김치 2')]).el('qrTxt').value, '김치 2');
  const binary = scan([0xff, 0xff, 0x80, 0x01]);
  assert.equal(binary.el('qrRes').hidden, true);
  assert.match(binary.el('qrErr').textContent, /글자로 바꾸지 못했어요/);
});

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/wAALCAAEAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/ANWv/9k=', 'base64'); // 8×4
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAECAAAAACWpiEsAAAAEElEQVR4nGM8wQABTAw4GQAcDADQ5bJf7gAAAABJRU5ErkJggg==', 'base64'); // 8×4
const fileOf = (name, bytes) => ({ name, size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer });

// EXIF 회전 값을 넣은 JPEG
function turned(value, little) {
  const n16 = (n) => (little ? [n, 0] : [0, n]), n32 = (n) => (little ? [n, 0, 0, 0] : [0, 0, 0, n]);
  const tiff = [...Buffer.from(little ? 'II' : 'MM'), ...n16(42), ...n32(8), ...n16(1), ...[little ? 0x12 : 1, little ? 1 : 0x12], ...n16(3), ...n32(1), ...n16(value), 0, 0, ...n32(0)];
  const body = [...Buffer.from('Exif\0\0'), ...tiff];
  return Buffer.concat([JPEG.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, body.length + 2, ...body]), JPEG.subarray(2)]);
}

// pdf.html 에서 파일을 넣고 단추를 누른 뒤 저장된 파일과 오류 글을 돌려준다
async function runPdf(tab, files, extra = {}) {
  const saved = [];
  class SaveURL extends URL { static createObjectURL(blob) { saved.push(blob); return 'blob:x'; } static revokeObjectURL() {} }
  const page = open('pdf.html', { PDFLib: require('../vendor/pdf-lib.min.js'), URL: SaveURL, ...extra });
  Object.assign(page.picked, extra.picked);
  page.el('in' + tab).files = files;
  page.el('in' + tab).fire('change');
  page.el('btn' + tab).fire('click');
  for (let i = 0; i < 2000 && !/완료|실패|저장하지/.test(page.el('st' + tab).textContent); i++) await new Promise((r) => setImmediate(r));
  return { saved: await Promise.all(saved.map((b) => b.arrayBuffer())), error: page.el('err' + tab).textContent, status: page.el('st' + tab).textContent };
}

test('이미지→PDF: 휴대폰 사진의 회전 값대로 바로 세운다', async () => {
  const { PDFDocument, decodePDFRawStream } = require('../vendor/pdf-lib.min.js');
  // 저장된 그림의 왼쪽 위·오른쪽 위 모서리가 보여야 할 자리 (T 위, B 아래, L 왼쪽, R 오른쪽)
  const corners = { 1: 'TL TR', 2: 'TR TL', 3: 'BR BL', 4: 'BL BR', 5: 'TL BL', 6: 'TR BR', 7: 'BR TR', 8: 'BL TL' };
  for (const [value, want] of Object.entries(corners)) {
    const { saved, error } = await runPdf('Img', [fileOf('a.jpg', turned(+value, value % 2 === 0))]);
    assert.equal(error, '');
    const page = (await PDFDocument.load(saved[0])).getPages()[0], { width, height } = page.getSize();
    assert.deepEqual([width, height], value > 4 ? [4, 8] : [8, 4], 'EXIF ' + value);
    const stream = page.node.Contents(), part = stream.asArray ? page.node.context.lookup(stream.asArray().at(-1)) : stream;
    const ops = Buffer.from(decodePDFRawStream(part).decode()).toString();
    let m = [1, 0, 0, 1, 0, 0];
    for (const [, nums] of ops.matchAll(/((?:-?[\d.e-]+ ){6})cm/g)) {
      const [a, b, c, d, e, f] = nums.trim().split(' ').map(Number), [A, B, C, D, E, F] = m;
      m = [a * A + b * C, a * B + b * D, c * A + d * C, c * B + d * D, e * A + f * C + E, e * B + f * D + F];
    }
    const at = (x, y) => (Math.round(x * m[1] + y * m[3] + m[5]) === height ? 'T' : 'B') + (Math.round(x * m[0] + y * m[2] + m[4]) === width ? 'R' : 'L');
    assert.equal(at(0, 1) + ' ' + at(1, 1), want, 'EXIF ' + value);
  }
});

test('이미지→PDF: 확장자가 바뀐 사진도 넣고, 못 읽는 파일은 이름을 알린다', async () => {
  const ok = await runPdf('Img', [fileOf('a.jpg', PNG), fileOf('b.png', JPEG)]);
  assert.equal(ok.error, '');
  assert.equal(ok.saved.length, 1);
  for (const bytes of [Buffer.alloc(0), Buffer.from('RIFF....WEBP'), JPEG.subarray(0, 40), PNG.subarray(0, 30)]) {
    const bad = await runPdf('Img', [fileOf('good.jpg', JPEG), fileOf('bad.png', bytes)]);
    assert.match(bad.error, /'bad\.png'/);
    assert.equal(bad.saved.length, 0);
  }
});

// 한글 글자 하나를 encoding 문자표로 적은 한 쪽짜리 PDF. mode 는 글자 앞에 둘 명령, toUnicode 는 글꼴의 ToUnicode 내용이다
function koreanPdf(encoding, { mode = '', ordering = 'Korea1', toUnicode = '' } = {}) {
  const text = `BT ${mode} /F1 24 Tf 40 100 Td <b1e8> Tj ET`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    encoding ? `<< /Type /Font /Subtype /Type0 /BaseFont /Dotum /Encoding /${encoding} /DescendantFonts [6 0 R] ${toUnicode && '/ToUnicode 8 0 R'} >>` : '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Dotum /CIDSystemInfo << /Registry (Adobe) /Ordering (${ordering}) /Supplement 1 >> /DW 1000 /FontDescriptor 7 0 R >>`,
    '<< /Type /FontDescriptor /FontName /Dotum /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>',
    `<< /Length ${toUnicode.length} >>\nstream\n${toUnicode}\nendstream`];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(pdf + `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
}

test('PDF 압축·이미지 저장: 글자가 빠질 PDF 는 완료라고 하지 않고 알린다', async () => {
  const warn = console.log;
  console.log = () => {}; // 그림판이 없다는 pdf.js 안내
  let real;
  try { real = require('../vendor/pdf.min.js'); } finally { console.log = warn; }
  real.GlobalWorkerOptions.workerSrc = path.join(ROOT, 'vendor', 'pdf.worker.min.js');
  // 노드에는 그림판이 없어 그리는 대신 그릴 내용만 읽는다. 글꼴은 이때 똑같이 준비된다
  const pdfjsLib = { GlobalWorkerOptions: {}, OPS: real.OPS, getDocument: (options) => ({ promise: real.getDocument({ ...options, verbosity: 0 }).promise.then((pdf) => {
    const getPage = pdf.getPage.bind(pdf);
    pdf.getPage = (n) => getPage(n).then((page) => { page.render = () => ({ promise: page.getOperatorList() }); return page; });
    return pdf;
  }) }) };
  const picked = { 'input[name=cLevel]:checked': 'mid', 'input[name=tiFmt]:checked': 'jpg', 'input[name=tiScale]:checked': '1' };
  const run = (tab, name, bytes) => runPdf(tab, [fileOf(name, bytes)], { pdfjsLib, picked });
  // 글꼴은 그대로 그려지고 ToUnicode 만 없는 문자표를 부르는 PDF
  const ownMap = koreanPdf('Identity-H', { ordering: 'Identity', toUnicode: 'begincmap\n/Adobe-Korea1-UCS2 usecmap\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\nendcmap' });
  for (const tab of ['Comp', 'Toimg']) {
    for (const encoding of ['KSCms-UHC-H', 'UniKS-UCS2-H', 'Identity-H']) {
      const map = encoding === 'Identity-H' ? 'Adobe-Korea1-UCS2' : encoding;
      for (const mode of ['', 'q 3 Tr Q', '3 Tr 2 Tr']) {
        const bad = await run(tab, '옛문서.pdf', koreanPdf(encoding, { mode }));
        assert.equal(bad.saved.length, 0, tab);
        assert.match(bad.error, new RegExp("'옛문서\\.pdf'.*" + map));
      }
      // 스캔 그림 위에 숨겨 둔 글자(OCR)는 빠져도 보이는 것이 그대로다
      const scan = await run(tab, '스캔.pdf', koreanPdf(encoding, { mode: '3 Tr' }));
      assert.equal(scan.error, '', tab + ' ' + encoding);
      assert.match(scan.status, /완료|원본을 그대로/);
    }
    const drawn = await run(tab, 'a.pdf', ownMap);
    assert.equal(drawn.error, '', tab);
    assert.match(drawn.status, /완료|원본을 그대로/);
    assert.equal((await runPdf(tab, [fileOf('a.pdf', koreanPdf(''))], { pdfjsLib, picked })).error, '', tab);
  }
});

test('영상 → GIF: 길이가 적히지 않은 녹화 WebM 도 길이를 알아내 연다', () => {
  const pick = (found) => {
    const page = open('video-gif.html');
    const vid = Object.assign(page.el('vid'), { load() {}, getAttribute: () => 'blob:x', duration: Infinity, videoWidth: 640, videoHeight: 360, currentTime: 0 });
    page.el('fi').files = [{ name: '녹화.webm', type: 'video/webm' }];
    page.el('fi').fire('change');
    vid.fire('loadedmetadata');
    if (vid.currentTime > 0) { vid.duration = found; vid.fire('seeked'); vid.fire('seeked'); }
    return { vid, status: page.el('st').textContent, off: page.el('gGo').disabled };
  };
  const good = pick(4);
  assert.match(good.status, /준비 완료 \(640×360, 4\.0초\)/);
  assert.equal(good.vid.currentTime, 0); // 미리보기는 처음 장면에서 시작한다
  assert.equal(good.off, false);
  assert.match(pick(Infinity).status, /재생할 수 없는 영상/);
});

test('사진 자르기: 고른 비율이 저장한 사진에서도 정확하다', async () => {
  const flush = () => new Promise((done) => setTimeout(done, 5));
  const pen = { save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, drawImage() {} };
  for (const [w, h] of [[1200, 800], [4032, 3024], [1000, 1777], [641, 480]]) {
    let saved, give;
    const els = {};
    const $ = (id) => els[id] || (els[id] = Object.assign(new El(), { getContext: () => pen, parentNode: { clientWidth: 760 } }));
    const ImgKit = {
      $, setStatus() {}, hideErr() {}, paintBg() {}, freeCanvas() {}, fmtBytes: String, baseName: String, extOf: () => 'png', encodeMsg: (e) => { throw e; },
      intake: (o) => { give = (f) => o.onFiles([f], 0, []); }, decode: async () => ({ width: w, height: h }), fitSize: (a, b) => ({ w: a, h: b, k: 1 }),
      newCanvas: (a, b) => ({ width: a, height: b, getContext: () => pen }), toBlob: async (cv) => ({ size: 1, cv }), save: (blob) => { saved = [blob.cv.width, blob.cv.height]; },
    };
    open('img-crop.html', { ImgKit, innerHeight: 900, document: Object.assign(new El(), { getElementById: $, querySelectorAll: () => [] }) });
    $('cFmt').value = 'keep';
    give({ name: 'a.png', type: 'image/png' });
    await flush();
    for (const ratio of ['1:1', '4:5', '16:9']) {
      $('cRatio').value = ratio;
      $('cRatio').fire('change');
      $('cSave').fire('click');
      await flush();
      const [a, b] = ratio.split(':').map(Number);
      assert.ok(Math.min(Math.abs(saved[0] - saved[1] * a / b), Math.abs(saved[1] - saved[0] * b / a)) <= 0.5, `${w}x${h} ${ratio}: ${saved}`);
      assert.match($('cSize').textContent, new RegExp(`${saved[0]} × ${saved[1]} 화소`));
    }
  }
});
