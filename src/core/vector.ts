/**
 * 순수 벡터 연산. Phaser에 의존하지 않아 단위 테스트와
 * 점선 미리보기 / 실제 비행 계산에서 함께 쓴다 (GDD 9.2).
 */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export const vec = (x: number, y: number): Vec2 => ({ x, y });

export const add = (a: Vec2, b: Vec2): Vec2 => vec(a.x + b.x, a.y + b.y);
export const sub = (a: Vec2, b: Vec2): Vec2 => vec(a.x - b.x, a.y - b.y);
export const scale = (v: Vec2, s: number): Vec2 => vec(v.x * s, v.y * s);
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const length = (v: Vec2): number => Math.hypot(v.x, v.y);

export const normalize = (v: Vec2): Vec2 => {
  const len = length(v);
  if (len === 0) throw new Error('Cannot normalize a zero vector');
  return scale(v, 1 / len);
};

/** 단위 법선 n에 대해 v를 반사한다: v - 2(v·n)n */
export const reflect = (v: Vec2, n: Vec2): Vec2 => sub(v, scale(n, 2 * dot(v, n)));
