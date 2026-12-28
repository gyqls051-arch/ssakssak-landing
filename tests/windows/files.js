'use strict';
// 파일을 넣고 받는 도구: 받은 파일을 다시 열어 크기·글자·점 색을 본다
const fs = require('node:fs');
const path = require('node:path');
const { assert, QUADS, CORNERS, drawQuads, drawPhoto, REPO } = require('./kit.js');

const tab = (p, name) => p.locator(`.tab[data-tab=${name}]`).click();
const colours = (img, want) => want.forEach((c, i) => assert.ok(near(img.px[i], c), `점 ${i}: ${img.px[i]} (기대 ${c})`));
const near = (a, b, by = 26) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= by);
const JPG = 'image/jpeg', PNG = 'image/png';

async function pdf(k) {
  const a = k.fixture('a.pdf', '보고서 가.pdf'), b = k.fixture('b.pdf', '보고서 나.pdf');
  const PL = require(path.join(REPO, 'vendor/pdf-lib.min.js'));
  await k.check('PDF 합치기', async (open) => {
    const p = await open('pdf.html');
    await p.locator('#inMerge').setInputFiles([a, b]);
    await k.until(p, '#stMerge', /2개 파일/);
    await p.locator('#mergeList .fbtn[title="위로"]').nth(1).click();
    const out = await k.save(p, () => p.locator('#btnMerge').click()), doc = await k.pdf(out.data);
    assert.deepEqual(doc.map((x) => x.text.trim()), ['차카타 넷째 쪽', '파하하 다섯째 쪽', '가나다 첫째 쪽', '라마바 둘째 쪽', '사아자 셋째 쪽']);
    assert.deepEqual(doc.map((x) => x.w > x.h), [true, true, false, false, false]);
    assert.ok(doc.every((x) => x.ink > 300));
    return `${out.name} 5쪽, 순서 바꾼 대로 글자·종이 방향 맞음`;
  });
  await k.check('PDF 나누기', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'split');
    await p.locator('#inSplit').setInputFiles(a); await k.until(p, '#stSplit', /3페이지/);
    await p.locator('#rangeInput').fill('3, 1');
    const one = await k.save(p, () => p.locator('#btnSplit').click());
    assert.equal(one.name, '보고서 가_extract.pdf');
    assert.deepEqual((await k.pdf(one.data)).map((x) => x.text.trim()), ['사아자 셋째 쪽', '가나다 첫째 쪽']);
    await p.locator('input[name=splitMode][value=each]').check(); await p.locator('#rangeInput').fill('1, 2-3');
    const each = k.unzip((await k.save(p, () => p.locator('#btnSplit').click())).data);
    assert.deepEqual(Object.keys(each), ['보고서 가_part1.pdf', '보고서 가_part2.pdf']);
    assert.equal((await k.pdf(each['보고서 가_part2.pdf'])).length, 2);
    await p.locator('input[name=splitMode][value=all]').check();
    const all = k.unzip((await k.save(p, () => p.locator('#btnSplit').click())).data);
    assert.equal((await k.pdf(all['보고서 가_p2.pdf']))[0].text.trim(), '라마바 둘째 쪽');
    assert.equal(Object.keys(all).length, 3);
    return '고른 쪽 2쪽, 범위별 ZIP 2개, 쪽별 ZIP 3개 모두 글자 맞음';
  });
  await k.check('PDF 용량 줄이기', async (open) => {
    const doc = await PL.PDFDocument.create(), photo = await k.paint(1800, 1300, drawPhoto, JPG, 0.95);
    for (let i = 0; i < 3; i += 1) { const im = await doc.embedJpg(photo), pg = doc.addPage([842, 595]); pg.drawImage(im, { x: 0, y: 0, width: 842, height: 595 }); pg.drawRectangle({ x: 0, y: 0, width: 200, height: 100, color: PL.rgb(1, 0, 0) }); photo[photo.length - 3] ^= 0; }
    const big = Buffer.from(await doc.save()), file = k.put('사진 많은 문서.pdf', big), sizes = [];
    const p = await open('pdf.html'); await tab(p, 'compress');
    for (const level of ['light', 'mid', 'max']) {
      await p.locator('#inComp').setInputFiles(file); await p.locator(`input[name=cLevel][value=${level}]`).check();
      const out = await k.save(p, () => p.locator('#btnComp').click(), 90000), got = await k.pdf(out.data, [[0.05, 0.95]]);
      assert.equal(out.name, '사진 많은 문서_small.pdf');
      assert.deepEqual(got.map((x) => [x.w, x.h]), [[842, 595], [842, 595], [842, 595]]);
      assert.ok(got.every((x) => near(x.px[0], [255, 0, 0])));
      sizes.push(out.data.length); await k.until(p, '#stComp', /줄었어요/);
    }
    assert.ok(sizes[0] < big.length && sizes[1] < sizes[0] && sizes[2] < sizes[1]);
    return `${big.length} → ${sizes.join(' / ')} 바이트, 3쪽 842×595 그대로`;
  });
  await k.check('PDF → 이미지', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'toimg');
    await p.locator('#inToimg').setInputFiles(a); await p.locator('input[name=tiFmt][value=png]').check();
    const zip = k.unzip((await k.save(p, () => p.locator('#btnToimg').click())).data);
    assert.deepEqual(Object.keys(zip), ['보고서 가_1.png', '보고서 가_2.png', '보고서 가_3.png']);
    const im = await k.image(zip['보고서 가_2.png'], PNG, Array.from({ length: 400 }, (_, i) => [0.13 + 0.4 * (i % 40) / 40, 0.61 + 0.05 * Math.floor(i / 40) / 10]));
    assert.deepEqual([im.w, im.h], [1191, 1684]);
    const dark = im.px.filter((x) => x[0] < 128).length;
    assert.ok(dark > 20, '글자 자리의 검은 점 ' + dark);
    await p.locator('input[name=tiFmt][value=jpg]').check(); await p.locator('#tiRange').fill('2');
    const one = await k.save(p, () => p.locator('#btnToimg').click());
    assert.equal(one.name, '보고서 가_2.jpg'); assert.equal(one.data.readUInt16BE(0), 0xffd8);
    return `PNG 3장 ZIP, 1191×1684, 글자 점 ${dark}/400, 한 쪽은 JPG 한 장`;
  });
  await k.check('PDF: 문자표가 필요한 예전 한글 문서', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'toimg');
    await p.locator('#inToimg').setInputFiles(k.fixture('old-font.pdf', '오래된 문서.pdf'));
    let saved = null; p.on('download', (d) => { saved = d.suggestedFilename(); });
    await p.locator('#btnToimg').click(); await k.until(p, '#stToimg', /완료|실패/);
    await p.waitForTimeout(500); p.problems.length = 0;
    assert.equal(saved, null, '글자가 빠진 그림을 완료로 저장함: ' + saved);
    assert.match(await k.text(p, '#errToimg'), /글자가 빠져요/);
    return '글자가 빠지는 문서는 저장하지 않고 까닭을 알려 줌';
  });
  await k.check('PDF: 예전 한글 문서는 줄이기에서도 막음', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'compress');
    await p.locator('#inComp').setInputFiles(k.fixture('old-font.pdf', '오래된 문서.pdf'));
    let saved = null; p.on('download', (d) => { saved = d.suggestedFilename(); });
    await p.locator('#btnComp').click(); await k.until(p, '#stComp', /완료|실패|저장하지/);
    await p.waitForTimeout(500); p.problems.length = 0;
    assert.equal(saved, null); assert.match(await k.text(p, '#errComp'), /글자가 빠져요/);
    return '저장하지 않고 까닭을 알려 줌';
  });
  // 그림은 위 3/4, 글자는 그 아래 흰 자리에 있다. 글자가 보이는 문서만 아래에 검은 점이 있어야 한다
  for (const [file, name, letters] of [['scan-hidden-text.pdf', '스캔 문서', false], ['own-glyphs.pdf', '글꼴 넣은 문서', true]]) {
    await k.check('PDF: 문자표가 없어도 보이는 것이 다 그려지는 ' + name, async (open) => {
      const quads = [[0.1, 0.1], [0.9, 0.1], [0.1, 0.65], [0.9, 0.65]];
      const below = Array.from({ length: 1000 }, (_, i) => [0.1 + 0.3 * (i % 50) / 50, 0.78 + 0.2 * Math.floor(i / 50) / 20]);
      const look = (px, where) => {
        colours({ px }, QUADS);
        const dark = px.slice(4).filter((x) => x[0] < 128).length;
        assert.ok(letters ? dark > 40 : dark === 0, `${where}: 글자 자리의 검은 점 ${dark}`);
        return dark;
      };
      const p = await open('pdf.html'), input = k.fixture(file, name + '.pdf'); await tab(p, 'toimg');
      const run = async (btn, st, errBox) => {
        const got = p.waitForEvent('download', { timeout: 20000 }).catch(() => null);
        await p.locator(btn).click(); await k.until(p, st, /완료|실패|저장하지/);
        assert.match(await k.text(p, st), /완료/, await k.text(p, errBox));
        const d = await got; assert.ok(d, '받은 파일이 없음');
        return fs.readFileSync(await d.path());
      };
      await p.locator('#inToimg').setInputFiles(input); await p.locator('input[name=tiFmt][value=jpg]').check();
      const image = await k.image(await run('#btnToimg', '#stToimg', '#errToimg'), JPG, [...quads, ...below]), one = look(image.px, '이미지');
      await tab(p, 'compress'); await p.locator('#inComp').setInputFiles(input);
      const [page] = await k.pdf(await run('#btnComp', '#stComp', '#errComp'), [...quads, ...below]), two = look(page.px, '줄인 PDF');
      return `이미지와 줄인 PDF 모두 저장됨, 그림 색 맞음, 글자 점 ${one}·${two}/1000`;
    });
  }
  await k.check('이미지 → PDF', async (open) => {
    const png = await k.paint(300, 200, drawQuads), p = await open('pdf.html'); await tab(p, 'imgpdf');
    await p.locator('#inImg').setInputFiles([k.put('그림.png', png), k.put('사각.jpg', await k.paint(400, 300, drawQuads, JPG))]);
    const out = await k.save(p, () => p.locator('#btnImg').click()), doc = await k.pdf(out.data, CORNERS);
    assert.deepEqual(doc.map((x) => [x.w, x.h]), [[300, 200], [400, 300]]); doc.forEach((x) => colours(x, QUADS));
    return '2쪽, 300×200·400×300, 네 귀퉁이 색 맞음';
  });
  await k.check('이미지 → PDF: 휴대폰으로 세워 찍은 사진', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'imgpdf');
    await p.locator('#inImg').setInputFiles(k.fixture('phone.jpg', '세로 사진.jpg'));
    const [x] = await k.pdf((await k.save(p, () => p.locator('#btnImg').click())).data, CORNERS);
    assert.deepEqual([x.w, x.h], [480, 640], '사진이 누움'); colours(x, QUADS);
    return '480×640 으로 바로 섬';
  });
  await k.check('이미지 → PDF: 확장자가 틀린 사진', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'imgpdf');
    await p.locator('#inImg').setInputFiles(k.put('사실은 PNG.jpg', await k.paint(300, 200, drawQuads)));
    p.locator('#btnImg').click().catch(() => {}); await k.until(p, '#stImg', /완료|실패/);
    assert.match(await k.text(p, '#stImg'), /완료/, await k.text(p, '#errImg'));
    return '내용으로 가려 PDF 로 만듦';
  });
  await k.check('PDF 페이지 정리', async (open) => {
    const p = await open('pdf.html'); await tab(p, 'pages');
    await p.locator('#inPages').setInputFiles(a);
    await p.waitForFunction(() => document.querySelectorAll('#pgGrid img').length === 3);
    await p.waitForTimeout(300);
    await p.locator('[aria-label="1쪽 지우기"]').click(); await p.locator('[aria-label="2쪽 오른쪽으로 돌리기"]').click(); await p.locator('[aria-label="3쪽 앞으로"]').click();
    await p.locator('#pgNum').selectOption('center'); await p.locator('#pgStart').fill('7');
    const out = await k.save(p, () => p.locator('#btnPages').click()), doc = await k.pdf(out.data);
    assert.equal(out.name, '보고서 가_정리.pdf');
    assert.deepEqual(doc.map((x) => [x.text.replace(/\s/g, ''), x.rotate]), [['사아자셋째쪽7', 0], ['라마바둘째쪽8', 90]]);
    return '1쪽 지움, 3쪽을 앞으로, 2쪽 90° 회전, 쪽 번호 7·8';
  });
}

