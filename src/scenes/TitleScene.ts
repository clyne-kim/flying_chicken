import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { LATIN_FONT, LOGO_WORDS, t } from '../i18n';
import { onBack } from '../native';
import { markLightNudgeDone, needsLightNudge, palette, setThemePref, type ThemeName } from '../theme';
import { createEgg, createHen } from '../ui/figures';
import { createThemeNudge } from '../ui/themeNudge';
import { createUpdateCard } from '../ui/updateCard';
import { applyNewStages, dismissNewStages, hasNewStages, isNewStagesDismissed, onNewStages } from '../stages/catalog';
import { availableUpdate, dismissUpdate, onUpdateFound, openStore, updateToPrompt } from '../update';
import { redrawOnResize } from '../ui/viewport';
import { button, icons, label } from '../ui/widgets';

/** 타이틀 (GDD 7.1): 아무 곳이나 탭하면 시작. 황금모이 보유량은 표시하지 않는다 */
export class TitleScene extends Phaser.Scene {
  /** 라이트모드 권유 팝업이 떠 있음. init에서 지우지 않아 장면이 다시 만들어져도 남는다 */
  private nudging = false;
  private updateCard: Phaser.GameObjects.Container | null = null;
  private updateButton: Phaser.GameObjects.Container | null = null;
  /** 지금 떠 있는 업데이트 버튼의 종류. 스토어 업데이트가 새 스테이지 안내보다 앞선다 */
  private updateButtonKind: 'store' | 'stages' | null = null;

  constructor() {
    super('Title');
  }

  create(): void {
    audio.setTrack('menu');
    const th = palette();
    const v = redrawOnResize(this);
    const cx = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(th.background);

    // 풀밭과 울타리: 화면이 넓거나 길면 가장자리까지 이어 그린다
    const g = this.add.graphics();
    g.fillStyle(th.grassPatch).fillCircle(80, 980, 150).fillCircle(660, 700, 130);
    if (v.left < -120) g.fillCircle(v.left + 60, 560, 120);
    if (v.right > GAME_WIDTH + 120) g.fillCircle(v.right - 50, 1080, 140);
    g.fillStyle(th.grass).fillRect(v.left, GAME_HEIGHT - 300, v.width, v.bottom - (GAME_HEIGHT - 300));
    g.fillStyle(th.wall);
    // 기둥 간격은 설계 영역 기준(x=30에서 110씩)을 양쪽으로 넓힌다
    const first = 30 - Math.ceil((30 - v.left) / 110) * 110;
    for (let x = first; x < v.right; x += 110) g.fillRoundedRect(x, GAME_HEIGHT - 370, 22, 110, 8);
    g.fillRect(v.left, GAME_HEIGHT - 345, v.width, 16).fillRect(v.left, GAME_HEIGHT - 300, v.width, 16);

    // 제목
    // 로고는 모든 언어에서 영어 그대로 (브랜드)
    label(this, cx, 300, LOGO_WORDS[0], { size: 120, fontFamily: LATIN_FONT });
    label(this, cx, 430, LOGO_WORDS[1], { size: 120, color: th.name === 'dark' ? '#FF9A3C' : '#D0621C', fontFamily: LATIN_FONT });

    // 점선 궤적 + 날아가는 엄마닭 + 알
    const arc = this.add.graphics();
    const p0 = new Phaser.Math.Vector2(140, 1000);
    const p1 = new Phaser.Math.Vector2(360, 560);
    const p2 = new Phaser.Math.Vector2(590, 900);
    const curve = new Phaser.Curves.QuadraticBezier(p0, p1, p2);
    curve.getSpacedPoints(26).forEach((p, i) => arc.fillStyle(COLORS.aimPath, 1 - i / 34).fillCircle(p.x, p.y, 7));
    createEgg(this, 590, 940).setScale(1.5);
    const hen = createHen(this, 300, 760);
    hen.root.setScale(2.2).setAngle(-20);
    this.tweens.add({ targets: hen.root, y: 730, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

    const tap = label(this, cx, 1130, t('title.tap'), { size: 44, maxWidth: 640 });
    this.tweens.add({ targets: tap, alpha: 0.35, duration: 800, yoyo: true, repeat: -1 });

    button(this, {
      x: v.right - 70,
      y: 96,
      w: 84,
      h: 84,
      icon: icons.gear,
      ariaLabel: t('common.settings'),
      onTap: () => this.scene.start('Settings', { returnTo: 'Title' }),
    });

    this.input.on('pointerup', () => {
      if (this.nudging || this.updateCard) return;
      audio.play('ui');
      if (needsLightNudge()) this.showNudge();
      else this.start();
    });

    // 답하기 전에 장면이 다시 만들어졌으면 (창 크기 · OS 테마 변경) 다시 띄운다
    if (this.nudging) {
      this.nudging = false;
      if (needsLightNudge()) this.showNudge();
    }

    // 새 버전 안내. 확인이 늦게 끝나면 그때 띄운다
    this.updateCard = null;
    this.updateButton = null;
    this.updateButtonKind = null;
    const offer = () => {
      this.showUpdateButton();
      this.showUpdate();
    };
    offer();
    const offUpdate = onUpdateFound(offer);
    // 실행 중 새 스테이지를 받았으면 적용을 안내한다 (docs/plans/farm3-rollout.md)
    const offStages = onNewStages(offer);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      offUpdate();
      offStages();
    });
  }

  /** 새 버전이 있는 동안 타이틀에 남는 버튼. 팝업을 닫았어도 언제든 업데이트할 수 있다 */
  private showUpdateButton(): void {
    const kind = availableUpdate() ? 'store' : hasNewStages() ? 'stages' : null;
    if (kind === null || this.updateButtonKind === kind) return;
    this.updateButton?.destroy();
    this.updateButtonKind = kind;
    this.updateButton = button(this, {
      x: GAME_WIDTH / 2,
      y: GAME_HEIGHT - 150,
      w: 420,
      h: 92,
      text: t(kind === 'store' ? 'update.allClear' : 'stages.new.go'),
      textWidth: 380,
      size: 28,
      onTap: kind === 'store' ? openStore : applyNewStages,
    }).root;
  }

  private showUpdate(): void {
    // 스토어 업데이트를 먼저 안내하고, 없으면 새 스테이지 적용을 안내한다
    const kind = updateToPrompt() ? 'store' : hasNewStages() && !isNewStagesDismissed() ? 'stages' : null;
    if (this.nudging || this.updateCard || kind === null) return;
    const back = () => close();
    const close = () => {
      if (kind === 'store') dismissUpdate();
      else dismissNewStages();
      this.events.off('back', back);
      // 닫는 탭이 타이틀의 "탭하여 시작"으로 이어지지 않게 다음 프레임에 치운다
      this.time.delayedCall(0, () => {
        this.updateCard?.destroy();
        this.updateCard = null;
      });
    };
    this.updateCard = createUpdateCard(this, kind === 'store' ? openStore : applyNewStages, close, kind);
    // Android 뒤로 가기: 나중에
    onBack(this, back);
  }

  private showNudge(): void {
    this.nudging = true;
    const choose = (theme: ThemeName) => {
      // 다크 유지는 테마 설정을 건드리지 않는다 (OS 설정을 계속 따라간다)
      if (theme === 'light') setThemePref('light', () => undefined);
      this.start();
    };
    createThemeNudge(this, choose);
    // Android 뒤로 가기: 다크 유지로 닫기
    onBack(this, () => choose('dark'));
  }

  private start(): void {
    this.nudging = false;
    markLightNudgeDone();
    this.scene.start('StageSelect', {});
  }
}
