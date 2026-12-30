// Wiki.js 2.x GraphQL API. service worker와 설정 화면에서만 쓴다. API 키는 웹페이지 쪽 스크립트에 넘기지 않는다.
globalThis.WikiApi = (() => {
  const CREATE = `mutation ($content: String!, $editor: String!, $locale: String!, $path: String!, $tags: [String]!, $title: String!) {
    pages { create(content: $content, description: "", editor: $editor, isPublished: true, isPrivate: false, locale: $locale, path: $path, tags: $tags, title: $title) {
      responseResult { succeeded errorCode message } page { path } } } }`;
  const LOCALE = '{ localization { config { locale } } }';

  const EXISTS = 'query ($path: String!, $locale: String!) { pages { singleByPath(path: $path, locale: $locale) { id } } }';
  const FOLDERS = '{ assets { folders(parentFolderId: 0) { id slug } } }';
  const CREATE_FOLDER = `mutation ($slug: String!) { assets { createFolder(parentFolderId: 0, slug: $slug, name: $slug) {
      responseResult { succeeded errorCode message } } } }`;

  const TIMEOUT = 60000;
  const DEFAULT_IMAGE_FOLDER = 'web-clips';
  const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg',
    'image/avif': 'avif', 'image/bmp': 'bmp', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico' };

  // fatal: 다음 이미지로 넘어가도 똑같이 실패할 오류
  const fatal = (message) => Object.assign(new Error(message), { fatal: true });
  const NO_ASSETS = '이 API 키에는 이미지를 올릴 권한(read:assets, write:assets)이 없습니다. 권한을 주거나 이미지 올리기를 끄고 등록해 주세요.';

  const MESSAGES = {
    6002: '같은 경로에 이미 문서가 있습니다. 경로를 바꿔 주세요.',
    6005: '경로에 쓸 수 없는 글자가 있습니다.',
  };

  function normalizeBase(input) {
    const text = input.trim();
    let url;
    try { url = new URL(/^[a-z][\w+.-]*:\/\//i.test(text) ? text : `https://${text}`); } catch { /* 아래에서 처리 */ }
    if (!url || !/^https?:$/.test(url.protocol) || !url.hostname) throw new Error('위키 주소가 올바르지 않습니다.');
    return url.origin + url.pathname.replace(/\/+$/, '');
  }

  // Wiki.js는 경로에 공백, 마침표, 역슬래시, 겹친 슬래시를 허용하지 않는다.
  const normalizePath = (path) => path.split('/')
    .map((part) => part.replace(/[\s.\\#?%<>:"'|*&+^`{}[\],;!()]+/g, '-').replace(/^-+|-+$/g, ''))
    .filter(Boolean).join('/');

  const normalizeFolder = (name) => name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || DEFAULT_IMAGE_FOLDER;

  const originPattern = (base) => {
    const { protocol, hostname } = new URL(base);
    return `${protocol}//${hostname}/*`;
  };

  async function post({ base, key }, path, init) {
    let response;
    try {
      response = await fetch(`${base}${path}`, {
        method: 'POST',
        body: init.body,
        headers: { ...init.headers, authorization: `Bearer ${key}` },
        credentials: 'omit',
        redirect: 'manual', // 키가 다른 주소로 넘어가지 않게 한다.
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch (error) {
      throw fatal(error.name === 'TimeoutError'
        ? '위키가 1분 안에 응답하지 않았습니다. 등록됐는지 위키에서 확인해 주세요.'
        : '위키에 연결하지 못했습니다. 주소와 네트워크를 확인해 주세요.');
    }
    if (response.type === 'opaqueredirect') throw fatal('이 주소는 다른 주소로 넘어갑니다. 브라우저 주소창에 보이는 위키 주소를 넣어 주세요.');
    return response;
  }

  async function request(settings, query, variables) {
    const response = await post(settings, '/graphql', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables }) });
    let body;
    try { body = await response.json(); } catch {
      throw new Error(response.status === 413 ? '내용이 너무 커서 위키가 거절했습니다.' : `Wiki.js의 응답이 아닙니다 (HTTP ${response.status}). 위키 주소를 확인해 주세요.`);
    }
    const message = body.errors?.[0]?.message;
    if (message) {
      if (/API is disabled/i.test(message)) throw new Error('위키의 API가 꺼져 있습니다. 관리 > API 액세스에서 켜 주세요.');
      if (/forbidden/i.test(message)) throw new Error('API 키가 틀렸거나 문서 쓰기 권한(write:pages)이 없습니다.');
      throw new Error(`위키 오류: ${message}`);
    }
    if (!body.data) throw new Error(`위키 오류 (HTTP ${response.status})`);
    return body.data;
  }

  const create = async (settings, page) => (await request(settings, CREATE, page)).pages.create;

  const localeOf = async (settings) => settings.locale || (await request(settings, LOCALE)).localization.config.locale;

  // 일부러 쓸 수 없는 경로를 보낸다. 권한이 있으면 6005가 돌아오고, 문서는 만들어지지 않는다.
  async function check(settings) {
    const { responseResult } = await create(settings, { content: 'x', editor: 'markdown', locale: 'en', path: 'connection check', tags: [], title: 'x' });
    if (responseResult.errorCode !== 6005) throw new Error(`위키 오류: ${responseResult.message}`);
  }

  async function publish(settings, { title, path, tags, content, format }) {
    const page = { content, title: title.trim(), path: normalizePath(path), tags, editor: format === 'markdown' ? 'markdown' : 'code' };
    if (!page.title) throw new Error('제목을 넣어 주세요.');
    if (!page.path) throw new Error('경로를 넣어 주세요.');
    if (!content.trim()) throw new Error('등록할 내용이 없습니다.');
    page.locale = await localeOf(settings);
    const { responseResult, page: created } = await create(settings, page);
    if (!responseResult.succeeded) throw new Error(MESSAGES[responseResult.errorCode] || `위키 오류: ${responseResult.message}`);
    return `${settings.base}/${page.locale}/${created.path.split('/').map(encodeURIComponent).join('/')}`;
  }

  // 이미지를 올린 뒤에야 경로가 겹친 것을 알게 되지 않도록 먼저 확인한다.
  async function assertFree(settings, path) {
    const locale = await localeOf(settings);
    let found = null;
    try {
      found = (await request(settings, EXISTS, { path: normalizePath(path), locale })).pages.singleByPath;
    } catch (error) {
      if (error.fatal) throw error;
      // 문서가 없거나 읽을 권한이 없으면 오류가 온다. 등록할 때 다시 확인된다.
    }
    if (found) throw new Error(MESSAGES[6002]);
  }

  // 빈 업로드를 보낸다. 권한이 있으면 "파일이 없다"는 400이 온다.
  async function canUpload(settings) {
    const body = new FormData();
    body.append('check', '1');
    const response = await post(settings, '/u', { body });
    if (response.status !== 400) return false;
    try { await request(settings, FOLDERS); return true; } catch { return false; }
  }

  async function imageFolder(settings) {
    const slug = normalizeFolder(settings.imageFolder || '');
    if (!await canUpload(settings)) throw fatal(NO_ASSETS);
    const lookup = async () => (await request(settings, FOLDERS)).assets.folders.find((f) => f.slug === slug)?.id;
    let id = await lookup();
    if (!id) {
      const { responseResult } = (await request(settings, CREATE_FOLDER, { slug })).assets.createFolder;
      id = await lookup();
      if (!id) throw fatal(`위키에 이미지 폴더(${slug})를 만들지 못했습니다: ${responseResult.message}`);
    }
    return { id, slug };
  }

  async function fetchImage(url) {
    const response = await fetch(url, { credentials: 'include', signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) throw new Error(`이미지를 받지 못했습니다 (HTTP ${response.status})`);
    return response.blob();
  }

  // 내용의 해시를 이름에 넣어, 같은 이미지는 한 번만 남고 다른 이미지를 덮어쓰지 않게 한다.
  async function uploadImage(settings, folder, url, blob) {
    const [, name = '', urlExt = ''] = url.startsWith('data:') ? [] : /([^/]*?)(?:\.([a-z0-9]+))?$/i.exec(new URL(url).pathname) || [];
    const type = blob.type.split(';')[0].trim().toLowerCase();
    const known = Object.values(IMAGE_TYPES).find((e) => e === urlExt.toLowerCase().replace('jpeg', 'jpg'));
    const ext = IMAGE_TYPES[type] || (/^(application|binary)\/octet-stream$|^$/.test(type) && known);
    if (!ext || !blob.size) throw new Error('이미지 파일이 아닙니다.');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    const hash = [...digest.slice(0, 6)].map((b) => b.toString(16).padStart(2, '0')).join('');
    const stem = name.toLowerCase().replace(/%[0-9a-f]{2}/g, '').replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    const file = `${[stem, hash].filter(Boolean).join('-')}.${ext}`;

    const body = new FormData();
    body.append('mediaUpload', JSON.stringify({ folderId: folder.id }));
    body.append('mediaUpload', blob, file);
    const response = await post(settings, '/u', { body });
    if (response.status === 403) throw fatal(NO_ASSETS);
    if (!response.ok) throw new Error(/too large/i.test(await response.text()) || response.status === 413 ? '위키의 파일 크기 제한을 넘었습니다.' : `위키가 이미지를 거절했습니다 (HTTP ${response.status})`);
    return `${new URL(settings.base).pathname.replace(/\/$/, '')}/${folder.slug}/${file}`;
  }

  return { normalizeBase, normalizePath, normalizeFolder, originPattern, check, publish, assertFree, canUpload, imageFolder, fetchImage, uploadImage };
})();
