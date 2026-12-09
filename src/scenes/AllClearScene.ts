import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { COLORS, CSS, GAME_WIDTH } from '../config';
import { t as tr } from '../i18n';
import { firstBelowThreeStars, threeStarCount } from '../meta/progress';
import { store } from '../meta/store';
import { onBack } from '../native';
import { STAGES } from '../stages/catalog';
import { areaOf, areaTint, palette } from '../theme';
import { launchConfetti } from '../ui/confetti';
import { createChick, createEgg, createHen } from '../ui/figures';
import { redrawOnResize } from '../ui/viewport';
import { button, drawCard, drawStar, label } from '../ui/widgets';
import { applyNewStages, hasNewStages, onNewStages } from '../stages/catalog';
import { availableUpdate, onUpdateFound, openStore } from '../update';

export interface AllClearData {
  /** 연출을 이미 보여줬는지. 창 크기 · 테마가 바뀌어 다시 그릴 때는 반복하지 않는다 */
  played?: boolean;
}

/** 전부 클리어 화면 (GDD 7.5): 콘페티, ★3 스테이지 수, 다음 업데이트 안내 */
export class AllClearScene extends Phaser.Scene {
  constructor() {
    super('AllClear');
  }

  create(): void {
    audio.setTrack('menu');
    const t = palette();
    const data = this.sys.settings.data as AllClearData;
    const intro = !data.played;
    data.played = true;
    const v = redrawOnResize(this);
    const cx = GAME_WIDTH / 2;
    const total = STAGES.length;
    const count = threeStarCount(store.progress, total);
    const target = firstBelowThreeStars(store.progress, total);
    const perfect = target === null;
    this.cameras.main.setBackgroundColor(areaTint(areaOf(total), t).background);

    /** 연출: 처음 볼 때만 크기 0에서 튀어나온다 */
    const pop = (o: Phaser.GameObjects.Container | Phaser.GameObjects.Graphics | Phaser.GameObjects.Text, delay: number, onStart?: () => void) => {
      if (!intro) return;
      const scale = o.scaleX;
      o.setScale(0);
      this.tweens.add({ targets: o, scale, duration: 280, delay, ease: 'Back.Out', ...(onStart ? { onStart } : {}) });
    };

    // 배지 · 제목 · 부제
    const tag = label(this, cx, 171, tr('allClear.badge'), { size: 26, color: '#FFF4E0', maxWidth: 520 }).setDepth(2);
    const pill = this.add.graphics().setDepth(1);
    pill.fillStyle(0x6b4423).fillRoundedRect(cx - tag.displayWidth / 2 - 28, 171 - 26, tag.displayWidth + 56, 52, 26);
    pop(label(this, cx, 266, tr(perfect ? 'allClear.perfect' : 'allClear.title'), { size: 80, maxWidth: 660 }).setDepth(1), 150);
    label(this, cx, 346, tr('allClear.subtitle', { n: total }), { size: 30, color: t.css.muted, maxWidth: 640 }).setDepth(1);

    // 축하 장면: 엄마닭과 병아리 세 마리
    const glow = this.add.circle(cx, 560, 170, t.name === 'dark' ? 0x4a3826 : 0xffe3b3);
    this.tweens.add({ targets: glow, scale: 1.05, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    createHen(this, cx, 545).root.setScale(2.4).setDepth(1);
    const chicks = [
      { x: cx - 180, y: 650, s: 1.35 },
      { x: cx + 180, y: 650, s: 1.35 },
      { x: cx, y: 690, s: 1.1 },
    ];
    chicks.forEach((c, i) => {
      const chick = createChick(this, c.x, c.y).setScale(c.s).setDepth(1);
      pop(chick, 400 + i * 120);
      this.tweens.add({ targets: chick, y: c.y - 20, duration: 420, delay: i * 140, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    });

    // ★3 스테이지 수
    const cardFill = perfect ? (t.name === 'dark' ? 0x4a3a16 : 0xfff0bd) : t.surface;
    drawCard(this.add.graphics().setDepth(1), cx, 880, 600, 240, cardFill, 32);
    [-80, 0, 80].forEach((dx, i) => {
      const g = this.add.graphics({ x: cx + dx, y: i === 1 ? 805 : 815 }).setDepth(2);
      drawStar(g, 0, 0, i === 1 ? 32 : 24, true);
      pop(g, 700 + i * 150, () => audio.play('star', { index: i + 1 }));
    });
    label(this, cx, 865, tr('allClear.threeStar'), { size: 28, color: t.css.muted, maxWidth: 540 }).setDepth(2);
    const num = label(this, 0, 918, '', { size: 68 }).setOrigin(0, 0.5).setDepth(2);
    const den = label(this, 0, 926, `/ ${total}`, { size: 36, color: t.css.muted }).setOrigin(0, 0.5).setDepth(2);
    const bar = this.add.graphics().setDepth(2);
    const show = (n: number) => {
      num.setText(String(n));
      const left = cx - (num.width + 12 + den.width) / 2;
      num.setX(left);
      den.setX(left + num.width + 12);
      bar.clear().fillStyle(t.off).fillRoundedRect(cx - 250, 958, 500, 20, 10);
      if (n > 0) {
        const w = Math.max(20, (500 * n) / total);
        bar.fillStyle(COLORS.gold).fillRoundedRect(cx - 250, 958, w, 20, 10);
        bar.lineStyle(3, COLORS.ink).strokeRoundedRect(cx - 250, 958, w, 20, 10);
      }
    };
    if (intro) {
      show(0);
      this.tweens.addCounter({ from: 0, to: count, duration: 600, delay: 700, onUpdate: (tw) => show(Math.round(tw.getValue() ?? 0)), onComplete: () => show(count) });
    } else {
      show(count);
    }

    // 다음 업데이트 안내
    const cardG = this.add.graphics();
    drawCard(cardG, cx, 1105, 600, 130, t.surface, 32);
    const egg = createEgg(this, 135, 1102);
    const mark = label(this, 135, 1100, '?', { size: 38, color: CSS.ink });
    const title = label(this, 415, 1083, tr('allClear.next.title'), { size: 30, maxWidth: 440 });
    const text = label(this, 415, 1128, tr('allClear.next.text'), { size: 27, color: t.css.muted, maxWidth: 440 });
    const notice = this.add.container(0, 0, [cardG, egg, mark, title, text]).setDepth(1);
    if (intro) {
      notice.setAlpha(0);
      this.tweens.add({ targets: notice, alpha: 1, duration: 400, delay: 1300 });
    }

    // 새 버전이 있으면 안내 카드 자리에 업데이트 버튼 (docs/plans/update-link.md)
    // 앱을 켠 뒤 새 스테이지를 받았다면 [새 스테이지 적용] 버튼 (스토어 업데이트가 있으면 그쪽이 먼저)
    let offered: 'store' | 'stages' | null = null;
    let offerButton: Phaser.GameObjects.Container | null = null;
    const offerUpdate = () => {
      const kind = availableUpdate() ? 'store' : hasNewStages() ? 'stages' : null;
      if (kind === null || offered === kind) return;
      offered = kind;
      this.tweens.killTweensOf(notice);
      notice.setVisible(false);
      offerButton?.destroy();
      offerButton = button(this, {
        x: cx,
        y: 1105,
        w: 600,
        h: 116,
        text: tr(kind === 'store' ? 'update.allClear' : 'stages.new.go'),
        textWidth: 540,
        size: 32,
        onTap: kind === 'store' ? openStore : applyNewStages,
      }).root.setDepth(3);
    };
    const offUpdate = onUpdateFound(offerUpdate);
    const offStages = onNewStages(offerUpdate);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offUpdate();
      offStages();
    });
    offerUpdate();

    // 버튼 (연출을 기다리지 않고 바로 누를 수 있다)
    const stages = () => this.scene.start('StageSelect', { focusId: total });
    onBack(this, stages);
    if (target === null) {
      button(this, { x: cx, y: 1330, w: 640, h: 116, text: tr('common.stages'), primary: true, size: 40, onTap: stages }).root.setDepth(3);
    } else {
      const challenge = () => this.scene.start('StageSelect', { focusId: target });
      button(this, { x: cx, y: 1270, w: 640, h: 116, text: `${tr('allClear.challenge')}  ▶`, primary: true, size: 40, onTap: challenge }).root.setDepth(3);
      button(this, { x: cx, y: 1410, w: 640, h: 92, text: tr('common.stages'), onTap: stages }).root.setDepth(3);
    }

    // 콘페티는 글자 · 카드 · 버튼 뒤에
    if (intro) {
      launchConfetti(this, v, 0);
      audio.play('fanfare');
    }
  }
}
