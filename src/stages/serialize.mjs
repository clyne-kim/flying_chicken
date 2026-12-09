/**
 * 스테이지 파일의 글자 형식. PR에 바뀐 판만 보이게 한다.
 * 한 줄에 한 스테이지.
 */
const lines = (stages) => stages.map((s) => JSON.stringify(s)).join(',\n');

/** src/stages/stages.json */
export const stagesText = (stages) => `[\n${lines(stages)}\n]\n`;

/** public/stages/v{schema}.json */
export const publishedText = (schema, rev, stages) => `{"schema":${schema},"rev":${rev},"stages":[\n${lines(stages)}\n]}\n`;

/** src/stages/publishedRev.json */
export const revText = (rev) => `{ "rev": ${rev} }\n`;

/** 게시 파일 형식 버전. 현재 앱은 3, 이전 앱(2농장까지)은 2를 읽는다 (docs/plans/farm3-rollout.md) */
export const SCHEMA = 3;
export const LEGACY_SCHEMA = 2;
/** 이전 앱이 화면을 갖춘 스테이지 수. v2.json은 여기까지만 담는다 */
export const LEGACY_LAST = 60;

const sameStages = (file, stages) => file !== null && JSON.stringify(file.stages) === JSON.stringify(stages);

/**
 * 무엇을 게시해야 하는지 계산한다 (파일은 건드리지 않는다).
 * - v3.json (현재 앱): 작업본 전체. 내용이 다르거나 builtRev(publishedRev.json)가 어긋나면 rev + 1
 * - v2.json (이전 앱): 작업본의 1~60만. 그 내용이 바뀐 때만 rev + 1 (61 이후만 늘면 이전 앱에는 알릴 것이 없다)
 * 각 파일의 rev는 따로 센다. 새 파일의 첫 rev는 상대 파일의 rev에서 이어 간다.
 * 돌려주는 값이 null인 파일은 이미 게시된 상태다.
 */
export const planPublish = (stages, current, legacy, builtRev) => {
  const legacyStages = stages.filter((s) => s.id <= LEGACY_LAST);
  const currentOk = sameStages(current, stages) && builtRev === current.rev;
  const legacyOk = sameStages(legacy, legacyStages);
  const v3Rev = (current?.rev ?? legacy?.rev ?? 0) + 1;
  const v2Rev = (legacy?.rev ?? 0) + 1;
  return {
    v3: currentOk ? null : { rev: v3Rev, text: publishedText(SCHEMA, v3Rev, stages) },
    v2: legacyOk ? null : { rev: v2Rev, text: publishedText(LEGACY_SCHEMA, v2Rev, legacyStages) },
  };
};
