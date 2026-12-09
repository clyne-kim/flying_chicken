/**
 * 라이트/다크 테마 (GDD 8.3.1).
 * - 기본값은 OS 설정을 따른다 (system). 설정에서 light/dark로 고정할 수 있다 (설정 UI는 M3).
 * - 바뀌는 것은 바탕 · 면 · 글자 · 벽 같은 UI 색뿐이다.
 *   캐릭터 · 알 · 기믹 색 · 주황 점선은 두 테마가 같다 (config.ts의 COLORS).
 */

export type ThemePref = 'system' | 'light' | 'dark';
export type ThemeName = 'light' | 'dark';

export interface Palette {
  readonly name: ThemeName;
  /** 화면 바탕 */
  readonly background: number;
  /** 플레이 영역 바닥 */
  readonly playfield: number;
  /** 버튼 · 카드 면 */
  readonly surface: number;
  /** UI 외곽선 · 그림자 (캐릭터 외곽선은 COLORS.ink 그대로) */
  readonly edge: number;
  /** 플레이 영역 테두리 벽 */
  readonly wall: number;
  /** 발사 위치 링 */
  readonly launchRing: number;
  /** 남은 튕김 점 (채움) */
  readonly dotFill: number;
  /** 다 쓴 튕김 점 · 꺼진 별 */
  readonly off: number;
  /** 조준 당김 표시 */
  readonly muted: number;
  /** 실패 표시 (X) · 황금모이 0개 */
  readonly warning: number;
  /** 황금모이 0개 칩 바탕 */
  readonly warningFill: number;
  /** 풀밭 (바닥 띠) · 풀 무더기 */
  readonly grass: number;
  readonly grassPatch: number;
  /** 스테이지 선택 흙길 */
  readonly road: number;
  readonly roadDash: number;
  /** 잠긴 스테이지 */
  readonly lockFill: number;
  readonly lockEdge: number;
  /** 텍스트용 CSS 색 */
  readonly css: { readonly background: string; readonly text: string; readonly muted: string };
}

export const PALETTES: Record<ThemeName, Palette> = {
  light: {
    name: 'light',
    background: 0xfff4e0,
    playfield: 0xfffbf2,
    surface: 0xffffff,
    edge: 0x3a2a1e,
    wall: 0x6b4423,
    launchRing: 0xe2cfae,
    dotFill: 0xffffff,
    off: 0xcdbb9c,
    muted: 0x7a6352,
    warning: 0xb3261e,
    warningFill: 0xffe3dc,
    grass: 0xb8de8c,
    grassPatch: 0xd7ecb5,
    road: 0xebcb9a,
    roadDash: 0xddb57c,
    lockFill: 0xeadbc2,
    lockEdge: 0xb9a584,
    css: { background: '#FFF4E0', text: '#3A2A1E', muted: '#7A6352' },
  },
  // "밤 농장" (Claude Design 다크모드 v1)
  dark: {
    name: 'dark',
    background: 0x1f1915,
    playfield: 0x2b231d,
    surface: 0x3a2f27,
    edge: 0x0d0907,
    wall: 0x9a6738,
    launchRing: 0x5e4e40,
    dotFill: 0xf7ebd8,
    off: 0x5e4e40,
    muted: 0xc9b49b,
    warning: 0xff8a7a,
    warningFill: 0x4a1f1a,
    grass: 0x2e4529,
    grassPatch: 0x263522,
    road: 0x4a3a2a,
    roadDash: 0x7a6248,
    lockFill: 0x33291f,
    lockEdge: 0x5a4a3c,
    css: { background: '#1F1915', text: '#F7EBD8', muted: '#C9B49B' },
  },
};

const STORAGE_KEY = 'flyingChicken.theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

const isPref = (v: unknown): v is ThemePref => v === 'system' || v === 'light' || v === 'dark';

/** ?theme=light|dark|system (테스트용, 저장하지 않음) > 저장된 설정 > system */
export const readThemePref = (): ThemePref => {
  const fromUrl = new URLSearchParams(window.location.search).get('theme');
  if (isPref(fromUrl)) return fromUrl;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (isPref(saved)) return saved;
  } catch {
    // 저장소를 쓸 수 없는 환경 (사생활 보호 모드 등)
  }
  return 'system';
};

export const saveThemePref = (pref: ThemePref): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    // 무시
  }
};

export const systemPrefersDark = (): boolean => window.matchMedia?.(DARK_QUERY).matches ?? false;

