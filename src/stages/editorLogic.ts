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

/** 프롬프트 한 줄. 원래 좌표를 같이 적어, 받는 쪽이 낡은 배치를 보고 고친 것인지 확인할 수 있게 한다 */
export const moveLine = (stage: number, name: string, fromX: number, fromY: number, toX: number, toY: number): string => {
  const parts: string[] = [];
  if (toX !== fromX) parts.push(`${toX > fromX ? '오른쪽' : '왼쪽'} ${Math.abs(toX - fromX)}`);
  if (toY !== fromY) parts.push(`${toY > fromY ? '아래' : '위'} ${Math.abs(toY - fromY)}`);
  return `${stage}번 ${name} (${fromX},${fromY})→(${toX},${toY}) [${parts.join(', ')}]`;
};
