const $ = (id) => document.getElementById(id);
const FIELDS = ['base', 'key', 'prefix', 'imageFolder', 'locale'];

function report(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

async function load() {
  const { wiki } = await chrome.storage.local.get('wiki');
  for (const id of FIELDS) $(id).value = wiki?.[id] ?? '';
}

async function dropPermission(base) {
  if (base) await chrome.permissions.remove({ origins: [WikiApi.originPattern(base)] }).catch(() => {});
}

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const wiki = {
      base: WikiApi.normalizeBase($('base').value),
      key: $('key').value.trim(),
      prefix: WikiApi.normalizePath($('prefix').value),
      imageFolder: WikiApi.normalizeFolder($('imageFolder').value),
      locale: $('locale').value.trim().toLowerCase(),
    };
    const pattern = WikiApi.originPattern(wiki.base);
    // 클릭 직후에만 권한을 물을 수 있으므로 다른 await보다 먼저 부른다.
    if (!await chrome.permissions.request({ origins: [pattern] })) {
      report('위키 주소에 접근하도록 허용해야 등록할 수 있습니다.', true);
      return;
    }
    const { wiki: old } = await chrome.storage.local.get('wiki');
    await chrome.storage.local.set({ wiki });
    if (old && WikiApi.originPattern(old.base) !== pattern) await dropPermission(old.base);
    await load();
    report('저장했습니다. 연결을 확인하는 중입니다…');
    await WikiApi.check(wiki);
    report(await WikiApi.canUpload(wiki)
      ? '저장했고, 위키에 문서와 이미지를 등록할 수 있습니다.'
      : '저장했고, 위키에 문서를 등록할 수 있습니다. 이미지를 올리려면 키에 read:assets, write:assets 권한이 필요합니다.');
  } catch (error) {
    report(error.message, true);
  }
});

$('clear').addEventListener('click', async () => {
  const { wiki } = await chrome.storage.local.get('wiki');
  await chrome.storage.local.remove('wiki');
  await dropPermission(wiki?.base);
  await load();
  report('설정과 API 키를 지웠습니다.');
});

load();
