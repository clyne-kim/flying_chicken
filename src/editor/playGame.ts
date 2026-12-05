import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import type { StageDef } from '../core/stage';
import { locale, resolveLocale } from '../i18n';
import { loadFontsFor } from '../i18n/fonts';
import { store } from '../meta/store';
import { GameScene } from '../scenes/GameScene';
import type { ResultData } from '../scenes/ResultScene';
import { SettingsScene } from '../scenes/SettingsScene';
import { STAGES } from '../stages/catalog';
import { parseStage, type RawStage } from '../stages/loadStages';
import { initTheme, palette } from '../theme';
import { redrawOnResize } from '../ui/viewport';
import { button, label } from '../ui/widgets';
import { TRIAL_CLOSE } from './trial';

const close = (): void => window.parent.postMessage(TRIAL_CLOSE, window.location.origin);

/** 결과 화면 자리: 이번 발사의 기록만 보여주고 다시 하거나 편집으로 돌아간다 */
class TrialResult extends Phaser.Scene {
  private result!: ResultData;

  constructor() {
    super('Result');
  }

  init(data: ResultData): void {
    this.result = data;
  }

  create(): void {
    redrawOnResize(this);
    this.cameras.main.setBackgroundColor(palette().background);
    const r = this.result;
    const cx = GAME_WIDTH / 2;
    label(this, cx, 520, `클리어 ★${r.stars}`, { size: 80 });
    label(this, cx, 650, `튕김 ${r.bounces}번 (★3은 ${r.minBounces}번 이하)`, { size: 34 });
    button(this, { x: cx, y: 900, w: 440, h: 96, text: '다시 하기', primary: true, onTap: () => this.scene.start('Game', { stageId: r.stageId }) });
    button(this, { x: cx, y: 1030, w: 440, h: 96, text: '편집으로', onTap: close });
  }
}

/** 게임의 다른 화면(타이틀 · 스테이지 선택)으로 나가려 하면 편집으로 */
const exit = (key: string): Phaser.Types.Scenes.CreateSceneFromObjectConfig & { key: string } => ({ key, create: close });

export const runTrial = async (raw: RawStage): Promise<void> => {
  const stage = parseStage(raw);
  // 웹 모드의 목록은 내장본 배열 그대로라, 이 창에서만 초안으로 바꿔 끼운다
  (STAGES as StageDef[])[stage.id - 1] = stage;
  // 처음 한 번 나오는 소개 연출 없이 바로 친다
  if (stage.newGimmick) store.markIntroSeen(stage.newGimmick);
  store.markFarmSeen(2);
  resolveLocale();
  audio.installUnlock();
  await loadFontsFor(locale());
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: palette().background,
    scale: { mode: Phaser.Scale.EXPAND, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 1 },
    scene: [],
  });
  game.events.once(Phaser.Core.Events.READY, () => {
    game.scene.add('Result', TrialResult);
    game.scene.add('Settings', SettingsScene);
    for (const key of ['Title', 'StageSelect']) game.scene.add(key, exit(key));
    game.scene.add('Game', GameScene, true, { stageId: stage.id });
  });
  initTheme(() => undefined);
};
