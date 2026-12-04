/**
 * 앱에 스테이지 게시: src/stages/stages.json → public/stages/v1.json (rev + 1).
 * 바뀐 파일을 PR로 올려 main에 머지하면 앱이 받는다 (docs/plans/stage-loader.md).
 *   npm run stages:publish
 * --check: 파일을 바꾸지 않고, 작업본이 게시되지 않았으면 실패한다 (app:build가 실행).
 *   내장본이 게시본과 다른 채 같은 rev를 달면, 되돌려 게시해도 rev가 오르지 않아 그 앱은 고칠 수 없다.
 */
/* global process */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SCHEMA = 1;
const root = new URL('../', import.meta.url);
const source = new URL('src/stages/stages.json', root);
const target = new URL(`public/stages/v${SCHEMA}.json`, root);
const revFile = new URL('src/stages/publishedRev.json', root);
const read = (url) => JSON.parse(readFileSync(url, 'utf8'));
const log = (text) => console.log(text);

const stages = read(source);
const prev = existsSync(target) ? read(target) : null;
const published = prev !== null && JSON.stringify(prev.stages) === JSON.stringify(stages) && read(revFile).rev === prev.rev;
if (process.argv.includes('--check')) {
  if (!published) {
    console.error('게시되지 않은 스테이지 변경이 있습니다. npm run stages:publish를 먼저 실행하세요 (docs/plans/stage-loader.md)');
    process.exit(1);
  }
} else if (published) {
  log(`바뀐 스테이지가 없습니다 (rev ${prev.rev})`);
} else {
  const rev = (prev?.rev ?? 0) + 1;
  // 리뷰에서 바뀐 판이 보이도록 한 줄에 한 스테이지
  const lines = stages.map((s) => JSON.stringify(s)).join(',\n');
  writeFileSync(target, `{"schema":${SCHEMA},"rev":${rev},"stages":[\n${lines}\n]}\n`);
  writeFileSync(revFile, `{ "rev": ${rev} }\n`);
  log(`게시 파일을 만들었습니다: rev ${rev}, 스테이지 ${stages.length}개`);
}
