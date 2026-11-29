import Phaser from 'phaser';
import { COLORS, CSS, GAME_HEIGHT, GAME_WIDTH } from '../config';

/** M0 확인용 씬: 해상도 · 스케일 · 입력이 동작하는지 보여준다. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  create(): void {
    const cx = GAME_WIDTH / 2;

    // 플레이 영역 테두리 (벽 색)
    this.add
      .rectangle(cx, GAME_HEIGHT / 2, GAME_WIDTH - 40, GAME_HEIGHT - 200)
      .setStrokeStyle(12, COLORS.wall)
      .setFillStyle(0xfffbf2);

    // 엄마닭 자리 표시
    this.add.circle(cx, GAME_HEIGHT - 260, 44, 0xffffff).setStrokeStyle(6, COLORS.ink);

    this.add
      .text(cx, GAME_HEIGHT * 0.35, 'Flying Chicken', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '64px',
        fontStyle: 'bold',
        color: CSS.ink,
      })
      .setOrigin(0.5);

    const hint = this.add
      .text(cx, GAME_HEIGHT * 0.35 + 80, `M0 setup · ${GAME_WIDTH}×${GAME_HEIGHT} · tap anywhere`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '28px',
        color: CSS.muted,
      })
      .setOrigin(0.5);

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      hint.setText(`tap @ (${Math.round(p.x)}, ${Math.round(p.y)})`);
      this.add.circle(p.x, p.y, 10, COLORS.accent);
    });
  }
}
