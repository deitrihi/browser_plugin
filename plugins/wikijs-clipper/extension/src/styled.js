// 화면에 보이는 모양을 인라인 style로 옮긴 HTML을 만든다. 원본은 바꾸지 않는다.
(() => {
  const NS = (globalThis.WikiClip ??= {});

  const KEEP = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'DL', 'DT', 'DD', 'BLOCKQUOTE', 'PRE', 'CODE',
    'TABLE', 'CAPTION', 'COLGROUP', 'COL', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'FIGURE', 'FIGCAPTION', 'DETAILS', 'SUMMARY',
    'A', 'STRONG', 'EM', 'U', 'INS', 'DEL', 'SUB', 'SUP', 'KBD', 'MARK']);
  const RENAME = { B: 'STRONG', I: 'EM', S: 'DEL', STRIKE: 'DEL' };
  const DIVLIKE = new Set(['DIV', 'SECTION', 'ARTICLE', 'MAIN', 'ASIDE', 'HEADER', 'FOOTER', 'NAV', 'ADDRESS', 'FORM', 'FIELDSET', 'BODY', 'HGROUP', 'CENTER']);
  const NATIVE_DISPLAY = { DIV: 'block', LI: 'list-item', TABLE: 'table', CAPTION: 'table-caption', COLGROUP: 'table-column-group', COL: 'table-column',
    THEAD: 'table-header-group', TBODY: 'table-row-group', TFOOT: 'table-footer-group', TR: 'table-row', TH: 'table-cell', TD: 'table-cell' };
  for (const t of ['SPAN', 'CODE', 'A', 'STRONG', 'EM', 'U', 'INS', 'DEL', 'SUB', 'SUP', 'KBD', 'MARK']) NATIVE_DISPLAY[t] = 'inline';

  // 위키 테마가 따로 꾸미는 태그는 기본값이어도 명시해야 원본 모양이 유지된다.
  const SPACED = /^(P|H[1-6]|UL|OL|LI|DL|DT|DD|BLOCKQUOTE|PRE|CODE|KBD|MARK|TABLE|TH|TD|FIGURE|IMG)$/;
  const THEMED = /^(H[1-6]|BLOCKQUOTE|PRE|CODE|KBD|MARK|A|TABLE|TR|TH|TD)$/;

  const INHERITED = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-indent', 'white-space', 'word-break'];
  const themedText = (tag) => {
    if (tag === 'A') return ['color'];
    if (tag === 'TR') return [];
    if (tag === 'TD') return ['color', 'font-size', 'text-align'];
    if (tag === 'TH') return ['color', 'font-size', 'font-weight', 'text-align'];
    if (tag === 'PRE' || tag === 'CODE') return ['color', 'font-family', 'font-size', 'font-weight', 'line-height', 'white-space'];
    return ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'text-align'];
  };
  const IMPLIED = { STRONG: ['font-weight', '700'], EM: ['font-style', 'italic'], U: ['text-decoration', 'underline'], INS: ['text-decoration', 'underline'], DEL: ['text-decoration', 'line-through'] };
  const SIDES = ['top', 'right', 'bottom', 'left'];

  const hex = (value) => value.replace(/rgb\((\d+), (\d+), (\d+)\)/g, (_, ...c) => `#${c.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')}`);
  const transparent = (color) => color === 'transparent' || /^rgba\(.*, 0\)$/.test(color);
  const sides = (values) => {
    const [t, r, b, l] = values.map((v) => v.replace(/^0px$/, '0'));
    if (r !== l) return `${t} ${r} ${b} ${l}`;
    if (t !== b) return `${t} ${r} ${b}`;
    return t === r ? t : `${t} ${r}`;
  };
  const textAlign = (value) => value.replace('-webkit-', '').replace(/^auto$/, 'start');

  function textValue(style, prop) {
    const value = style.getPropertyValue(prop);
    return prop === 'text-align' ? textAlign(value) : hex(value);
  }

  // 화면 크기로 계산되기 전의 값. auto와 %가 남는다.
  function authored(el) {
    const map = el.computedStyleMap?.();
    const style = getComputedStyle(el);
    return (prop) => map?.get(prop)?.toString() ?? style.getPropertyValue(prop);
  }

  function backdrop(el) {
    for (let p = el; p; p = p.parentElement) {
      const color = getComputedStyle(p).backgroundColor;
      if (!transparent(color)) return hex(color);
    }
    return '#ffffff';
  }

  function inlineStyle(el, tag, style, parent, isRoot) {
    const out = new Map();
    const raw = authored(el);
    const set = (prop, value) => { if (IMPLIED[tag]?.[0] !== prop || IMPLIED[tag][1] !== value) out.set(prop, value); };
    const themed = THEMED.test(tag);
    const always = themed ? themedText(tag) : [];

    for (const prop of INHERITED) {
      const value = textValue(style, prop);
      if (isRoot || always.includes(prop) || value !== textValue(parent, prop)) set(prop, value);
    }
    if (isRoot) for (const [prop, normal] of [['letter-spacing', 'normal'], ['text-indent', '0px'], ['white-space', 'normal'], ['word-break', 'normal'], ['font-style', 'normal']]) {
      if (out.get(prop) === normal) out.delete(prop);
    }

    // 배경
    const bg = style.backgroundColor;
    if (isRoot) set('background-color', backdrop(el));
    else if (!transparent(bg)) set('background-color', hex(bg));
    else if (themed) set('background-color', 'transparent');
    if (style.backgroundImage !== 'none') {
      set('background-image', style.backgroundImage);
      for (const [prop, normal] of [['background-size', 'auto'], ['background-repeat', 'repeat'], ['background-position', '0% 0%']]) {
        const value = style.getPropertyValue(prop);
        if (value !== normal) set(prop, value);
      }
    }

    // 테두리
    const borders = SIDES.map((s) => {
      const [w, kind, color] = ['width', 'style', 'color'].map((p) => style.getPropertyValue(`border-${s}-${p}`));
      return kind === 'none' || kind === 'hidden' || w === '0px' ? '0' : `${w} ${kind} ${hex(color)}`;
    });
    if (borders.every((b) => b === borders[0])) {
      if (borders[0] !== '0' || themed) set('border', borders[0]);
    } else SIDES.forEach((s, i) => { if (borders[i] !== '0' || themed) set(`border-${s}`, borders[i]); });
    if (!/^(0px ?)+$/.test(style.borderRadius) || /^(CODE|PRE|KBD|BLOCKQUOTE)$/.test(tag)) set('border-radius', style.borderRadius);
    if (style.boxShadow !== 'none') set('box-shadow', hex(style.boxShadow));
    else if (/^(CODE|PRE|KBD|BLOCKQUOTE|TABLE)$/.test(tag)) set('box-shadow', 'none');

    // 여백
    const margin = SIDES.map((s) => raw(`margin-${s}`));
    const width = raw('width');
    // <center>나 align="center"는 폭이 정해진 상자도 가운데로 옮긴다.
    if (/^-webkit-(center|right)$/.test(parent.textAlign) && style.display !== 'inline' && (tag === 'TABLE' || width !== 'auto')) {
      if (margin[3] === '0px') margin[3] = 'auto';
      if (margin[1] === '0px' && parent.textAlign === '-webkit-center') margin[1] = 'auto';
    }
    const boxed = !/^(TR|TH|TD|THEAD|TBODY|TFOOT|COL|COLGROUP)$/.test(tag);
    if (!isRoot && boxed && (SPACED.test(tag) || margin.some((m) => m !== '0px'))) set('margin', sides(margin));
    const padding = SIDES.map((s) => raw(`padding-${s}`));
    if (SPACED.test(tag) || padding.some((p) => p !== '0px')) set('padding', sides(padding));

    // 크기와 배치
    if (style.display !== 'inline' && !isRoot) {
      const maxWidth = raw('max-width');
      if (width !== 'auto') {
        set('width', width);
        set('box-sizing', style.boxSizing);
        if (maxWidth === 'none' && width.endsWith('px') && boxed) set('max-width', '100%');
      }
      if (maxWidth !== 'none') set('max-width', maxWidth);
      const height = ['height', 'min-height'].map(raw).find((h) => /^[\d.]+px$/.test(h) && h !== '0px');
      if (height && tag !== 'IMG') { set(boxed ? 'min-height' : 'height', height); set('box-sizing', style.boxSizing); }
    }
    if (tag !== 'IMG' && !isRoot && style.display !== (NATIVE_DISPLAY[tag] || 'block')) set('display', style.display);
    if (/flex|grid/.test(style.display)) {
      for (const [prop, normal] of [['flex-direction', 'row'], ['flex-wrap', 'nowrap'], ['justify-content', 'normal'], ['align-items', 'normal'], ['gap', 'normal']]) {
        const value = style.getPropertyValue(prop);
        if (value !== normal && value !== 'normal normal') set(prop, value);
      }
      if (/grid/.test(style.display)) set('grid-template-columns', raw('grid-template-columns'));
      if (isRoot) set('display', style.display);
    }
    if (!isRoot && /flex/.test(parent.display) && style.flex !== '0 1 auto') set('flex', style.flex);
    if (!isRoot && style.float !== 'none') set('float', style.float);
    if (style.clear !== 'none') set('clear', style.clear);
    if (style.opacity !== '1') set('opacity', style.opacity);
    if (/^(TH|TD)$/.test(tag) || (/inline/.test(style.display) && style.verticalAlign !== 'baseline' && !/^SU[BP]$/.test(tag))) set('vertical-align', style.verticalAlign);

    const line = style.textDecorationLine;
    if (line !== 'none') {
      const extra = [style.textDecorationStyle !== 'solid' && style.textDecorationStyle, style.textDecorationColor !== style.color && hex(style.textDecorationColor)].filter(Boolean);
      set('text-decoration', [line, ...extra].join(' '));
    } else if (tag === 'A' || tag === 'U' || tag === 'INS' || tag === 'DEL') set('text-decoration', 'none');

    if (tag === 'TABLE') {
      set('border-collapse', style.borderCollapse);
      if (style.borderCollapse === 'separate') set('border-spacing', style.borderSpacing);
    }
    if (tag === 'UL' || tag === 'OL') set('list-style', `${style.listStyleType} ${style.listStylePosition}`);
    else if (tag === 'LI' && style.listStyleType !== parent.listStyleType) set('list-style-type', style.listStyleType);

    return [...out].map(([k, v]) => `${k}:${v}`).join(';');
  }

  function toStyledHtml(root, { title, url }) {
    const { absolute, imageSource, isHidden, DROP, EMBED } = NS.dom;
    const doc = document.implementation.createHTMLDocument('');
    const make = (tag, attrs = {}) => {
      const el = doc.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) if (v || v === '') el.setAttribute(k, v);
      return el;
    };

    function children(el, out, style) {
      let nodes = el.childNodes;
      if (el.shadowRoot) nodes = el.shadowRoot.childNodes;
      else if (el.tagName === 'SLOT' && el.assignedNodes().length) nodes = el.assignedNodes();
      for (const n of nodes) walk(n, out, style);
      return out;
    }

    function walk(node, out, parent) {
      const spaced = /pre|break-spaces/.test(parent.whiteSpace);
      if (node.nodeType === 3) {
        const text = node.data.replace(/\u200b/g, '');
        const flat = spaced ? text : text.replace(/[ \t\r\n\f]+/g, ' ');
        if (flat !== ' ' || spaced || !/^\n?$/.test(out.lastChild?.data ?? (out.lastChild ? 'x' : ''))) out.append(flat);
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node;
      const source = el.tagName.toUpperCase();
      const isRoot = el === root;
      const style = getComputedStyle(el);
      if (DROP.has(source) || (!isRoot && isHidden(el, style))) return;
      if (source === 'BR') { out.append(make('br')); return; }
      if (source === 'INPUT') {
        if (el.type === 'checkbox') out.append(make('input', { type: 'checkbox', disabled: '', checked: el.checked ? '' : null }));
        return;
      }
      if (source === 'BUTTON' && !isRoot && !el.closest('h1, h2, h3, h4, h5, h6')) return;
      if (style.display === 'contents' && !isRoot) { children(el, out, style); return; }

      const attrs = {};
      let tag = RENAME[source] || source;
      if (tag === 'IMG') {
        const src = imageSource(el);
        const pixel = ['width', 'height'].some((a) => /^[01]$/.test(el.getAttribute(a) || ''));
        if (!src || pixel) return;
        const raw = authored(el);
        const size = raw('width') === 'auto' && raw('height') !== 'auto' ? `;height:${raw('height')}` : ';height:auto';
        const css = inlineStyle(el, tag, style, parent, false).replace(/(^|;)(color|font-[a-z]+|line-height|text-align):[^;]*/g, '');
        const limit = /(^|;)max-width:/.test(css) ? '' : ';max-width:100%';
        const img = make('img', { src, alt: el.getAttribute('alt') || '', style: (css + size + limit + (style.display === 'inline' ? '' : `;display:${style.display}`)).replace(/^;/, '') });
        out.append(img);
        return;
      }
      if (EMBED.has(source)) {
        const src = absolute(el, el.currentSrc || el.getAttribute('src') || el.getAttribute('data') || el.querySelector('source')?.getAttribute('src'));
        if (!src) return;
        const a = make('a', { href: src });
        a.textContent = el.getAttribute('title') || el.getAttribute('aria-label') || src;
        out.append(a);
        return;
      }
      if (tag === 'HR') { out.append(make('hr', { style: inlineStyle(el, tag, style, parent, isRoot) }), '\n'); return; }

      if (tag === 'A') {
        attrs.href = absolute(el, el.getAttribute('href'));
        if (!attrs.href) tag = 'SPAN';
      } else if (isRoot && /^(TH|TD|LI|TR|THEAD|TBODY|TFOOT|CAPTION|DT|DD|SUMMARY|FIGCAPTION)$/.test(tag) && out === box) tag = 'DIV';
      else if (DIVLIKE.has(tag)) tag = 'DIV';
      // 원래 인라인이던 태그는 display:block이어도 span으로 둔다. <p> 안에 div가 들어가면 문단이 끊긴다.
      else if (!KEEP.has(tag)) tag = tag.includes('-') && !el.parentElement?.closest('p') && !/inline/.test(style.display) ? 'DIV' : 'SPAN';

      if (tag === 'TH' || tag === 'TD') {
        if (el.colSpan > 1) attrs.colspan = String(el.colSpan);
        if (el.rowSpan > 1) attrs.rowspan = String(el.rowSpan);
      }
      if (tag === 'COL' && el.span > 1) attrs.span = String(el.span);
      if (tag === 'OL' && el.start !== 1) attrs.start = String(el.start);
      if (tag === 'DETAILS' && el.open) attrs.open = '';

      attrs.style = inlineStyle(el, tag, style, parent, isRoot && out === box) || null;
      if (tag === 'SPAN' && !attrs.style) { children(el, out, style); return; }
      out.append(children(el, make(tag, attrs), style));
      if (!spaced && !/inline|contents/.test(style.display)) out.append('\n');
    }

    const box = make('div');
    // 행이나 목록 항목만 골랐으면 원래의 표나 목록 껍데기를 씌운다.
    const shell = /^(TR|THEAD|TBODY|TFOOT)$/.test(root.tagName) ? root.closest('table') : root.tagName === 'LI' ? root.closest('ul, ol') : null;
    if (shell) {
      const wrap = make(shell.tagName, { style: inlineStyle(shell, shell.tagName, getComputedStyle(shell), getComputedStyle(shell.parentElement), true) });
      walk(root, wrap, getComputedStyle(root.parentElement));
      box.append(wrap);
    } else walk(root, box, getComputedStyle(root.parentElement || root));

    const link = make('a', { href: url });
    link.textContent = title || url;
    const foot = make('p');
    foot.append('출처: ', link);
    return `${box.innerHTML.trim()}\n<hr>\n${foot.outerHTML}\n`;
  }

  NS.toStyledHtml = toStyledHtml;
})();
