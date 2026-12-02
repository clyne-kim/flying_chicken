import { Capacitor } from '@capacitor/core';

/**
 * 웹 / 앱 동작 구분 (GDD M3.5).
 * - web: 황금모이 제한 없음 (소모 · 충전 타이머 · 광고 버튼을 표시하지 않음). GitHub Pages 빌드
 * - app: 황금모이 제한 있음 (Capacitor 빌드, M5)
 * 빌드 시 VITE_PLATFORM=app 으로 앱 모드. 웹에서 확인하려면 ?platform=app
 */
export type Platform = 'web' | 'app';

const fromUrl = new URLSearchParams(window.location.search).get('platform');

/** 네이티브 앱(Capacitor)으로 실행 중이면 항상 앱 모드 */
export const PLATFORM: Platform =
  Capacitor.isNativePlatform() || (fromUrl ?? import.meta.env.VITE_PLATFORM) === 'app' ? 'app' : 'web';

/** 황금모이를 쓰는지 (앱만) */
export const USES_GOLDEN_FEED = PLATFORM === 'app';
