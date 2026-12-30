// 정돈된 트리를 Wiki.js용 Markdown으로 만든다.
(() => {
  const NS = (globalThis.WikiClip ??= {});

  // Wiki.js는 HTML, 첨자(~ ^), 수식($)을 해석하므로 본문 글자를 이스케이프한다.
  const base = TurndownService.prototype.escape;
  function escape(text) {
    let out = base.call(this, text)
      .replace(/&(?=#?\w+;)/g, '&amp;')
      .replace(/<(?=[a-z/!?])/gi, '&lt;');
    for (const ch of ['~', '^', '$']) {
      if (out.split(ch).length > 2) out = out.replace(new RegExp(`(?<!\\\\)\\${ch}`, 'g'), `\\${ch}`);
    }
    return out;
  }

  const urlSafe = (url) => url.replace(/\(/g, '%28').replace(/\)/g, '%29');
  const indent = (text, width) => text.replace(/\n(?=[^\n])/g, '\n' + ' '.repeat(width));
  const htmlBlock = (el) => NS.serialize(el)
    // 빈 줄이 있으면 Markdown의 HTML 블록이 거기서 끝난다.
    .replace(/<pre>[\s\S]*?<\/pre>/g, (pre) => pre.replace(/\n/g, '&#10;'));

  // 문단으로 끝나야 다음 줄의 {.is-*}가 인용문 전체에 붙는다.
  const endsWithText = (el) => !el.lastElementChild || el.lastElementChild.tagName === 'P';

  function tableToMarkdown(table, service) {
    const rows = [...table.rows];
    const complex = table.querySelector('[colspan], [rowspan], pre, ul, ol, table, blockquote, h1, h2, h3, h4, h5, h6, hr, details, dl');
    if (complex || !rows.length) return htmlBlock(table);

    const cell = (td) => service.turndown(td)
      .replace(/\s*\n\s*/g, '<br>').replace(/(<br>)+/g, '<br>')
      .replace(/(?<!\\)\|/g, '\\|')
      .replace(/\}$/, '}<!-- -->');
    const grid = rows.map((r) => [...r.cells].map(cell));
    const width = Math.max(...grid.map((r) => r.length));
    const line = (r) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? '').join(' | ')} |`;
    const hasHead = rows[0].parentElement.tagName === 'THEAD' || [...rows[0].cells].every((c) => c.tagName === 'TH');
    const head = hasHead ? grid.shift() : [];
    const caption = table.caption ? `${service.turndown(table.caption)}\n\n` : '';
    return caption + [line(head), line(Array(width).fill('---')), ...grid.map(line)].join('\n');
  }

  function createService() {
    const service = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', hr: '---', br: '' });
    service.escape = escape;
    service.keep(['kbd', 'sub', 'sup', 'mark', 'u', 'ins']);

    const rule = (name, filter, replacement) => service.addRule(name, { filter, replacement });
    rule('br', 'br', () => '<br>');
    rule('del', 'del', (c) => (c.trim() ? `~~${c}~~` : ''));
    rule('checkbox', (n) => n.nodeName === 'INPUT', (_, n) => (n.hasAttribute('checked') ? '[x] ' : '[ ] '));
    rule('image', 'img', (_, n) => {
      const alt = (n.getAttribute('alt') || '').replace(/\s+/g, ' ').replace(/([[\]\\])/g, '\\$1');
      const title = (n.getAttribute('title') || '').replace(/\s+/g, ' ').replace(/"/g, '\\"');
      return `![${alt}](${urlSafe(n.getAttribute('src'))}${title && ` "${title}"`})`;
    });
    rule('listItem', 'li', (content, n) => {
      const list = n.parentNode;
      const ordered = list.nodeName === 'OL';
      const index = [...list.children].indexOf(n) + Number(list.getAttribute('start') || 1);
      const marker = ordered ? `${index}. ` : '- ';
      const body = content.trim().replace(/^(\[[ x]\]) +/, '$1 ');
      return marker + indent(body, marker.length) + (n.nextElementSibling ? '\n' : '');
    });
    rule('callout', (n) => n.nodeName === 'BLOCKQUOTE' && /^is-/.test(n.className), (content, n) => {
      const body = content.trim() + (endsWithText(n) ? '' : '\n\n&nbsp;');
      return `\n\n${body.replace(/^/gm, '> ').replace(/^> $/gm, '>')}\n{.${n.className}}\n\n`;
    });
    rule('table', 'table', (_, n) => `\n\n${tableToMarkdown(n, service)}\n\n`);
    rule('details', 'details', (content, n) => {
      const summary = n.querySelector('summary');
      return `\n\n<details>\n<summary>${summary ? summary.innerHTML : ''}</summary>\n\n${content.trim()}\n\n</details>\n\n`;
    });
    rule('summary', 'summary', () => '');
    rule('term', 'dt', (c) => `\n\n**${c.trim()}**\n\n`);
    return service;
  }

  // 코드 블록 밖의 줄만 바꾼다.
  function outsideFences(md, fn) {
    let fence = null;
    return md.split('\n').map((line, i, all) => {
      const mark = /^[\s>]*(?:(?:[-*]|\d+\.)\s+)*(`{3,}|~{3,})/.exec(line)?.[1];
      if (mark && !fence) { fence = mark; return line; }
      if (fence) {
        if (mark && line.trimEnd().endsWith(fence)) fence = null;
        return line;
      }
      return fn(line, all[i - 1] ?? '');
    }).join('\n');
  }
  NS.outsideFences = outsideFences;

  // 줄 끝의 {…}는 Wiki.js가 속성으로 읽어 지워버린다. 빈 주석을 붙여 글자로 남긴다.
  // 우리가 붙인 {.is-*}는 항상 인용문 바로 다음 줄에 온다.
  const isCalloutMark = (line) => /^\s*(?:> ?)*\{\.is-\w+\}$/.test(line);
  const protectBraces = (md) => outsideFences(md, (line, previous) => (
    /\}$/.test(line) && !(isCalloutMark(line) && /[^\s>]/.test(previous)) ? `${line}<!-- -->` : line));

  NS.toMarkdown = (cleaned, { title, url }) => {
    const service = createService();
    const body = protectBraces(service.turndown(cleaned)).trim();
    const label = (title || url).replace(/\s+/g, ' ').replace(/([[\]\\*_`<])/g, '\\$1');
    return `${body}\n\n---\n\n출처: [${label}](${urlSafe(url)})\n`;
  };
})();
