import { PLATFORM } from './platform';
import { applyDraft, type Draft } from './stages/draft';
import { STAGES } from './stages/loadStages';

/**
 * 배치 편집기의 "✔ 검증": 배포 웹에서 ?verify=<번호>로 열면 편집기가 저장한 초안에 설계 규칙 검증(rules.ts, CI와 같은 코드)을 돌려 보여준다.
 * 진행도 · 지표에 기록하지 않고 앱에서는 동작하지 않는다.
 */
export const VERIFY_KEY = 'flyingChicken.verify';
/** 검증 결과(스테이지 번호 → {sig, b, passed}). sig는 검증한 초안의 JSON이라, 편집기는 지금 편집본과 같을 때만 이 B를 쓴다 */
export const VERIFIED_KEY = 'flyingChicken.verified';

const stageParam = (): string | null => (PLATFORM === 'web' ? new URLSearchParams(window.location.search).get('verify') : null);

const el = (tag: string, css: string, text = ''): HTMLElement => {
  const e = document.createElement(tag);
  e.style.cssText = css;
  e.textContent = text;
  return e;
};

export const showVerifyPage = async (): Promise<void> => {
  const id = Number(stageParam());
  const box = el('div', 'max-width:520px;margin:0 auto;padding:20px;font:16px/1.6 system-ui;color:#3a2a1e');
  document.body.style.cssText = 'margin:0;background:#fff4e0';
  document.body.replaceChildren(box);
  const back = el('button', 'display:block;margin-top:16px;min-height:44px;padding:0 20px;font:inherit', '편집기로');
  back.onclick = () => (window.location.href = `./editor/#${id}`);
  const line = (css: string, text: string) => box.appendChild(el('p', `margin:6px 0;${css}`, text));
  box.appendChild(el('h1', 'font-size:20px;margin:0 0 8px', `${id}번 규칙 검증`));
  try {
    const raw = window.localStorage.getItem(VERIFY_KEY);
    const draft = JSON.parse(raw ?? 'null') as Draft | null;
    const stage = STAGES.find((s) => s.id === id);
    if (!draft || !stage) throw new Error('편집기에서 저장한 초안이 없습니다');
    const edited = applyDraft(stage, draft);
    line('color:#7a6352;font-size:14px', '분석 중… (판에 따라 몇 초 걸립니다)');
    // 안내 문구가 먼저 그려지게 한 프레임 쉰다
    await new Promise((r) => setTimeout(r, 50));
    const started = performance.now();
    const { verifyStage } = await import('./stages/verify');
    const v = verifyStage(edited);
    box.replaceChildren(box.firstChild!);
    try {
      const all = JSON.parse(window.localStorage.getItem(VERIFIED_KEY) ?? '{}') as Record<string, unknown>;
      // 편집기의 layoutSig와 같은 모양 (튕김 한도 N은 뺀다)
      all[String(id)] = { sig: JSON.stringify({ ...draft, bounce: undefined }), b: v.b, passed: v.passed };
      window.localStorage.setItem(VERIFIED_KEY, JSON.stringify(all));
    } catch {
      // 저장하지 못해도 결과는 보여준다 (편집기에 B가 반영되지 않을 뿐)
    }
    line(`font-weight:700;font-size:18px;color:${v.passed ? '#2e7d32' : '#b3261e'}`, v.passed ? '✔ 모든 규칙 통과' : '✖ 규칙을 어긴 것이 있습니다');
    line('', `최소 튕김 B ${v.b ?? '없음'} (원본 ${stage.designMinBounces}) · 튕김 한도 N ${v.n} (원본 ${stage.bounceLimit})`);
    line('color:#7a6352;font-size:14px', '이 B는 편집기에 반영됩니다. 편집기로 돌아가면 보입니다.');
    line('', `★3 폭 ${v.star3Deg}° · 클리어 폭 ${v.clearDeg}°`);
    for (const c of v.checks) line(`color:${c.ok ? '#2e7d32' : '#b3261e'}`, `${c.ok ? '✔' : '✖'} ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
    line('color:#7a6352;font-size:13px', `고친 판 하나만 검사했습니다 (${((performance.now() - started) / 1000).toFixed(1)}초). 규칙 통과가 재미있다는 뜻은 아니니 ▶ 테스트로 직접 해보세요. 기믹 순서 · 어려운 판 연속 같은 다른 판과 엮인 규칙은 보지 않습니다.`);
  } catch (e) {
    line('color:#b3261e', `검증할 수 없습니다: ${e instanceof Error ? e.message : String(e)}`);
  }
  box.appendChild(back);
};
