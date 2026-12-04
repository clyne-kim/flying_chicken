import { CORN_RADIUS, EGG_RADIUS, FOX_RADIUS, HEN_RADIUS, PORTAL_RADIUS, curveOutline, type StageDef } from '../core/stage';
import { vec, type Vec2 } from '../core/vector';
import type { Ref } from './model';

/** 터치 영역의 최소 크기 (CSS px, 지름) */
export const MIN_TOUCH_PX = 44;

const segmentDistance = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
};

/**
 * 누른 곳에서 잡을 수 있는 물체들, 가까운 순. scale은 논리 1px이 화면에서 몇 CSS px인지.
 * 작은 물체도 지름 MIN_TOUCH_PX 만큼은 잡힌다. 거리가 같으면 작은 물체가 먼저다.
 */
export const hitTest = (s: StageDef, p: Vec2, scale: number): Ref[] => {
  const reach = MIN_TOUCH_PX / 2 / scale;
  const found: { ref: Ref; distance: number; size: number }[] = [];
  const add = (ref: Ref, distance: number, size: number): void => {
    if (distance <= 0 || distance <= reach - size) found.push({ ref, distance: Math.max(0, distance), size });
  };
  const circle = (ref: Ref, c: Vec2, r: number): void => {
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d <= Math.max(r, reach)) found.push({ ref, distance: Math.max(0, d - r), size: r });
  };
  circle({ kind: 'egg' }, s.egg, EGG_RADIUS);
  circle({ kind: 'launch' }, s.launch, HEN_RADIUS);
  s.corns.forEach((c, index) => circle({ kind: 'corn', index }, c, CORN_RADIUS));
  s.foxes.forEach((c, index) => circle({ kind: 'fox', index }, c, FOX_RADIUS));
  s.portals.forEach((q, index) => {
    circle({ kind: 'portal', index, end: 'a' }, q.a, PORTAL_RADIUS);
    circle({ kind: 'portal', index, end: 'b' }, q.b, PORTAL_RADIUS);
  });
  s.blocks.forEach((b, index) => {
    const dx = Math.max(b.x - p.x, 0, p.x - b.x - b.w);
    const dy = Math.max(b.y - p.y, 0, p.y - b.y - b.h);
    // 얇은 블록은 짧은 변이 터치 크기가 되도록 바깥까지 잡는다
    add({ kind: 'block', index }, Math.hypot(dx, dy), Math.min(b.w, b.h) / 2);
  });
  s.curves.forEach((cv, index) => {
    if (cv.shape === 'circle') return circle({ kind: 'curve', index }, cv.c, cv.r);
    const pts = curveOutline(cv);
    const d = Math.min(...pts.slice(1).map((q, i) => segmentDistance(p, vec(pts[i]!.x, pts[i]!.y), q)));
    if (d <= reach) found.push({ ref: { kind: 'curve', index }, distance: d, size: 200 });
  });
  return found.sort((a, b) => a.distance - b.distance || a.size - b.size).map((f) => f.ref);
};
