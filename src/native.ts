import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { StatusBar } from '@capacitor/status-bar';
import type Phaser from 'phaser';
import { audio } from './audio/audio';

/** 앱의 스플래시 그림 (android/…/LaunchSplashPlugin.java, ios/App/App/AppDelegate.swift) */
const LaunchSplash = registerPlugin<{ hide(): Promise<void> }>('LaunchSplash');

/** 첫 장면이 화면에 그려진 뒤에 스플래시 그림을 걷는다 */
const hideLaunchSplash = (game: Phaser.Game): void => {
  // 'postrender' = Phaser.Core.Events.POST_RENDER. READY는 첫 장면을 그리기 전이다
  // 그린 내용이 화면에 올라가도록 두 프레임을 더 기다린다
  const hide = () => void LaunchSplash.hide().catch(() => undefined);
  game.events.once('postrender', () => requestAnimationFrame(() => requestAnimationFrame(hide)));
};

/**
 * 앱(Capacitor) 전용 설정 (GDD M5). 웹에서는 아무것도 하지 않는다.
 * - 타이틀이 그려지면 스플래시 그림 걷기
 * - 상태바 숨김 (게임 화면 전체 사용, 노치 등은 safe area로 피한다)
 * - 백그라운드로 가면 소리 멈춤
 * - Android 뒤로 가기: 인게임이면 일시정지, 다른 화면이면 이전 화면, 타이틀이면 앱 종료 (팝업이 있으면 팝업 닫기)
 */
export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export const initNative = (game: Phaser.Game): void => {
  if (!isNativeApp()) return;
  hideLaunchSplash(game);
  void StatusBar.hide().catch(() => undefined);

  void App.addListener('appStateChange', ({ isActive }) => audio.setPaused(!isActive));

  void App.addListener('backButton', () => {
    const active = game.scene.getScenes(true)[0];
    if (!active) return;
    const key = active.scene.key;
    // 타이틀은 팝업이 떠 있을 때만 뒤로 가기를 직접 처리한다
    if (key === 'Title' && active.events.listenerCount('back') === 0) {
      void App.exitApp();
      return;
    }
    // 각 장면이 뒤로 가기를 처리한다 (Game: 일시정지 토글, 그 외: 이전 화면)
    active.events.emit('back');
  });
};

/** 장면의 Android 뒤로 가기 처리 등록 (장면이 끝나면 자동으로 해제) */
export const onBack = (scene: Phaser.Scene, fn: () => void): void => {
  scene.events.on('back', fn);
  scene.events.once('shutdown', () => scene.events.off('back', fn));
};