export const resolveTheme = (pref: ThemePref, prefersDark: boolean): ThemeName =>
  pref === 'system' ? (prefersDark ? 'dark' : 'light') : pref;

const resolveNow = (): Palette => PALETTES[resolveTheme(readThemePref(), systemPrefersDark())];

let current: Palette | null = null;

/** 지금 적용 중인 팔레트 */
export const palette = (): Palette => (current ??= resolveNow());

/** HTML 바탕과 브라우저 상단 색을 테마에 맞춘다 (게임 캔버스 바깥 여백) */
const applyDocument = (p: Palette): void => {
  document.documentElement.style.background = p.css.background;
  document.body.style.background = p.css.background;
  document.querySelector('meta[name="theme-color"]:not([media])')?.setAttribute('content', p.css.background);
};

/**
 * 테마를 적용하고, OS 설정이 바뀌면 (pref가 system일 때) 다시 적용한다.
 * 테마가 실제로 바뀔 때마다 onChange가 호출된다.
 */
export const initTheme = (onChange: (p: Palette) => void): void => {
  applyDocument(palette());
  const update = () => {
    const next = resolveNow();
    if (next === current) return;
    current = next;
    applyDocument(next);
    onChange(next);
  };
  window.matchMedia?.(DARK_QUERY).addEventListener('change', update);
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) update();
  });
};

/** 설정 화면에서 테마를 바꿀 때 사용 (M3) */
export const setThemePref = (pref: ThemePref, onChange: (p: Palette) => void): void => {
  saveThemePref(pref);
  const next = resolveNow();
  if (next === current) return;
  current = next;
  applyDocument(next);
  onChange(next);
};

/** 다크모드 첫 유저에게 라이트모드를 권하는 팝업 (GDD 8.3.2). 진행 데이터와 따로 저장하고, QA 초기화(resetThemeChoice)가 지운다 */
const NUDGE_KEY = 'flyingChicken.lightNudge';

export interface NudgeState {
  /** 타이틀의 첫 탭을 이미 지났음 (팝업에 답했거나, 대상이 아니었음) */
  readonly done: boolean;
  /** 테마를 직접 정했음 (설정에서 저장했거나 ?theme=). system을 고른 것도 포함 */
  readonly chosen: boolean;
  readonly prefersDark: boolean;
}

export const shouldNudgeLight = (s: NudgeState): boolean => !s.done && !s.chosen && s.prefersDark;

export const needsLightNudge = (): boolean => {
  let done: boolean;
  let chosen = isPref(new URLSearchParams(window.location.search).get('theme'));
  try {
    done = window.localStorage.getItem(NUDGE_KEY) !== null;
    chosen ||= isPref(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    // 저장소를 쓸 수 없으면 답을 기억할 수 없으므로 묻지 않는다
    return false;
  }
  return shouldNudgeLight({ done, chosen, prefersDark: systemPrefersDark() });
};

export const markLightNudgeDone = (): void => {
  try {
    window.localStorage.setItem(NUDGE_KEY, '1');
  } catch {
    // 무시
  }
};

/**
 * 설정의 (QA) 초기화: 직접 고른 테마와 팝업 기록을 지워 처음 상태(System)로. 다크 OS면 타이틀 첫 탭에서 팝업이 다시 뜬다.
 * 화면은 부른 쪽에서 다시 그린다
 */
export const resetThemeChoice = (): void => {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(NUDGE_KEY);
  } catch {
    // 무시
  }
  current = resolveNow();
  applyDocument(current);
};

/**
 * 스테이지 구역 (GDD 8.4). 1농장: 1~10 농장 마당 · 11~20 헛간 · 21~30 노을 언덕.
 * 2농장 (5.6): 31~40 눈 마당 · 41~50 통나무 오두막 · 51~60 오로라 밤
 * 3농장 (5.7): 61~70 꽃길 · 71~80 벌통 과수원 · 81~90 꽃잎 밤
 */
export type Area = 'farm' | 'barn' | 'sunset' | 'snow' | 'cabin' | 'aurora' | 'blossom' | 'orchard' | 'petal';

export const AREA_ORDER: readonly Area[] = ['farm', 'barn', 'sunset', 'snow', 'cabin', 'aurora', 'blossom', 'orchard', 'petal'];

/** 구역은 10스테이지마다 바뀐다. 마지막 구역 뒤의 번호는 마지막 구역으로 본다 */
export const areaOf = (stageId: number): Area =>
  AREA_ORDER[Math.min(AREA_ORDER.length - 1, Math.max(0, Math.ceil(stageId / 10) - 1))]!;

