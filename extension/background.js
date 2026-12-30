importScripts('wiki.js');

const FILES = ['vendor/turndown.js', 'src/clean.js', 'src/html.js', 'src/markdown.js', 'src/styled.js', 'src/picker.js', 'src/panel.js', 'src/main.js'];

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

const handlers = {
  async 'wiki:settings'() {
    const { wiki } = await chrome.storage.local.get('wiki');
    if (!wiki) {
      await chrome.runtime.openOptionsPage();
      return { configured: false };
    }
    return { configured: true, host: new URL(wiki.base).host, prefix: wiki.prefix };
  },
  async 'wiki:publish'({ page }) {
    const { wiki } = await chrome.storage.local.get('wiki');
    if (!wiki) throw new Error('먼저 위키 연결을 설정해 주세요.');
    if (!await chrome.permissions.contains({ origins: [WikiApi.originPattern(wiki.base)] })) {
      await chrome.runtime.openOptionsPage();
      throw new Error('위키 접근 권한이 없습니다. 설정 화면에서 다시 저장해 주세요.');
    }
    return { url: await WikiApi.publish(wiki, page) };
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  (async () => {
    try {
      await locked;
      sendResponse({ ok: true, ...await handler(message) });
    } catch (error) {
      sendResponse({ ok: false, error: error.message });
    }
  })();
  return true;
});
