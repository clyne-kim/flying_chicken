import type { StageDef } from '../core/stage';
import { verifyStage, type VerifyResult } from './verify';

/**
 * 편집기 검증을 별도 스레드에서 돌린다 (src/verify.ts). 분석이 몇 초~수십 초 걸려도 화면이 멈추지 않고 진행 막대가 움직이게 하려는 것이다.
 */
export type VerifyMessage = { readonly type: 'progress'; readonly fraction: number } | { readonly type: 'done'; readonly result: VerifyResult } | { readonly type: 'error'; readonly message: string };

const post = (m: VerifyMessage): void => self.postMessage(m);

self.onmessage = (e: MessageEvent<StageDef>) => {
  try {
    let last = -1;
    const result = verifyStage(e.data, (fraction) => {
      // 1%보다 잘게는 알리지 않는다
      if (fraction - last >= 0.01) {
        last = fraction;
        post({ type: 'progress', fraction });
      }
    });
    post({ type: 'done', result });
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
