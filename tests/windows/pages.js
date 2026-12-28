'use strict';
// 모든 페이지: 콘솔 오류, 끊긴 내부 링크, 폰 너비 375px, 다운로드 단추 주소
const fs = require('node:fs');
const path = require('node:path');
const { assert } = require('./kit.js');

const LIVE = 'https://www.ssakkimchi.com/';

async function pages(k) {
  const list = fs.readdirSync(k.root).filter((f) => f.endsWith('.html')).concat('domino/index.html'), links = new Map(), outside = new Map();
  await k.check('모든 페이지 콘솔 오류 없음', async () => {
    const bad = [];
    for (const file of list) {
      const p = await k.open(file); await p.waitForTimeout(250);
      if (p.problems.length) bad.push(file + ': ' + p.problems.slice(0, 3).join(' | '));
      const here = await p.evaluate(() => [...document.querySelectorAll('a[href],img[src],link[href],script[src],source[src]')].map((e) => e.href || e.src));
      const ids = await p.evaluate(() => [...document.querySelectorAll('[id]')].map((e) => e.id));
      links.set(file, { here, ids }); await p.close();
    }
    assert.deepEqual(bad, []); return list.length + '쪽';
  });
  await k.check('내부 링크가 모두 열림', async () => {
    const bad = [], seen = new Map();
    for (const [file, { here }] of links) for (const h of here) {
      const u = new URL(h);
      if (h.startsWith(LIVE)) { u.host = new URL(k.site.base).host; u.protocol = 'http:'; } else if (!h.startsWith(k.site.base)) { if (/^https?:/.test(h)) outside.set(h, (outside.get(h) || new Set()).add(file)); continue; }
      const key = u.pathname;
      if (!seen.has(key)) seen.set(key, (await fetch(k.site.base + key, { method: 'HEAD' })).status);
      if (seen.get(key) !== 200) bad.push(`${file} → ${key} ${seen.get(key)}`);
      const to = key.slice(1) || 'index.html', id = decodeURIComponent(u.hash.slice(1));
      if (id && links.has(to) && !links.get(to).ids.includes(id)) bad.push(`${file} → ${to}#${id} 자리 없음`);
    }
    const map = [...fs.readFileSync(path.join(k.root, 'sitemap.xml'), 'utf8').matchAll(/<loc>([^<]*)/g)].map((m) => new URL(m[1]).pathname);
    for (const m of map) if ((await fetch(k.site.base + m, { method: 'HEAD' })).status !== 200) bad.push('sitemap ' + m);
    assert.deepEqual([...new Set(bad)], []); return `주소 ${seen.size}개, sitemap ${map.length}개`;
  });
  await k.check('폰 너비 375px 에서 옆으로 밀리지 않음', async () => {
    const ctx = await k.browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' }), bad = [];
    for (const file of list) {
      const p = await k.open(file, ctx);
      const r = await p.evaluate(() => { window.scrollTo(200, 0); const w = document.documentElement.scrollWidth; const wide = [...document.body.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.right + scrollX > 376; }).slice(0, 3).map((e) => e.tagName + '.' + e.className + '#' + e.id); return { x: scrollX, w, inner: innerWidth, wide }; });
      if (r.x > 0 || r.inner > 375) bad.push(`${file} 밀림 ${r.x}px 너비 ${r.w} ${r.wide.join(',')}`);
      await p.close();
    }
    // 결과가 길게 나오는 화면도 본다
    const busy = async (file, act) => { const p = await k.open(file, ctx); await act(p); const x = await p.evaluate(() => { window.scrollTo(200, 0); return [scrollX, innerWidth]; }); if (x[0] > 0 || x[1] > 375) bad.push(`${file} (결과 화면) 밀림 ${x}`); await p.close(); };
    await busy('loan-calc.html', async (p) => { await p.fill('#lnAmt', '999,999,999,999'); await p.fill('#lnRate', '12.345'); await p.fill('#lnTerm', '50'); await p.click('#lnTblWrap summary'); });
    await busy('ladder.html', async (p) => { await p.fill('#ldNames', Array.from({ length: 20 }, (_, i) => '아주 긴 참가자 이름 ' + i).join('\n')); await p.click('#ldFill'); await p.click('#ldStart'); });
    await busy('salary.html', async (p) => { await p.fill('#slAmt', '999999'); });
    await busy('password.html', async (p) => { await p.locator('#pwLen').fill('64'); });
    await busy('percent-calc.html', async (p) => { await p.fill('#a1', '999999999999999'); await p.fill('#a2', '99.123456789'); });
    await busy('text-tools.html', async (p) => { await p.fill('#ta', 'x'.repeat(5000)); });
    await ctx.close(); assert.deepEqual(bad, []); return list.length + '쪽과 결과 화면 6가지';
  });
  await k.check('밖으로 나가는 주소와 다운로드 단추', async () => {
    const bad = [], files = [];
    for (const [url, from] of outside) {
      if (url.startsWith('https://i.ytimg.com')) continue;
      const r = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(30000) }).catch((e) => ({ status: String(e.cause || e) }));
      const size = r.headers && Number(r.headers.get('content-length'));
      if (/\/download\/|\.(exe|zip|msi|crx)$/.test(url)) files.push(`${url.split('/').pop()} ${r.status} ${size ? (size / 1048576).toFixed(1) + 'MB' : ''}`);
      if (r.status !== 200) bad.push(`${r.status} ${url} (${[...from].slice(0, 3)})`);
    }
    console.log('받는 파일:\n  ' + files.join('\n  ')); assert.deepEqual(bad, []); return `주소 ${outside.size}개, 받는 파일 ${files.length}개 응답 200`;
  });
}

/* 실제 사이트는 읽기만 한다. 신고 양식과 api/ 는 건드리지 않는다 */
async function live(k) {
  const text = (b) => Buffer.from(b).toString('utf8').replace(/\r\n/g, '\n');
  await k.check('실제 사이트가 main 과 같음', async () => {
    const notes = [], bad = [];
    for (const f of ['salary.html', 'pdf.html', 'lunar-calendar.html', 'index.html']) {
      const r = await fetch(LIVE + (f === 'index.html' ? '' : f), { signal: AbortSignal.timeout(30000) }), got = text(await r.arrayBuffer()), want = text(fs.readFileSync(path.join(k.root, f)));
      if (r.status !== 200 || got !== want) { let i = 0; while (got[i] === want[i] && i < want.length) i += 1; bad.push(`${f} ${r.status} ${got.length}/${want.length} ${i}번째 글자부터 다름: ${JSON.stringify(got.slice(i, i + 80))} / ${JSON.stringify(want.slice(i, i + 80))}`); } else notes.push(f);
    }
    assert.deepEqual(bad, []); return notes.join(', ') + ' 글자까지 같음';
  });
  await k.check('실제 사이트 실수령액 화면', async () => {
    const p = await k.context.newPage(), problems = []; p.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 200)); });
    const r = await p.goto(LIVE + 'salary.html', { waitUntil: 'load', timeout: 45000 }); const net = await p.locator('#slNet').innerText(), options = await p.locator('#slPeriod option').allInnerTexts(); await p.close();
    assert.equal(r.status(), 200); assert.deepEqual(problems, []); return `연봉 5,000만원 → ${net}, 기간 선택: ${options.join(' | ')}`;
  });
}

module.exports = { pages, live };
