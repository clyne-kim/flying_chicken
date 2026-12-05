import type { RawStage } from '../stages/loadStages';
import { checkStage, type CheckResult } from './check';

export interface CheckRequest {
  readonly stages: readonly RawStage[];
  readonly id: number;
  readonly fencePending: readonly number[];
}
export type CheckReply = { readonly ok: true; readonly result: CheckResult } | { readonly ok: false; readonly error: string };

const scope = self as unknown as { onmessage: (e: MessageEvent<CheckRequest>) => void; postMessage(reply: CheckReply): void };

scope.onmessage = ({ data }) => {
  try {
    scope.postMessage({ ok: true, result: checkStage(data.stages, data.id, new Set(data.fencePending)) });
  } catch (e) {
    scope.postMessage({ ok: false, error: (e as Error).message });
  }
};
