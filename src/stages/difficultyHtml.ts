import { CRITERIA, HARD_RULE, remainingTasks, type DifficultyReport, type StageRow } from './difficulty';
import type { StageNotes } from './stageNotes';

/**
 * 휴대폰에서 보는 난도 보고서 (배포 웹의 /difficulty/). 표 대신 스테이지마다 카드 하나.
 * 외부 파일 없이 한 장으로 만들며, 스크립트가 없어도 모든 내용이 보인다 (스크립트는 걸러 보기만).
 */
const FARM1_LAST = 30;
const FARM2_LAST = 60;
/** 폭 막대가 가득 차는 각도. 이보다 넓으면 가득 */
const BAR_FULL_DEG = 20;

const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** 문구에 쓰는 표시는 **굵게**와 `코드`뿐 */
const inline = (text: string): string =>
  escape(text)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
const list = (items: readonly string[]): string => `<ul>${items.map((t) => `<li>${inline(t)}</li>`).join('')}</ul>`;

const LEVEL = { ok: ['✔', '목표 충족'], target: ['△', '목표 미달'], floor: ['✖', '하한 미달'] } as const;

const bar = (name: string, value: number, kind: string): string =>
  `<div class="bar"><span>${name}</span><i><em class="${kind}" style="width:${Math.min(100, (value / BAR_FULL_DEG) * 100).toFixed(1)}%"></em></i><strong>${value.toFixed(1)}°</strong></div>`;

const card = (r: StageRow, fencePending: ReadonlySet<number>): string => {
  const [mark, name] = LEVEL[r.level];
  const flags = [r.level, r.id <= FARM1_LAST ? 'farm1' : r.id <= FARM2_LAST ? 'farm2' : 'farm3', r.reasons.length ? 'check' : '', fencePending.has(r.id) ? 'fence' : ''];
  return `<article id="s${r.id}" data-flags="${flags.filter(Boolean).join(' ')}">
<header><h3>${r.id}번</h3><span class="badge ${r.level}">${mark} ${name}</span></header>
<p class="meta">N ${r.bounceLimit} · B ${r.minBounces} · 여유 ${r.bounceLimit - r.minBounces} · ${escape(r.gimmicks)}</p>
${bar('★3', r.star3Deg, 'star')}${bar('클리어', r.clearDeg, 'clear')}
<p class="meta">★3/클리어 ${r.clearDeg > 0 ? `${Math.round((r.star3Deg / r.clearDeg) * 100)}%` : '-'}</p>
${r.reasons.length ? `<details><summary>확인할 것 ${r.reasons.length}개</summary>${list(r.reasons)}</details>` : ''}
</article>`;
};