/**
 * 구역별 색감 (GDD 8.4). 기본 팔레트의 바탕 · 플레이 영역 바닥을 구역 분위기로 살짝 물들인다.
 * sky · ground는 플레이 영역 바깥 장식 (위쪽 하늘 / 아래쪽 땅)에 쓰는 색.
 * 글자는 기본 팔레트의 css.text · css.muted 그대로 쓰므로 모든 색이 4.5:1 대비를 지켜야 한다 (theme.test.ts).
 */
export interface AreaTint {
  readonly background: number;
  readonly playfield: number;
  /** 위쪽 하늘 (플레이 영역 위) */
  readonly sky: number;
  /** 아래쪽 땅 (플레이 영역 아래) */
  readonly ground: number;
  /** 바깥 장식 (구름 · 판자 줄 · 언덕 등) */
  readonly accent: number;
}

export const AREA_TINTS: Record<ThemeName, Record<Area, AreaTint>> = {
  light: {
    farm: { background: 0xf6f5dc, playfield: 0xfdfcef, sky: 0xdcefff, ground: 0xc6e39d, accent: 0xffffff },
    barn: { background: 0xf8e7cc, playfield: 0xfff8ec, sky: 0xf6e4c6, ground: 0xf0dca6, accent: 0xe6cfa8 },
    sunset: { background: 0xffeadb, playfield: 0xfff7f0, sky: 0xffe2c8, ground: 0xd8e8be, accent: 0xd8cba6 },
    // 2농장: 회백 · 라벤더 (트램펄린 파랑과 겹치지 않게 채도를 낮춘다)
    snow: { background: 0xeceef5, playfield: 0xf8f9fe, sky: 0xe6e9f3, ground: 0xe6eaf4, accent: 0xffffff },
    cabin: { background: 0xf8e9d8, playfield: 0xfdf3e7, sky: 0xf6e7d2, ground: 0xd9b48c, accent: 0xcfa87c },
    aurora: { background: 0xece9f7, playfield: 0xf6f3fc, sky: 0xe6e5f5, ground: 0xdad9ec, accent: 0xc2c3e2 },
    // 3농장: 분홍 (GDD 5.7 초안. 주황 엄마닭 · 트램펄린 파랑을 가리지 않게 채도를 낮춘다)
    blossom: { background: 0xfdeef0, playfield: 0xfff8f8, sky: 0xfbe3ea, ground: 0xf4d9e0, accent: 0xffffff },
    orchard: { background: 0xfdeee4, playfield: 0xfff6ee, sky: 0xfce6dc, ground: 0xe9cfc0, accent: 0xe3b9a8 },
    // 라벤더인 2농장 오로라와 겹치지 않게 로즈 모브
    petal: { background: 0xf9eef2, playfield: 0xfbf1f6, sky: 0xf5e6ed, ground: 0xdfc3d1, accent: 0xcfa6bb },
  },
  dark: {
    farm: { background: 0x1a1c16, playfield: 0x262920, sky: 0x1b2433, ground: 0x2b3f26, accent: 0xe9e2c8 },
    barn: { background: 0x221a14, playfield: 0x2e241c, sky: 0x2a2018, ground: 0x3a3020, accent: 0x33281f },
    sunset: { background: 0x231819, playfield: 0x302220, sky: 0x3d2232, ground: 0x2a2a22, accent: 0x34332a },
    snow: { background: 0x171a22, playfield: 0x232733, sky: 0x1c2236, ground: 0x303747, accent: 0xdfe6f5 },
    cabin: { background: 0x241812, playfield: 0x33231a, sky: 0x3a2418, ground: 0x4a3220, accent: 0x3f2b1e },
    aurora: { background: 0x10122a, playfield: 0x1c1f3a, sky: 0x16204a, ground: 0x2d3556, accent: 0xcfd8f0 },
    blossom: { background: 0x24181d, playfield: 0x302228, sky: 0x3a2230, ground: 0x4a3040, accent: 0xf6d3dd },
    orchard: { background: 0x26191a, playfield: 0x33231f, sky: 0x40262a, ground: 0x4d3328, accent: 0x3d2a24 },
    // 2농장 오로라 밤(남색 · 보라)과 겹치지 않게 짙은 자두 · 와인색 달빛 밤
    petal: { background: 0x1e1019, playfield: 0x2c1a27, sky: 0x3a1d33, ground: 0x4a2c44, accent: 0xf2cfe0 },
  },
};

export const areaTint = (area: Area, p: Palette = palette()): AreaTint => AREA_TINTS[p.name][area];
