# Wiki.js 영역 변환 확장 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** 웹페이지에서 고른 영역을 Wiki.js용 Markdown/HTML로 바꾸는 Chrome/Edge 확장.
**Architecture:** 아이콘 클릭 시 service worker가 스크립트를 주입한다. `clean`이 살아 있는 DOM을 정돈된 트리로 바꾸고, `markdown`/`html`이 이를 문자열로 만든다. `picker`와 `panel`은 Shadow DOM UI다.
**Tech Stack:** Manifest V3, 빌드 없는 classic script, Turndown(vendor 복사), node:test + jsdom, markdown-it + markdown-it-attrs(렌더링 검증), Playwright(e2e).
**Spec:** docs/superpowers/specs/2026-12-30-wikijs-clipper-design.md

## Global Constraints
- 권한은 `activeTab`, `scripting`만. 네트워크 요청 없음.
- `extension/` 폴더를 빌드 없이 그대로 로드할 수 있어야 한다.
- 전역은 `globalThis.WikiClip` 하나(+ vendor의 `TurndownService`).

## Review Focus
- 본문 글자 `<div>`, `{id}`, `1~2`가 위키에서 태그/속성/첨자로 해석되어 사라지는 경우 → 글자 그대로 보여야 한다. (Task 1)
- 지연 로딩 이미지 → placeholder가 아닌 실제 주소. (Task 1)
- 줄 번호, 복사 버튼이 섞인 코드 블록 → 코드만. (Task 1)
- `http://` 사내 페이지에서 복사 → clipboard API 없이도 동작. (Task 2)
- 링크 위를 클릭해 선택 → 페이지가 이동하지 않는다. (Task 2)

### Task 1: 변환기
**Files:** Create `extension/src/{clean,markdown,html}.js`, `extension/vendor/turndown.js`, `package.json`; Test `test/convert.test.js`
**Produces:** `WikiClip.clean(el): HTMLDivElement`, `WikiClip.toMarkdown(cleaned, {title,url}): string`, `WikiClip.toHtml(cleaned, {title,url}): string`
- [ ] 테스트 작성 → 실패 확인 → 구현 → 통과 → 커밋

### Task 2: 선택 UI, 결과 창, 확장 연결
**Files:** Create `extension/manifest.json`, `extension/background.js`, `extension/src/{picker,panel,main}.js`, `extension/icons/*`, `README.md`; Test `test/e2e.js`
**Consumes:** Task 1의 세 함수
**Produces:** `WikiClip.pick({onSelect,onCancel}): stop()`, `WikiClip.openPanel({markdown,html,title,onReselect,onClose}): close()`
- [ ] e2e 작성 → 구현 → 실제 Chromium에서 통과 → 커밋
