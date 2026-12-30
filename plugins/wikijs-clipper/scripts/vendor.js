// Turndown을 확장 폴더로 복사한다. 패키지가 저장소 루트에 설치돼 있어도 찾는다.
const fs = require('node:fs');
const path = require('node:path');

const from = path.dirname(require.resolve('turndown/package.json'));
const to = path.join(__dirname, '../extension/vendor');
fs.copyFileSync(path.join(from, 'dist/turndown.js'), path.join(to, 'turndown.js'));
fs.copyFileSync(path.join(from, 'LICENSE'), path.join(to, 'turndown.LICENSE'));
