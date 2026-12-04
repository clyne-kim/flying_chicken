/**
 * 지표 이벤트 정의 (docs/plans/analytics.md). 참 / 거짓은 1 / 0.
 * Firebase 한도: 이벤트 · 파라미터 이름 40자, 이벤트당 파라미터 25개, 문자열 값 100자.
 */
export type Flag = 0 | 1;
export type AdPlacement = 'feed' | 'path';
export type PassPlacement = 'feed' | 'path' | 'settings';
export type PathSource = 'suggest' | 'button';

export interface AnalyticsEvents {
  stage_start: { stage: number; layout: string; preview: number; cleared_before: Flag };
  stage_end: {
    stage: number;
    layout: string;
    result: 'clear' | 'quit';
    preview: number;
    cleared_before: Flag;
    shots: number;
    fails: number;
    aim_cancels: number;
    seconds: number;
    path_used: Flag;
    path_declined: Flag;
    feed_empty: Flag;
    stars?: number;
    bounces?: number;
    min_bounces?: number;
  };
  stage_background: { stage: number; layout: string; shots: number; fails: number; seconds: number; feed_empty: Flag };
  feed_empty: { stage: number; total_shots: number; minutes_since_first: number; first_time: Flag };
  feed_empty_card: { stage: number; pass_offer: Flag };
  reward_ad_tap: { placement: AdPlacement; stage: number };
  reward_ad_result: { placement: AdPlacement; stage: number; result: 'rewarded' | 'cancelled' | 'failed' };
  path_card: { stage: number; via: PathSource; item_count: number; refills_left: number; pass_offer: Flag };
  path_card_action: { stage: number; via: PathSource; action: 'use' | 'ad' | 'refill' | 'close' | 'pass' };
  path_used: { stage: number; via: PathSource; how: 'owned' | 'ad' | 'pass'; refills_left: number };
  pass_offer: { placement: PassPlacement };
  pass_card: { placement: PassPlacement };
  pass_buy_tap: { placement: PassPlacement };
  pass_buy_result: { placement: PassPlacement; result: 'purchased' | 'cancelled' | 'pending' | 'failed' };
  pass_restore_result: { placement: PassPlacement; result: 'restored' | 'none' | 'failed' };
}

export type EventName = keyof AnalyticsEvents;

export interface UserProperties {
  max_stage: number;
  ad_free: Flag;
}
