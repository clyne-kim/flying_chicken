import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { COLORS, CSS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { t as tr } from '../i18n';
import { AREA_TINTS, PALETTES, palette, type ThemeName } from '../theme';
import { createEgg, createHen } from './figures';
import { drawCard, label, scrim } from './widgets';

const PREVIEW_W = 280;
const PREVIEW_H = 420;
/** 그림 아래 문구 칸 */
const PLATE_H = 110;

/** 한 테마의 인게임 화면 축소 그림 + 문구로 된 큰 버튼. 그림은 지금 테마와 상관없이 name의 색으로 그린다 */
const previewButton = (scene: Phaser.Scene, x: number, y: number, name: ThemeName, onTap: () => void): Phaser.GameObjects.Container => {
  const p = PALETTES[name];
  const tint = AREA_TINTS[name].farm;
  const w = PREVIEW_W;
  const h = PREVIEW_H;
  const left = -w / 2;
  const top = -h / 2;
  const light = name === 'light';
  const totalH = h + PLATE_H;
  const shadow = scene.add.graphics();
  shadow.fillStyle(palette().edge).fillRoundedRect(left, top + 8, w, totalH, 24);
  const g = scene.add.graphics();
  g.fillStyle(tint.background).fillRoundedRect(left, top, w, h, 24);
  g.fillStyle(tint.sky).fillRoundedRect(left, top, w, 90, { tl: 24, tr: 24, bl: 0, br: 0 });
  g.fillStyle(tint.ground).fillRect(left, h / 2 - 60, w, 60);
  g.fillStyle(light ? COLORS.accent : p.surface).fillRoundedRect(left, h / 2, w, PLATE_H, { tl: 0, tr: 0, bl: 24, br: 24 });
  // 해 / 달
  g.fillStyle(name === 'light' ? COLORS.gold : tint.accent).fillCircle(left + 52, top + 44, 22);
  if (name === 'dark') g.fillStyle(tint.sky).fillCircle(left + 63, top + 37, 19);
  // 플레이 영역과 벽
  g.fillStyle(p.playfield).fillRect(left + 22, top + 90, w - 44, h - 150);
  g.lineStyle(8, p.wall).strokeRect(left + 22, top + 90, w - 44, h - 150);
  g.fillStyle(COLORS.trampoline).fillRect(-86, -28, 96, 14);
  // 점선: 발사 위치 → 오른쪽 벽 → 알
  const path = [new Phaser.Math.Vector2(-50, 96), new Phaser.Math.Vector2(92, 20), new Phaser.Math.Vector2(-34, -66)];
  for (let i = 0; i < path.length - 1; i++) {
    for (let k = 1; k <= 9; k++) {
      const d = path[i]!.clone().lerp(path[i + 1]!, k / 10);
      g.fillStyle(COLORS.aimPath).fillCircle(d.x, d.y, 4);
    }
  }
  g.lineStyle(4, p.launchRing).strokeCircle(-50, 96, 38);
  g.lineStyle(light ? 8 : 5, light ? COLORS.accent : palette().edge).strokeRoundedRect(left, top, w, totalH, 24);

  const egg = createEgg(scene, -48, -82).setScale(0.75);
  const hen = createHen(scene, -50, 96);
  hen.root.setScale(0.85).setAngle(-28);

  const caption = label(scene, 0, h / 2 + PLATE_H / 2, tr(`nudge.${name}`), {
    size: 28,
    color: light ? CSS.ink : p.css.text,
    maxWidth: w - 28,
  }).setLineSpacing(8);
  const face = scene.add.container(0, 0, [g, egg, hen.root, caption]);

  const hit = scene.add.rectangle(0, PLATE_H / 2, w, totalH + 8, 0x000000, 0).setInteractive({ useHandCursor: true });
  let pressed = false;
  const release = () => {
    pressed = false;
    face.y = 0;
  };
  hit.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    pressed = true;
    face.y = 5;
  });
  hit.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    if (!pressed) return;
    release();
    audio.play('ui');
    onTap();
  });
  hit.on('pointerout', release);

  return scene.add.container(x, y, [shadow, face, hit]);
};

/** 라이트모드 권유 팝업 (GDD 8.3.2). 두 화면 미리보기 버튼 중에서 고른다. onChoose는 한 번만 불린다 */
export const createThemeNudge = (scene: Phaser.Scene, onChoose: (theme: ThemeName) => void): void => {
  const t = palette();
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  let chosen = false;
  const choose = (theme: ThemeName) => {
    if (chosen) return;
    chosen = true;
    onChoose(theme);
  };
  const card = scene.add.graphics();
  drawCard(card, cx, cy, 640, 920);
  scene.add
    .container(0, 0, [
      scrim(scene),
      card,
      label(scene, cx, cy - 375, tr('nudge.title'), { size: 40, maxWidth: 560 }).setLineSpacing(8),
      label(scene, cx, cy - 275, tr('nudge.reason'), { size: 28, bold: false, maxWidth: 560 }),
      previewButton(scene, cx - 150, cy, 'light', () => choose('light')),
      previewButton(scene, cx + 150, cy, 'dark', () => choose('dark')),
      label(scene, cx, cy + 400, tr('nudge.note'), { size: 22, color: t.css.muted, maxWidth: 560 }),
    ])
    .setDepth(30);
};
