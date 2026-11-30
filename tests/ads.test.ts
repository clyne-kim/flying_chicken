import { describe, expect, it } from 'vitest';
import { TEST_REWARDED_IDS, rewardedAdId } from '../src/adIds';

describe('rewarded ad ids (GDD 9.4)', () => {
  it('falls back to Google test ad units when no real id is configured', () => {
    expect(rewardedAdId('ios')).toEqual({ adId: TEST_REWARDED_IDS.ios, testing: true });
    expect(rewardedAdId('android')).toEqual({ adId: TEST_REWARDED_IDS.android, testing: true });
  });

  it('uses a real ad unit when one is configured', () => {
    expect(rewardedAdId('ios', { VITE_ADMOB_REWARDED_IOS: 'ca-app-pub-1/2' })).toEqual({ adId: 'ca-app-pub-1/2', testing: false });
  });

  it('uses Google’s published test units', () => {
    expect(TEST_REWARDED_IDS.ios).toBe('ca-app-pub-3940256099942544/1712485313');
    expect(TEST_REWARDED_IDS.android).toBe('ca-app-pub-3940256099942544/5224354917');
  });
});
