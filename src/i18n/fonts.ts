import { EXTRA_FONT, FONT_STACKS, LOCALES, LOGO_WORDS, NATIVE_NAMES, glyphsOf, type Locale } from './index';

/**
 * 웹 글꼴 받기 (GDD 8.7). Phaser 글자는 처음 그릴 때 캔버스에 한 번 새겨지고
 * 글꼴이 나중에 도착해도 다시 그려지지 않으므로, 장면을 만들기 전에 기다린다.
 * Google Fonts는 글자 범위별 조각으로 나뉘어 있어, 실제로 쓰는 글자를 넘겨 그 조각만 받는다.
 */
const MAIN = 'M PLUS Rounded 1c';
const WAIT_MS = 2500;
/** 설정에서 언어를 직접 고를 때는 로딩 표시를 보여 주며 더 기다린다 */
export const CHOICE_WAIT_MS = 8000;
/** Phaser가 글자 높이를 잴 때 쓰는 문자열 (TextStyle.testString). 이 라틴 조각이 없으면 줄 위치가 흔들린다 */
export const METRICS_SAMPLE = '|MÉqgy';

/** 붙였거나 붙이는 중인 스타일시트. 받는 중에 다시 부르면 같은 것을 기다린다 */
const sheets = new Map<string, Promise<void>>();

const addStylesheet = (family: string): Promise<void> => {
  if (typeof document === 'undefined') return Promise.resolve();
  const existing = sheets.get(family);
  if (existing) return existing;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@400;700&display=swap`;
  const done = new Promise<void>((resolve) => {
    link.onload = () => resolve();
    link.onerror = () => {
      // 실패한 것은 지워서 다음에 다시 받게 한다
      link.remove();
      sheets.delete(family);
      resolve();
    };
  });
  sheets.set(family, done);
  document.head.appendChild(link);
  return done;
};

const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const loadFace = async (family: string, text: string, weights: readonly string[] = ['400', '700']): Promise<void> => {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(weights.map((w) => document.fonts.load(`${w} 32px "${family}"`, text).catch(() => [])));
};

/**
 * 이 언어를 그릴 때 글꼴별로 받아야 하는 글자.
 * 글꼴 순서에 M PLUS가 없는 언어(중국어)는 M PLUS로 로고만 그리므로 로고 글자만 받는다.
 */
export const fontTextFor = (l: Locale): { main: string; extra: string } => {
  const text = `${glyphsOf(l)}0123456789/:+·★`;
  return { main: FONT_STACKS[l].includes(MAIN) ? text : LOGO_WORDS.join(''), extra: text };
};

/** 이 언어를 그리는 데 필요한 글꼴을 받는다. 늦으면 waitMs 뒤에 그냥 진행 (대체 글꼴) */
export const loadFontsFor = async (l: Locale, waitMs = WAIT_MS): Promise<void> => {
  const extra = EXTRA_FONT[l];
  const text = fontTextFor(l);
  const work = (async () => {
    if (extra) await addStylesheet(extra);
    await Promise.all([loadFace(MAIN, text.main), extra ? loadFace(extra, text.extra) : null]);
  })();
  await Promise.race([work, timeout(waitMs)]);
};

/**
 * 설정의 언어 이름을 그리려고 글꼴별로 받아야 하는 글자. 각 이름은 그 언어의 글꼴 순서에 있는 글꼴에만 넘긴다.
 * "자동 · 기기 언어"는 지금 언어의 글꼴로 그리므로 기기 언어 이름은 지금 언어의 글꼴에도 넘긴다.
 */
export const nativeNameTextFor = (current: Locale, device: Locale): Map<string, string> => {
  const texts = new Map<string, string>();
  const add = (font: Locale, name: string) => {
    const extra = EXTRA_FONT[font];
    for (const family of [FONT_STACKS[font].includes(MAIN) ? MAIN : null, extra]) {
      if (family) texts.set(family, (texts.get(family) ?? '') + name);
    }
  };
  for (const l of LOCALES) add(l, NATIVE_NAMES[l]);
  add(current, NATIVE_NAMES[device]);
  for (const family of Object.values(EXTRA_FONT)) texts.set(family, texts.get(family) + METRICS_SAMPLE);
  return texts;
};

const namesLoads = new Map<string, Promise<void>>();

/** 설정의 언어 이름 글꼴. 이름은 버튼의 굵은 글씨로만 그린다. 지금 · 기기 언어가 같으면 한 번만 받는다 */
export const loadNativeNameFonts = (current: Locale, device: Locale): Promise<void> => {
  const key = `${current}|${device}`;
  let load = namesLoads.get(key);
  if (!load) {
    const work = Promise.all(
      [...nativeNameTextFor(current, device)].map(async ([family, text]) => {
        if (family !== MAIN) await addStylesheet(family);
        await loadFace(family, text, ['700']);
      }),
    );
    load = Promise.race([work, timeout(WAIT_MS)]).then(() => undefined);
    namesLoads.set(key, load);
  }
  return load;
};
