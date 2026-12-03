/**
 * RevenueCat 공개 SDK 키 (GDD 9.7). 빌드 환경변수로 넣고, 없으면 구매 UI를 숨긴다.
 *   VITE_REVENUECAT_IOS, VITE_REVENUECAT_ANDROID
 */
const env = import.meta.env as Record<string, string | undefined>;

export const purchaseKey = (platform: 'ios' | 'android', vars: Record<string, string | undefined> = env): string | null =>
  (platform === 'ios' ? vars.VITE_REVENUECAT_IOS : vars.VITE_REVENUECAT_ANDROID) || null;

/**
 * 혜택(entitlement) ID. 상품이 아니라 혜택 기준이라, 나중에 구독 상품이 생겨도
 * RevenueCat 대시보드에서 같은 혜택에 연결하면 게임 코드는 그대로다
 */
export const AD_FREE_ENTITLEMENT = 'ad_free';
