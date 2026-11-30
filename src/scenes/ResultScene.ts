import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../config';
import type { Stars } from '../meta/progress';
import { STAGES } from '../stages/loadStages';
import { palette } from '../theme';
import { createChick, createHen } from '../ui/figures';
import { button, drawCard, drawDrumstick, drawStar, label } from '../ui/widgets';

export interface ResultData {
  readonly stageId: number;
  readonly shots: number;
  readonly stars: Stars;
  readonly firstClear: boolean;
  readonly improved: boolean;
  /** 이번에 받은 닭다리 (최초 클리어 +1, 웹은 0) */
  readonly reward: number;
}

/** 결과 화면 (GDD 7.5): 별점, 발사 횟수, 최초 클리어 보상. [다음 스테이지]가 주 버튼 */
export class ResultScene extends Phaser.Scene {
  private result!: ResultData;

  constructor() {
    super('Result');
  }

  init(data: ResultData): void {
    this.result = data;
  }

  create(): void {
    const t = palette();
    const r = this.result;
    const cx = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(t.background);
    const isLast = r.stageId >= STAGES.length;

    // STAGE n 배지
    const tag = label(this, cx, 190, `STAGE ${r.stageId}`, { size: 26, color: '#FFF4E0' });
    const pill = this.add.graphics();
    pill.fillStyle(0x6b4423).fillRoundedRect(cx - tag.width / 2 - 24, 190 - 26, tag.width + 48, 52, 26);
    tag.setDepth(1);
    label(this, cx, 270, isLast ? 'All hatched!' : 'Hatched!', { size: 80 });

    // 부화 장면
    const glow = this.add.circle(cx, 520, 210, t.name === 'dark' ? 0x4a3826 : 0xffe3b3);
    createHen(this, cx - 90, 540).root.setScale(2.2);
    const chick = createChick(this, cx + 120, 580).setScale(1.7);
    this.tweens.add({ targets: chick, y: 560, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.add({ targets: glow, scale: 1.05, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // 별 (가운데가 크게)
    const g = this.add.graphics();
    const sizes = [52, 70, 52];
    const xs = [cx - 150, cx, cx + 150];
    for (let i = 0; i < 3; i++) drawStar(g, xs[i]!, i === 1 ? 830 : 850, sizes[i]!, i < r.stars);
    label(this, cx, 940, `Cleared in ${r.shots} shot${r.shots === 1 ? '' : 's'}`, { size: 30, color: t.css.muted });

    // 최초 클리어 보상 / 최고 기록
    if (r.reward > 0 || r.improved) {
      const cg = this.add.graphics();
      drawCard(cg, cx, 1030, 340, 76, t.surface, 38, 0);
      if (r.reward > 0) {
        drawDrumstick(cg, cx - 120, 1030, 46);
        label(this, cx - 66, 1030, `+${r.reward}`, { size: 32 }).setOrigin(0, 0.5);
        label(this, cx + 10, 1030, 'First clear', { size: 26, color: t.css.muted }).setOrigin(0, 0.5);
      } else {
        drawStar(cg, cx - 120, 1030, 22, true);
        label(this, cx - 86, 1030, 'New best!', { size: 30 }).setOrigin(0, 0.5);
      }
    }

    const next = () => this.scene.start('Game', { stageId: r.stageId + 1 });
    const stages = () => this.scene.start('StageSelect', { focusId: isLast ? r.stageId : r.stageId + 1 });
    if (isLast) {
      button(this, { x: cx, y: 1230, w: 640, h: 116, text: 'Stages', primary: true, size: 40, onTap: stages });
    } else {
      button(this, { x: cx, y: 1230, w: 640, h: 116, text: 'Next stage  ▶', primary: true, size: 40, onTap: next });
    }
    button(this, { x: cx - 162, y: 1380, w: 316, h: 92, text: 'Stages', onTap: stages }).root.setVisible(!isLast);
    button(this, {
      x: isLast ? cx : cx + 162,
      y: 1380,
      w: 316,
      h: 92,
      text: 'Retry',
      onTap: () => this.scene.start('Game', { stageId: r.stageId }),
    });

    // 반짝이는 깃털
    for (let i = 0; i < 6; i++) {
      const f = this.add.ellipse(cx + Phaser.Math.Between(-260, 260), 340 + Phaser.Math.Between(0, 120), 14, 26, i % 3 ? 0xffffff : COLORS.gold);
      f.setStrokeStyle(3, COLORS.ink).setAngle(Phaser.Math.Between(-40, 40));
      this.tweens.add({ targets: f, y: f.y + 260, angle: f.angle + 90, alpha: 0, duration: 1800 + i * 160, delay: i * 120 });
    }
  }
}
