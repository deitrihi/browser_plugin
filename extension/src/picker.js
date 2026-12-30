// 마우스로 영역을 고르는 모드
(() => {
  const NS = (globalThis.WikiClip ??= {});

  const CSS = `
    :host { all: initial; }
    .box { position: fixed; box-sizing: border-box; pointer-events: none; border: 2px solid #1976d2;
      background: rgb(25 118 210 / .12); border-radius: 3px; display: none; }
    .box.shield { pointer-events: auto; }
    .hint { position: fixed; top: 12px; left: 50%; transform: translateX(-50%); pointer-events: none; white-space: nowrap;
      font: 13px/1.4 system-ui, sans-serif; color: #fff; background: #16263a; padding: 8px 14px; border-radius: 6px;
      box-shadow: 0 4px 16px rgb(0 0 0 / .3); }
    kbd { font: inherit; font-weight: 600; background: rgb(255 255 255 / .18); border-radius: 3px; padding: 1px 5px; }
  `;

  // 다른 요소 위에 확실히 뜨는, 페이지 스타일과 분리된 UI 뿌리
  NS.mount = (css) => {
    const host = document.createElement('div');
    host.dataset.wikiClip = '';
    host.popover = 'manual';
    host.style.cssText = 'all:initial!important;position:fixed!important;inset:0 auto auto 0!important;width:0!important;height:0!important;overflow:visible!important;border:0!important;padding:0!important;margin:0!important;background:none!important;z-index:2147483647!important;display:block!important';
    const shadow = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    shadow.adoptedStyleSheets = [sheet];
    document.documentElement.append(host);
    host.showPopover();
    return { host, shadow };
  };

  NS.el = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  };

  NS.pick = ({ onSelect, onCancel }) => {
    const { host, shadow } = NS.mount(CSS);
    const el = NS.el;
    const box = el('div', { className: 'box' });
    const key = (k) => el('kbd', { textContent: k });
    const hint = el('div', { className: 'hint' }, '변환할 영역을 클릭하세요  ', key('↑'), ' 넓게  ', key('↓'), ' 좁게  ', key('Esc'), ' 취소');
    shadow.append(box, hint);

    let hovered = null;
    let current = null;
    let narrower = [];

    const snap = (node) => node.closest('pre') || node.closest('svg')?.parentElement || node;

    function draw() {
      if (!current) return;
      const r = current.getBoundingClientRect();
      Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      // iframe은 클릭을 가로채므로 위를 덮는다.
      box.classList.toggle('shield', current.tagName === 'IFRAME');
    }

    function hover(event) {
      const under = document.elementsFromPoint(event.clientX, event.clientY).find((n) => n !== host);
      if (!under || under === document.documentElement) return;
      const target = snap(under);
      if (target === hovered) return; // 방향키로 조절한 범위를 유지한다.
      hovered = current = target;
      narrower = [];
      draw();
    }

    const block = (event) => { event.preventDefault(); event.stopImmediatePropagation(); };

    function stop() {
      controller.abort();
      host.remove();
    }
    function choose() {
      if (!current) return;
      const chosen = current;
      stop();
      onSelect(chosen);
    }

    function keydown(event) {
      if (event.key === 'Escape') { block(event); stop(); onCancel(); return; }
      if (event.key === 'Enter') { block(event); choose(); return; }
      if (event.key === 'ArrowUp') {
        block(event);
        if (current && current !== document.body && current.parentElement) {
          narrower.push(current);
          current = current.parentElement;
        }
      } else if (event.key === 'ArrowDown') {
        block(event);
        current = narrower.pop() || (current?.tagName !== 'PRE' && current?.firstElementChild) || current;
      } else return;
      draw();
    }

    const controller = new AbortController();
    const on = (type, fn) => window.addEventListener(type, fn, { capture: true, signal: controller.signal, passive: false });
    on('mousemove', hover);
    on('mouseover', hover);
    on('keydown', keydown);
    on('scroll', draw);
    on('resize', draw);
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick', 'contextmenu']) on(type, block);
    on('click', (event) => { block(event); hover(event); choose(); });
    return stop;
  };
})();
