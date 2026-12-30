const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
require('../extension/wiki.js');
const { normalizeBase, normalizePath, originPattern, check, publish, uploadImage, normalizeFolder } = globalThis.WikiApi;

// 응답 형식은 Wiki.js 2.5에서 실제로 받은 것이다.
let server, base, calls, reply;
before(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; }).on('end', () => {
      if (req.url === '/moved/graphql') { res.writeHead(301, { location: '/graphql' }).end(); return; }
      if (req.url === '/u') {
        calls.push({ auth: req.headers.authorization, body });
        const [status, text] = reply();
        res.writeHead(status).end(text);
        return;
      }
      if (req.url !== '/graphql') { res.writeHead(404).end('<html>'); return; }
      const json = JSON.parse(body);
      calls.push({ auth: req.headers.authorization, ...json });
      const [status, data] = /localization/.test(json.query) ? [200, { data: { localization: { config: { locale: 'ko' } } } }] : reply(json.variables);
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
    });
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

const result = (errorCode, message, page = null) => [200, { data: { pages: { create: { responseResult: { succeeded: !errorCode, errorCode, message }, page } } } }];
const page = { title: ' 스킬 연성 ', path: '게임/스킬 연성 v1.2', tags: ['a'], content: '<p>x</p>', format: 'styled' };
const run = (fn) => { calls = []; reply = fn; };

test('주소와 경로를 다듬는다', () => {
  assert.equal(normalizeBase(' wiki.ex.com/ '), 'https://wiki.ex.com');
  assert.equal(normalizeBase('http://h:3000/sub/?a#b'), 'http://h:3000/sub');
  for (const bad of ['', 'ftp://x', 'javascript://x']) assert.throws(() => normalizeBase(bad), /올바르지/);
  assert.equal(normalizePath('/게임// 스킬 연성?? v1.2 /'), '게임/스킬-연성-v1-2');
  assert.equal(originPattern('http://h:3000/sub'), 'http://h/*');
});

test('문서를 만들고 주소를 돌려준다', async () => {
  run((v) => result(0, 'ok', { path: v.path }));
  const url = await publish({ base, key: 'K' }, page);
  assert.equal(url, `${base}/ko/${encodeURIComponent('게임')}/${encodeURIComponent('스킬-연성-v1-2')}`);
  const { auth, variables } = calls.at(-1);
  assert.equal(auth, 'Bearer K');
  assert.deepEqual(variables, { content: '<p>x</p>', title: '스킬 연성', path: '게임/스킬-연성-v1-2', tags: ['a'], editor: 'code', locale: 'ko' });
});

test('Markdown은 Markdown 편집기로, 지정한 언어로 만든다', async () => {
  run((v) => result(0, 'ok', { path: v.path }));
  await publish({ base, key: 'K', locale: 'en' }, { ...page, format: 'markdown' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].variables.editor, 'markdown');
  assert.equal(calls[0].variables.locale, 'en');
});

test('실패 이유를 알려준다', async () => {
  const s = { base, key: 'K' };
  run(() => result(6002, 'dup'));
  await assert.rejects(publish(s, page), /이미 문서가/);
  run(() => [200, { errors: [{ message: 'Forbidden' }], data: { pages: { create: null } } }]);
  await assert.rejects(publish(s, page), /API 키가 틀렸거나/);
  run(() => [500, { data: {}, errors: [{ message: 'API is disabled. You must enable it' }] }]);
  await assert.rejects(publish(s, page), /API가 꺼져/);
  await assert.rejects(publish({ base: `${base}/none`, key: 'K' }, page), /Wiki\.js의 응답이 아닙니다/);
  await assert.rejects(publish({ base: 'http://localhost:1', key: 'K' }, page), /연결하지 못했습니다/);
  await assert.rejects(publish(s, { ...page, path: ' / ' }), /경로를/);
});

test('다른 주소로 넘어가면 키를 보내지 않는다', async () => {
  run(() => result(0, 'ok', { path: 'x' }));
  await assert.rejects(publish({ base: `${base}/moved`, key: 'K' }, page));
  assert.equal(calls.length, 0);
});

test('연결 확인은 쓸 수 없는 경로로만 요청한다', async () => {
  run((v) => (/ /.test(v.path) ? result(6005, 'illegal') : result(0, 'ok', { path: v.path })));
  await check({ base, key: 'K' });
  assert.match(calls[0].variables.path, / /);
});

test('이미지를 내용에 따른 이름으로 올린다', async () => {
  const png = new Blob(['PNG'], { type: 'image/png' });
  const folder = { id: 7, slug: 'web-clips' };
  const s = { base, key: 'K' };
  run(() => [200, 'ok']);
  const first = await uploadImage(s, folder, 'https://e.com/a/%EA%B0%80 My.Photo.PNG?x=1', png);
  assert.match(first, /^\/web-clips\/my-photo-[0-9a-f]{12}\.png$/);
  assert.match(calls[0].body, /\{"folderId":7\}[\s\S]*filename="my-photo-/);
  assert.equal(calls[0].auth, 'Bearer K');
  assert.notEqual(first, await uploadImage(s, folder, 'https://e.com/My.Photo.PNG', new Blob(['X'], { type: 'image/png' })));
  assert.match(await uploadImage(s, folder, 'https://e.com/x.jpeg', new Blob(['X'], { type: 'application/octet-stream' })), /x-\w+\.jpg$/);
  await assert.rejects(uploadImage(s, folder, 'https://e.com/x.png', new Blob(['<html>'], { type: 'text/html' })), /이미지 파일이 아닙니다/);
  run(() => [403, '{}']);
  await assert.rejects(uploadImage(s, folder, 'https://e.com/x.png', png), (e) => e.fatal && /권한/.test(e.message));
  run(() => [500, 'File too large']);
  await assert.rejects(uploadImage(s, folder, 'https://e.com/x.png', png), (e) => !e.fatal && /크기 제한/.test(e.message));
  assert.equal(normalizeFolder(' '), 'web-clips');
  assert.equal(normalizeFolder('Game Skill'), 'game-skill');
});
