'use strict';
// salary.html 의 스크립트를 그대로 꺼내 가짜 DOM 에서 돌린다: node --test tools/test_salary.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'salary.html'), 'utf8');
const script = html.match(/<script src="js\/income-tax-table\.js"><\/script>\s*<script>([\s\S]*?)<\/script>/)[1];
const SsakTax = require('../js/income-tax-table.js');

function open(now) {
  const els = {};
  const el = (value) => ({ value, textContent: '', innerHTML: '', on: {},
    classList: { add() {}, remove() {} }, addEventListener(type, fn) { this.on[type] = fn; } });
  Object.assign(els, { slAmt: el('5000'), slMeal: el('20'), slPeriod: el('h2'), slFam: el('1'), slKid: el('0') });
  class FakeDate extends Date { static now() { return Date.parse(now); } }
  vm.runInNewContext(script, { SsakTax, Date: FakeDate,
    document: { getElementById: (id) => els[id] || (els[id] = el('')) } });
  return els;
}

// 비과세 없이 월급(원)을 넣고 [국민연금, 건강보험, 장기요양, 고용보험, 소득세, 지방소득세, 공제 합계] 를 읽는다
function deductions(els, period, monthly) {
  els.tabM.on.click();
  els.slMeal.value = '0';
  els.slPeriod.value = period;
  els.slAmt.value = String(monthly / 10000);
  els.slAmt.on.input();
  return [...els.slRows.innerHTML.matchAll(/<b>-([\d,]+)원/g)].map((m) => Number(m[1].replace(/,/g, '')));
}

test('한국 시각 2027년 1월 1일 0시에 기본 기준월이 바뀐다', () => {
  assert.equal(open('2026-12-31T23:59:59+09:00').slPeriod.value, 'h2');
  assert.equal(open('2027-01-01T00:00:00+09:00').slPeriod.value, 'y27');
});

test('기준월을 고르는 칸과 요율 표가 맞는다', () => {
  const values = [...html.match(/<select id="slPeriod">.*?<\/select>/)[0].matchAll(/value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(values, ['y27', 'h2', 'h1']);
  const labels = values.map((v) => { const els = open('2026-12-28T12:00:00+09:00'); deductions(els, v, 3000000); return els.slTitle.textContent; });
  assert.deepEqual(labels, ['2027년 1~6월', '2026년 7~12월', '2026년 1~6월'].map((l) => `예상 월 실수령액 (${l} 기준)`));
});

test('2026년 보험료는 그대로다', () => {
  const els = open('2026-12-28T12:00:00+09:00');
  assert.deepEqual(deductions(els, 'h2', 3000000).slice(0, 4), [142500, 107850, 14171, 27000]);
  assert.deepEqual(deductions(els, 'h2', 200000).slice(0, 4), [19475, 10080, 1325, 1800]);
  assert.deepEqual(deductions(els, 'h2', 200000000).slice(0, 4), [313025, 4591740, 603355, 1800000]);
  assert.deepEqual(deductions(els, 'h1', 200000).slice(0, 4), [19000, 10080, 1325, 1800]);
  assert.deepEqual(deductions(els, 'h1', 10000000).slice(0, 4), [302575, 359500, 47238, 90000]);
});

test('2027년 보험료: 하한 아래, 중간, 상한 위', () => {
  const els = open('2027-01-02T12:00:00+09:00');
  assert.deepEqual(deductions(els, 'y27', 200000).slice(0, 4), [20500, 10080, 1401, 1800]);
  assert.deepEqual(deductions(els, 'y27', 3000000).slice(0, 4), [150000, 107850, 14991, 27000]);
  assert.deepEqual(deductions(els, 'y27', 10000000).slice(0, 4), [329500, 359500, 49971, 90000]);
  assert.deepEqual(deductions(els, 'y27', 200000000).slice(0, 4), [329500, 4715790, 655495, 1800000]);
  const all = deductions(els, 'y27', 3000000);
  assert.equal(all.slice(0, 6).reduce((a, b) => a + b, 0), all[6]);
});

test('줄 이름과 안내가 고른 기준월의 요율을 쓴다', () => {
  const els = open('2027-01-02T12:00:00+09:00');
  for (const text of ['국민연금 5% (2027년 1~6월)', '건강보험 3.595%', '장기요양보험 13.9%', '고용보험 0.9%']) assert.ok(els.slRows.innerHTML.includes(text), text);
  for (const text of ['월 최대 329,500원', '4,715,790원', '인상안(1.0%)']) assert.ok(els.slNote.textContent.includes(text), text);
  assert.match(els.kidLabel.textContent, /2007~2016년생/);
  deductions(els, 'h2', 3000000);
  for (const text of ['국민연금 4.75% (2026년 7~12월)', '장기요양보험 13.14%']) assert.ok(els.slRows.innerHTML.includes(text), text);
  assert.ok(!els.slNote.textContent.includes('인상안'));
  assert.match(els.kidLabel.textContent, /2006~2016년생/);
});
