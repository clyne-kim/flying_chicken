import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { t as tr, type MessageKey } from '../i18n';
import { PATH_ITEM } from '../meta/pathItem';
import { store } from '../meta/store';
import { buyPass, passPrice, restorePass } from '../purchases';
import { palette } from '../theme';
import { button, drawCard, drawGoldenFeed, fitWidth, label, scrim } from './widgets';

/** 광고 프리패스 구매 · 복원 카드 (GDD 9.7). close는 결제가 진행 중이면 무시한다 */
export const createPassCard = (scene: Phaser.Scene, onClose: () => void): { close: () => void } => {
  const t = palette();
  const cx = GAME_WIDTH / 2;
  const cy = GAME_HEIGHT / 2;
  const g = scene.add.graphics();
  drawCard(g, cx, cy + 15, 600, 790);
  drawGoldenFeed(g, cx, cy - 288, 96);
  const root = scene.add.container(0, 0, [scrim(scene), g]).setDepth(35);
  root.add(fitWidth(label(scene, cx, cy - 190, tr('pass.name'), { size: 44 }), 540));
  root.add(fitWidth(label(scene, cx, cy - 70, tr('pass.desc', { max: PATH_ITEM.dailyRefills }), { size: 28, bold: false }).setLineSpacing(10), 540));
  root.add(label(scene, cx, cy + 36, tr('pass.once'), { size: 22, color: t.css.muted, maxWidth: 540 }));
  const status = label(scene, cx, cy + 90, '', { size: 24 }).setLineSpacing(4);
  root.add(status);

  let busy = false;
  const alive = () => root.active;
  const close = () => {
    if (busy || !alive()) return;
    root.destroy();
    onClose();
  };

  const say = (key: MessageKey) => fitWidth(status.setText(tr(key)), 540);

  const owned = () => {
    buy.setText(tr('pass.owned'));
    buy.setEnabled(false);
    restore.setEnabled(false);
  };

  const run = (job: () => Promise<MessageKey | null>) => {
    if (busy) return;
    busy = true;
    status.setText('');
    [buy, restore, later].forEach((b) => b.setEnabled(false));
    void job().then((message) => {
      busy = false;
      if (!alive()) return;
      [buy, restore, later].forEach((b) => b.setEnabled(true));
      if (message) say(message);
      if (store.adFree) owned();
    });
  };

  const buy = button(scene, {
    x: cx,
    y: cy + 172,
    w: 440,
    h: 92,
    text: tr('pass.buy'),
    textWidth: 400,
    primary: true,
    size: 32,
    onTap: () =>
      run(async () => {
        const res = await buyPass();
        return res === 'purchased' ? 'pass.done' : res === 'pending' ? 'pass.pending' : res === 'failed' ? 'pass.failed' : null;
      }),
  });
  const restore = button(scene, {
    x: cx,
    y: cy + 270,
    w: 440,
    h: 68,
    text: tr('pass.restore'),
    textWidth: 400,
    size: 26,
    onTap: () =>
      run(async () => {
        const res = await restorePass();
        return res === 'restored' ? 'pass.restored' : res === 'none' ? 'pass.none' : 'pass.failed';
      }),
  });
  const later = button(scene, { x: cx, y: cy + 344, w: 240, h: 56, text: tr('pass.close'), size: 24, onTap: close });
  [buy, restore, later].forEach((b) => root.add(b.root));

  if (store.adFree) owned();
  else {
    void passPrice().then((price) => {
      if (price && alive() && !store.adFree) buy.setText(tr('pass.buyPrice', { price }));
    });
  }
  return { close };
};
