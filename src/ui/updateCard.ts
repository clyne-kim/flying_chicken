import type Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { t as tr } from '../i18n';
import { createChick } from './figures';
import { button, drawCard, fitWidth, label, scrim } from './widgets';

/** 새 버전 안내 팝업 (docs/plans/update-link.md). 강제하지 않는다 (기획 원칙 2) */
export const createUpdateCard = (scene: Phaser.Scene, onUpdate: () => void, onLater: () => void): Phaser.GameObjects.Container => {
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  const card = scene.add.graphics();
  drawCard(card, cx, cy, 600, 600);
  return scene.add
    .container(0, 0, [
      scrim(scene),
      card,
      createChick(scene, cx, cy - 160).setScale(1.8),
      label(scene, cx, cy - 40, tr('update.title'), { size: 42, maxWidth: 540 }),
      fitWidth(label(scene, cx, cy + 40, tr('update.text'), { size: 28, bold: false }).setLineSpacing(8), 540),
      button(scene, { x: cx, y: cy + 140, w: 440, h: 92, text: tr('update.go'), textWidth: 400, primary: true, size: 32, onTap: onUpdate }).root,
      button(scene, { x: cx, y: cy + 244, w: 300, h: 72, text: tr('update.later'), textWidth: 260, size: 26, onTap: onLater }).root,
    ])
    .setDepth(30);
};
