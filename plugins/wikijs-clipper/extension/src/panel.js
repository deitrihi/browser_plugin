// 변환 결과를 확인하고 고치고 내보내는 창
(() => {
  const NS = (globalThis.WikiClip ??= {});

  const CSS = `
    :host { all: initial; color-scheme: light dark;
      --bg: light-dark(#fff, #1b2430); --fg: light-dark(#16263a, #e6ebf2); --sub: light-dark(#5b6b7f, #9aa9bb);
      --line: light-dark(#d5dce5, #344152); --field: light-dark(#f6f8fa, #121922); --accent: light-dark(#1565c0, #64a8f0);
      --on-accent: light-dark(#fff, #0d1826); }
    * { box-sizing: border-box; }
    .panel { position: fixed; right: 16px; bottom: 16px; width: min(560px, calc(100vw - 32px)); height: min(620px, calc(100vh - 32px));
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
    .status { color: var(--sub); overflow-wrap: anywhere; }
    .status:empty { display: none; }
    .status.error { color: light-dark(#b3261e, #ff8a80); }
    .status a { color: var(--accent); }
    form { display: grid; grid-template-columns: auto 1fr; gap: 8px 10px; align-items: center; }
    form[hidden] { display: none; }
    .check { grid-column: 2; display: flex; gap: 6px; align-items: center; }
    .check[hidden] { display: none; }
    form p { grid-column: 1 / -1; margin: 0; color: var(--sub); }
    input { min-width: 0; font: inherit; color: var(--fg); background: var(--field); border: 1px solid var(--line); border-radius: 6px; padding: 5px 9px; }
    button:disabled { opacity: .55; cursor: default; }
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

    // 위키 등록
    const titleInput = el('input', { id: 'title', value: title });
    const pathInput = el('input', { id: 'path' });
    const tagsInput = el('input', { id: 'tags', placeholder: '쉼표로 구분, 선택' });
    const target = el('p');
    const withImages = el('input', { id: 'images', type: 'checkbox', checked: true });
    const imagesText = el('span');
    const imagesLabel = el('label', { className: 'check' }, withImages, imagesText);
    const submit = el('button', { type: 'submit', className: 'primary', textContent: '등록' });
    const row = (input, label) => [el('label', { htmlFor: input.id, textContent: label }), input];
    const form = el('form', { hidden: true }, target, ...row(titleInput, '제목'), ...row(pathInput, '경로'), ...row(tagsInput, '태그'), imagesLabel, el('span'), submit);
    submit.style.justifySelf = 'start';
    const publishButton = button('위키에 등록', 'publish', openForm);
    let prefix = '';
    let wikiOrigin = '';
    const uploaded = new Map(); // 다시 시도할 때 이미 올린 이미지는 건너뛴다.
    let pathEdited = false;
    const suggestPath = () => { if (!pathEdited) pathInput.value = [prefix, titleInput.value.trim().replace(/[\s./\\]+/g, '-')].filter(Boolean).join('/'); };
    titleInput.addEventListener('input', suggestPath);
    pathInput.addEventListener('input', () => { pathEdited = true; });
    form.addEventListener('submit', publish);

    const panel = el('section', { className: 'panel' },
      el('header', {}, tablist, closeButton),
      area,
      form,
      el('footer', {}, button('복사', 'primary copy', copy), button('파일 저장', 'save', save),
        button('다시 선택', 'again', () => { close(); onReselect(); }), publishButton),
      status);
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
      say('');
      countImages();
    }

    function say(message, isError = false) {
      status.replaceChildren(message);
      status.classList.toggle('error', isError);
    }

    async function send(message) {
      let reply;
      try { reply = await chrome.runtime.sendMessage(message); } catch {
        throw Object.assign(new Error('확장이 업데이트되었습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요.'), { fatal: true });
      }
      if (!reply?.ok) throw Object.assign(new Error(reply?.error || '알 수 없는 오류입니다.'), { fatal: reply?.fatal });
      return reply;
    }

    async function openForm(event) {
      if (!event.isTrusted) return;
      if (!form.hidden) { form.hidden = true; return; }
      try {
        const settings = await send({ type: 'wiki:settings' });
        if (!settings.configured) { say('새로 열린 설정 화면에서 위키 주소와 API 키를 저장한 뒤 다시 눌러 주세요.'); return; }
        prefix = settings.prefix;
        wikiOrigin = settings.origin;
        countImages();
        target.textContent = `${settings.host}에 지금 보고 있는 탭의 내용을 등록합니다.`;
        suggestPath();
        say('');
        form.hidden = false;
        edited = true;
        titleInput.focus();
      } catch (error) { say(error.message, true); }
    }

    const externalImages = () => NS.images.find(area.value, format).filter((u) => u.startsWith('data:') || new URL(u).origin !== wikiOrigin);
    function countImages() {
      const count = externalImages().length;
      imagesLabel.hidden = !count;
      imagesText.textContent = `이미지 ${count}개도 위키에 올리기`;
    }

    // 페이지 안에서 받는다. 같은 사이트의 로그인 상태와 참조 주소가 그대로 쓰인다.
    async function readInPage(url) {
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    }

    async function uploadImage(url, folder) {
      const direct = () => send({ type: 'wiki:image', url, folder });
      const viaPage = async () => send({ type: 'wiki:image', url, folder, data: await readInPage(url) });
      const same = url.startsWith('http') && new URL(url).origin === location.origin;
      const [first, second] = same ? [viaPage, direct] : [direct, viaPage];
      try { return (await first()).path; } catch (error) {
        if (error.fatal || url.startsWith('data:')) throw error;
        return (await second()).path;
      }
    }

    // job.content의 이미지 주소를 위키 주소로 바꾸고, 실패한 개수를 돌려준다.
    async function uploadImages(images, job) {
      if (!images.length) return 0;
      const { folder } = await send({ type: 'wiki:prepare', path: job.path });
      const queue = images.filter((url) => !uploaded.has(url));
      let done = images.length - queue.length;
      let failed = 0;
      const progress = () => say(`이미지를 올리는 중입니다… ${done}/${images.length}`);
      progress();
      const worker = async () => {
        while (queue.length) {
          const url = queue.shift();
          try { uploaded.set(url, await uploadImage(url, folder)); } catch (error) {
            if (error.fatal) { queue.length = 0; throw error; }
            console.warn('이미지를 올리지 못했습니다:', url.slice(0, 200), error);
            failed++;
          }
          done++;
          progress();
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      job.content = NS.images.rewrite(job.content, job.format, (url) => uploaded.get(url));
      return failed;
    }

    async function publish(event) {
      event.preventDefault();
      // 페이지의 스크립트가 대신 누르는 것을 막는다.
      if (!event.isTrusted || submit.disabled) return;
      submit.disabled = true;
      const job = { title: titleInput.value, path: pathInput.value, content: area.value, format };
      const images = withImages.checked ? externalImages() : [];
      // 다른 사이트의 이미지를 받으려면 브라우저의 허락이 필요하다. 클릭 직후에 물어야 한다.
      const others = [...new Set(images.filter((u) => u.startsWith('http') && new URL(u).origin !== location.origin).map((u) => `${new URL(u).origin}/`))];
      const permission = others.length ? send({ type: 'wiki:permit', urls: others }) : null;
      say(others.length ? '이미지가 있는 사이트에 접근하도록 허용해 주세요…' : '등록하는 중입니다…');
      try {
        await permission;
        const failed = await uploadImages(images, job);
        say('문서를 등록하는 중입니다…');
        const tags = [...new Set(tagsInput.value.split(',').map((t) => t.trim()).filter(Boolean))];
        const { url } = await send({ type: 'wiki:publish', page: { ...job, tags } });
        form.hidden = true;
        say(failed ? `등록했습니다. 이미지 ${images.length}개 중 ${failed}개는 올리지 못해 원본 주소로 남겼습니다. ` : '등록했습니다. ');
        status.append(el('a', { href: url, target: '_blank', rel: 'noreferrer', textContent: '문서 열기' }));
      } catch (error) {
        say(error.message, true);
      } finally {
        submit.disabled = false;
      }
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
      say(ok ? '복사했습니다' : '복사하지 못했습니다. Ctrl+C를 눌러주세요', !ok);
    }

    function save() {
      const { ext, mime } = FORMATS[format];
      const url = URL.createObjectURL(new Blob([area.value], { type: `${mime};charset=utf-8` }));
      const link = el('a', { href: url, download: fileName(title, ext) });
      shadow.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      say(`${link.download} 저장을 시작했습니다`);
    }

    function close() { host.remove(); }

    area.addEventListener('input', () => { text[format] = area.value; edited = true; say(''); countImages(); });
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
