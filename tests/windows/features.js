'use strict';
// 윈도우의 크롬·엣지에서 웹 도구를 처음부터 끝까지 써 본다. npm test 에는 들어가지 않는다.
//   node tests/windows/features.js --root <사이트 폴더> --label fixed --channel chrome --groups calc,pdf
const fs = require('node:fs');
const path = require('node:path');
const { start } = require('./kit.js');

const arg = (name, or) => { const i = process.argv.indexOf('--' + name); return i < 0 ? or : process.argv[i + 1]; };

(async () => {
  const label = arg('label', 'fixed'), channel = arg('channel', 'chrome'), files = require('./files.js'), pages = require('./pages.js');
  const k = await start({ root: path.resolve(arg('root', path.join(__dirname, '..', '..'))), label, channel });
  console.log(`${label} · ${channel} ${k.browser.version()} · ${process.platform}`);
  const groups = { calc: require('./calc.js'), pdf: files.pdf, hwp: (x) => files.hwp(x, arg('hwp')), image: files.image, smart: (x) => files.smart(x, arg('person')), media: files.media, more: require('./more.js'), pages: pages.pages, live: pages.live };
  try { for (const g of arg('groups', 'calc').split(',')) await groups[g](k); } finally { await k.stop(); }
  const bad = k.results.filter((r) => !r.ok);
  console.log(`\n${label} ${channel}: ${k.results.length - bad.length}/${k.results.length} 통과`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, k.results.map((r) => `| ${label} | ${channel} | ${r.name} | ${r.ok ? '됨' : '안 됨'} | ${r.note.replace(/\|/g, '/')} |`).join('\n') + '\n');
  process.exitCode = bad.length ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(2); });
