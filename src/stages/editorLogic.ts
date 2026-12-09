/**
 * 편집기의 계산. 편집기 페이지는 이 함수들의 소스를 그대로 넣어 쓰므로
 * (editorHtml.ts의 toString) 각 함수는 바깥의 어떤 것도 참조하지 않아야 한다.
 */

/** 이동량을 10 단위로 맞춰 더하고 플레이 영역 안으로 가둔다. w · h는 블록 크기(그 밖은 0) */
export const movedPosition = (x: number, y: number, dx: number, dy: number, w: number, h: number): [number, number] => {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const step = (d: number) => Math.round(d / 10) * 10;
  const nx = step(dx) === 0 ? x : clamp(x + step(dx), 30, 690 - w);
  const ny = step(dy) === 0 ? y : clamp(y + step(dy), 190, 1370 - h);
  return [nx, ny];
};

/**
 * 블록 한 축의 크기를 d만큼 바꾼다 (왼쪽 · 위 좌표를 고정). 늘려서 벽 밖으로 나가면 반대쪽으로 늘어난다.
 * start · size는 x · w 또는 y · h, lo · hi는 그 축의 플레이 영역. 최소 크기는 20
 */
export const resizedAxis = (start: number, size: number, d: number, lo: number, hi: number): [number, number] => {
  const next = Math.max(Math.min(20, size), Math.min(hi - lo, size + d));
  return [d > 0 ? Math.max(lo, Math.min(start, hi - next)) : start, next];
};

/**
 * 프롬프트 한 줄. 원래 좌표(크기를 바꿨으면 원래 크기도)를 같이 적어, 받는 쪽이 낡은 배치를 보고 고친 것인지 확인할 수 있게 한다.
 * from · to는 [x, y] 또는 블록의 [x, y, w, h]
 */
export const changeLine = (stage: number, name: string, from: readonly number[], to: readonly number[]): string => {
  const [fx, fy, fw, fh] = from as [number, number, number?, number?];
  const [tx, ty, tw, th] = to as [number, number, number?, number?];
  const moves: string[] = [];
  if (tx !== fx) moves.push(`${tx > fx ? '오른쪽' : '왼쪽'} ${Math.abs(tx - fx)}`);
  if (ty !== fy) moves.push(`${ty > fy ? '아래' : '위'} ${Math.abs(ty - fy)}`);
  let line = `${stage}번 ${name} (${fx},${fy})`;
  if (moves.length) line += `→(${tx},${ty}) [${moves.join(', ')}]`;
  if (fw !== undefined && fh !== undefined && tw !== undefined && th !== undefined && (tw !== fw || th !== fh)) {
    const sizes: string[] = [];
    if (tw !== fw) sizes.push(`가로 ${tw > fw ? '+' : '-'}${Math.abs(tw - fw)}`);
    if (th !== fh) sizes.push(`세로 ${th > fh ? '+' : '-'}${Math.abs(th - fh)}`);
    line += ` 크기 ${fw}×${fh}→${tw}×${th} [${sizes.join(', ')}]`;
  }
  return line;
};

/**
 * 편집 상태를 초안(draft.ts의 Draft)으로. items는 스테이지의 물체와 추가한 물체.
 * 요청 문장과 같은 상태에서 만들어야 시험한 것과 요청하는 것이 같다
 */
export const draftOf = (
  stageId: number,
  items: readonly { name: string; kind: string; original: number[]; state: number[]; added?: boolean; removed?: boolean; r?: number }[],
  bounce?: { from: number; to: number },
) => ({
  stageId,
  ...(bounce && bounce.from !== bounce.to ? { bounce } : {}),
  changes: items.filter((i) => !i.added && !i.removed && i.state.join() !== i.original.join()).map((i) => ({ name: i.name, from: i.original, to: i.state })),
  removed: items.filter((i) => !i.added && i.removed).map((i) => ({ name: i.name, from: i.original })),
  added: items.filter((i) => i.added).map((i) => ({ name: i.name, kind: i.kind, state: i.state, ...(i.r ? { r: i.r } : {}) })),
});

/** 검증한 B가 원본과 다를 때의 줄 (요청 받는 쪽이 설계값 B를 바꿀 때 참고) */
export const verifiedBLine = (stage: number, from: number, to: number): string => `${stage}번 B ${from}→${to} (✔ 검증값)`;

/** 튕김 한도를 바꾼 줄 */
export const bounceLine = (stage: number, from: number, to: number): string => `${stage}번 튕김 ${from}→${to}`;

/** 새로 넣은 물체의 줄. state는 [x, y] 또는 블록의 [x, y, w, h], r은 원형 기둥의 반지름 */
export const addedLine = (stage: number, name: string, state: readonly number[], r?: number): string => {
  const [x, y, w, h] = state as [number, number, number?, number?];
  let line = `${stage}번 ${name} 추가 (${x},${y})`;
  if (w !== undefined && h !== undefined) line += ` 크기 ${w}×${h}`;
  if (r !== undefined) line += ` 반지름 ${r}`;
  return line;
};

/** 없앤 물체의 줄. 원래 좌표(블록은 크기도)를 적는다 */
export const removedLine = (stage: number, name: string, original: readonly number[]): string => {
  const [x, y, w, h] = original as [number, number, number?, number?];
  return `${stage}번 ${name} (${x},${y})${w !== undefined && h !== undefined ? ` 크기 ${w}×${h}` : ''} 삭제`;
};
