import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../config';
import { starThresholds, type Stars } from '../meta/progress';
import { STAGES } from '../stages/loadStages';
import { audio } from '../audio/audio';
import { t as tr, tn } from '../i18n';
import { onBack } from '../native';
import { areaOf, areaTint, palette } from '../theme';
import { createChick, createHen } from '../ui/figures';
import { redrawOnResize } from '../ui/viewport';
import { button, drawCard, drawGoldenFeed, drawStar, label, fitWidth } from '../ui/widgets';

export interface ResultData {
  readonly stageId: number;
  /** 클리어한 발사의 별점 튕김 수 (N을 쓴 튕김 − 옥수수, GDD 4.4) */
  readonly bounces: number;
  /** 스테이지의 B (★3 기준) */
  readonly minBounces: number;
  readonly stars: Stars;
  readonly firstClear: boolean;
  readonly improved: boolean;
  /** 이번에 받은 황금모이 (최초 클리어 +1, 웹은 0) */
  readonly reward: number;
}

/** 결과 화면 (GDD 7.5): 별점, 튕김 수와 다음 별 기준, 최초 클리어 보상. [다음 스테이지]가 주 버튼 */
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
    redrawOnResize(this);
    // 게임 화면에서 넘어올 때 바탕색이 튀지 않게 같은 구역 색 (GDD 8.4)
    this.cameras.main.setBackgroundColor(areaTint(areaOf(r.stageId), t).background);
    const isLast = r.stageId >= STAGES.length;

    // STAGE n 배지
    const tag = label(this, cx, 190, tr('result.stage', { n: r.stageId }), { size: 26, color: '#FFF4E0' });
    const pill = this.add.graphics();
    pill.fillStyle(0x6b4423).fillRoundedRect(cx - tag.width / 2 - 24, 190 - 26, tag.width + 48, 52, 26);
    tag.setDepth(1);
    label(this, cx, 270, tr(isLast ? 'result.allHatched' : 'result.hatched'), { size: 80, maxWidth: 660 });

    // 부화 장면
    const glow = this.add.circle(cx, 520, 210, t.name === 'dark' ? 0x4a3826 : 0xffe3b3);
    createHen(this, cx - 90, 540).root.setScale(2.2);
    const chick = createChick(this, cx + 120, 580).setScale(1.7);
    this.tweens.add({ targets: chick, y: 560, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.add({ targets: glow, scale: 1.05, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // 별 (가운데가 크게)
    // 별이 하나씩 튀어나온다 (켜진 별마다 음이 올라감)
    const sizes = [52, 70, 52];
    const xs = [cx - 150, cx, cx + 150];
    for (let i = 0; i < 3; i++) {
      const sy = i === 1 ? 830 : 850;
      const g = this.add.graphics({ x: xs[i]!, y: sy });
      drawStar(g, 0, 0, sizes[i]!, i < r.stars);
      g.setScale(0);
      this.tweens.add({
        targets: g,
        scale: 1,
        duration: 260,
        delay: 250 + i * 220,
        ease: 'Back.Out',
        onStart: () => {
          if (i < r.stars) audio.play('star', { index: i + 1 });
        },
      });
    }
    label(this, cx, 930, tn('result.cleared', r.bounces), { size: 30, color: t.css.muted, maxWidth: 640 });

    // ★3이 아니면 다음 별 기준 (예: ★★★ 튕김 2번 이하)
    if (r.stars < 3) {
      const next = (r.stars + 1) as Stars;
      const th = starThresholds(r.minBounces);
      const goal = label(this, cx, 982, tn('stars.goal', next === 3 ? th.three : th.two), { size: 26, color: t.css.muted, maxWidth: 420 });
      const sw = next * 30;
      goal.setX(cx + sw / 2 + 6);
      const sg = this.add.graphics();
      const left = goal.x - goal.displayWidth / 2 - sw - 6 + 15;
      for (let i = 0; i < next; i++) drawStar(sg, left + i * 30, 982, 13, true);
    }

    // 최초 클리어 보상 / 최고 기록
    const cardY = 1070;
    if (r.reward > 0 || r.improved) {
      const cg = this.add.graphics();
      drawCard(cg, cx, cardY, 340, 76, t.surface, 38, 0);
      if (r.reward > 0) {
        drawGoldenFeed(cg, cx - 120, cardY, 46);
        label(this, cx - 66, cardY, `+${r.reward}`, { size: 32 }).setOrigin(0, 0.5);
        fitWidth(label(this, cx + 10, cardY, tr('result.firstClear'), { size: 26, color: t.css.muted }).setOrigin(0, 0.5), 150);
      } else {
        drawStar(cg, cx - 120, cardY, 22, true);
        fitWidth(label(this, cx - 86, cardY, tr('result.newBest'), { size: 30 }).setOrigin(0, 0.5), 240);
      }
    }

    const next = () => this.scene.start('Game', { stageId: r.stageId + 1 });
    const stages = () => this.scene.start('StageSelect', { focusId: isLast ? r.stageId : r.stageId + 1 });
    onBack(this, stages);
    if (isLast) {
      button(this, { x: cx, y: 1230, w: 640, h: 116, text: tr('common.stages'), primary: true, size: 40, onTap: stages });
    } else {
      button(this, { x: cx, y: 1230, w: 640, h: 116, text: `${tr('result.next')}  ▶`, primary: true, size: 40, onTap: next });
    }
    button(this, { x: cx - 162, y: 1380, w: 316, h: 92, text: tr('common.stages'), onTap: stages }).root.setVisible(!isLast);
    button(this, {
      x: isLast ? cx : cx + 162,
      y: 1380,
      w: 316,
      h: 92,
      text: tr('common.retry'),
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
