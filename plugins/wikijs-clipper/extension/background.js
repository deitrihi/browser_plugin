importScripts('wiki.js');

const FILES = ['vendor/turndown.js', 'src/clean.js', 'src/html.js', 'src/markdown.js', 'src/styled.js', 'src/images.js', 'src/picker.js', 'src/panel.js', 'src/main.js'];

async function start(tab) {
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FILES });
    await chrome.action.setBadgeText({ tabId: tab.id, text: '' });
  } catch (error) {
    // chrome:// 페이지나 웹 스토어처럼 확장이 접근할 수 없는 곳
    console.warn('이 페이지에서는 실행할 수 없습니다:', error);
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: '이 페이지에서는 브라우저가 확장 실행을 막습니다' });
  }
}

chrome.action.onClicked.addListener(start);

// 키가 든 저장소를 웹페이지에 주입한 스크립트가 읽지 못하게 한다.
const locked = chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

async function connected() {
  const { wiki } = await chrome.storage.local.get('wiki');
  if (!wiki) throw new Error('먼저 위키 연결을 설정해 주세요.');
  if (!await chrome.permissions.contains({ origins: [WikiApi.originPattern(wiki.base)] })) {
    await chrome.runtime.openOptionsPage();
    throw new Error('위키 접근 권한이 없습니다. 설정 화면에서 다시 저장해 주세요.');
  }
  return wiki;
}

const handlers = {
  async 'wiki:settings'() {
    const { wiki } = await chrome.storage.local.get('wiki');
    if (!wiki) {
      await chrome.runtime.openOptionsPage();
      return { configured: false };
    }
    return { configured: true, host: new URL(wiki.base).host, origin: new URL(wiki.base).origin, prefix: wiki.prefix };
  },
  async 'wiki:publish'({ page }) {
    return { url: await WikiApi.publish(await connected(), page) };
  },
  // 이미지를 올리기 전에 경로와 권한을 확인하고 폴더를 준비한다.
  async 'wiki:prepare'({ path }) {
    const wiki = await connected();
    await WikiApi.assertFree(wiki, path);
    return { folder: await WikiApi.imageFolder(wiki) };
  },
  // data가 있으면 페이지에서 미리 받은 이미지다.
  async 'wiki:image'({ url, data, folder }) {
    const wiki = await connected();
    const blob = await WikiApi.fetchImage(data || url);
    return { path: await WikiApi.uploadImage(wiki, folder, url, blob) };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // 클릭에 이어서만 권한을 물을 수 있으므로 아무것도 기다리지 않고 바로 부른다.
  if (message?.type === 'wiki:permit') {
    const asked = chrome.permissions.request({ origins: message.urls.map(WikiApi.originPattern) });
    (async () => {
      try { sendResponse({ ok: true, granted: await asked }); } catch (error) { sendResponse({ ok: true, granted: false, error: error.message }); }
    })();
    return true;
  }
  const handler = handlers[message?.type];
  if (!handler) return false;
  (async () => {
    try {
      await locked;
      sendResponse({ ok: true, ...await handler(message) });
    } catch (error) {
      sendResponse({ ok: false, error: error.message, fatal: Boolean(error.fatal) });
    }
  })();
  return true;
});
