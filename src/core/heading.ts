/**
 * 엄마닭이 바라보는 방향 (GDD 8.2).
 * 진행 방향으로 끝까지 돌리고, 왼쪽을 볼 때는 거울 반전해 볏이 아래로 가지 않게 한다.
 */

/** 수직에서 이 각도를 넘게 반대쪽으로 기울어야 좌우를 바꾼다 (수직 조준 때 깜빡임 방지) */
export const MIRROR_MARGIN_DEG = 5;

const MARGIN = Math.sin((MIRROR_MARGIN_DEG * Math.PI) / 180);

/** 방향 (x, y)를 볼 때 거울 반전할지. `mirrored`는 지금 상태 */
export const nextMirrored = (mirrored: boolean, x: number, y: number): boolean => {
  const len = Math.hypot(x, y);
  if (len === 0) return mirrored;
  const side = x / len;
  return mirrored ? side <= MARGIN : side < -MARGIN;
};