const STYLE = `
:root{--bg:#fff4e0;--card:#fff;--ink:#3a2a1e;--sub:#7a6352;--line:#e6d5b8;--track:#f1e6d0;--ok:#2e7d32;--target:#a15c00;--floor:#b3261e;--accent:#e8762b}
@media (prefers-color-scheme:dark){:root{--bg:#1f1915;--card:#2b231d;--ink:#f7ebd8;--sub:#c9b49b;--line:#4a3d32;--track:#3a2f27;--ok:#8bd38f;--target:#ffc46b;--floor:#ff8a7a;--accent:#ff9a3c}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:720px;margin:0 auto;padding:12px max(12px,env(safe-area-inset-right)) calc(32px + env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
h1{font-size:22px;margin:8px 0}h2{font-size:18px;margin:24px 0 8px}h3{font-size:18px;margin:0}
.sub,.meta{color:var(--sub);font-size:14px;margin:2px 0}
.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
.summary div{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px;text-align:center;font-size:12px;color:var(--sub)}
.summary b{display:block;font-size:22px;color:var(--ink)}
nav{position:sticky;top:0;z-index:1;background:var(--bg);padding:8px 0;display:flex;gap:6px;overflow-x:auto}
nav button{flex:none;min-height:44px;padding:0 14px;border-radius:22px;border:1px solid var(--line);background:var(--card);color:var(--ink);font:inherit;font-size:14px}
nav button[aria-pressed=true]{background:var(--accent);border-color:var(--accent);color:#2a1a0e;font-weight:700}
.cards{display:grid;gap:10px}@media (min-width:560px){.cards{grid-template-columns:1fr 1fr;align-items:start}}
article,section.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px}
article[hidden]{display:none}
article header{display:flex;justify-content:space-between;align-items:center}
.badge{font-size:13px;font-weight:700;border:1.5px solid currentColor;border-radius:12px;padding:1px 10px}
.ok{color:var(--ok)}.target{color:var(--target)}.floor{color:var(--floor)}
.bar{display:grid;grid-template-columns:52px 1fr 52px;gap:8px;align-items:center;font-size:14px;margin-top:6px}
.bar i{height:10px;border-radius:5px;background:var(--track);overflow:hidden}.bar em{display:block;height:100%}
.bar em.star{background:var(--accent)}.bar em.clear{background:var(--sub)}.bar strong{text-align:right;font-variant-numeric:tabular-nums}
details{margin-top:6px}section.box{padding-block:4px}section.box details{margin:0}summary{min-height:44px;display:flex;align-items:center;gap:6px;cursor:pointer;font-size:14px;font-weight:700}
summary::before{content:'▸'}details[open]>summary::before{content:'▾'}
ul{margin:0;padding-left:18px;font-size:14px}li{margin:4px 0}
code{font-size:13px;background:var(--track);border-radius:4px;padding:0 4px}
a{color:inherit}
`;

const SCRIPT = `
const buttons=[...document.querySelectorAll('nav button')];
const cards=[...document.querySelectorAll('article')];
const show=(f)=>{let n=0;for(const c of cards){c.hidden=f!=='all'&&!c.dataset.flags.split(' ').includes(f);if(!c.hidden)n++}
for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.filter===f));
document.getElementById('count').textContent=n+'개 스테이지'};
for(const b of buttons)b.onclick=()=>show(b.dataset.filter);
show('all');
`;

export const renderHtml = (report: DifficultyReport, notes: StageNotes, fencePending: ReadonlySet<number>, builtAt: string): string => {
  const { rows } = report;
  const count = (test: (r: StageRow) => boolean): number => rows.filter(test).length;
  const filters = [
    ['all', '전체'],
    ['farm1', '1농장'],
    ['farm2', '2농장'],
    ['farm3', '3농장'],
    ['check', '확인 필요'],
    ['floor', '✖ 하한 미달'],
    ['target', '△ 목표 미달'],
    ['fence', '울타리 대기'],
  ];
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>스테이지 난도 보고서</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<h1>스테이지 난도 보고서</h1>
<p class="sub">배포할 때 자동 생성 · ${escape(builtAt)}</p>
<div class="summary">
<div><b class="ok">${count((r) => r.level === 'ok')}</b>✔ 충족</div>
<div><b class="target">${count((r) => r.level === 'target')}</b>△ 목표 미달</div>
<div><b class="floor">${count((r) => r.level === 'floor')}</b>✖ 하한 미달</div>
<div><b>${count((r) => r.reasons.length > 0)}</b>확인 필요</div>
</div>
<section class="box">
<details><summary>남은 작업</summary>${list(remainingTasks(report, notes, fencePending))}</details>
<details><summary>어려운 판 간격 점검</summary><p class="meta">${escape(HARD_RULE)}</p>${list(report.streaks.length ? report.streaks : ['위반 없음'])}</details>
<details><summary>보는 법</summary>${list([...CRITERIA, 'N: 튕김 한도, B: ★3 튕김 수, 여유: N − B', `막대는 ${BAR_FULL_DEG}°에서 가득 찬다`])}</details>
</section>
<nav aria-label="걸러 보기">${filters.map(([key, name]) => `<button type="button" data-filter="${key}" aria-pressed="${key === 'all'}">${name}</button>`).join('')}</nav>
<p class="sub" id="count">${rows.length}개 스테이지</p>
<div class="cards">
${rows.map((r) => card(r, fencePending)).join('\n')}
</div>
</main>
<script>${SCRIPT}</script>
</body>
</html>
`;
};
