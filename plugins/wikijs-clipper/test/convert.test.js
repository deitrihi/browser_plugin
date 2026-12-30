const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const MarkdownIt = require('markdown-it');

const ext = (f) => fs.readFileSync(path.join(__dirname, '../extension', f), 'utf8');
const scripts = ['vendor/turndown.js', 'src/clean.js', 'src/markdown.js', 'src/html.js', 'src/images.js'].map(ext);
const page = { title: '문서 [1]', url: 'https://ex.com/docs/page' };

// Wiki.js 2.x가 쓰는 markdown-it 구성과 비슷하게 맞춘 렌더러
const wiki = new MarkdownIt({ html: true, linkify: true, breaks: true })
  .use(require('markdown-it-attrs'))
  .use(require('markdown-it-sub'))
  .use(require('markdown-it-sup'));

function convert(html, selector = '#t', head = '') {
  const { window } = new JSDOM(`<!doctype html><head>${head}</head><body><div id="t">${html}</div></body>`, {
    url: page.url, runScripts: 'outside-only', pretendToBeVisual: true,
  });
  scripts.forEach((s) => window.eval(s));
  const cleaned = window.WikiClip.clean(window.document.querySelector(selector));
  const strip = (s, re) => s.replace(re, '').trim();
  const md = strip(window.WikiClip.toMarkdown(cleaned, page), /\n+---\n\n출처: .*\n$/);
  const out = strip(window.WikiClip.toHtml(cleaned, page), /\n*<hr>\n<p>출처: .*<\/p>\n$/);
  const rendered = new JSDOM(wiki.render(md)).window.document.body;
  return { md, html: out, rendered, window, cleaned };
}
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();

test('제목, 강조, 링크를 변환하고 주소를 절대 주소로 바꾼다', () => {
  const { md, html } = convert('<h2>설치</h2><p>먼저 <b>꼭</b> <a href="../a?x=1">문서</a>를 본다</p>');
  assert.equal(md, '## 설치\n\n먼저 **꼭** [문서](https://ex.com/a?x=1)를 본다');
  assert.equal(html, '<h2>설치</h2>\n<p>먼저 <strong>꼭</strong> <a href="https://ex.com/a?x=1">문서</a>를 본다</p>');
});

test('출처를 맨 아래에 넣는다', () => {
  const { window, cleaned } = convert('<p>a</p>');
  assert.equal(window.WikiClip.toMarkdown(cleaned, page), 'a\n\n---\n\n출처: [문서 \\[1\\]](https://ex.com/docs/page)\n');
  assert.equal(window.WikiClip.toHtml(cleaned, page), '<p>a</p>\n<hr>\n<p>출처: <a href="https://ex.com/docs/page">문서 [1]</a></p>\n');
});

test('중첩 목록과 체크박스', () => {
  const { md } = convert('<ul><li>a<ul><li>b</li></ul></li><li><input type="checkbox" checked> c</li></ul><ol start="3"><li>x</li><li>y</li></ol>');
  assert.equal(md, '- a\n  - b\n- [x] c\n\n3. x\n4. y');
});

test('ul 바로 아래에 놓인 ul은 앞 항목의 하위 목록이 된다', () => {
  assert.equal(convert('<ul><li>a</li><ul><li>b</li></ul></ul>').md, '- a\n  - b');
});

test('코드 블록: 언어를 남기고 줄 번호와 복사 버튼을 뺀다', () => {
  const { md, html } = convert(
    '<div class="highlight language-js"><button>Copy</button><pre><code><div class="line"><span class="lineno">1</span>if (a &lt; b) {</div><div class="line"></div><div class="line"><span class="lineno">2</span>}</div></code></pre></div>');
  assert.equal(md, '```js\nif (a < b) {\n\n}\n```');
  assert.equal(html, '<pre><code class="language-js">if (a &lt; b) {\n\n}</code></pre>');
});

test('줄 번호가 별도 칸인 표 형태의 코드 블록', () => {
  const { md } = convert('<table><tr><td class="gutter"><pre>1\n2</pre></td><td class="code"><pre class="lang-py">a = 1\nb = 2</pre></td></tr></table>');
  assert.equal(md, '```py\na = 1\nb = 2\n```');
});

test('단순한 표는 Markdown 표가 된다', () => {
  const { md } = convert('<table><thead><tr><th>이름</th><th>값</th></tr></thead><tbody><tr><td>a|b</td><td>1<br>2</td></tr></tbody></table>');
  assert.equal(md, '| 이름 | 값 |\n| --- | --- |\n| a\\|b | 1<br>2 |');
});

