# Wiki.js 영역 변환

웹페이지에서 고른 영역을 Wiki.js에 붙여넣을 수 있는 Markdown이나 HTML로 바꾸는 Chrome/Edge 확장입니다. 변환은 브라우저 안에서만 하고, 내용을 외부로 보내지 않습니다.

## 설치

1. 이 저장소를 내려받습니다.
2. `chrome://extensions`(Edge는 `edge://extensions`)에서 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 `extension` 폴더를 고릅니다.

빌드는 필요 없습니다. Chrome/Edge 123 이상이 필요합니다.

## 사용법

1. 확장 아이콘 또는 `Alt+Shift+W`를 누릅니다. 단축키는 `chrome://extensions/shortcuts`에서 바꿀 수 있습니다.
2. 영역을 클릭합니다. `↑`는 넓게, `↓`는 좁게, `Esc`는 취소입니다.
3. 결과를 고친 뒤 복사하거나 파일로 저장합니다.

| 탭 | 결과 | 붙여넣을 곳 |
| --- | --- | --- |
| Markdown | 제목, 목록, 표 같은 구조 | Markdown 편집기 |
| HTML (원본 스타일) | 색, 크기, 정렬, 테두리, 여백까지 원본 모양 | Code 편집기 |
| HTML (구조만) | 스타일 없이 구조만. 위키 테마를 따름 | Code 편집기 |

## 알아둘 점

- 이미지는 원본 주소로 연결합니다. 로그인해야 보이는 이미지는 위키에서 깨질 수 있습니다.
- 원본 스타일은 화면에 보이는 값을 옮깁니다. 겹쳐 배치한 요소, 마우스를 올렸을 때의 효과, CSS로 넣은 장식 글자(`::before`)는 옮기지 않습니다.
- 병합된 칸이나 목록, 코드가 든 표는 Markdown 안에 HTML 표로 들어갑니다.
- iframe 안쪽은 고를 수 없고 링크로 바뀝니다.
- `chrome://` 페이지와 웹 스토어에서는 브라우저가 확장 실행을 막습니다. 아이콘에 `!`가 표시됩니다.

## 개발

```bash
npm install
npm test
```

`npm run test:e2e`는 실제 Chromium에서 확인하며 Playwright가 필요합니다. `npm run vendor`는 Turndown을 `extension/vendor`로 복사합니다.
