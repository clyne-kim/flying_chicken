import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { findUpdate, type StorePlatform, type Update } from './meta/appUpdate';
import { PLATFORM } from './platform';

/**
 * 새 버전 안내 (docs/plans/update-link.md). 앱을 시작할 때 한 번 확인한다. 어떤 실패도 아무것도 바꾸지 않는다.
 * 배포 웹에서 확인: ?platform=app&appversion=0.9 (&os=ios)
 */
const VERSION_URL = 'https://clyne-kim.github.io/flying_chicken/version.json';
const DISMISSED_KEY = 'flyingChicken.updateDismissed';
const TIMEOUT_MS = 8000;

let available: Update | null = null;
const listeners = new Set<() => void>();

const installed = async (): Promise<{ platform: StorePlatform; version: string } | null> => {
  if (Capacitor.isNativePlatform()) {
    return { platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android', version: (await App.getInfo()).version };
  }
  const q = new URLSearchParams(window.location.search);
  const version = q.get('appversion');
  return version === null ? null : { platform: q.get('os') === 'ios' ? 'ios' : 'android', version };
};

export const checkForUpdate = async (): Promise<void> => {
  if (PLATFORM !== 'app') return;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const app = await installed();
    if (!app) return;
    const res = await fetch(VERSION_URL, { cache: 'no-cache', signal: abort.signal });
    if (!res.ok) return;
    available = findUpdate(await res.text(), app.platform, app.version);
    if (available) listeners.forEach((fn) => fn());
  } catch {
    // 오프라인 등: 안내하지 않는다
  } finally {
    clearTimeout(timer);
  }
};

export const availableUpdate = (): Update | null => available;

/** 확인이 늦게 끝났을 때 알림. 돌려주는 함수로 해제한다 */
export const onUpdateFound = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** 타이틀 안내를 띄울 업데이트: 그 버전을 [나중에]로 닫았으면 다시 띄우지 않는다 */
export const updateToPrompt = (): Update | null => {
  try {
    return available && window.localStorage.getItem(DISMISSED_KEY) === available.version ? null : available;
  } catch {
    return available;
  }
};

export const dismissUpdate = (): void => {
  try {
    if (available) window.localStorage.setItem(DISMISSED_KEY, available.version);
  } catch {
    // 저장하지 못하면 다음에 다시 안내한다
  }
};

/** 스토어 열기. 앱의 웹뷰는 바깥 주소를 시스템에 넘긴다 */
export const openStore = (): void => {
  if (available) window.open(available.url, '_blank');
};
