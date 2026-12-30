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
