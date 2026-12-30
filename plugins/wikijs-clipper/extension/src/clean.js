// 살아 있는 DOM 영역을 읽어, 구조만 남긴 새 트리를 만든다. 원본은 바꾸지 않는다.
(() => {
  const NS = (globalThis.WikiClip ??= {});

  const DROP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'SVG', 'CANVAS', 'SELECT', 'TEXTAREA', 'SOURCE', 'TRACK', 'DIALOG']);
  const EMBED = new Set(['IFRAME', 'VIDEO', 'AUDIO', 'EMBED', 'OBJECT']);
  const RENAME = { B: 'strong', I: 'em', S: 'del', STRIKE: 'del', TT: 'code', SAMP: 'code' };
  const INLINE = new Set(['STRONG', 'EM', 'DEL', 'CODE', 'KBD', 'SUB', 'SUP', 'MARK', 'U', 'INS', 'Q']);
  const BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'DL', 'DT', 'DD', 'BLOCKQUOTE', 'PRE', 'HR',
    'TABLE', 'CAPTION', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'FIGURE', 'FIGCAPTION', 'DETAILS', 'SUMMARY', 'DIV']);
  // 표시 방식과 관계없이 블록으로 다룰 태그
  const DIVLIKE = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'ASIDE', 'HEADER', 'FOOTER', 'NAV', 'ADDRESS', 'FORM', 'FIELDSET', 'BODY', 'HGROUP']);
  const HEADING = /^H[1-6]$/;

  const AD = /^(adsbygoogle|ads?|advert|advertisement|(google|banner|display)[-_]ads?|ads?[-_](banner|slot|container|wrapper|unit|box|area))$/i;
  const SR_ONLY = /^(sr-only|visually-hidden|screen-reader-text|screenreader-only)$/i;
  const LINE_NO = /^(gutter|lineno|linenos|linenodiv|line-numbers-rows|line-numbers-wrapper|line-number|linenumber|hljs-ln-numbers|blob-num)$/i;
  const PERMALINK = /^(headerlink|header-anchor|heading-anchor|anchor|anchorjs-link|hash-link|permalink)$/i;

  // 심각한 쪽을 먼저 검사한다.
  const CALLOUT_TYPES = [
    ['is-danger', ['danger', 'error', 'critical', 'failure', 'bug']],
    ['is-warning', ['warning', 'warn', 'caution', 'attention', 'important']],
    ['is-success', ['success', 'tip', 'hint', 'check', 'done']],
    ['is-info', ['info', 'information', 'note', 'primary', 'secondary', 'abstract', 'example']],
  ];
  const STRONG_BOX = ['alert', 'admonition', 'callout'];
  const WEAK_BOX = ['notice', 'hint', 'message', 'infobox', 'confluence-information-macro', 'custom-block'];

  const classes = (el) => (el.getAttribute('class') || '').split(/\s+/).filter(Boolean);
  const hasClass = (el, re) => classes(el).some((c) => re.test(c));
  const isBlock = (n) => n.nodeType === 1 && BLOCK.has(n.tagName);
  const styleOf = (el) => el.ownerDocument.defaultView.getComputedStyle(el);
  const tagOf = (el) => el.tagName.toUpperCase();

  function absolute(el, value) {
    if (!value) return '';
    try {
      const url = new URL(value.trim(), el.ownerDocument.baseURI);
      return /^(javascript|vbscript|blob|about):$/.test(url.protocol) ? '' : url.href;
    } catch {
      return '';
    }
  }

  function calloutType(el) {
    const tag = tagOf(el);
    if (tag !== 'BLOCKQUOTE' && tag !== 'P' && !DIVLIKE.has(tag)) return null;
    if (el.querySelector('h1, h2')) return null; // 본문 전체를 감싼 요소
    const list = classes(el).map((c) => c.toLowerCase());
    const words = new Set(list.flatMap((c) => c.split(/[-_]+/)));
    const declared = el.getAttribute('data-callout');
    if (declared) words.add(declared.toLowerCase());
    const type = CALLOUT_TYPES.find(([, names]) => names.some((n) => words.has(n)))?.[0];

    const exact = tag === 'BLOCKQUOTE' && list.find((c) => /^is-(info|success|warning|danger)$/.test(c));
    if (exact) return exact;
    if (declared || STRONG_BOX.some((b) => words.has(b)) || el.getAttribute('role') === 'alert') return type || 'is-info';
    if (!type) return null;
    const weak = WEAK_BOX.some((b) => list.some((c) => c === b || c.startsWith(b + '-')));
    const bare = list.length === 1 && CALLOUT_TYPES.some(([, names]) => names.includes(list[0]));
    return weak || bare ? type : null;
  }

  function language(pre) {
    const read = (el) => {
      const data = el.getAttribute('data-language') || el.getAttribute('data-lang');
      if (data) return data;
      const cls = el.getAttribute('class') || '';
      return (/(?:^|\s)(?:language|lang|highlight-source)-([\w+#.-]+)/.exec(cls) || /brush:\s*([\w+#-]+)/.exec(cls)
        || /(?:^|\s)hljs\s+([\w+#-]+)/.exec(cls) || [])[1];
    };
    const candidates = [pre.querySelector('code'), pre];
    for (let p = pre.parentElement, i = 0; p && i < 4; p = p.parentElement, i++) candidates.push(p);
    for (const el of candidates) {
      const lang = el && read(el)?.toLowerCase();
      if (lang) return /^(plaintext|plain|text|txt|none|nohighlight)$/.test(lang) || !/^[\w+#.-]+$/.test(lang) ? '' : lang;
    }
    return '';
  }

  function codeText(pre) {
    let out = '';
    const selectable = styleOf(pre).userSelect !== 'none';
    const visit = (node) => {
      if (node.nodeType === 3) { out += node.data; return; }
      if (node.nodeType !== 1) return;
      const tag = tagOf(node);
      if (tag === 'BR') { out += '\n'; return; }
      if (DROP.has(tag) || tag === 'BUTTON' || hasClass(node, LINE_NO)) return;
      const style = styleOf(node);
      if (style.display === 'none' || (selectable && style.userSelect === 'none')) return;
      const block = /^(block|flex|grid|table|table-row|list-item)$/.test(style.display) && tag !== 'CODE';
      if (block && out && !out.endsWith('\n')) out += '\n';
      const start = out.length;
      node.childNodes.forEach(visit);
      if (block && (out.length === start || !out.endsWith('\n'))) out += '\n';
    };
    // <code>가 따로 있으면 그 옆의 요소는 언어 표시나 도구 모음이다.
    const hasCode = pre.querySelector('code');
    for (const n of pre.childNodes) {
      if (hasCode && n.nodeType === 1 && tagOf(n) !== 'CODE' && !n.querySelector('code')) continue;
      visit(n);
    }
    return out.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/^\n+|\s+$/g, '');
  }

  function imageSource(img) {
    const lazy = ['data-src', 'data-original', 'data-lazy-src', 'data-actualsrc'].map((a) => img.getAttribute(a)).find(Boolean);
    if (lazy) return absolute(img, lazy);
    const src = img.currentSrc || img.getAttribute('src');
    if (!src) return '';
    return src.startsWith('data:') && src.length < 200 ? '' : absolute(img, src);
  }

  // 보이지 않거나 본문이 아닌 요소
  const isHidden = (el, style) => style.display === 'none' || style.visibility === 'hidden'
    || hasClass(el, AD) || hasClass(el, SR_ONLY) || hasClass(el, LINE_NO);

  function clean(root) {
    const doc = root.ownerDocument.implementation.createHTMLDocument('');
    const make = (tag, attrs = {}) => {
      const el = doc.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) if (v) el.setAttribute(k, v);
      return el;
    };

    function children(el, out, ctx) {
      let nodes = el.childNodes;
      if (el.shadowRoot) nodes = el.shadowRoot.childNodes;
      else if (tagOf(el) === 'SLOT' && el.assignedNodes().length) nodes = el.assignedNodes();
      for (const n of nodes) walk(n, out, ctx);
      return out;
    }

    function walk(node, out, ctx) {
      if (node.nodeType === 3) { out.append(node.data); return; }
      if (node.nodeType !== 1) return;
      const el = node;
      const tag = tagOf(el);
      const isRoot = el === root;
      const put = (name, attrs, next = ctx) => out.append(children(el, make(name, attrs), next));

      if (DROP.has(tag)) return;
      const style = styleOf(el);
      if (!isRoot) {
        if (isHidden(el, style)) return;
      }

      if (tag === 'BR' || tag === 'HR') { out.append(make(tag)); return; }
      if (tag === 'INPUT') {
        if (el.type === 'checkbox' && el.closest('li')) {
          const box = make('input', { type: 'checkbox', disabled: 'disabled' });
          if (el.checked) box.setAttribute('checked', 'checked');
          out.append(box);
        }
        return;
      }
      if (tag === 'BUTTON' && !isRoot && !ctx.heading) return;
      if (tag === 'IMG') {
        const src = imageSource(el);
        const pixel = ['width', 'height'].some((a) => /^[01]$/.test(el.getAttribute(a) || ''));
        if (src && !pixel) out.append(make('img', { src, alt: el.getAttribute('alt') || '', title: el.getAttribute('title') }));
        return;
      }
      if (EMBED.has(tag)) {
        const src = absolute(el, el.currentSrc || el.getAttribute('src') || el.getAttribute('data') || el.querySelector('source')?.getAttribute('src'));
        if (!src) return;
        const p = make('p');
        const a = make('a', { href: src });
        a.textContent = el.getAttribute('title') || el.getAttribute('aria-label') || src;
        p.append(a);
        out.append(p);
        return;
      }
      if (tag === 'PRE') {
        const pre = make('pre');
        const lang = language(el);
        const code = make('code', { class: lang && `language-${lang}` });
        code.textContent = codeText(el);
        pre.append(code);
        if (code.textContent) out.append(pre);
        return;
      }
      if (tag === 'A') {
        if (ctx.heading && (hasClass(el, PERMALINK) || !el.children.length) && /^[#¶§🔗\s\u200b]*$/u.test(el.textContent)) return;
        const href = absolute(el, el.getAttribute('href'));
        if (href) put('a', { href, title: el.getAttribute('title') });
        else children(el, out, ctx);
        return;
      }

      const callout = !ctx.callout && calloutType(el);
      if (callout) { put('blockquote', { class: callout }, { ...ctx, callout: true }); return; }
      if (ctx.callout && !HEADING.test(tag) && classes(el).some((c) => /(^|[-_])(title|heading)([-_]|$)/i.test(c))) {
        const p = make('p');
        p.append(children(el, make('strong'), ctx));
        if (p.textContent.trim()) out.append(p);
        return;
      }

      if (tag === 'OL') { put('ol', { start: el.start !== 1 && String(el.start) }); return; }
      if (tag === 'TH' || tag === 'TD') {
        const span = (n) => n > 1 && String(n);
        put(tag, { colspan: span(el.colSpan), rowspan: span(el.rowSpan) });
        return;
      }
      if (HEADING.test(tag)) { put(tag, {}, { ...ctx, heading: true }); return; }
      if (RENAME[tag]) { put(RENAME[tag]); return; }
      if (INLINE.has(tag)) { put(tag); return; }
      if (BLOCK.has(tag) && tag !== 'DIV') { put(tag); return; }
      const inline = !DIVLIKE.has(tag) && /^(inline|contents|ruby|$)/.test(style.display);
      if (inline) children(el, out, ctx);
      else put('div');
    }

    const box = make('div');
    const tag = tagOf(root);
    const parentTag = { LI: 'ul', TR: 'table', THEAD: 'table', TBODY: 'table', TFOOT: 'table' }[tag];
    if (parentTag) {
      const list = tag === 'LI' && root.closest('ol') === root.parentElement && root.parentElement ? 'ol' : parentTag;
      const wrap = make(list);
      walk(root, wrap, {});
      box.append(wrap);
    } else if (['TD', 'TH', 'DT', 'DD', 'SUMMARY', 'CAPTION', 'FIGCAPTION'].includes(tag)) {
      children(root, box, {});
    } else {
      walk(root, box, {});
    }
    normalize(box, make);
    return box;
  }

  const unwrap = (el) => el.replaceWith(...el.childNodes);
  const isEmpty = (el) => !el.textContent.trim() && !el.matches('img, input') && !el.querySelector('img, hr, input, td, th');

  function normalize(box, make) {
    // 칸이 하나뿐인 표는 배치용이다.
    for (const table of [...box.querySelectorAll('table')].reverse()) {
      const cells = table.querySelectorAll('td, th');
      if (cells.length === 1 && cells[0].querySelector('pre, table, p, ul, ol, div')) {
        const div = make('div');
        div.append(...cells[0].childNodes);
        table.replaceWith(div);
      }
    }

    // 목록 바로 아래의 목록은 앞 항목으로 옮긴다.
    for (const list of box.querySelectorAll('ul > ul, ul > ol, ol > ul, ol > ol')) {
      let prev = list.previousElementSibling;
      if (prev?.tagName !== 'LI') { prev = make('li'); list.before(prev); }
      prev.append(list);
    }

    // 블록을 감싼 링크는 첫 제목(또는 첫 문단) 안으로 옮긴다.
    for (const a of box.querySelectorAll('a')) {
      const blocks = [...a.querySelectorAll('*')].filter(isBlock);
      if (!blocks.length) continue;
      const leaves = blocks.filter((b) => !['PRE', 'HR'].includes(b.tagName) && ![...b.children].some(isBlock) && !isEmpty(b));
      const target = leaves.find((b) => HEADING.test(b.tagName)) || leaves[0];
      if (target) {
        const link = a.cloneNode(false);
        link.append(...target.childNodes);
        target.append(link);
      }
      unwrap(a);
    }

    // 제목, 문단, 글자 서식 안에는 블록을 두지 않는다.
    for (const el of box.querySelectorAll('h1, h2, h3, h4, h5, h6, summary, strong, em, del, code, a, sub, sup, mark, u, ins, kbd, q')) {
      if (el.parentElement?.tagName === 'PRE') continue;
      const inner = [...el.querySelectorAll('*')].filter(isBlock);
      if (inner.some((b) => ['PRE', 'TABLE', 'UL', 'OL'].includes(b.tagName)) && !HEADING.test(el.tagName)) { unwrap(el); continue; }
      for (const b of inner) { b.before(' '); b.after(' '); unwrap(b); }
    }

    // div를 없애고, 남은 글자들은 문단으로 묶는다.
    for (const div of [...box.querySelectorAll('div, p')].reverse()) {
      const parent = div.parentElement;
      const sole = ['LI', 'TD', 'TH', 'DD', 'DT', 'FIGCAPTION'].includes(parent.tagName)
        && [...parent.childNodes].every((n) => n === div || (n.nodeType === 3 && !n.data.trim()) || ['UL', 'OL'].includes(n.tagName));
      if ([...div.children].some(isBlock)) { wrapRuns(div, make); unwrap(div); }
      else if (isEmpty(div) || sole) unwrap(div);
      else if (div.tagName === 'DIV') {
        const p = make('p');
        p.append(...div.childNodes);
        div.replaceWith(p);
      }
    }
    wrapRuns(box, make);
    for (const el of box.querySelectorAll('blockquote, details, figure')) wrapRuns(el, make);

    collapse(box);
    for (const el of [...box.querySelectorAll('a, strong, em, del, code, kbd, sub, sup, mark, u, ins, q, li, ul, ol, table, blockquote, figure, figcaption, h1, h2, h3, h4, h5, h6, p, dl, dt, dd')].reverse()) {
      if (el.tagName === 'TABLE' ? !el.textContent.trim() && !el.querySelector('img') : isEmpty(el)) {
        if (INLINE.has(el.tagName) && el.textContent) el.replaceWith(el.textContent);
        else el.remove();
      }
    }
  }

  // el 바로 아래에 이어진 인라인 노드들을 <p>로 묶는다.
  function wrapRuns(el, make) {
    let run = [];
    const flush = () => {
      if (run.some((n) => (n.nodeType === 3 ? n.data.trim() : n.tagName !== 'BR' && !isEmpty(n)))) {
        const p = make('p');
        run[0].before(p);
        p.append(...run);
      } else run.forEach((n) => n.remove());
      run = [];
    };
    for (const n of [...el.childNodes]) {
      if (isBlock(n)) flush();
      else run.push(n);
    }
    flush();
  }

  // pre 밖의 공백을 하나로 합치고 블록 가장자리의 공백과 줄바꿈을 지운다.
  function collapse(el) {
    if (el.tagName === 'PRE') return;
    for (const n of [...el.childNodes]) {
      if (n.nodeType === 3) n.data = n.data.replace(/\u200b/g, '').replace(/[ \t\r\n\f]+/g, ' ');
      else collapse(n);
    }
    el.normalize();
    if (!isBlock(el)) return;
    const edge = (n) => !n || isBlock(n) || n.tagName === 'BR';
    for (const n of [...el.childNodes]) {
      if (n.nodeType !== 3) continue;
      if (edge(n.previousSibling)) n.data = n.data.trimStart();
      if (edge(n.nextSibling)) n.data = n.data.trimEnd();
      if (!n.data) n.remove();
    }
    while (el.lastChild?.tagName === 'BR') el.lastChild.remove();
    while (el.firstChild?.tagName === 'BR') el.firstChild.remove();
  }

  NS.clean = clean;
  NS.dom = { absolute, imageSource, isHidden, DROP, EMBED };
})();
