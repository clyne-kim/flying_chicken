import Phaser from 'phaser';
import { COLORS } from '../config';
import type { View } from './viewport';

/**
 * 콘페티 (전부 클리어 화면). 색별 텍스처를 한 번만 만들고 Image + 트윈으로 움직인다
 * (조각마다 Graphics를 쓰면 매 프레임 경로를 다시 계산해 느리다). 색은 테마와 무관.
 * 아래 양옆에서 한 번 터지고 위에서 천천히 내린 뒤, 약 6초 안에 모두 사라진다.
 */
const CONFETTI_COLORS = [COLORS.gold, COLORS.accent, COLORS.trampoline, COLORS.portal, 0xe8463b, 0xffd84d];
const W = 16;
const H = 24;
const BURST_PER_SIDE = 35;
const RAIN = 30;

const textureKey = (scene: Phaser.Scene, i: number): string => {
  const key = `confetti-${i}`;
  if (!scene.textures.exists(key)) {
    const g = scene.add.graphics();
    g.fillStyle(CONFETTI_COLORS[i]!).fillRoundedRect(1, 1, W - 2, H - 2, 4);
    g.lineStyle(2, COLORS.ink).strokeRoundedRect(1, 1, W - 2, H - 2, 4);
    g.generateTexture(key, W, H);
    g.destroy();
  }
  return key;
};

const piece = (scene: Phaser.Scene, x: number, y: number, i: number, depth: number): Phaser.GameObjects.Image => {
  const img = scene.add
    .image(x, y, textureKey(scene, i % CONFETTI_COLORS.length))
    .setDepth(depth)
    .setScale(Phaser.Math.FloatBetween(0.7, 1.2))
    .setAngle(Phaser.Math.Between(0, 359));
  // 팔랑임 (뒤집히는 것처럼 폭이 줄었다 늘었다)
  scene.tweens.add({ targets: img, scaleX: 0.15, duration: Phaser.Math.Between(180, 420), yoyo: true, repeat: -1 });
  return img;
};

/** 천천히 떨어지고, 끝에서 흐려지며 사라진다 */
const fall = (scene: Phaser.Scene, img: Phaser.GameObjects.Image, toY: number, duration: number, delay = 0): void => {
  scene.tweens.add({
    targets: img,
    y: toY,
    x: img.x + Phaser.Math.Between(-90, 90),
    angle: img.angle + Phaser.Math.Between(-360, 360),
    duration,
    delay,
    ease: 'Sine.In',
    onComplete: () => {
      scene.tweens.killTweensOf(img);
      img.destroy();
    },
  });
  scene.tweens.add({ targets: img, alpha: 0, duration: duration * 0.25, delay: delay + duration * 0.75 });
};

export const launchConfetti = (scene: Phaser.Scene, v: View, depth = 0): void => {
  // 1차: 왼쪽 · 오른쪽 아래에서 위로 발사
  for (const side of [1, -1]) {
    const x0 = side === 1 ? v.left - 10 : v.right + 10;
    for (let i = 0; i < BURST_PER_SIDE; i++) {
      const img = piece(scene, x0, v.top + v.height * 0.72, i, depth);
      const peakY = v.top + Phaser.Math.Between(40, Math.round(v.height * 0.45));
      const rise = Phaser.Math.Between(550, 850);
      scene.tweens.add({ targets: img, x: x0 + side * Phaser.Math.Between(40, Math.round(v.width * 0.7)), duration: rise, ease: 'Quad.Out' });
      scene.tweens.add({
        targets: img,
        y: peakY,
        duration: rise,
        ease: 'Cubic.Out',
        onComplete: () => fall(scene, img, v.bottom + 40, Phaser.Math.Between(1900, 3200)),
      });
    }
  }
  // 2차: 위에서 내려온다
  for (let i = 0; i < RAIN; i++) {
    const img = piece(scene, v.left + Phaser.Math.Between(0, Math.round(v.width)), v.top - 40, i, depth);
    fall(scene, img, v.bottom + 40, Phaser.Math.Between(2800, 3800), 600 + i * 70);
  }
};
