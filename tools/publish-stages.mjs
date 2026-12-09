/**
 * 앱에 스테이지 게시: src/stages/stages.json → public/stages/v3.json (현재 앱, 전체)와 v2.json (이전 앱, 1~60).
 * 바뀐 파일을 PR로 올려 main에 머지하면 앱이 받는다 (docs/plans/stage-loader.md, farm3-rollout.md).
 *   npm run stages:publish
 * --check: 파일을 바꾸지 않고, 작업본이 게시되지 않았으면 실패한다 (app:build가 실행).
 *   내장본이 게시본과 다른 채 같은 rev를 달면, 되돌려 게시해도 rev가 오르지 않아 그 앱은 고칠 수 없다.
 * v2.json은 이전 앱(2농장까지)이 읽는다. 1~60이 바뀔 때만 rev가 오르고, 61 이후는 담지 않는다.
 */
/* global process */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { LEGACY_SCHEMA, SCHEMA, planPublish, revText } from '../src/stages/serialize.mjs';

const root = new URL('../', import.meta.url);
const source = new URL('src/stages/stages.json', root);
const fileOf = (schema) => new URL(`public/stages/v${schema}.json`, root);
const revFile = new URL('src/stages/publishedRev.json', root);
const read = (url) => JSON.parse(readFileSync(url, 'utf8'));
const readOrNull = (url) => (existsSync(url) ? read(url) : null);
const log = (text) => console.log(text);

const stages = read(source);
const plan = planPublish(stages, readOrNull(fileOf(SCHEMA)), readOrNull(fileOf(LEGACY_SCHEMA)), read(revFile).rev);
if (process.argv.includes('--check')) {
  if (plan.v3 || plan.v2) {
    console.error(`게시되지 않은 스테이지 변경이 있습니다 (${[plan.v3 && `v${SCHEMA}`, plan.v2 && `v${LEGACY_SCHEMA}`].filter(Boolean).join(' · ')}). npm run stages:publish를 먼저 실행하세요 (docs/plans/farm3-rollout.md)`);
    process.exit(1);
  }
} else if (!plan.v3 && !plan.v2) {
  log(`바뀐 스테이지가 없습니다 (v${SCHEMA} rev ${read(fileOf(SCHEMA)).rev})`);
} else {
  if (plan.v3) {
    writeFileSync(fileOf(SCHEMA), plan.v3.text);
    writeFileSync(revFile, revText(plan.v3.rev));
    log(`게시 파일을 만들었습니다: v${SCHEMA} rev ${plan.v3.rev}, 스테이지 ${stages.length}개`);
  }
  if (plan.v2) {
    writeFileSync(fileOf(LEGACY_SCHEMA), plan.v2.text);
    log(`이전 앱용 파일을 만들었습니다: v${LEGACY_SCHEMA} rev ${plan.v2.rev}, 스테이지 ${Math.min(stages.length, 60)}개`);
  }
}
