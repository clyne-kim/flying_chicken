import { en, type MessageKey, type Messages } from './locales/en';
import { es } from './locales/es';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { ptBR } from './locales/pt-BR';
import { zhHans } from './locales/zh-Hans';
import { zhHant } from './locales/zh-Hant';

/**
 * 다국어 (GDD 9.3). 기본 · 대체 언어는 영어.
 * 언어 결정 순서: URL ?lang= → 저장된 설정(localStorage) → 기기 언어(navigator.languages) → en
 * 개발용 ?lang=pseudo: 모든 문자열을 길게 늘이고 악센트를 붙여 하드코딩 · 넘침을 찾는다.
 */
export const LOCALES = ['en', 'ko', 'ja', 'zh-Hans', 'zh-Hant', 'es', 'pt-BR'] as const;
export type Locale = (typeof LOCALES)[number];
export type LangPref = 'auto' | Locale;
export type { MessageKey };

export const MESSAGES: Record<Locale, Messages> = {
  en,
  ko,
  ja,
  'zh-Hans': zhHans,
  'zh-Hant': zhHant,
  es,
  'pt-BR': ptBR,
};

/** 언어 선택 목록에 쓰는 자기 언어 이름 */
export const NATIVE_NAMES: Record<Locale, string> = {
  en: 'English',
  ko: '한국어',
  ja: '日本語',
  'zh-Hans': '简体中文',
  'zh-Hant': '繁體中文',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
};

export const LANG_KEY = 'flyingChicken.lang';

/** BCP 47 언어 태그 하나를 지원 언어로. 지원하지 않으면 null */
export const matchLocale = (tag: string): Locale | null => {
  const lower = tag.toLowerCase().replace(/_/g, '-');
  const [lang, ...rest] = lower.split('-');
  switch (lang) {
    case 'en':
      return 'en';
    case 'ko':
      return 'ko';
    case 'ja':
      return 'ja';
    case 'es':
      return 'es';
    case 'pt':
      return 'pt-BR';
    case 'zh': {
      // 번체: zh-Hant*, 대만 · 홍콩 · 마카오. 그 밖의 zh는 간체
      if (rest.includes('hant') || rest.some((r) => r === 'tw' || r === 'hk' || r === 'mo')) return 'zh-Hant';
      return 'zh-Hans';
    }
    default:
      return null;
  }
};

/** 기기 언어 목록에서 처음으로 지원하는 언어. 없으면 en */
export const detectLocale = (languages: readonly string[]): Locale => {
  for (const l of languages) {
    const m = matchLocale(l);
    if (m) return m;
  }
  return 'en';
};

const isLocale = (v: unknown): v is Locale => typeof v === 'string' && (LOCALES as readonly string[]).includes(v);

const storage = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

export const readLangPref = (): LangPref => {
  const v = storage()?.getItem(LANG_KEY);
  return isLocale(v) ? v : 'auto';
};

const deviceLanguages = (): readonly string[] =>
  typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];

const urlLang = (): string | null => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('lang'));

let pseudo = false;
let current: Locale = 'en';

/** 설정과 기기 언어로 현재 언어를 정한다 (시작할 때, 언어를 바꿀 때) */
export const resolveLocale = (): Locale => {
  const fromUrl = urlLang();
  pseudo = import.meta.env.DEV && fromUrl === 'pseudo';
  if (fromUrl && !pseudo) {
    const m = matchLocale(fromUrl);
    if (m) return (current = m);
  }
  const pref = readLangPref();
  current = pref === 'auto' ? detectLocale(deviceLanguages()) : pref;
  return current;
};

export const locale = (): Locale => current;

/** 테스트용: 현재 언어를 바로 지정 */
export const setLocaleForTest = (l: Locale): void => {
  current = l;
  pseudo = false;
};

export const saveLangPref = (pref: LangPref): void => {
  const s = storage();
  if (!s) return;
  if (pref === 'auto') s.removeItem(LANG_KEY);
  else s.setItem(LANG_KEY, pref);
};

const ACCENTS: Record<string, string> = { a: 'á', e: 'é', i: 'í', o: 'ö', u: 'ü', A: 'Å', E: 'É', O: 'Ö', c: 'ç', n: 'ñ' };
const pseudoize = (s: string): string => {
  const body = s.replace(/\{\w+\}|./g, (m) => (m.length > 1 ? m : (ACCENTS[m] ?? m)));
  const pad = '~'.repeat(Math.ceil(s.replace(/\n/g, '').length * 0.4));
  return `[${body}${pad}]`;
};

const fill = (s: string, params?: Record<string, string | number>): string =>
  params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s;

/** 문자열 가져오기. {이름} 자리에 params 값을 넣는다 */
export const t = (key: MessageKey, params?: Record<string, string | number>): string => {
  const raw = MESSAGES[current][key] ?? en[key];
  return fill(pseudo ? pseudoize(raw) : raw, params);
};

type PluralBase = MessageKey extends infer K ? (K extends `${infer B}.other` ? B : never) : never;

/** 복수형 문자열: key.one / key.other 중 언어 규칙에 맞는 것 ({count} 자리에 n) */
export const tn = (key: PluralBase, n: number, params?: Record<string, string | number>): string => {
  const cat = new Intl.PluralRules(current).select(n);
  const k = `${key}.${cat}` as MessageKey;
  const chosen = k in en ? k : (`${key}.other` as MessageKey);
  return t(chosen, { count: n, ...params });
};

// ---------------------------------------------------------------- 글꼴 (GDD 8.7)

/** 타이틀 로고. 모든 언어에서 영어 그대로, LATIN_FONT로 그린다 */
export const LOGO_WORDS = ['Flying', 'Chicken'] as const;

/** 로고 · 숫자처럼 언어와 상관없는 라틴 글자용 */
export const LATIN_FONT = '"M PLUS Rounded 1c", system-ui, -apple-system, "Segoe UI", sans-serif';

/**
 * 언어별 글꼴. 한자는 지역마다 모양이 달라(간체 · 번체 · 일본식) 언어마다 맞는 글꼴을 앞에 둔다.
 * - ja / 라틴 언어: M PLUS Rounded 1c (가나 · 한자 · 라틴 포함)
 * - ko: 라틴은 M PLUS, 한글은 Noto Sans KR
 * - zh: Noto Sans SC / TC 우선 (M PLUS의 일본식 한자가 섞이지 않게)
 */
export const FONT_STACKS: Record<Locale, string> = {
  en: LATIN_FONT,
  es: LATIN_FONT,
  'pt-BR': LATIN_FONT,
  ja: LATIN_FONT,
  ko: `"M PLUS Rounded 1c", "Noto Sans KR", system-ui, sans-serif`,
  'zh-Hans': `"Noto Sans SC", system-ui, sans-serif`,
  'zh-Hant': `"Noto Sans TC", system-ui, sans-serif`,
};

/** 언어마다 추가로 받아야 하는 웹 글꼴 (Google Fonts family 이름) */
export const EXTRA_FONT: Partial<Record<Locale, string>> = {
  ko: 'Noto Sans KR',
  'zh-Hans': 'Noto Sans SC',
  'zh-Hant': 'Noto Sans TC',
};

export const fontFamily = (l: Locale = current): string => FONT_STACKS[l];

/** 이 언어의 모든 문자열에 쓰인 글자 (글꼴 조각을 미리 받기 위함) */
export const glyphsOf = (l: Locale): string => [...new Set(Object.values(MESSAGES[l]).join('') + NATIVE_NAMES[l])].join('');
