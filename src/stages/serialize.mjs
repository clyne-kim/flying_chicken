/**
 * 스테이지 파일의 글자 형식. 게시 도구(node)와 에디터가 같이 써서 PR에 바뀐 판만 보이게 한다.
 * 한 줄에 한 스테이지.
 */
const lines = (stages) => stages.map((s) => JSON.stringify(s)).join(',\n');

/** src/stages/stages.json */
export const stagesText = (stages) => `[\n${lines(stages)}\n]\n`;

/** public/stages/v{schema}.json */
export const publishedText = (schema, rev, stages) => `{"schema":${schema},"rev":${rev},"stages":[\n${lines(stages)}\n]}\n`;

/** src/stages/publishedRev.json */
export const revText = (rev) => `{ "rev": ${rev} }\n`;
