import { PLATFORM } from './platform';
import { applyDraft, type Draft } from './stages/draft';
import { STAGES } from './stages/loadStages';
import type { StageDef } from './core/stage';

/**
 * 배치 편집기의 "테스트": 배포 웹에서 ?playtest=<번호>로 열면 편집기가 저장한 초안을 경로보기 상태로 해본다.
 * 진행도 · 지표에 기록하지 않는다. 앱에서는 동작하지 않는다.
 */
export const PLAYTEST_KEY = 'flyingChicken.playtest';

export type Playtest = { readonly stage: StageDef; readonly error: null } | { readonly stage: null; readonly error: string };

const load = (): Playtest | null => {
  if (PLATFORM !== 'web') return null;
  const id = new URLSearchParams(window.location.search).get('playtest');
  if (id === null) return null;
  try {
    const draft = JSON.parse(window.localStorage.getItem(PLAYTEST_KEY) ?? 'null') as Draft | null;
    const stage = STAGES.find((s) => s.id === Number(id));
    if (!draft || !stage) throw new Error('편집기에서 저장한 초안이 없습니다');
    return { stage: applyDraft(stage, draft), error: null };
  } catch (e) {
    // 원본으로 넘어가면 편집본인 줄 알고 해보게 되므로, 오류를 보여준다
    return { stage: null, error: e instanceof Error ? e.message : String(e) };
  }
};

export const PLAYTEST = load();

/** 편집기의 규칙 검증 페이지(?verify=N, src/verify.ts)로 열렸는지. 가볍게 두려고 검증 코드와 나눴다 */
export const isVerifyPage = (): boolean => PLATFORM === 'web' && new URLSearchParams(window.location.search).get('verify') !== null;

/** 편집기로 돌아간다 (같은 스테이지를 연다) */
export const backToEditor = (): void => {
  const id = new URLSearchParams(window.location.search).get('playtest') ?? '1';
  window.location.href = `./editor/#${id}`;
};
