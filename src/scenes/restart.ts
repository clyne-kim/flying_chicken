import type Phaser from 'phaser';

/** 테마가 바뀌었을 때: 실행 중인 장면을 같은 데이터로 다시 만든다 (색을 다시 칠하기 위함) */
export const restartActiveScenes =
  (game: Phaser.Game) =>
  (): void => {
    for (const s of game.scene.getScenes(true)) s.scene.restart(s.sys.settings.data);
  };