test('머리글이 없는 표는 첫 행을 머리글로 바꾸지 않는다', () => {
  assert.equal(convert('<table><tr><td>a</td><td>b</td></tr></table>').md, '|  |  |\n| --- | --- |\n| a | b |');
});

test('병합된 표는 HTML 표로 넣고 위키에서 그대로 렌더링된다', () => {
  const { md, rendered } = convert('<table style="color:red"><tr><th colspan="2">h</th></tr><tr><td>a</td><td><pre>x\n\ny</pre></td></tr></table>');
  assert.match(md, /^<table>/);
  assert.match(md, /<th colspan="2">h<\/th>/);
  assert.doesNotMatch(md, /style|\n\s*\n/);
  assert.equal(rendered.querySelector('pre').textContent, 'x\n\ny');
});

for (const [name, src, cls] of [
  ['Bootstrap', '<div class="alert alert-warning">조심</div>', 'is-warning'],
  ['MkDocs', '<div class="admonition danger"><p class="admonition-title">위험</p><p>조심</p></div>', 'is-danger'],
  ['Docusaurus', '<div class="theme-admonition theme-admonition-tip alert alert--success"><p>조심</p></div>', 'is-success'],
  ['GitHub', '<div class="markdown-alert markdown-alert-note"><p class="markdown-alert-title">Note</p><p>조심</p></div>', 'is-info'],
  ['Confluence', '<div class="confluence-information-macro confluence-information-macro-warning"><p>조심</p></div>', 'is-warning'],
  ['목록으로 끝남', '<div class="admonition note"><p>조심</p><ul><li>a</li></ul></div>', 'is-info'],
  ['코드로 끝남', '<div class="admonition note"><p>조심</p><pre>x</pre></div>', 'is-info'],
]) {
  test(`안내 상자: ${name}`, () => {
    const { rendered, html, md } = convert(`<p>앞</p>${src}<p>뒤</p>`);
    const box = rendered.querySelector('blockquote');
    assert.equal(box?.className, cls, md);
    assert.match(text(box), /조심/);
    assert.doesNotMatch(text(rendered), /is-/);
    assert.equal(rendered.lastElementChild.textContent, '뒤');
    assert.match(html, new RegExp(`<blockquote class="${cls}">`));
  });
}

test('공지 게시판의 notice 클래스는 안내 상자가 아니다', () => {
  assert.equal(convert('<div class="notice-view"><p>본문</p></div>').md, '본문');
});

test('스크립트, 광고, 숨은 요소, 스타일을 걷어낸다', () => {
  const { html } = convert('<script>x</script><style>y</style><ins class="adsbygoogle">AD</ins><p class="hid">숨음</p><p style="color:red" onclick="a()" class="z">본문</p>', '#t', '<style>.hid{display:none}</style>');
  assert.equal(html, '<p>본문</p>');
});

test('지연 로딩 이미지는 실제 주소를 쓰고 추적 픽셀은 뺀다', () => {
  const { md } = convert('<p><img src="data:image/gif;base64,R0lGOD" data-src="/i/a (1).png" alt="그림"><img src="/t.gif" width="1" height="1"></p>');
  assert.equal(md, '![그림](https://ex.com/i/a%20%281%29.png)');
});

test('javascript: 링크는 글자만, iframe은 링크로', () => {
  const { md } = convert('<p><a href="javascript:x()">버튼</a></p><iframe src="/v" title="영상"></iframe>');
  assert.equal(md, '버튼\n\n[영상](https://ex.com/v)');
});

test('블록을 감싼 카드 링크가 깨지지 않는다', () => {
  const { md } = convert('<a href="/c"><div><h3>제목</h3><p>설명</p></div></a>');
  assert.equal(md, '### [제목](https://ex.com/c)\n\n설명');
});

for (const s of ['<div>와 </p> 태그', '주소는 /users/{id}', '1~2,3~4 그리고 2^3,4^5', '&lt; 표기', '*별* _밑줄_ [괄호]', '1. 아님', '# 아님', 'a < b && c > d', '{.is-info}']) {
  test(`글자가 위키에서 그대로 보인다: ${s}`, () => {
    const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const { rendered, md } = convert(`<p>${esc}</p><ul><li>${esc}</li></ul><table><tr><th>${esc}</th></tr></table>`);
    assert.equal(rendered.querySelector('p')?.textContent, s, md);
    assert.equal(rendered.querySelector('li')?.textContent, s, md);
    assert.equal(rendered.querySelector('th')?.textContent, s, md);
  });
}

