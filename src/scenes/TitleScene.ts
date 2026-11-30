import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { LATIN_FONT, t } from '../i18n';
import { palette } from '../theme';
import { createEgg, createHen } from '../ui/figures';
import { button, icons, label } from '../ui/widgets';

/** 타이틀 (GDD 7.1): 아무 곳이나 탭하면 시작. 닭다리 보유량은 표시하지 않는다 */
export class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create(): void {
    audio.setTrack('menu');
    const th = palette();
    const cx = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(th.background);

    // 풀밭과 울타리
    const g = this.add.graphics();
    g.fillStyle(th.grassPatch).fillCircle(80, 980, 150).fillCircle(660, 700, 130);
    g.fillStyle(th.grass).fillRect(0, GAME_HEIGHT - 300, GAME_WIDTH, 300);
    g.fillStyle(th.wall);
    for (let x = 30; x < GAME_WIDTH; x += 110) g.fillRoundedRect(x, GAME_HEIGHT - 370, 22, 110, 8);
    g.fillRect(0, GAME_HEIGHT - 345, GAME_WIDTH, 16).fillRect(0, GAME_HEIGHT - 300, GAME_WIDTH, 16);

    // 제목
    // 로고는 모든 언어에서 영어 그대로 (브랜드)
    label(this, cx, 300, 'Flying', { size: 120, fontFamily: LATIN_FONT });
    label(this, cx, 430, 'Chicken', { size: 120, color: th.name === 'dark' ? '#FF9A3C' : '#D0621C', fontFamily: LATIN_FONT });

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
      x: GAME_WIDTH - 70,
      y: 96,
      w: 84,
      h: 84,
      icon: icons.gear,
      ariaLabel: t('common.settings'),
      onTap: () => this.scene.start('Settings', { returnTo: 'Title' }),
    });

    this.input.once('pointerup', () => this.scene.start('StageSelect', {}));
  }
}