async function hwp(k, samples) {
  for (const [file, name, words] of [['KTX.hwp', '공모 안내서.hwp', ['공모안내서', '추진배경및목적', '사업수행안내']], ['biz_plan.hwp', '사업 계획서.hwp', ['사업수행계획서', '사업추진조직']], ['sample.hwpx', '모의고사.hwpx', ['수능모의고사', '이므로']]]) {
    await k.check('한글 → PDF: ' + name, async (open) => {
      const p = await open('hwp-pdf.html');
      await p.locator('#fileInput').setInputFiles(k.put(name, fs.readFileSync(path.join(samples, file))));
      await p.locator('#convertBtn').click(); await k.until(p, '#statusText', /변환 완료|변환 실패/, 170000);
      assert.match(await k.text(p, '#statusText'), /완료/, await k.text(p, '#errBox'));
      const out = await k.save(p, () => p.locator('#downloadBtn').click()), doc = await k.pdf(out.data), text = doc.map((x) => x.text).join('').replace(/\s/g, '');
      assert.equal(out.name, name.replace(/\.hwpx?$/, '.pdf'));
      assert.ok((await k.text(p, '#metaInfo')).includes(`총 ${doc.length} 페이지`));
      words.forEach((w) => assert.ok(text.includes(w), w + ' 없음: ' + text.slice(0, 200)));
      assert.ok(doc[0].ink > 300, '첫 쪽이 비어 있음');
      await p.waitForTimeout(1500);
      const shot = await p.locator('#previewFrame').screenshot(), view = await k.image(shot, PNG, Array.from({ length: 900 }, (_, i) => [(i % 30) / 30, Math.floor(i / 30) / 30]));
      const tones = new Set(view.px.map((x) => x.join())).size;
      const missing = await p.locator('#glyphNote').isVisible() ? (await k.text(p, '#glyphNote')).slice(0, 80) : '없음';
      return `${doc.length}쪽, ${out.data.length} 바이트, 글자 ${text.length}자, 못 찍은 글자: ${missing}, 미리보기 색 ${tones}가지`;
    });
  }
}

