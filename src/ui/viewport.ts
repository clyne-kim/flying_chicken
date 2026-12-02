import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

/**
 * 화면 비율 대응 (Scale.EXPAND).
 * 720×1560 설계 영역은 항상 다 보이고, 화면이 더 넓거나 길면 남는 쪽으로 캔버스가 늘어난다.
 * 월드 좌표는 설계 좌표 그대로 두고 카메라만 설계 영역 가운데에 맞춘다.
 * 그래서 보이는 영역은 왼쪽 · 위가 음수가 될 수 있다 (예: 넓은 화면이면 left < 0, right > 720).
 */
export interface View {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** 캔버스(게임) 크기에서 보이는 영역을 설계 좌표로 */
export const viewFor = (width: number, height: number): View => {
  const left = -(width - GAME_WIDTH) / 2;
  const top = -(height - GAME_HEIGHT) / 2;
  return { left, top, right: left + width, bottom: top + height, width, height };
};

/** 이 장면에서 지금 보이는 영역 */
export const view = (scene: Phaser.Scene): View => viewFor(scene.scale.width, scene.scale.height);

/**
 * 메인 카메라를 설계 영역 가운데에 맞춘다. create() 맨 앞에서 부른다.
 * 창 크기가 바뀌면(브라우저 창, 분할 화면) 다시 맞추고 onResize를 부른다. 장면이 끝나면 리스너를 뗀다.
 */
export const fitCamera = (scene: Phaser.Scene, onResize?: (v: View) => void, keepScrollY = false): View => {
  const apply = (keepY = false) => {
    const v = view(scene);
    // 세로로 스크롤하는 화면(스테이지 선택)은 창 크기 이벤트가 와도 보던 위치를 지킨다 (크기가 바뀌면 장면을 다시 만든다)
    scene.cameras.main.setScroll(v.left, keepY ? scene.cameras.main.scrollY : v.top);
    return v;
  };
  const handler = () => {
    const v = apply(keepScrollY);
    onResize?.(v);
  };
  scene.scale.on(Phaser.Scale.Events.RESIZE, handler);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off(Phaser.Scale.Events.RESIZE, handler));
  return apply();
};

/** 창 크기가 바뀌면 장면을 같은 데이터로 다시 그린다 (진행 상태가 없는 화면용) */
export const redrawOnResize = (scene: Phaser.Scene): View => {
  let last = `${scene.scale.width}x${scene.scale.height}`;
  return fitCamera(
    scene,
    (v) => {
      const now = `${v.width}x${v.height}`;
      if (now === last) return;
      last = now;
      // 리사이즈 이벤트 도중에 재시작하지 않도록 다음 틱으로 미룬다
      scene.time.delayedCall(0, () => {
        if (scene.scene.isActive()) scene.scene.restart(scene.sys.settings.data);
      });
    },
    true,
  );
};
