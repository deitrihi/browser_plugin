// 정돈된 트리를 읽기 좋은 HTML 문자열로 만든다.
(() => {
  const NS = (globalThis.WikiClip ??= {});
  const CONTAINER = new Set(['UL', 'OL', 'DL', 'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'BLOCKQUOTE', 'DETAILS', 'FIGURE']);
  const LINE = new Set([...CONTAINER, 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'DT', 'DD', 'PRE', 'HR', 'CAPTION', 'TH', 'TD', 'FIGCAPTION', 'SUMMARY']);

  // 블록마다 줄을 나눈다. 화면에 보이는 공백은 달라지지 않는다.
  function breakLines(el) {
    for (const child of [...el.children]) {
      if (child.tagName === 'PRE') continue;
      breakLines(child);
      if (CONTAINER.has(child.tagName)) child.prepend('\n');
    }
    for (const child of [...el.children]) {
      if (!LINE.has(child.tagName)) continue;
      const prev = child.previousSibling;
      if (prev && !(prev.nodeType === 3 && prev.data.endsWith('\n'))) child.before('\n');
      child.after('\n');
    }
  }

  function serialize(node) {
    const box = node.ownerDocument.createElement('div');
    box.append(node.cloneNode(true));
    breakLines(box);
    return box.innerHTML.trim();
  }

  const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  NS.serialize = serialize;
  NS.toHtml = (cleaned, { title, url }) => {
    const body = [...cleaned.children].map(serialize).join('\n');
    return `${body}\n<hr>\n<p>출처: <a href="${escape(url)}">${escape(title || url)}</a></p>\n`;
  };
})();
