import Phaser from 'phaser';
import { COLORS, GAME_WIDTH } from '../config';
import { starThresholds, type Stars } from '../meta/progress';
import { STAGES } from '../stages/catalog';
import { audio } from '../audio/audio';
import { t as tr, tn } from '../i18n';
import { onBack } from '../native';
import { areaOf, areaTint, palette } from '../theme';
import { HEN_RADIUS } from '../core/stage';
import { CHICK_BOTTOM, CHICK_LINE, createChick, createHen } from '../ui/figures';
import { redrawOnResize } from '../ui/viewport';
import { button, drawCard, drawGoldenFeed, drawStar, label, fitWidth, inkBounds, starLineWidth } from '../ui/widgets';

const HEN_SCALE = 2.2;
const CHICK_SCALE = 1.7;
/** 병아리가 위로 뛰는 높이 */
const CHICK_HOP = 20;
/** 아래 버튼 3개 사이에 보이는 간격 (가로 · 세로 같음) */
const BUTTON_GAP = 20;
/** 버튼 아래 그림자 높이와 외곽선 굵기 (ui/widgets의 button) */
const BUTTON_SHADOW = 7;
const BUTTON_LINE = 5;
/** 보상 · 최고 기록 카드 크기 */
const CARD_W = 340;
const CARD_H = 76;
/** 최고 기록 카드의 별 반지름, 별-글자 간격, 좌우 여백 (별 쪽을 좁게) */
const BEST_STAR = 22;
const BEST_GAP = 12;
const BEST_PAD_LEFT = 25;
const BEST_PAD_RIGHT = 35;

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
    // 뒤 원은 제목을 가리지 않게 맨 뒤에
    const glow = this.add.circle(cx, 520, 210, t.name === 'dark' ? 0x4a3826 : 0xffe3b3).setDepth(-1);
    const henY = 540;
    // 닭 외곽선은 화면에서 병아리와 같은 굵기
    createHen(this, cx - 90, henY, (CHICK_LINE * CHICK_SCALE) / HEN_SCALE).root.setScale(HEN_SCALE);
    // 가장 낮을 때 병아리 바닥이 닭 바닥과 같고, 거기서 위로 뛴다
    const chickY = henY + HEN_RADIUS * HEN_SCALE - CHICK_BOTTOM * CHICK_SCALE;
    const chick = createChick(this, cx + 120, chickY).setScale(CHICK_SCALE);
    this.tweens.add({ targets: chick, y: chickY - CHICK_HOP, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    this.tweens.add({ targets: glow, scale: 1.05, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    // 별 (가운데가 크게)
    // 별이 하나씩 튀어나온다 (켜진 별마다 음이 올라감)
    const sizes = [52, 70, 52];
    const xs = [cx - 150, cx, cx + 150];
    for (let i = 0; i < 3; i++) {
      const sy = i === 1 ? 830 : 850;
      const g = this.add.graphics({ x: xs[i]!, y: sy });
      // 크기는 달라도 외곽선은 양옆 별 굵기로 통일
      drawStar(g, 0, 0, sizes[i]!, i < r.stars, starLineWidth(sizes[0]!));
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
    if (r.reward > 0) {
      const cg = this.add.graphics();
      drawCard(cg, cx, cardY, CARD_W, CARD_H, t.surface, CARD_H / 2, 0);
      drawGoldenFeed(cg, cx - 120, cardY, 46);
      label(this, cx - 66, cardY, `+${r.reward}`, { size: 32 }).setOrigin(0, 0.5);
      fitWidth(label(this, cx + 10, cardY, tr('result.firstClear'), { size: 26, color: t.css.muted }).setOrigin(0, 0.5), 150);
    } else if (r.improved) {
      // 카드는 별 + 글자 너비에 맞춘다. 글자는 칠해진 영역으로 잰다
      const cg = this.add.graphics();
      const text = fitWidth(label(this, 0, cardY, tr('result.newBest'), { size: 30 }).setOrigin(0, 0.5), 220);
      const starW = 2 * BEST_STAR * Math.sin((2 * Math.PI) / 5);
      const ink = inkBounds(text);
      const contentW = starW + BEST_GAP + (ink.right - ink.left) * text.scaleX;
      const cardW = BEST_PAD_LEFT + contentW + BEST_PAD_RIGHT;
      const left = cx - cardW / 2 + BEST_PAD_LEFT;
      drawCard(cg, cx, cardY, cardW, CARD_H, t.surface, CARD_H / 2, 0);
      // 별은 위아래가 비대칭이라 보이는 중심이 글자와 맞게 조금 내린다
      drawStar(cg, left + starW / 2, cardY + BEST_STAR * (1 - Math.cos(Math.PI / 5)) / 2, BEST_STAR, true);
      text.setPosition(left + starW + BEST_GAP - ink.left * text.scaleX, cardY + (text.height / 2 - (ink.top + ink.bottom) / 2) * text.scaleY);
    }

    const next = () => this.scene.start('Game', { stageId: r.stageId + 1 });
    const stages = () => this.scene.start('StageSelect', { focusId: isLast ? r.stageId : r.stageId + 1 });
    onBack(this, stages);
    const allClear = () => this.scene.start('AllClear', {});
    const main = { y: 1230, w: 640, h: 116 };
    const subH = 92;
    // 외곽선은 버튼 밖으로 절반이 나온다. 위아래는 윗 버튼의 그림자부터 잰다
    const gapX = BUTTON_GAP + BUTTON_LINE;
    const subW = (main.w - gapX) / 2;
    const subX = (subW + gapX) / 2;
    const subY = main.y + main.h / 2 + BUTTON_SHADOW + BUTTON_GAP + BUTTON_LINE / 2 + subH / 2;
    button(this, { x: cx, ...main, text: `${tr(isLast ? 'allClear.open' : 'result.next')}  ▶`, primary: true, size: 40, onTap: isLast ? allClear : next });
    button(this, { x: cx - subX, y: subY, w: subW, h: subH, text: tr('common.stages'), onTap: stages });
    button(this, { x: cx + subX, y: subY, w: subW, h: subH, text: tr('common.retry'), onTap: () => this.scene.start('Game', { stageId: r.stageId }) });

    // 반짝이는 깃털
    for (let i = 0; i < 6; i++) {
      const f = this.add.ellipse(cx + Phaser.Math.Between(-260, 260), 340 + Phaser.Math.Between(0, 120), 14, 26, i % 3 ? 0xffffff : COLORS.gold);
      f.setStrokeStyle(3, COLORS.ink).setAngle(Phaser.Math.Between(-40, 40));
      this.tweens.add({ targets: f, y: f.y + 260, angle: f.angle + 90, alpha: 0, duration: 1800 + i * 160, delay: i * 120 });
    }
  }
}