async function image(k) {
  const quads = await k.paint(1200, 800, drawQuads), photo = await k.paint(2400, 1800, drawPhoto, JPG, 0.95);
  const q = k.put('여행 사진.png', quads), ph = k.put('무거운 사진.jpg', photo), ready = (p, re = /준비됐어요/) => k.until(p, '#st', re);
  await k.check('HEIC 변환', async (open) => {
    const p = await open('heic.html'), notes = [];
    for (const [type, ext] of [[JPG, 'jpg'], [PNG, 'png'], ['image/webp', 'webp']]) {
      await p.locator('#heicFmt').selectOption(type); await p.locator('#fi').setInputFiles(k.fixture('phone.heic', '아이폰 사진.HEIC'));
      const link = p.locator(`a[download="아이폰 사진.${ext}"]`); await link.waitFor({ timeout: 60000 });
      const out = await k.save(p, () => link.click()), im = await k.image(out.data, type, CORNERS);
      assert.deepEqual([im.w, im.h], [640, 480]); colours(im, QUADS); notes.push(`${ext} ${out.data.length}바이트`);
    }
    const zip = k.unzip((await k.save(p, () => p.locator('#heicZip').click())).data);
    assert.equal(Object.keys(zip).length, 3);
    return notes.join(', ') + ', 640×480 색 맞음, ZIP 3장';
  });
  await k.check('이미지 변환·크기', async (open) => {
    const p = await open('image-tools.html');
    await p.locator('#in').setInputFiles([q, ph]); await k.until(p, '#st', /2개 이미지/);
    const notes = [];
    for (const [fmt, type, ext, size] of [['webp', 'image/webp', 'webp', '640'], ['jpeg', JPG, 'jpg', '1024'], ['png', PNG, 'png', '0']]) {
      await p.locator('#selFmt').selectOption(fmt); await p.locator('#selSize').selectOption(size);
      await p.locator('#btnGo').click(); await k.until(p, '#st', /전부 변환했어요/);
      const out = await k.save(p, () => p.locator('.fbtn.dl').first().click()), w = +size || 1200, im = await k.image(out.data, type, CORNERS);
      assert.equal(out.name, '여행 사진.' + ext); assert.deepEqual([im.w, im.h], [w, Math.round(w * 2 / 3)]); colours(im, QUADS);
      notes.push(`${ext} ${im.w}×${im.h}`);
    }
    const zip = k.unzip((await k.save(p, () => p.locator('#btnZip').click())).data);
    assert.deepEqual(Object.keys(zip), ['여행 사진.png', '무거운 사진.png']);
    return notes.join(', ') + ', ZIP 2장';
  });
  await k.check('이미지 용량 맞추기', async (open) => {
    const p = await open('img-size.html'), notes = []; p.on('dialog', (d) => d.accept());
    for (const [kb, type] of [['500', JPG], ['100', JPG], ['200', 'image/webp']]) {
      if (await p.locator('#szClear').isVisible()) await p.locator('#szClear').click();
      await p.locator('#fi').setInputFiles(ph); await ready(p);
      await p.locator('#szKb').fill(kb); await p.locator('#szFmt').selectOption(type); await p.locator('#szRun').click(); await ready(p, /완료/);
      const out = await k.save(p, () => p.locator('#flist button', { hasText: '저장' }).click()), im = await k.image(out.data, type);
      assert.ok(out.data.length <= +kb * 1024, `${out.data.length} > ${kb}KB`); assert.ok(out.data.length > +kb * 1024 * 0.4, '너무 작게 줄임 ' + out.data.length);
      assert.ok(Math.abs(im.w / im.h - 4 / 3) < 0.01); notes.push(`${kb}KB→${out.data.length}바이트 ${im.w}×${im.h}`);
    }
    return `${photo.length}바이트: ` + notes.join(', ');
  });
  await k.check('사진 자르기·회전', async (open) => {
    const p = await open('img-crop.html');
    await p.locator('#fi').setInputFiles(q); await k.until(p, '#st', /드래그해서/);
    await p.locator('[data-tf=r]').click();
    const turned = await k.save(p, () => p.locator('#cSave').click()), t = await k.image(turned.data, PNG, CORNERS);
    assert.deepEqual([t.w, t.h], [800, 1200]); colours(t, [QUADS[2], QUADS[0], QUADS[3], QUADS[1]]);
    await p.locator('[data-tf=l]').click(); await p.locator('[data-tf=h]').click(); await p.locator('#cRatio').selectOption('1:1');
    const sq = await k.save(p, () => p.locator('#cSave').click()), s = await k.image(sq.data, PNG, CORNERS);
    assert.equal(sq.name, '여행 사진_자름.png'); assert.deepEqual([s.w, s.h], [800, 800]); colours(s, [QUADS[1], QUADS[0], QUADS[3], QUADS[2]]);
    return '회전 800×1200, 좌우 뒤집고 1:1 800×800, 네 귀퉁이 색 맞음';
  });
  await k.check('사진 자르기: 모서리를 끌어 자르기', async (open) => {
    const p = await open('img-crop.html');
    await p.locator('#fi').setInputFiles(q); await k.until(p, '#st', /드래그해서/);
    await p.locator('#cbox').scrollIntoViewIfNeeded(); await p.waitForTimeout(900); // 부드럽게 밀리는 화면이 멈출 때까지
    const box = await p.locator('#cbox').boundingBox(), grip = await p.locator('#cbox [data-h=se]').boundingBox();
    await p.mouse.move(grip.x + 5, grip.y + 5); await p.mouse.down(); // 손잡이는 사진 안쪽 절반만 보인다
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 5 }); await p.mouse.up();
    const cut = await k.image((await k.save(p, () => p.locator('#cSave').click())).data, PNG, [[0.5, 0.5]]);
    assert.ok(Math.abs(cut.w - 600) <= 6 && Math.abs(cut.h - 400) <= 6, `끌어 자른 크기 ${cut.w}×${cut.h}`); colours(cut, [QUADS[0]]);
    assert.ok((await k.text(p, '#cSize')).includes(`${cut.w} × ${cut.h}`)); return `1200×800 을 끌어서 ${cut.w}×${cut.h}, 화면에 적힌 크기와 같음`;
  });
  await k.check('사진 합치기', async (open) => {
    const p = await open('img-merge.html'), small = k.put('작은 사진.png', await k.paint(400, 300, drawQuads));
    await p.locator('#fi').setInputFiles([q, small]); await ready(p, /./); await p.waitForFunction(() => !document.querySelector('#mgSave').disabled);
    await p.locator('#mgFmt').selectOption(PNG);
    const v = await k.image((await k.save(p, () => p.locator('#mgSave').click())).data, PNG, [[0.1, 0.05], [0.9, 0.95]]);
    assert.deepEqual([v.w, v.h], [400, 567]); colours(v, [QUADS[0], QUADS[3]]);
    await p.locator('#mgMode').selectOption('h'); await p.locator('#mgGap').fill('10');
    const h = await k.image((await k.save(p, () => p.locator('#mgSave').click())).data, PNG, [[0.02, 0.1], [0.98, 0.9]]);
    assert.deepEqual([h.w, h.h], [860, 300]); colours(h, [QUADS[0], QUADS[3]]);
    await p.locator('#mgMode').selectOption('g'); await p.locator('#mgGap').fill('0');
    const g = await k.image((await k.save(p, () => p.locator('#mgSave').click())).data, PNG);
    return `세로 400×567, 가로(간격 10) 860×300, 바둑판 ${g.w}×${g.h}`;
  });
  await k.check('사진 모자이크', async (open) => {
    const p = await open('img-mosaic.html'), src = await k.image(photo, JPG, [[0.5, 0.5]]), notes = [];
    const grid = (x, y) => Array.from({ length: 64 }, (_, i) => [x + (i % 8) / 2400, y + (i >> 3) / 1800]);
    const rough = (px) => px.reduce((s, c, i) => s + (i ? Math.abs(c[0] - px[i - 1][0]) : 0), 0);
    p.on('dialog', (d) => d.accept()); // 가린 곳을 버리고 새 사진을 열지 묻는 창
    const before = await k.image(photo, JPG, [...grid(0.5, 0.5), ...grid(0.1, 0.1)]);
    for (const mode of ['pixel', 'blur', 'black']) {
      await p.locator('#fi').setInputFiles(ph); await k.until(p, '#st', /드래그해서/);
      await p.locator('#mMode').selectOption(mode); await p.locator('#mFmt').selectOption(PNG); await p.locator('#mCenter').click();
      const out = await k.save(p, () => p.locator('#mSave').click()), im = await k.image(out.data, PNG, [...grid(0.5, 0.5), ...grid(0.1, 0.1)]);
      assert.deepEqual([im.w, im.h], [src.w, src.h]);
      const inside = im.px.slice(0, 64), outside = im.px.slice(64);
      if (mode === 'black') assert.ok(inside.every((c) => c[0] + c[1] + c[2] === 0));
      assert.ok(rough(inside) < rough(before.px.slice(0, 64)) * 0.35, `${mode} 안쪽 거칠기 ${rough(inside)} / ${rough(before.px.slice(0, 64))}`);
      assert.ok(outside.every((c, i) => near(c, before.px[64 + i], 3)), mode + ' 바깥이 바뀜');
      notes.push(`${mode} ${rough(before.px.slice(0, 64))}→${rough(inside)}`);
    }
    // 마우스로 가로 20~50%, 세로 30~55% 를 끌어 까맣게 칠한다
    await p.locator('#mReset').click(); await p.locator('#mview').scrollIntoViewIfNeeded(); await p.waitForTimeout(900);
    const v = await p.locator('#mview').boundingBox(), at = (x, y) => [v.x + v.width * x, v.y + v.height * y];
    await p.mouse.move(...at(0.2, 0.3)); await p.mouse.down(); await p.mouse.move(...at(0.5, 0.55), { steps: 6 }); await p.mouse.up();
    await k.until(p, '#st', /가렸어요/, 5000);
    const spots = [[0.22, 0.32], [0.48, 0.53], [0.17, 0.4], [0.53, 0.4], [0.35, 0.27], [0.35, 0.58]];
    const hand = await k.image((await k.save(p, () => p.locator('#mSave').click())).data, PNG, spots), raw = await k.image(photo, JPG, spots);
    assert.deepEqual(hand.px.slice(0, 2).map((c) => c[0] + c[1] + c[2]), [0, 0]); assert.ok(hand.px.slice(2).every((c, n) => near(c, raw.px[n + 2], 3)), '끌지 않은 곳이 바뀜');
    return '끌어서 가리기 됨, 안쪽 무늬 ' + notes.join(', ') + ', 바깥은 그대로';
  });
  await k.check('워터마크', async (open) => {
    const p = await open('img-watermark.html');
    await p.locator('#fi').setInputFiles([q, ph]); await ready(p); await p.locator('#wmText').fill('싹싹 워터마크'); await p.locator('#wmOp').fill('100');
    await p.locator('#wmRun').click(); await ready(p, /완료/);
    const pts = []; for (let y = 0; y < 60; y += 1) for (let x = 0; x < 100; x += 1) pts.push([(x + 0.5) / 100, (y + 0.5) / 60]);
    const out = await k.save(p, () => p.locator('#flist button', { hasText: '저장' }).first().click()), im = await k.image(out.data, PNG, pts), was = await k.image(quads, PNG, pts);
    const moved = pts.filter((_, i) => !near(im.px[i], was.px[i], 8));
    assert.equal(out.name, '여행 사진_워터마크.png'); assert.deepEqual([im.w, im.h], [1200, 800]);
    assert.ok(moved.length > 25, '바뀐 점 ' + moved.length); assert.ok(moved.every(([x, y]) => x > 0.4 && y > 0.8), '오른쪽 아래 밖이 바뀜');
    const zip = k.unzip((await k.save(p, () => p.locator('#wmZip').click())).data);
    assert.deepEqual(Object.keys(zip), ['여행 사진_워터마크.png', '무거운 사진_워터마크.jpg']);
    return `오른쪽 아래만 바뀐 점 ${moved.length}/6000, 크기 그대로, ZIP 2장`;
  });
  await k.check('SNS 크기', async (open) => {
    const p = await open('img-sns.html');
    await p.locator('#fi').setInputFiles(q); await ready(p); await p.locator('#snPreset').selectOption('1280x720'); await p.locator('#snRun').click(); await ready(p, /완료/);
    const out = await k.save(p, () => p.locator('#flist button', { hasText: '저장' }).click()), im = await k.image(out.data, JPG, CORNERS);
    assert.deepEqual([im.w, im.h], [1280, 720]); colours(im, QUADS); return `${out.name} 1280×720`;
  });
  await k.check('사진 정보 지우기', async (open) => {
    const p = await open('exif.html'), file = k.fixture('phone.jpg', '위치 있는 사진.jpg');
    await p.locator('#fi').setInputFiles(file); await k.until(p, '#st', /위치 정보가 든 사진이 1장/);
    const shown = await p.locator('#flist dl').evaluate((e) => e.textContent);
    for (const s of ['TestMaker TestPhone 9', '37.500000, 127.000000', '2026-05-04 03:02']) assert.ok(shown.includes(s), s + ' 없음: ' + shown);
    const out = await k.save(p, () => p.locator('#flist button', { hasText: '정보 지우고 저장' }).click()), im = await k.image(out.data, JPG, CORNERS);
    assert.ok(fs.readFileSync(file).includes('Exif\0\0')); assert.ok(!out.data.includes('Exif') && !out.data.includes('TestMaker'));
    assert.deepEqual([im.w, im.h], [480, 640]); colours(im, QUADS);
    return `${out.name}: 위치·기기 표시됨, 저장본에 Exif 없음, 480×640 바로 섬`;
  });
}

