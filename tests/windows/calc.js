'use strict';
// 계산기·글자 도구·뽑기: 값을 손으로 따로 계산한 정답과 견준다
const fs = require('node:fs');
const path = require('node:path');
const { assert, REPO } = require('./kit.js');

const num = (s) => Number(String(s).replace(/[^\d.-]/g, ''));
const today = () => { const t = new Date(Date.now() + 9 * 3600e3); return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()); };
const iso = (n) => new Date(n).toISOString().slice(0, 10);
const set = async (page, values) => { for (const [id, v] of Object.entries(values)) { const el = page.locator('#' + id); if ((await el.evaluate((e) => e.tagName)) === 'SELECT') await el.selectOption(v); else await el.fill(v); } };

module.exports = async (k) => {
  await k.check('실수령액: 연봉 5,000만원 (2026년 하반기)', async (open) => {
    const p = await open('salary.html');
    await set(p, { slAmt: '5000', slMeal: '20', slPeriod: 'h2', slFam: '1', slKid: '0' });
    const rows = await p.locator('#slRows .sl-row b').allInnerTexts();
    const v = rows.map(num).map(Math.abs);
    // 세전 50,000,000/12, 비과세 20만, 연금 3,966,000×4.75%, 건강 3.595%, 요양 13.14%, 고용 0.9%
    assert.deepEqual(v.slice(0, 5), [4166667, 188385, 142602, 18738, 35700]);
    const tax = require(path.join(REPO, 'js/income-tax-table.js')).tax(3966667, 1, 0);
    assert.deepEqual(v.slice(5, 7), [tax, Math.floor(tax / 100) * 10]);
    const cut = v.slice(1, 7).reduce((a, b) => a + b, 0);
    assert.equal(v[7], cut);
    assert.equal(num(await k.text(p, '#slNet')), 4166667 - cut);
    return `월 실수령 ${await k.text(p, '#slNet')}, 공제 ${cut.toLocaleString()}원, 소득세 ${tax.toLocaleString()}원`;
  });
  await k.check('실수령액: 2027년 1~6월 요율', async (open) => {
    const p = await open('salary.html');
    assert.ok(await p.locator('#slPeriod option[value=y27]').count(), '2027년 기간을 고를 수 없음');
    await set(p, { slAmt: '5000', slMeal: '20', slPeriod: 'y27' });
    const v = (await p.locator('#slRows .sl-row b').allInnerTexts()).map(num).map(Math.abs);
    assert.deepEqual(v.slice(0, 5), [4166667, 198300, 142602, 19822, 35700]);
    return `월 실수령 ${await k.text(p, '#slNet')}, 국민연금 198,300원`;
  });
  await k.check('퇴직금과 연차수당', async (open) => {
    const p = await open('severance.html');
    await set(p, { svIn: '2023-01-01', svOut: '2025-12-31', svPay: '900', svBonus: '0', svEtc: '0' });
    // 900/92일 × 30 × 1096/365 = 881.24
    assert.equal(num(await k.text(p, '#svNet')), 881);
    assert.match(await k.text(p, '#svRows'), /1,096일/);
    await set(p, { alPay: '300', alDays: '10' });
    assert.match(await k.text(p, '#alRows'), /약 115만/);
    await set(p, { svOut: '2023-12-30' });
    const under = await k.text(p, '#svNet');
    await set(p, { svOut: '2023-12-31' });
    assert.equal(under, '발생 안 함');
    assert.match(await k.text(p, '#svNet'), /만원/);
    return '3년 근속 881만원, 연차 10일 115만원, 1년에 하루 모자라면 발생 안 함';
  });
  await k.check('대출 이자: 세 가지 상환 방식', async (open) => {
    const p = await open('loan-calc.html');
    const plan = (type, P, rate, n) => { // 매달 이자 원 단위 반올림, 마지막 달에 잔액 정리
      const r = rate / 1200, q = (1 + r) ** n, pay = Math.round(P * r * q / (q - 1)); let bal = P, sum = 0;
      for (let i = 1; i <= n; i += 1) { const it = Math.round(bal * r), pr = i === n ? bal : type === 'equal-pmt' ? pay - it : type === 'equal-prin' ? Math.round(P / n) : 0; bal -= pr; sum += it; }
      return { pay, sum };
    };
    const notes = [];
    for (const type of ['equal-pmt', 'equal-prin', 'bullet']) {
      await set(p, { lnAmt: '100,000,000', lnRate: '4.5', lnTerm: '30', lnType: type });
      const want = plan(type, 1e8, 4.5, 360), text = await k.text(p, '#lnOut');
      assert.ok(text.includes(want.sum.toLocaleString() + '원'), `${type} 총 이자 ${want.sum} 없음: ${text}`);
      if (type === 'equal-pmt') assert.ok(text.includes(want.pay.toLocaleString() + '원'));
      if (!(await p.locator('#lnTblWrap').evaluate((e) => e.open))) await p.locator('#lnTblWrap summary').click();
      await p.waitForFunction(() => document.querySelectorAll('#lnTbody tr').length > 0);
      const rows = await p.locator('#lnTbody tr').evaluateAll((t) => t.map((r) => [...r.cells].map((c) => Number(c.textContent.replace(/[^\d]/g, '')))));
      assert.equal(rows.length, 360);
      assert.equal(rows.reduce((a, r) => a + r[1], 0), 1e8);
      assert.equal(rows[359][4], 0);
      notes.push(`${type} 총이자 ${want.sum.toLocaleString()}`);
    }
    return notes.join(', ') + ', 상환표 360줄 원금 합계 1억';
  });
  await k.check('나이 계산', async (open) => {
    const p = await open('age-calc.html');
    await p.locator('#agToday').uncheck();
    await set(p, { agBirth: '1990-05-17', agRef: '2026-12-28' });
    const a = await k.text(p, '#agOut');
    for (const s of ['36세', '37세', '말띠', '36년 7개월 11일', '140일 남음']) assert.ok(a.includes(s), s + ' 없음: ' + a);
    await set(p, { agBirth: '1990-01-10' });
    assert.ok((await k.text(p, '#agOut')).includes('뱀띠'), '설날 전 출생의 띠');
    return '만 36·세는 37세, 말띠, 생일까지 140일, 설날 전 출생 띠 맞음';
  });
  await k.check('나이 계산: 한국 설날이 중국보다 하루 늦은 해의 띠', async (open) => {
    const p = await open('age-calc.html');
    await set(p, { agBirth: '1997-02-07' });
    const t = await k.text(p, '#agOut'); assert.ok(t.includes('쥐띠'), '1997-02-07 은 한국 설날(2월 8일) 전이라 쥐띠: ' + (/..띠|.띠/.exec(t) || [''])[0]);
    return '1997-02-07 출생 = 쥐띠';
  });
  await k.check('디데이', async (open) => {
    const p = await open('dday.html');
    await set(p, { dTarget: iso(today() + 100 * 864e5) });
    assert.equal(await k.text(p, '#dBig'), 'D-100');
    await set(p, { dTarget: '2024-02-29' });
    assert.match(await k.text(p, '#anniv'), /1주년\s*2025년 2월 28일/);
    assert.match(await k.text(p, '#anniv'), /100일\s*2024년 6월 8일/);
    await set(p, { nDays: '1000' });
    await p.locator('#nCalc').click();
    const t = new Date(today() + 1000 * 864e5);
    assert.ok((await k.text(p, '#nOut')).startsWith(`${t.getUTCFullYear()}년 ${t.getUTCMonth() + 1}월 ${t.getUTCDate()}일`));
    return 'D-100, 윤일 1주년 2월 28일, 1000일 뒤 ' + (await k.text(p, '#nOut'));
  });
  await k.check('퍼센트 여섯 가지', async (open) => {
    const p = await open('percent-calc.html');
    await set(p, { a1: '50000', a2: '15', b1: '30', b2: '120', c1: '80', c2: '100', d1: '39,000', d2: '30', e1: '100000', e2: '10', f1: '12.5', f2: '15' });
    const got = [];
    for (const [id, want] of [['a', '7,500'], ['b', '25%'], ['c', '증가 25%'], ['d', '27,300'], ['e', '110,000'], ['f', '+2.5 %p']]) {
      const t = (await k.text(p, `#${id}Out .res-main`)).trim(); assert.equal(t, want); got.push(t);
    }
    return got.join(' / ');
  });
  await k.check('음력 변환과 달력', async (open) => {
    const p = await open('lunar-calendar.html');
    const s2l = async (d) => { await set(p, { cvS: d }); return k.text(p, '#cvSOut'); };
    const l2s = async (y, m, d, leap) => { await set(p, { cvY: y, cvM: m, cvD: d }); await p.locator('#cvLeap').setChecked(!!leap); return k.text(p, '#cvLOut'); };
    assert.equal(await s2l('2026-02-17'), '음력 2026년 1월 1일');
    assert.equal(await s2l('2027-02-07'), '음력 2027년 1월 1일');
    assert.ok((await l2s('2026', '8', '15')).startsWith('양력 2026년 9월 25일 (금)'));
    assert.ok((await l2s('2025', '6', '1', true)).startsWith('양력 2025년 7월 25일'));
    await p.locator('#lcY').selectOption('2026'); await p.locator('#lcM').selectOption('9');
    const hol = await k.text(p, '#lcHolList');
    assert.match(hol, /9월 25일 \(금\) 추석/);
    return '설날 2026-02-17·2027-02-07, 추석 9월 25일, 2025 윤6월 1일 = 7월 25일, 9월 공휴일 표시';
  });
  await k.check('음력: 한국과 중국이 하루 다른 옛 설날', async (open) => {
    const p = await open('lunar-calendar.html');
    await set(p, { cvS: '1997-02-08' });
    assert.equal(await k.text(p, '#cvSOut'), '음력 1997년 1월 1일');
    return '1997-02-08 = 음력 1월 1일';
  });
  await k.check('비밀번호', async (open) => {
    const p = await open('password.html');
    await p.locator('#pwLen').fill('32');
    await p.locator('#oSym').uncheck(); await p.locator('#oAmbig').check();
    const seen = new Set();
    for (let i = 0; i < 60; i += 1) { await p.locator('#pwGen').click(); const v = await k.text(p, '#pwOut'); assert.match(v, /^[A-HJ-NP-Za-km-z2-9]{32}$/); seen.add(v); }
    assert.equal(seen.size, 60);
    await p.locator('#oSym').check(); await p.locator('#pwCopy').click();
    await k.until(p, '#st', /복사했어요/);
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), await k.text(p, '#pwOut'));
    return '32자 60개 모두 다름, 헷갈리는 글자 없음, 복사한 값 같음';
  });
  await k.check('텍스트 도구', async (open) => {
    const p = await open('text-tools.html');
    const op = async (name, from) => { await p.locator('#ta').fill(from); await p.locator(`[data-op=${name}]`).click(); return p.locator('#ta').inputValue(); };
    await p.locator('#ta').fill('안녕 hello\n둘째 줄');
    const stat = await Promise.all(['cAll', 'cNoSp', 'cBytes', 'cWords', 'cLines'].map((i) => k.text(p, '#' + i)));
    assert.deepEqual(stat, ['13', '10', '23', '4', '2']);
    assert.equal(await op('dedupe', '나\n가\n나\n다'), '나\n가\n다');
    assert.equal(await op('sort', '다\n가\n나'), '가\n나\n다');
    assert.equal(await op('sortrev', '다\n가\n나'), '다\n나\n가');
    assert.equal(await op('empty', '가\n\n \n나'), '가\n나');
    assert.equal(await op('cap', 'hello world'), 'Hello World');
    assert.equal(await op('upper', 'abc 가'), 'ABC 가');
    await p.locator('#undoBtn').click();
    assert.equal(await p.locator('#ta').inputValue(), 'abc 가');
    await p.locator('#copyBtn').click(); await k.until(p, '#st', /복사했어요/);
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), 'abc 가');
    return '13자·10자·23바이트·4단어·2줄, 정리 6가지와 실행 취소·복사 맞음';
  });
  await k.check('사다리타기', async (open) => {
    const p = await open('ladder.html');
    const names = ['하나', '둘', '셋', '넷', '다섯', '여섯'], prizes = ['A', 'B', 'C', 'D', 'E', 'F'];
    await set(p, { ldNames: names.join('\n'), ldRes: prizes.join('\n') });
    await p.locator('#ldStart').click();
    // 화면에 그려진 가로줄만 보고 따로 따라간다
    const want = await p.locator('#ldStage svg').evaluate((s) => {
      const xs = [...s.querySelectorAll('.ld-rail')].map((l) => +l.getAttribute('x1'));
      const rungs = [...s.querySelectorAll('.ld-rung')].map((l) => [+l.getAttribute('y1'), xs.indexOf(+l.getAttribute('x1')), xs.indexOf(+l.getAttribute('x2'))]).sort((a, b) => a[0] - b[0]);
      return xs.map((_, i) => rungs.reduce((at, [, a, b]) => (at === a ? b : at === b ? a : at), i));
    });
    await p.locator('#ldAll').click();
    await p.waitForFunction(() => document.querySelectorAll('#ldList li').length === 6, null, { timeout: 15000 });
    const got = (await p.locator('#ldList li').allInnerTexts()).sort();
    assert.deepEqual(got, names.map((n, i) => `${n} → ${prizes[want[i]]}`).sort());
    assert.equal(new Set(want).size, 6);
    await p.locator('#ldCopy').click(); await k.until(p, '#ldSt', /6줄을 복사/);
    assert.equal((await p.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/).length, 6);
    return got.join(', ');
  });
  await k.check('사다리타기: 그리는 중에 새로 만들기', async (open) => {
    const p = await open('ladder.html');
    await p.locator('#ldStart').click();
    await p.locator('.ld-name').first().click();
    await p.locator('#ldStart').click();
    await p.waitForTimeout(3600);
    assert.equal(await p.locator('#ldList li').count(), 0, '앞 사다리의 결과가 새 판에 적힘');
    return '새 판에 앞 결과가 적히지 않음';
  });
  await k.check('돌림판', async (open) => {
    const p = await open('roulette.html');
    const items = ['치킨', '피자', '초밥', '국밥', '라면'];
    await p.locator('#whItems').fill(items.join('\n')); await p.locator('#whRemove').check();
    await p.locator('#whSpin').click();
    await p.waitForFunction(() => document.querySelector('#whRes').classList.contains('done'), null, { timeout: 15000 });
    const win = await k.text(p, '#whRes');
    const deg = await p.locator('#whCanvas').evaluate((e) => Number(/rotate\((.*)deg/.exec(e.style.transform)[1]));
    assert.equal(items[Math.floor((((-deg % 360) + 360) % 360) / 72)], win, '화살표가 가리키는 칸과 결과가 다름');
    assert.equal(await p.locator('#whItems').inputValue(), items.filter((x) => x !== win).join('\n'));
    assert.equal(await p.locator('#whHist li').first().innerText(), win);
    return `${win}: 화살표 칸과 같음, 목록에서 빠짐, 기록에 남음`;
  });
};
