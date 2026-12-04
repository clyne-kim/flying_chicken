import { Capacitor } from '@capacitor/core';
import { setUserProperty } from './analytics/analytics';
import { store } from './meta/store';
import { USES_GOLDEN_FEED } from './platform';
import { AD_FREE_ENTITLEMENT, purchaseKey } from './purchaseKeys';

/**
 * 광고 프리패스 인앱결제 (GDD 9.7). 구매 SDK(RevenueCat)는 이 파일에서만 쓴다.
 * 앱(Capacitor)에서는 스토어 결제, 웹 ?platform=app 은 화면 확인용 자리표시자.
 * 구매 상태의 기준은 스토어이고, 저장 데이터의 adFree는 오프라인에서 쓰는 캐시다.
 */
type RevenueCat = typeof import('@revenuecat/purchases-capacitor');
type CustomerInfo = import('@revenuecat/purchases-capacitor').CustomerInfo;

const isNative = (): boolean => Capacitor.isNativePlatform();
const nativeKey = (): string | null => purchaseKey(Capacitor.getPlatform() as 'ios' | 'android');

/** 프리패스를 팔 수 있는지. 키가 없는 앱 빌드와 웹 버전은 구매 UI를 숨긴다 */
export const passAvailable = (): boolean => USES_GOLDEN_FEED && (!isNative() || nativeKey() !== null);

const entitled = (info: CustomerInfo): boolean => info.entitlements.active[AD_FREE_ENTITLEMENT] !== undefined;

/** 스토어가 알려 준 상태를 저장. 조회가 실패하면 부르지 않으므로 캐시가 유지된다 */
const apply = (info: CustomerInfo): boolean => {
  const on = entitled(info);
  store.setAdFree(on);
  setUserProperty('ad_free', on ? 1 : 0);
  return on;
};

let sdk: Promise<RevenueCat> | null = null;

const load = (): Promise<RevenueCat> => {
  sdk ??= import('@revenuecat/purchases-capacitor')
    .then(async (m) => {
      await m.Purchases.configure({ apiKey: nativeKey()! });
      // 승인 대기였던 결제 완료, 환불 등 나중에 바뀌는 상태
      await m.Purchases.addCustomerInfoUpdateListener(apply);
      return m;
    })
    .catch((e: unknown) => {
      sdk = null;
      throw e;
    });
  return sdk;
};

/** 앱 시작 때 구매 상태를 확인한다. 실패해도 게임은 계속 */
export const initPurchases = async (): Promise<void> => {
  if (!isNative() || !passAvailable()) return;
  try {
    const { Purchases } = await load();
    apply((await Purchases.getCustomerInfo()).customerInfo);
  } catch {
    // 오프라인 등: 저장해 둔 값을 쓴다
  }
};

/** 평생 이용 상품 (대시보드의 현재 offering에 있는 lifetime 패키지) */
const lifetimePackage = async ({ Purchases }: RevenueCat) => (await Purchases.getOfferings()).current?.lifetime ?? null;

/** 스토어가 주는 현지 통화 가격. 받지 못하면 null */
export const passPrice = async (): Promise<string | null> => {
  if (!isNative() || !passAvailable()) return null;
  try {
    return (await lifetimePackage(await load()))?.product.priceString ?? null;
  } catch {
    return null;
  }
};

export type PurchaseResult = 'purchased' | 'cancelled' | 'pending' | 'failed';

const placeholder = <T>(value: () => T): Promise<T> => new Promise((resolve) => window.setTimeout(() => resolve(value()), 600));

export const buyPass = async (): Promise<PurchaseResult> => {
  if (!passAvailable()) return 'failed';
  if (!isNative()) {
    return placeholder(() => {
      store.setAdFree(true);
      return 'purchased';
    });
  }
  let m: RevenueCat | null = null;
  try {
    m = await load();
    const aPackage = await lifetimePackage(m);
    if (!aPackage) return 'failed';
    const { customerInfo } = await m.Purchases.purchasePackage({ aPackage });
    return apply(customerInfo) ? 'purchased' : 'failed';
  } catch (e) {
    const { code, userCancelled } = (e ?? {}) as { code?: string; userCancelled?: boolean | null };
    if (userCancelled || (m && code === m.PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR)) return 'cancelled';
    if (m && code === m.PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return 'pending';
    return 'failed';
  }
};

export type RestoreResult = 'restored' | 'none' | 'failed';

export const restorePass = async (): Promise<RestoreResult> => {
  if (!passAvailable()) return 'failed';
  if (!isNative()) return placeholder(() => (store.adFree ? 'restored' : 'none'));
  try {
    const { Purchases } = await load();
    return apply((await Purchases.restorePurchases()).customerInfo) ? 'restored' : 'none';
  } catch {
    return 'failed';
  }
};

/** QA: 가짜 결제(웹 ?platform=app)에서만 구매를 되돌릴 수 있다. 앱에서는 스토어가 기준이라 쓰지 않는다 */
export const qaCancelAvailable = (): boolean => passAvailable() && !isNative();

export const qaCancelPass = (): void => {
  if (qaCancelAvailable()) store.setAdFree(false);
};
