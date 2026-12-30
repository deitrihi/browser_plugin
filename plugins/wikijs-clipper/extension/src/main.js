// 아이콘을 누를 때마다 실행된다. 이미 켜져 있으면 끈다.
(() => {
  const NS = globalThis.WikiClip;

  function select() {
    NS.active = NS.pick({
      onSelect(target) {
        NS.active = null;
        const cleaned = NS.clean(target);
        const page = { title: document.title, url: location.href };
        const heading = cleaned.querySelector('h1, h2, h3')?.textContent.trim();
        NS.active = NS.openPanel({
          markdown: NS.toMarkdown(cleaned, page),
          styled: NS.toStyledHtml(target, page),
          html: NS.toHtml(cleaned, page),
          title: heading || document.title,
          onReselect: select,
          onClose: () => { NS.active = null; },
        });
      },
      onCancel: () => { NS.active = null; },
    });
  }

  if (NS.active) {
    NS.active();
    NS.active = null;
  } else {
    select();
  }
})();
