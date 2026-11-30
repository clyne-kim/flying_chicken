import { EXTRA_FONT, LOCALES, NATIVE_NAMES, glyphsOf, type Locale } from './index';

/**
 * 웹 글꼴 받기 (GDD 8.7). Phaser 글자는 처음 그릴 때 캔버스에 한 번 새겨지고
 * 글꼴이 나중에 도착해도 다시 그려지지 않으므로, 장면을 만들기 전에 기다린다.
 * Google Fonts는 글자 범위별 조각으로 나뉘어 있어, 실제로 쓰는 글자를 넘겨 그 조각만 받는다.
 */
const MAIN = 'M PLUS Rounded 1c';
const WAIT_MS = 2500;

const addStylesheet = (family: string): Promise<void> => {
  if (typeof document === 'undefined') return Promise.resolve();
  const existing = document.querySelector<HTMLLinkElement>(`link[data-font="${family}"]`);
  if (existing) return Promise.resolve();
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.dataset.font = family;
  link.href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@400;700&display=swap`;
  const done = new Promise<void>((resolve) => {
    link.onload = () => resolve();
    link.onerror = () => resolve();
  });
  document.head.appendChild(link);
  return done;
};

const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const loadFaces = async (families: readonly string[], text: string): Promise<void> => {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all(
    families.flatMap((f) => ['400', '700'].map((w) => document.fonts.load(`${w} 32px "${f}"`, text).catch(() => []))),
  );
};

/** 이 언어를 그리는 데 필요한 글꼴을 받는다. 늦으면 WAIT_MS 뒤에 그냥 진행 (대체 글꼴) */
export const loadFontsFor = async (l: Locale): Promise<void> => {
  const extra = EXTRA_FONT[l];
  const text = `${glyphsOf(l)}0123456789/:+·★`;
  const work = (async () => {
    if (extra) await addStylesheet(extra);
    await loadFaces(extra ? [MAIN, extra] : [MAIN], text);
  })();
  await Promise.race([work, timeout(WAIT_MS)]);
};

let namesReady: Promise<void> | null = null;

/** 언어 선택 목록의 자기 언어 이름들 (한국어 · 简体中文 · 繁體中文 …) 글꼴. 한 번만 받는다 */
export const loadNativeNameFonts = (): Promise<void> => {
  namesReady ??= (async () => {
    const families = Object.values(EXTRA_FONT) as string[];
    await Promise.all(families.map(addStylesheet));
    const text = LOCALES.map((l) => NATIVE_NAMES[l]).join('');
    await Promise.race([loadFaces([MAIN, ...families], text), timeout(WAIT_MS)]);
  })();
  return namesReady;
};
