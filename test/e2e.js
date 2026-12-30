// 실제 Chromium에 확장을 올려 확인한다. Playwright가 필요하다: npm i --no-save playwright
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PAGE = `<!doctype html><meta charset="utf-8"><title>설치 안내</title>
<style>body{font:16px sans-serif;margin:40px;max-width:700px} button,textarea{color:red!important}</style>
<article id="doc"><h2>설치 방법</h2><p id="para">아래 <a id="link" href="/other">링크</a>를 보세요.</p>
<div class="alert alert-warning">관리자 권한이 필요합니다.</div>
<pre class="language-bash">npm install\nnpm start</pre>
<table><tr><th>포트</th><th>용도</th></tr><tr><td>3000</td><td>웹</td></tr></table></article>
<iframe id="frame" src="/frame" title="틀" style="width:300px;height:80px"></iframe>`;

(async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    // 엄격한 CSP와 Trusted Types가 있는 페이지에서도 동작해야 한다.
    res.setHeader('content-security-policy', "default-src 'self'; style-src 'unsafe-inline'; require-trusted-types-for 'script'");
    res.end(req.url === '/' ? PAGE : `<title>${req.url}</title>${req.url}`);
  }).listen(0);
  const { port } = server.address();
  // 툴바 아이콘은 자동으로 누를 수 없어 activeTab이 생기지 않는다.
  // 사본에만 호스트 권한을 주고, 아이콘을 눌렀을 때와 같은 start()를 부른다.
  const extension = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'clip-ext-')), 'extension');
  fs.cpSync(path.join(__dirname, '../extension'), extension, { recursive: true });
  const manifestPath = path.join(extension, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
  fs.writeFileSync(manifestPath, JSON.stringify({ ...manifest, host_permissions: ['http://intra.test/*'] }));
  const context = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), 'clip-')), {
    channel: 'chromium',
    env: { ...process.env, LC_ALL: 'C.UTF-8' }, // 없으면 리눅스 Chromium이 한글 파일 이름을 버린다
    viewport: { width: 1100, height: 760 },
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, '--host-resolver-rules=MAP intra.test 127.0.0.1', '--no-proxy-server'],
  });
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const url = `http://intra.test:${port}/`; // 보안 컨텍스트가 아닌 사내 주소
    await page.goto(url);

    const click = () => worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await start(tab);
      const badge = await chrome.action.getBadgeText({ tabId: tab.id });
      if (badge) throw new Error('주입 실패');
    });
    const host = page.locator('[data-wiki-clip]');
    const area = page.locator('[data-wiki-clip] textarea');

    assert.equal(await worker.evaluate(() => chrome.action.onClicked.hasListeners()), true);

    await click();
    await page.locator('#link').hover();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pick.png` });
    const at = await page.locator('#link').boundingBox();
    await page.mouse.click(at.x + 5, at.y + 5);
    assert.equal(page.url(), url, '링크를 눌러도 이동하지 않는다');
    const md = await area.inputValue();
    assert.equal(md, [
      '## 설치 방법', '', `아래 [링크](${url}other)를 보세요.`, '', '> 관리자 권한이 필요합니다.', '{.is-warning}', '',
      '```bash', 'npm install', 'npm start', '```', '', '| 포트 | 용도 |', '| --- | --- |', '| 3000 | 웹 |', '',
      '---', '', `출처: [설치 안내](${url})`, ''].join('\n'));
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/panel.png` });

    // 고친 내용이 탭을 오가도 남고, 저장 파일에 담긴다.
    await area.fill('고침');
    await page.getByRole('tab', { name: 'HTML' }).click();
    assert.match(await area.inputValue(), /^<h2>설치 방법<\/h2>\n<p>/);
    await page.getByRole('tab', { name: 'Markdown' }).click();
    assert.equal(await area.inputValue(), '고침');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '파일 저장' }).click()]);
    assert.equal(download.suggestedFilename(), '설치 방법.md');
    assert.equal(fs.readFileSync(await download.path(), 'utf8'), '고침');

    // http 페이지에서 복사
    assert.equal(await page.evaluate(() => window.isSecureContext), false);
    await page.getByRole('button', { name: '복사' }).click();
    await page.getByText('복사했습니다').waitFor();
    await page.evaluate(() => { const t = document.createElement('textarea'); t.id = 'paste'; document.body.append(t); });
    await page.locator('#paste').focus();
    await page.keyboard.press('ControlOrMeta+V');
    assert.equal(await page.locator('#paste').inputValue(), '고침');

    // 다시 선택 → iframe 선택 → 닫기
    await page.getByRole('button', { name: '다시 선택' }).click();
    await page.locator('#para').hover();
    const frame = await page.locator('#frame').boundingBox();
    await page.mouse.move(frame.x + 50, frame.y + 40, { steps: 3 });
    await page.mouse.click(frame.x + 50, frame.y + 40);
    assert.match(await area.inputValue(), /^\[틀\]\(http.*\/frame\)/);
    await page.keyboard.press('Escape');
    assert.equal(await host.count(), 0);

    // Esc 취소, 아이콘 두 번 누르면 꺼짐
    await click();
    await page.keyboard.press('Escape');
    assert.equal(await host.count(), 0);
    await click();
    await click();
    assert.equal(await host.count(), 0);

    assert.deepEqual(errors, []);
    console.log('e2e 통과');
  } finally {
    await context.close();
    server.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