async function smart(k, person) {
  await k.check('사람 사진 배경 지우기', async (open) => {
    const p = await open('bg-remove.html');
    await p.locator('#fi').setInputFiles(k.put('인물 사진.png', fs.readFileSync(person))); await k.until(p, '#st', /준비됐어요/);
    await p.locator('#brRun').click(); await k.until(p, '#st', /완료|못했어요/, 120000);
    const out = await k.save(p, () => p.locator('#flist button', { hasText: '저장' }).click()), pts = [];
    for (let y = 0; y < 16; y += 1) for (let x = 0; x < 16; x += 1) pts.push([(x + 0.5) / 16, (y + 0.5) / 16]);
    const im = await k.image(out.data, PNG, pts), a = im.px.map((c) => c[3]);
    console.log(Array.from({ length: 16 }, (_, y) => a.slice(y * 16, y * 16 + 16).map((v) => (v > 200 ? '#' : v < 50 ? '.' : '+')).join('')).join('\n'));
    const kept = a.filter((v) => v > 200).length, gone = a.filter((v) => v < 50).length;
    assert.equal(out.name, '인물 사진_배경없음.png'); assert.deepEqual([im.w, im.h], [512, 512]);
    assert.ok(a[3 * 16 + 7] > 200, '얼굴이 지워짐'); assert.ok(a[15 * 16 + 7] > 200, '몸이 지워짐'); assert.ok(a[1 * 16 + 14] < 50, '오른쪽 위 배경이 남음'); assert.ok(a[1 * 16 + 1] < 50, '왼쪽 위 배경이 남음');
    return `512×512, 256칸 가운데 사람 ${kept}칸 남고 배경 ${gone}칸 투명`;
  });
  await k.check('이미지 글자 추출(OCR)', async (open) => {
    const lines = ['안녕하세요 반갑습니다', '오늘은 날씨가 맑아요', 'Hello Windows 2026'];
    const img = await k.paint(1100, 420, function draw(c, w, h) { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; c.font = '56px "Malgun Gothic"'; c.fillText('안녕하세요 반갑습니다', 60, 110); c.fillText('오늘은 날씨가 맑아요', 60, 220); c.fillText('Hello Windows 2026', 60, 330); });
    const p = await open('ocr.html');
    await p.locator('#fi').setInputFiles(k.put('캡처 글자.png', img)); await p.locator('#ocrRun').click(); await k.until(p, '#st', /완료|실패|찾지 못/, 170000);
    const got = await p.locator('#ocrOut').inputValue(), flat = got.replace(/\s/g, ''), want = lines.join('').replace(/\s/g, '');
    const d = Array.from({ length: want.length + 1 }, (_, i) => i); // 글자 거리
    for (let j = 1; j <= flat.length; j += 1) { let prev = d[0]; d[0] = j; for (let i = 1; i <= want.length; i += 1) { const t = d[i]; d[i] = Math.min(d[i] + 1, d[i - 1] + 1, prev + (want[i - 1] === flat[j - 1] ? 0 : 1)); prev = t; } }
    assert.ok(d[want.length] <= 2, `틀린 글자 ${d[want.length]}: ${got}`);
    const out = await k.save(p, () => p.locator('#ocrSave').click());
    assert.equal(out.name, '글자추출.txt'); assert.equal(out.data.toString('utf8').replace(/^\ufeff/, '').replace(/\r/g, ''), got.replace(/\r/g, ''));
    return `${want.length}자 가운데 ${d[want.length]}자 틀림: ${got.trim().replace(/\n+/g, ' / ')}`;
  });
}

