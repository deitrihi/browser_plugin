# 브라우저 플러그인 모음

플러그인마다 `plugins/` 아래 폴더 하나를 씁니다. 서로 코드를 공유하지 않으므로 따로 개발하고 따로 설치할 수 있습니다.

| 플러그인 | 설명 |
| --- | --- |
| [wikijs-clipper](plugins/wikijs-clipper) | 웹페이지에서 고른 영역을 Wiki.js용 Markdown/HTML로 바꾸고 위키에 등록 |

## 폴더 구조

```
plugins/
  <플러그인 이름>/
    extension/     브라우저에 로드하는 폴더 (manifest.json)
    test/          테스트
    docs/          설계 문서
    package.json   이름, 버전, 테스트 명령, 개발용 패키지
    README.md      설치와 사용법
```

## 개발

패키지는 저장소 루트에서 한 번만 설치합니다.

```bash
npm install
```

모든 플러그인을 테스트합니다.

```bash
npm test
```

하나만 테스트합니다. 해당 폴더로 들어가 `npm test`를 실행해도 됩니다.

```bash
npm test -w plugins/wikijs-clipper
```

## 플러그인 추가

1. `plugins/<이름>/extension/manifest.json`을 만듭니다.
2. `plugins/<이름>/package.json`에 `name`, `version`, `private: true`와 `test` 스크립트를 넣습니다.
3. 루트에서 `npm install`을 실행하고, 위 표에 한 줄을 추가합니다.
