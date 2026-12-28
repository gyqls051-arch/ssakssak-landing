'use strict';
// 배포본과 같은 조건의 작은 정적 서버: vercel.json 의 머리글(CSP 등)과 .vercelignore 를 그대로 따른다.
// 서버 함수(api/)는 돌리지 않는다. /__lab/ 은 결과 파일을 여는 검사용 빈 페이지다.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const TYPES = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', wasm: 'application/wasm',
  ttf: 'font/ttf', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', xml: 'application/xml', zip: 'application/zip',
};

function ignoredBy(file) {
  const rules = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')) : [];
  return rules.map((rule) => {
    const body = rule.replace(/\/$/, '');
    const re = body.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*');
    return new RegExp((body.includes('/') ? '^' : '(^|/)') + re + '(/|$)');
  });
}

function serve(root, lab) {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  const heads = config.headers.map((h) => ({ re: new RegExp('^' + h.source + '$'), list: h.headers }));
  const ignored = ignoredBy(path.join(root, '.vercelignore'));
  const visible = (rel) => !ignored.some((re) => re.test(rel)) && !/^(api|tests|\.git|\.github)(\/|$)/.test(rel);
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/__lab/') { res.writeHead(200, { 'content-type': TYPES.html }); return res.end('<!doctype html><title>lab</title>'); }
    const inLab = url.startsWith('/__lab/');
    let rel = (inLab ? url.slice(7) : url.slice(1)) || 'index.html';
    let file = path.join(inLab ? lab : root, rel);
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) { rel = rel.replace(/\/?$/, '/index.html'); file = path.join(root, rel); }
    if (!file.startsWith(inLab ? lab : root) || !fs.existsSync(file) || (!inLab && !visible(rel))) {
      res.writeHead(404, { 'content-type': TYPES.txt }); return res.end('404');
    }
    const head = { 'content-type': TYPES[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream' };
    if (!inLab) heads.filter((h) => h.re.test(url)).forEach((h) => h.list.forEach((x) => { head[x.key.toLowerCase()] = x.value; }));
    res.writeHead(200, head);
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ server, visible, base: 'http://127.0.0.1:' + server.address().port })));
}

module.exports = { serve };