async function media(k) {
  const scan = async (p, file) => { await p.locator('#fi').setInputFiles(file); await k.until(p, '#st', /읽었어요|못했어요/); return p.locator('#qrTxt').inputValue(); };
  await k.check('QR 만들고 읽기', async (open) => {
    const p = await open('qr.html'), s = await open('qr-scan.html'), notes = [];
    for (const [text, ecc, size] of [['https://example.com/한글?a=1&b=2', 'M', '8'], ['싹싹김치 QR 확인 😀\t끝', 'H', '12'], ['x'.repeat(900), 'L', '6']]) {
      await p.locator('#qrEcc').selectOption(ecc); await p.locator('#qrSize').selectOption(size); await p.locator('#qrText').fill(text);
      const out = await k.save(p, () => p.locator('#qrDl').click()), im = await k.image(out.data, PNG, [[0.001, 0.001]]);
      assert.deepEqual(im.px[0], [255, 255, 255, 255]); assert.equal(await scan(s, out.path), text); notes.push(`${im.w}px`);
    }
    await s.close(); return `주소·한글과 그림글자·900자 모두 같은 글자로 읽힘 (${notes.join(', ')})`;
  });
  const qr = (draw) => k.lab.evaluate(async ([src, arg]) => {
    if (!window.qrcode) await new Promise((ok) => { const s = document.createElement('script'); s.src = '/__lab/js/vendor/qrcode.min.js'; s.onload = ok; document.head.append(s); });
    qrcode.stringToBytes = arg.bytes ? () => arg.bytes : qrcode.stringToBytesFuncs['UTF-8'];
    const q = qrcode(0, 'M'); q.addData(arg.text || 'x'); q.make();
    const n = q.getModuleCount(), cv = document.createElement('canvas'); cv.width = cv.height = (n + 8) * 8; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.width); c.fillStyle = '#000';
    for (let r = 0; r < n; r += 1) for (let x = 0; x < n; x += 1) if (q.isDark(r, x)) c.fillRect((x + 4) * 8, (r + 4) * 8, 8, 8);
    return cv.toDataURL().split(',')[1];
  }, ['', draw]).then((b) => Buffer.from(b, 'base64'));
  await k.check('QR 읽기: 와이파이', async (open) => {
    const p = await open('qr-scan.html');
    await scan(p, k.put('와이파이.png', await qr({ text: 'WIFI:T:WPA;S:우리집 와이파이;P:a\\\\b\\;c\\:1;;' })));
    const t = await k.text(p, '#qrWifi'); assert.ok(t.includes('우리집 와이파이')); assert.ok(t.includes('a\\b;c:1'), t); return '이름과 비밀번호 a\\b;c:1 그대로';
  });
  await k.check('QR 읽기: 예전 한글(EUC-KR)', async (open) => {
    const p = await open('qr-scan.html'), got = await scan(p, k.put('예전 한글.png', await qr({ bytes: [0xC7, 0xD1, 0xB1, 0xDB, 0x20, 0x51, 0x52] })));
    assert.equal(got, '한글 QR'); return got;
  });
  const frames = (data) => k.lab.evaluate(async (b64) => {
    const d = new ImageDecoder({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), type: 'image/gif' }); await d.tracks.ready; await d.completed;
    const n = d.tracks.selectedTrack.frameCount, px = [], ms = [];
    for (let i = 0; i < n; i += 1) { const { image } = await d.decode({ frameIndex: i }); const cv = new OffscreenCanvas(image.displayWidth, image.displayHeight), c = cv.getContext('2d'); c.drawImage(image, 0, 0); px.push([...c.getImageData(cv.width / 2, cv.height / 2, 1, 1).data]); ms.push(image.duration / 1000); if (!i) px.size = [cv.width, cv.height]; image.close(); }
    return { n, px, ms, size: px.size };
  }, data.toString('base64'));
  const tone = (c) => (c[0] > 180 && c[1] > 180 ? 'Y' : c[0] > 180 ? 'R' : c[1] > 180 ? 'G' : c[2] > 180 ? 'B' : '?');
  await k.check('영상 → GIF', async (open) => {
    const p = await open('video-gif.html');
    await p.locator('#fi').setInputFiles(k.fixture('film.mp4', '짧은 영상.mp4')); await k.until(p, '#st', /준비 완료/);
    assert.match(await k.text(p, '#st'), /640×360, 4\.0초/);
    await p.locator('#gStart').fill('0.5'); await p.locator('#gLen').fill('3'); await p.locator('#gW').selectOption('480'); await p.locator('#gF').selectOption('10');
    await p.locator('#gGo').click(); await k.until(p, '#st', /완성|실패/, 120000);
    const out = await k.save(p, () => p.locator('#gvOut a').click());
    const g = await frames(out.data);
    assert.deepEqual(g.size, [480, 270]); assert.equal(g.n, 30); assert.ok(g.ms.every((m) => m === 100), '장 간격 ' + g.ms.join());
    assert.equal(g.px.map(tone).join(''), 'R'.repeat(5) + 'G'.repeat(10) + 'B'.repeat(10) + 'Y'.repeat(5));
    return `480×270, 30장, 100ms 간격(3초), 색 순서 맞음, ${out.data.length}바이트`;
  });
  await k.check('영상 → GIF: 길이가 적히지 않은 WebM', async (open) => {
    const p = await open('video-gif.html');
    await p.locator('#fi').setInputFiles(k.fixture('film-no-length.webm', '녹화 영상.webm')); await k.until(p, '#st', /준비 완료|없/);
    const t = await k.text(p, '#st'); assert.match(t, /640×360, 4\.0초/, t);
    await p.locator('#gStart').fill('1'); await p.locator('#gLen').fill('2'); await p.locator('#gF').selectOption('10'); await p.locator('#gGo').click(); await k.until(p, '#st', /완성|실패/, 120000);
    const g = await frames((await k.save(p, () => p.locator('#gvOut a').click())).data);
    assert.equal(g.px.map(tone).join(''), 'G'.repeat(10) + 'B'.repeat(10)); return t.split(' — ')[0] + ', 20장 색 순서 맞음';
  });
  await k.check('유튜브 썸네일', async (open) => {
    const p = await open('thumbnail.html'), notes = [];
    for (const url of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?t=3']) { await p.locator('#urlIn').fill(url); await p.locator('#goBtn').click(); await k.until(p, '#st', /찾았어요|없습니다/); assert.match(await k.text(p, '#st'), /찾았어요/); }
    p.problems.length = 0; // 없는 화질은 404 가 정상이다
    for (const a of await p.locator('#grid a').all()) { const out = await k.save(p, () => a.click()), im = await k.image(out.data, JPG); notes.push(`${out.name.split('_').pop()} ${im.w}×${im.h}`); }
    assert.match(notes[0], /maxresdefault\.jpg 1280×720/); await p.locator('#urlIn').fill('틀린 주소'); await p.locator('#goBtn').click(); assert.match(await k.text(p, '#errBox'), /알아보지 못했어요/);
    return notes.join(', ');
  });
  for (const [file, src, name] of [['heic.html', 'phone.heic', '끌어온 사진.heic'], ['video-gif.html', 'film.mp4', '끌어온 영상.mp4']]) {
    await k.check('끌어놓기로 넣기: ' + file, async (open) => {
      const p = await open(file), r = await p.locator('#drop').boundingBox(), cdp = await k.context.newCDPSession(p), at = { x: r.x + r.width / 2, y: r.y + r.height / 2, data: { items: [], files: [k.fixture(src, name)], dragOperationsMask: 1 } };
      const opened = []; k.context.on('page', (x) => opened.push(x));
      for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, ...at });
      await p.waitForTimeout(2500);
      assert.ok(p.url().endsWith(file), '브라우저가 파일을 대신 엶: ' + p.url()); for (const x of opened) await x.close().catch(() => {}); assert.equal(opened.length, 0, '브라우저가 새 탭에 파일을 따로 엶');
      await k.until(p, '#st', /완료/); return await k.text(p, '#st');
    });
  }
}

module.exports = { pdf, hwp, image, smart, media };
