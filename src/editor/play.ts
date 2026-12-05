import type { TrialHost } from './trial';

/**
 * 시험 플레이: 게임의 GameScene을 그대로 쓰되, 저장은 이 창의 메모리에만 한다 (docs/plans/stage-editor.md).
 * 게임 모듈은 불러올 때 localStorage를 읽으므로, 바꿔 끼운 뒤에 불러온다 (이 파일은 정적 import를 두지 않는다).
 * 웹 모드라 황금모이 · 광고 · 지표는 동작하지 않는다.
 */
const memory = (): Storage => {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
  };
};

const start = async (): Promise<void> => {
  const stage = window.parent !== window ? (window.parent as Window & TrialHost).editorTrial : undefined;
  if (!stage) throw new Error('에디터의 [▶ 시험]으로 열어 주세요');
  const fake = memory();
  Object.defineProperty(window, 'localStorage', { configurable: true, get: () => fake });
  // 바꿔 끼우지 못하면 실제 게임 저장을 건드리게 되므로 시작하지 않는다
  if (window.localStorage !== fake) throw new Error('이 브라우저에서는 시험 플레이를 할 수 없습니다');
  const { runTrial } = await import('./playGame');
  await runTrial(stage);
};

start().catch((e: unknown) => {
  document.getElementById('error')!.textContent = (e as Error).message;
});

export {};
