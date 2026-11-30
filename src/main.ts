import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { GameScene } from './scenes/GameScene';
import { ResultScene } from './scenes/ResultScene';
import { SettingsScene } from './scenes/SettingsScene';
import { StageSelectScene } from './scenes/StageSelectScene';
import { TitleScene } from './scenes/TitleScene';
import { restartActiveScenes } from './scenes/restart';
import { initTheme, palette } from './theme';

/** 글꼴(M PLUS Rounded 1c)을 기다린 뒤 시작한다. 늦으면 대체 글꼴로 바로 시작 */
const fontsReady = (): Promise<unknown> =>
  Promise.race([
    document.fonts?.load('700 32px "M PLUS Rounded 1c"') ?? Promise.resolve(),
    new Promise((r) => setTimeout(r, 1500)),
  ]).catch(() => undefined);

void fontsReady().then(() => {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: palette().background,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      activePointers: 1,
    },
    scene: [TitleScene, StageSelectScene, GameScene, ResultScene, SettingsScene],
  });

  // ?stage=N: 타이틀을 건너뛰고 그 스테이지로 바로 (개발 · 레벨 확인용, 잠금 무시)
  const stage = Number(new URLSearchParams(window.location.search).get('stage'));
  if (Number.isInteger(stage) && stage >= 1) {
    game.events.once(Phaser.Core.Events.READY, () => {
      game.scene.stop('Title');
      game.scene.start('Game', { stageId: stage });
    });
  }

  // OS 설정(또는 저장된 테마)이 바뀌면 실행 중인 장면을 다시 그린다
  initTheme(restartActiveScenes(game));

  // 디버깅 · 브라우저 자동화 검증용
  if (import.meta.env.DEV) window.__game = game;
});

declare global {
  interface Window {
    __game?: Phaser.Game;
  }
}
