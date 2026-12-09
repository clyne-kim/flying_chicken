import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { AllClearScene } from './scenes/AllClearScene';
import { GameScene } from './scenes/GameScene';
import { ResultScene } from './scenes/ResultScene';
import { SettingsScene } from './scenes/SettingsScene';
import { StageSelectScene } from './scenes/StageSelectScene';
import { TitleScene } from './scenes/TitleScene';
import { restartActiveScenes } from './scenes/restart';
import { initAnalytics } from './analytics/analytics';
import { flag } from './analytics/stageRun';
import { maxCleared } from './meta/progress';
import { store } from './meta/store';
import { USES_GOLDEN_FEED } from './platform';
import { audio } from './audio/audio';
import { initNative } from './native';
import { initPurchases } from './purchases';
import { locale, readLangPref, resolveLocale } from './i18n';
import { loadFontsFor } from './i18n/fonts';
import { initTheme, palette } from './theme';
import { refreshStages } from './stages/catalog';
import { checkForUpdate } from './update';
import { PLAYTEST, backToEditor, isVerifyPage } from './playtest';

// 언어를 정하고 (GDD 9.3) 그 언어의 글꼴을 기다린 뒤 시작한다. 늦으면 대체 글꼴로 바로 시작
resolveLocale();
document.documentElement.lang = locale();
audio.installUnlock();
initAnalytics(() => USES_GOLDEN_FEED && !store.canLaunch(), { max_stage: maxCleared(store.progress), ad_free: flag(store.adFree) });
// 원격 스테이지 받기 (docs/plans/stage-loader.md). 기다리지 않는다: 받은 것은 다음 실행부터 쓴다
void refreshStages();
// 새 버전 확인 (docs/plans/update-link.md). 기다리지 않는다
void checkForUpdate();
// 구매 상태 확인 (GDD 9.7). 기다리지 않는다: 확인 전에는 저장해 둔 값을 쓴다
void initPurchases();

void loadFontsFor(locale()).then(() => {
  // 편집기의 규칙 검증 페이지 (?verify=N): 게임을 시작하지 않는다
  if (isVerifyPage()) {
    void import('./verify').then((m) => m.showVerifyPage());
    return;
  }
  // 편집기 테스트의 초안을 열 수 없으면 게임을 시작하지 않는다
  if (PLAYTEST?.error) {
    const box = document.createElement('div');
    box.style.cssText = 'padding:24px;font:16px/1.6 system-ui;color:#3a2a1e';
    box.textContent = `테스트를 시작할 수 없습니다: ${PLAYTEST.error}`;
    const back = document.createElement('button');
    back.textContent = '편집기로';
    back.style.cssText = 'display:block;margin-top:16px;min-height:44px;padding:0 20px;font:inherit';
    back.onclick = backToEditor;
    box.appendChild(back);
    document.body.replaceChildren(box);
    return;
  }

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    backgroundColor: palette().background,
    // 720×1560은 늘 다 보이는 설계 영역. 화면이 더 넓거나 길면 남는 쪽으로 늘린다 (ui/viewport.ts)
    scale: {
      mode: Phaser.Scale.EXPAND,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: {
      activePointers: 1,
    },
    scene: [TitleScene, StageSelectScene, GameScene, ResultScene, AllClearScene, SettingsScene],
  });

  // ?playtest=N: 편집기 초안을 바로 (배포 웹 전용, src/playtest.ts)
  if (PLAYTEST?.stage) {
    const id = PLAYTEST.stage.id;
    game.events.once(Phaser.Core.Events.READY, () => {
      game.scene.stop('Title');
      game.scene.start('Game', { stageId: id });
    });
  }

  // ?stage=N: 타이틀을 건너뛰고 그 스테이지로 바로 (개발 · 레벨 확인용, 잠금 무시)
  const stage = Number(new URLSearchParams(window.location.search).get('stage'));
  if (Number.isInteger(stage) && stage >= 1) {
    game.events.once(Phaser.Core.Events.READY, () => {
      game.scene.stop('Title');
      game.scene.start('Game', { stageId: stage });
    });
  }

  // ?select=N: 타이틀을 건너뛰고 스테이지 선택 화면을 N번 스테이지 위치로 (개발 · 화면 확인용)
  const select = Number(new URLSearchParams(window.location.search).get('select'));
  if (Number.isInteger(select) && select >= 1) {
    game.events.once(Phaser.Core.Events.READY, () => {
      game.scene.stop('Title');
      game.scene.start('StageSelect', { focusId: select });
    });
  }

  // ?allclear: 타이틀을 건너뛰고 전부 클리어 화면 (개발 · 화면 확인용)
  if (new URLSearchParams(window.location.search).has('allclear')) {
    game.events.once(Phaser.Core.Events.READY, () => {
      game.scene.stop('Title');
      game.scene.start('AllClear', {});
    });
  }

  // OS 설정(또는 저장된 테마)이 바뀌면 실행 중인 장면을 다시 그린다
  initTheme(restartActiveScenes(game));
  initNative(game);

  // 언어가 "자동"일 때 기기 언어가 바뀌면 다시 그린다
  window.addEventListener('languagechange', () => {
    if (readLangPref() !== 'auto') return;
    const before = locale();
    if (resolveLocale() === before) return;
    document.documentElement.lang = locale();
    void loadFontsFor(locale()).then(restartActiveScenes(game));
  });

  // 디버깅 · 브라우저 자동화 검증용
  if (import.meta.env.DEV) {
    window.__game = game;
    window.__audio = audio;
  }
});

declare global {
  interface Window {
    __game?: Phaser.Game;
    __audio?: typeof audio;
  }
}
