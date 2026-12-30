// 변환 결과 문자열 안의 이미지 주소를 찾고 바꾼다. 사용자가 고친 내용도 그대로 따른다.
(() => {
  const NS = (globalThis.WikiClip ??= {});

  const URL_PART = '(?:https?:\\/\\/|data:image\\/)';
  const MARKDOWN = new RegExp(`(!\\[(?:\\\\.|[^\\]\\\\])*\\]\\()(${URL_PART}[^)\\s]+)`, 'g');
  const TAG = new RegExp(`(<img\\b[^>]*?\\ssrc=")(${URL_PART}[^"]+)`, 'g');
  const CSS_URL = new RegExp(`(url\\((?:&quot;|')?)(${URL_PART}(?:(?!&quot;)[^"')])+)`, 'g');

  const decode = (s) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const encode = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  // fn(url)이 돌려준 주소로 바꾼다. 아무것도 돌려주지 않으면 그대로 둔다.
  function rewrite(text, format, fn) {
    const html = (s, re) => s.replace(re, (all, before, raw) => {
      const next = fn(decode(raw));
      return next ? before + encode(next) : all;
    });
    if (format !== 'markdown') return html(html(text, TAG), CSS_URL);
    return NS.outsideFences(text, (line) => line.split(/(`+[^`]*`+)/).map((part, i) => (i % 2 ? part
      : html(part, TAG).replace(MARKDOWN, (all, before, url) => {
        const next = fn(url);
        return next ? before + next : all;
      }))).join(''));
  }

  function find(text, format) {
    const urls = new Set();
    rewrite(text, format, (url) => { urls.add(url); });
    return [...urls];
  }

  NS.images = { find, rewrite };
})();
