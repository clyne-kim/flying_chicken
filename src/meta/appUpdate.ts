/**
 * 새 버전 확인 (docs/plans/update-link.md). public/version.json의 판정만 한다. 저장소 · 네트워크는 밖에서 다룬다.
 * 파일 형식: { "ios": { "latest": "1.1", "url": "https://apps.apple.com/…" }, "android": { … } }
 */
export type StorePlatform = 'ios' | 'android';

export interface Update {
  readonly version: string;
  readonly url: string;
}

/** 스토어 주소만 연다. 파일이 잘못되어도 다른 곳으로 보내지 않는다 */
const STORE_PREFIX: Record<StorePlatform, string> = {
  ios: 'https://apps.apple.com/',
  android: 'https://play.google.com/store/',
};

const parts = (v: string): number[] | null => (/^\d+(\.\d+)*$/.test(v) ? v.split('.').map(Number) : null);

/** latest가 current보다 높은지. 1.0과 1.0.0은 같다. 형식이 틀리면 false */
export const isNewer = (latest: string, current: string): boolean => {
  const a = parts(latest);
  const b = parts(current);
  if (!a || !b) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
};

/** 안내할 업데이트. 새 버전이 없거나 파일 · 주소가 맞지 않으면 null */
export const findUpdate = (text: string, platform: StorePlatform, current: string): Update | null => {
  try {
    const entry = (JSON.parse(text) as Partial<Record<StorePlatform, { latest?: unknown; url?: unknown }>> | null)?.[platform];
    const latest = entry?.latest;
    const url = entry?.url;
    if (typeof latest !== 'string' || typeof url !== 'string' || !url.startsWith(STORE_PREFIX[platform])) return null;
    return isNewer(latest, current) ? { version: latest, url } : null;
  } catch {
    return null;
  }
};
