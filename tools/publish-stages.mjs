/**
 * 앱에 스테이지 게시: src/stages/stages.json → public/stages/v1.json (rev + 1).
 * 바뀐 파일을 PR로 올려 main에 머지하면 앱이 받는다 (docs/plans/stage-loader.md).
 *   npm run stages:publish
 */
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
if (prev && JSON.stringify(prev.stages) === JSON.stringify(stages)) {
  log(`바뀐 스테이지가 없습니다 (rev ${prev.rev})`);
} else {
  const rev = (prev?.rev ?? 0) + 1;
  // 리뷰에서 바뀐 판이 보이도록 한 줄에 한 스테이지
  const lines = stages.map((s) => JSON.stringify(s)).join(',\n');
  writeFileSync(target, `{"schema":${SCHEMA},"rev":${rev},"stages":[\n${lines}\n]}\n`);
  writeFileSync(revFile, `{ "rev": ${rev} }\n`);
  log(`게시 파일을 만들었습니다: rev ${rev}, 스테이지 ${stages.length}개`);
}
