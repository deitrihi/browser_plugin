// Wiki.js 2.x GraphQL API. service worker와 설정 화면에서만 쓴다. API 키는 웹페이지 쪽 스크립트에 넘기지 않는다.
globalThis.WikiApi = (() => {
  const CREATE = `mutation ($content: String!, $editor: String!, $locale: String!, $path: String!, $tags: [String]!, $title: String!) {
    pages { create(content: $content, description: "", editor: $editor, isPublished: true, isPrivate: false, locale: $locale, path: $path, tags: $tags, title: $title) {
      responseResult { succeeded errorCode message } page { path } } } }`;
  const LOCALE = '{ localization { config { locale } } }';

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

  const originPattern = (base) => {
    const { protocol, hostname } = new URL(base);
    return `${protocol}//${hostname}/*`;
  };

  async function request({ base, key }, query, variables) {
    let response;
    try {
      response = await fetch(`${base}/graphql`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({ query, variables }),
        credentials: 'omit',
        redirect: 'manual', // 키가 다른 주소로 넘어가지 않게 한다.
        signal: AbortSignal.timeout(20000),
      });
    } catch (error) {
      throw new Error(error.name === 'TimeoutError'
        ? '위키가 20초 안에 응답하지 않았습니다. 등록됐는지 위키에서 확인해 주세요.'
        : '위키에 연결하지 못했습니다. 주소와 네트워크를 확인해 주세요.');
    }
    if (response.type === 'opaqueredirect') throw new Error('이 주소는 다른 주소로 넘어갑니다. 브라우저 주소창에 보이는 위키 주소를 넣어 주세요.');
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
    page.locale = settings.locale || (await request(settings, LOCALE)).localization.config.locale;
    const { responseResult, page: created } = await create(settings, page);
    if (!responseResult.succeeded) throw new Error(MESSAGES[responseResult.errorCode] || `위키 오류: ${responseResult.message}`);
    return `${settings.base}/${page.locale}/${created.path.split('/').map(encodeURIComponent).join('/')}`;
  }

  return { normalizeBase, normalizePath, originPattern, check, publish };
})();
