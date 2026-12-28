const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const rows = require('../js/lunar-kr.js');
const official = JSON.parse(read('js/holidays-kr.json')).lunarMonths;

// 페이지 안의 SsakLunar 를 실제 스크립트 순서대로 불러온다.
function loadPage(name) {
  const context = vm.createContext({});
  vm.runInContext(read('js/vendor/lunar.js'), context);
  vm.runInContext(read('js/lunar-kr.js'), context);
  const html = read(name);
  const start = html.indexOf('var SsakLunar=');
  const setTable = html.indexOf('SsakLunar.setTable(', start);
  vm.runInContext(html.slice(start, html.indexOf('\n', setTable)), context);
  return (code) => JSON.parse(vm.runInContext('JSON.stringify(' + code + ')', context));
}

test('표의 월 시작일이 한국천문연구원 2026~2028 자료와 같다', () => {
  const have = new Set(rows.map((r) => r.join()));
  for (const row of official) assert.ok(have.has(row.join()), row.join());
});

test('표의 모든 달은 29일이나 30일이다', () => {
  for (let i = 1; i < rows.length; i++) {
    const days = (new Date(rows[i][3]) - new Date(rows[i - 1][3])) / 86400000;
    assert.ok(days === 29 || days === 30, rows[i].join());
  }
});

for (const page of ['age-calc.html', 'lunar-calendar.html']) {
  test(page + ' 은 한국 음력으로 바꾼다', () => {
    const run = loadPage(page);
    const lunar = (y, m, d, leap = false) => ({ y, m, leap, d });
    assert.deepEqual(run('SsakLunar.toLunar(1997,2,7)'), lunar(1996, 12, 30));
    assert.deepEqual(run('SsakLunar.toLunar(1997,2,8)'), lunar(1997, 1, 1));
    // 설날이 중국 춘절보다 하루 늦은 해
    assert.deepEqual(run('SsakLunar.toSolar(1988,1,false,1)'), { y: 1988, m: 2, d: 18 });
    // 추석과 부처님오신날
    assert.deepEqual(run('SsakLunar.toSolar(2025,8,false,15)'), { y: 2025, m: 10, d: 6 });
    assert.deepEqual(run('SsakLunar.toSolar(2012,4,false,8)'), { y: 2012, m: 5, d: 28 });
    // 한국과 중국의 윤달이 다른 해: 2012년 윤3월, 2017년 윤5월
    assert.deepEqual(run('SsakLunar.toLunar(2012,4,21)'), lunar(2012, 3, 1, true));
    assert.deepEqual(run('SsakLunar.toLunar(2017,6,24)'), lunar(2017, 5, 1, true));
    assert.equal(run('SsakLunar.toSolar(2017,6,true,1)'), null);
  });
}
