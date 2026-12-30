// 실제 Wiki.js에 등록해 본다. 시험용 위키에서만 쓸 것.
// WIKI_URL=http://localhost:3000 WIKI_KEY=... node test/wiki.e2e.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const { WIKI_URL, WIKI_KEY, SHOTS } = process.env;
const shot = (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });
const POST = `<!doctype html><meta charset="utf-8"><title>글</title><style>.fx{border:1px solid #4bacc6;background:#e0f7ff;padding:10px}</style>
<div id="post" align="center" style="width:742px"><h2 style="color:#9900ff">돛 조종</h2>
<div class="fx"><b style="font-size:18px">연성효과 : <span style="color:#0000ff">위임 항해 거리 연장</span></b></div>
<div class="alert alert-warning" style="color:red">주의 {id}</div>
<p><img id="same" src="/same.png" alt="같은 곳"><img src="http://cdn.test:PORT/other.png" alt="다른 곳"><img src="/missing.png" alt="없음"></p></div>`;
const PNG = fs.readFileSync(path.join(__dirname, '../extension/icons/icon-48.png'));

(async () => {
  assert.ok(WIKI_URL && WIKI_KEY, 'WIKI_URL과 WIKI_KEY가 필요합니다');
  const server = http.createServer((req, res) => {
    if (/(same|other)\.png/.test(req.url)) res.setHeader('content-type', 'image/png').end(PNG);
    else if (req.url === '/') res.setHeader('content-type', 'text/html').end(POST.replace('PORT', server.address().port));
    else res.writeHead(404).end();
  }).listen(0);
  const extension = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clip-ext-')), 'extension');
  fs.cpSync(path.join(__dirname, '../extension'), extension, { recursive: true });
  const file = path.join(extension, 'manifest.json');
  // 권한 확인 창은 자동으로 누를 수 없어 사본에 미리 허용해 둔다.
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file)), host_permissions: ['http://intra.test/*', 'http://cdn.test/*', `${new URL(WIKI_URL).protocol}//${new URL(WIKI_URL).hostname}/*`] }));
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'clip-')), {
    channel: 'chromium', viewport: { width: 1100, height: 760 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--host-resolver-rules=MAP intra.test 127.0.0.1, MAP cdn.test 127.0.0.1', '--no-proxy-server'],
  });
  context.setDefaultTimeout(8000);
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const page = await context.newPage();
    await page.goto(`http://intra.test:${server.address().port}/`);
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await start(tab);
    });
    await page.locator('#post h2').hover();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');

    // 설정이 없으면 설정 화면이 열린다.
    const [options] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: '위키에 등록' }).click()]);
    await options.getByLabel('위키 주소').fill(`${WIKI_URL}/`);
    await options.getByLabel('API 키').fill('wrong');
    await options.getByLabel('기본 경로').fill('스크랩');
    await options.getByRole('button', { name: '저장하고 연결 확인' }).click();
    await options.getByText('API 키가 틀렸거나').waitFor();
    await options.getByLabel('API 키').fill(WIKI_KEY);
    await options.getByRole('button', { name: '저장하고 연결 확인' }).click();
    await options.getByText('위키에 문서와 이미지를 등록할 수 있습니다').waitFor();
    await shot(options, 'options');
    await options.close();
    await page.bringToFront();

    // 웹페이지에 주입한 스크립트는 키를 읽을 수 없다.
    const leaked = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: async () => {
        try { return JSON.stringify(await chrome.storage.local.get()); } catch (e) { return `막힘: ${e.message}`; }
      } });
      return result;
    });
    assert.match(leaked, /^막힘/);

    const publish = async (tab, title) => {
      await page.getByRole('tab', { name: tab }).click();
      await page.getByRole('button', { name: '위키에 등록' }).click();
      await page.getByLabel('제목').fill(title);
      await page.getByLabel('태그').fill('게임, 스킬, 게임');
      await shot(page, 'publish');
      await page.getByRole('button', { name: '등록', exact: true }).click();
    };
    const run = Date.now();
    const open = async (name) => {
      await page.getByText('이미지 3개 중 1개는 올리지 못해').waitFor();
      const link = page.getByRole('link', { name: '문서 열기' });
      await link.waitFor();
      const [doc] = await Promise.all([context.waitForEvent('page'), link.click()]);
      await doc.locator('.contents').getByText('돛 조종').waitFor();
      const images = await doc.locator('.contents img').evaluateAll((all) => all.map((i) => ({ alt: i.alt, src: i.getAttribute('src'), width: i.naturalWidth })));
      for (const [i, stem] of [[0, 'same'], [1, 'other']]) {
        assert.match(images[i].src, new RegExp(`^/web-clips/${stem}-\\w+\\.png$`));
        assert.equal(images[i].width, 48, '위키에 올린 이미지가 보인다');
      }
      assert.match(images[2].src, /^http:\/\/intra\.test.*missing\.png$/);
      await shot(doc, name);
      return doc;
    };

    await publish('원본 스타일', `스타일 ${run}`);
    const styled = await open('published-styled');
    const effect = styled.locator('.contents').getByText('위임 항해 거리 연장');
    assert.equal(await effect.evaluate((e) => getComputedStyle(e).color), 'rgb(0, 0, 255)');
    assert.equal(await effect.evaluate((e) => getComputedStyle(e).fontSize), '18px');
    assert.equal(await effect.evaluate((e) => getComputedStyle(e.closest('div')).backgroundColor), 'rgb(224, 247, 255)');
    assert.equal(await effect.evaluate((e) => getComputedStyle(e.closest('div')).textAlign), 'center');
    await styled.close();

    // 같은 경로에 다시 등록하면 덮어쓰지 않고 알려준다.
    await publish('원본 스타일', `스타일 ${run}`);
    await page.getByText('이미 문서가 있습니다').waitFor();
    await page.getByRole('button', { name: '위키에 등록' }).click();

    await publish('Markdown', `마크다운 ${run}`);
    const md = await open('published-md');
    assert.equal(await md.locator('.contents blockquote.is-warning').innerText(), '주의 {id}');
    console.log('위키 e2e 통과');
  } finally {
    await context.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
