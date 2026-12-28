'use strict';
// 나머지 도구: 짧게 써 보고 답이 맞는지 본다
const { assert } = require('./kit.js');

module.exports = async (k) => {
  await k.check('계산기', async (open) => {
    const p = await open('calculator.html'), got = [];
    for (const [keys, want] of [['12×3+4=', '40'], ['(7−2)÷8=', '0.625'], ['200%=', '2']]) {
      for (const c of ['C', ...keys]) await p.locator(`.calc-keys:not(.sci) [data-k="${c}"]`).click();
      assert.equal((await p.locator('#cExpr').inputValue()).trim(), want); got.push(keys + want);
    }
    await p.locator('#cExpr').fill('sqrt(144)+2^10'); await p.keyboard.press('Enter');
    assert.match((await p.locator('#cExpr').inputValue()).replace(/,/g, ''), /^1036$/);
    return got.join(' / ') + ' / √144+2^10=1036';
  });
  await k.check('사주', async (open) => {
    const p = await open('saju.html');
    await p.locator('#sj-date').fill('1990-05-17'); await p.locator('#sj-go').click();
    await p.locator('.sj-detail summary').click(); const t = await k.text(p, '#sj-pillars'); // 1990년은 경오년, 5월 6일부터 신사월, 율리우스일로 센 일주는 임오
    for (const g of ['庚午', '辛巳', '壬午']) assert.ok(t.replace(/\s/g, '').includes(g), g + ' 없음: ' + t);
    return '1990-05-17 = 경오년 신사월 임오일';
  });
  await k.check('성격유형 테스트', async (open) => {
    const p = await open('mbti.html'); await p.locator('#mb-start').click();
    for (let i = 0; i < 24; i += 1) await p.locator('#mb-a').click();
    await p.locator('#mb-result').waitFor(); const t = await k.text(p, '#mb-type'); assert.match(t, /^[EI][SN][TF][JP]$/); return '24문항 → ' + t;
  });
  await k.check('타로 카드', async (open) => {
    const p = await open('tarot.html'); await p.locator('#tr-m3').click();
    for (let i = 0; i < 3; i += 1) await p.locator('.tr-card').nth(i * 2).click();
    await p.locator('#tr-faces').waitFor(); const n = await p.locator('#tr-faces > *').count(); assert.equal(n, 3); return '3장 고르면 결과 3장';
  });
  await k.check('이상형 월드컵', async (open) => {
    const p = await open('worldcup.html'); await p.locator('.wc-set').first().click();
    let n = 0; while (await p.locator('#wc-game').isVisible()) { await p.locator('#wc-l').click(); n += 1; }
    assert.equal(n, 15); return '16강 15경기 → ' + await p.locator('.wc-winner').innerText();
  });
  await k.check('키보드·마우스 테스트', async (open) => {
    const p = await open('input-test.html'); await p.locator('#kbd').focus(); await p.keyboard.press('a'); await p.waitForTimeout(500);
    assert.equal(await k.text(p, '#kCode'), 'KeyA'); await p.locator('#mz').scrollIntoViewIfNeeded(); await p.locator('#mzInfo').dblclick(); await p.locator('#mzInfo').click({ button: 'right' }); await p.mouse.wheel(0, 100); await p.waitForTimeout(300);
    assert.deepEqual(await Promise.all(['cL', 'cR', 'cD'].map((i) => k.text(p, '#' + i))), ['2', '1', '1']); assert.notEqual(await k.text(p, '#cW'), '0'); return 'A 키, 좌 2·우 1·더블 1·휠 확인';
  });
  await k.check('불량화소 체크', async (open) => {
    const p = await open('pixel-test.html'); await p.locator('#pxStart').click(); await p.waitForTimeout(800);
    const seen = new Set(); for (let i = 0; i < 4; i += 1) { seen.add(await p.locator('#pxOv').evaluate((e) => getComputedStyle(e).backgroundColor)); await p.locator('#pxOv').click(); await p.waitForTimeout(150); }
    const full = await p.evaluate(() => !!document.fullscreenElement); await p.keyboard.press('Escape'); assert.ok(seen.size >= 3, [...seen].join()); return `전체 화면 ${full}, 색 ${[...seen].join(' → ')}`;
  });
  await k.check('문제 보내기 양식(가짜 접수처)', async (open) => {
    const p = await open('report.html'); let sent; // 실제 접수처로는 보내지 않는다
    await p.route('**/api/report', (r) => { sent = r.request().postDataJSON(); return r.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true,"id":"test-1"}' }); });
    await p.locator('#app').selectOption('web-tools'); await p.locator('#what').fill('C:\\Users\\tester\\문서\\비밀.pdf 를 합치면 멈춰요'); await p.waitForTimeout(1500);
    await p.locator('#sendButton').click(); await p.locator('#successBox').waitFor(); assert.equal(await k.text(p, '#successId'), 'test-1');
    const body = JSON.stringify(sent); assert.ok(!/tester|비밀\.pdf/.test(body), '경로가 그대로 나감: ' + body); return '보낸 뒤 접수 번호 표시, 경로와 파일 이름은 가려서 보냄';
  });
  await k.check('도구 검색과 도미노', async (open) => {
    const p = await open('archive.html'), box = p.locator('input[type=search]').first(); await box.fill('ㅅㅅㄹ'); await p.waitForTimeout(300);
    assert.ok(await p.locator('a[href*="salary.html"]').count()); const d = await k.open('domino/index.html'); await d.waitForTimeout(1500);
    const n = await d.locator('canvas,button').count(); assert.deepEqual(d.problems, []); await d.close(); assert.ok(n > 0); return '도미노 화면 열림';
  });
};
