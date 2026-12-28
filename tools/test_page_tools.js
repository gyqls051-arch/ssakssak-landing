'use strict';
// 도구 페이지의 스크립트를 그대로 꺼내 가짜 DOM 에서 돌린다: node --test tools/test_page_tools.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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
  vm.runInNewContext(scripts[scripts.length - 1][1], {
    document, window, console, Blob, TextDecoder, TextEncoder, crypto: globalThis.crypto, navigator: {},
    URL: PageURL, location: { href: 'http://localhost/' },
    localStorage: { getItem: () => null, setItem() {} }, confirm: () => true,
    MutationObserver: class { observe() {} }, setTimeout: (fn) => timers.push(fn), clearTimeout() {}, ...extra,
  });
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
