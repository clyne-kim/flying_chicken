import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { GameScene } from './scenes/GameScene';
import { initTheme, palette } from './theme';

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
  scene: [GameScene],
});

// OS 설정(또는 저장된 테마)이 바뀌면 같은 스테이지로 장면을 다시 그린다
// (캔버스 바탕은 장면의 카메라가 palette()로 칠한다)
initTheme(() => {
  game.scene.getScene('Game')?.scene.restart();
});

// 디버깅 · 브라우저 자동화 검증용
declare global {
  interface Window {
    __game?: Phaser.Game;
  }
}
if (import.meta.env.DEV) window.__game = game;