test('코드 속 중괄호는 건드리지 않는다', () => {
  assert.equal(convert('<pre>f() {\n}</pre>').md, '```\nf() {\n}\n```');
});

test('표의 행이나 목록 항목만 골라도 변환된다', () => {
  assert.equal(convert('<ul><li id="x">a</li></ul>', '#x').md, '- a');
  assert.match(convert('<table><tr id="x"><td>a</td><td>b</td></tr></table>', '#x').md, /\| a \| b \|/);
});

test('div로만 된 글은 문단으로, 열린 shadow DOM 내용도 포함', () => {
  const { window } = convert('<p>x</p>');
  const d = window.document;
  const host = d.createElement('my-el');
  host.attachShadow({ mode: 'open' }).innerHTML = '<div>안쪽 <slot></slot></div>';
  host.textContent = '글';
  d.querySelector('#t').replaceChildren(host);
  const c = window.WikiClip.clean(d.querySelector('#t'));
  assert.match(window.WikiClip.toHtml(c, page), /^<p>안쪽 글<\/p>\n/);
});

test('접힌 상세 내용은 Wiki.js에서 펼칠 수 있게 남긴다', () => {
  const { rendered } = convert('<details><summary>더 보기</summary><p><b>안</b></p></details>');
  assert.equal(rendered.querySelector('details summary').textContent, '더 보기');
  assert.equal(rendered.querySelector('details strong').textContent, '안');
});

test('원본 페이지를 바꾸지 않는다', () => {
  const { window } = convert('<div class="alert"><img data-src="/a.png"></div>');
  assert.equal(window.document.querySelector('#t').innerHTML, '<div class="alert"><img data-src="/a.png"></div>');
});

test('pre 안의 언어 표시와 도구 모음은 코드에 섞이지 않는다', () => {
  assert.equal(convert('<pre><span>js</span><code class="language-js">a\n</code><div><span>js</span></div></pre>').md, '```js\na\n```');
  assert.equal(convert('<pre><code>a</code>\n<code>b</code></pre>').md, '```\na\nb\n```');
});

test('이미지 주소를 찾아 바꾸되 코드 속 예시는 건드리지 않는다', () => {
  const { window } = convert('');
  const { find, rewrite } = window.WikiClip.images;
  const up = (u) => (u.includes('fail') ? undefined : `/clips/${u.length}.png`);
  const md = '![a\\]b](https://e.com/a%281%29.png "t") [l](https://e.com/l.png)\n<td><img src="https://e.com/?a=1&amp;b=2" alt=""></td>\n`![x](https://e.com/x.png)`\n```\n![y](https://e.com/y.png)\n```\n![z](https://e.com/fail.png)';
  assert.deepEqual([...find(md, 'markdown')], ['https://e.com/?a=1&b=2', 'https://e.com/a%281%29.png', 'https://e.com/fail.png'].sort((a, b) => md.replace(/&amp;/g, '&').indexOf(a) - md.replace(/&amp;/g, '&').indexOf(b)));
  assert.equal(rewrite(md, 'markdown', up), md.replace('https://e.com/a%281%29.png', '/clips/26.png').replace('https://e.com/?a=1&amp;b=2', '/clips/22.png'));
  const html = '<div style="background-image:url(&quot;https://e.com/b.png&quot;)"><img src="data:image/png;base64,AAA="><a href="https://e.com/l.png">l</a></div>';
  assert.deepEqual([...find(html, 'styled')], ['data:image/png;base64,AAA=', 'https://e.com/b.png']);
  assert.equal(rewrite(html, 'styled', up), '<div style="background-image:url(&quot;/clips/19.png&quot;)"><img src="/clips/26.png"><a href="https://e.com/l.png">l</a></div>');
});

test('문단 태그 없이 놓인 이미지도 남는다', () => {
  assert.equal(convert('<h2>t</h2><img src="/a.png">').md, '## t\n\n![](https://ex.com/a.png)');
  assert.equal(convert('<div><a href="/b"><img src="/a.png"></a></div>글').md, '[![](https://ex.com/a.png)](https://ex.com/b)\n\n글');
});
