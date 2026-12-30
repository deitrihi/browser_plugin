// 변환 결과를 확인하고 고치고 내보내는 창
(() => {
  const NS = (globalThis.WikiClip ??= {});

  const CSS = `
    :host { all: initial; color-scheme: light dark;
      --bg: light-dark(#fff, #1b2430); --fg: light-dark(#16263a, #e6ebf2); --sub: light-dark(#5b6b7f, #9aa9bb);
      --line: light-dark(#d5dce5, #344152); --field: light-dark(#f6f8fa, #121922); --accent: light-dark(#1565c0, #64a8f0);
      --on-accent: light-dark(#fff, #0d1826); }
    * { box-sizing: border-box; }
    .panel { position: fixed; right: 16px; bottom: 16px; width: min(560px, calc(100vw - 32px)); height: min(560px, calc(100vh - 32px));
      display: flex; flex-direction: column; gap: 12px; padding: 14px; color: var(--fg); background: var(--bg);
      border: 1px solid var(--line); border-radius: 10px; box-shadow: 0 12px 40px rgb(0 0 0 / .3);
      font: 14px/1.5 system-ui, sans-serif; }
    header, footer { display: flex; align-items: center; gap: 8px; }
    [role=tablist] { display: flex; gap: 4px; margin-right: auto; }
    button { white-space: nowrap; font: inherit; color: inherit; background: none; border: 1px solid var(--line); border-radius: 6px; padding: 5px 12px; cursor: pointer; }
    button:hover { border-color: var(--accent); }
    :focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    [role=tab] { border-color: transparent; color: var(--sub); }
    [role=tab][aria-selected=true] { color: var(--fg); font-weight: 600; background: var(--field); border-color: var(--line); }
    .primary { color: var(--on-accent); background: var(--accent); border-color: var(--accent); }
    textarea { flex: 1; min-height: 0; width: 100%; resize: none; padding: 10px; color: var(--fg); background: var(--field);
      border: 1px solid var(--line); border-radius: 6px; font: 13px/1.6 ui-monospace, Consolas, monospace; tab-size: 2; }
    .status { margin-left: auto; color: var(--sub); }
  `;

  const FORMATS = {
    markdown: { label: 'Markdown', ext: 'md', mime: 'text/markdown' },
    styled: { label: 'HTML (원본 스타일)', ext: 'html', mime: 'text/html' },
    html: { label: 'HTML (구조만)', ext: 'html', mime: 'text/html' },
  };

  const fileName = (title, ext) => `${title.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80).trim() || 'wiki'}.${ext}`;

  NS.openPanel = ({ markdown, styled, html, title, onReselect, onClose }) => {
    const { host, shadow } = NS.mount(CSS);
    const el = NS.el;
    const text = { markdown, styled, html };
    let format = 'markdown';
    let edited = false;

    const area = el('textarea', { id: 'result', spellcheck: false, value: markdown });
    const status = el('span', { className: 'status' });
    status.setAttribute('role', 'status');
    const tabs = Object.entries(FORMATS).map(([name, { label }]) => {
      const tab = el('button', { type: 'button', textContent: label });
      tab.dataset.format = name;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', 'result');
      tab.addEventListener('click', () => show(name));
      return tab;
    });
    const tablist = el('div', {}, ...tabs);
    tablist.setAttribute('role', 'tablist');
    tablist.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const names = Object.keys(FORMATS);
      const step = event.key === 'ArrowRight' ? 1 : -1;
      show(names[(names.indexOf(format) + step + names.length) % names.length]);
      tabs.find((t) => t.dataset.format === format).focus();
    });

    const button = (label, className, onclick) => el('button', { type: 'button', textContent: label, className, onclick });
    const closeButton = button('닫기', 'close', () => { close(); onClose(); });
    const panel = el('section', { className: 'panel' },
      el('header', {}, tablist, closeButton),
      area,
      el('footer', {}, button('복사', 'primary copy', copy), button('파일 저장', 'save', save),
        button('다시 선택', 'again', () => { close(); onReselect(); }), status));
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Wiki.js 변환 결과');

    function show(name) {
      format = name;
      area.value = text[name];
      area.scrollTop = 0;
      area.setAttribute('aria-label', `${FORMATS[name].label} 결과`);
      for (const tab of tabs) {
        const selected = tab.dataset.format === name;
        tab.setAttribute('aria-selected', String(selected));
        tab.tabIndex = selected ? 0 : -1;
      }
      status.textContent = '';
    }

    async function copy() {
      let ok = false;
      try {
        await navigator.clipboard.writeText(area.value);
        ok = true;
      } catch {
        // http 페이지에는 clipboard API가 없다.
        area.focus();
        area.select();
        ok = document.execCommand('copy');
      }
      status.textContent = ok ? '복사했습니다' : '복사하지 못했습니다. Ctrl+C를 눌러주세요';
    }

    function save() {
      const { ext, mime } = FORMATS[format];
      const url = URL.createObjectURL(new Blob([area.value], { type: `${mime};charset=utf-8` }));
      const link = el('a', { href: url, download: fileName(title, ext) });
      shadow.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      status.textContent = `${link.download} 저장을 시작했습니다`;
    }

    function close() { host.remove(); }

    area.addEventListener('input', () => { text[format] = area.value; edited = true; status.textContent = ''; });
    // 입력이 페이지 단축키로 새어 나가지 않게 한다.
    for (const type of ['keydown', 'keypress', 'keyup']) {
      panel.addEventListener(type, (event) => {
        event.stopPropagation();
        // 고친 내용이 있으면 Esc로 닫지 않는다.
        if (type === 'keydown' && event.key === 'Escape' && !edited) { close(); onClose(); }
      });
    }

    shadow.append(panel);
    show('markdown');
    area.focus();
    area.setSelectionRange(0, 0);
    return close;
  };
})();
