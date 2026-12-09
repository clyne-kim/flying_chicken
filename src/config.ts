/** 논리 해상도 (세로). 390×844(iPhone 기준)의 약 1.85배로 선명도를 확보한다. */
export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1560;

/**
 * GDD 8.3 색 팔레트 중 테마와 무관한 색 (캐릭터 · 기믹 · 점선).
 * 바탕 · 면 · 글자 · 벽처럼 라이트/다크에서 바뀌는 색은 theme.ts의 palette().
 */
export const COLORS = {
  ink: 0x3a2a1e,
  accent: 0xff9a3c,
  aimPath: 0xe8762b,
  trampoline: 0x4a90e2,
  straw: 0xf4c542,
  fence: 0xb07444,
  /** 덩굴 문 (3농장). 벽돌 갈색 · 울타리 판자 · 지푸라기 노랑과 헷갈리지 않는 짙은 초록 */
  vine: 0x2f7a46,
  /** 꽃 스위치 꽃잎 */
  flower: 0xf48fb1,
  portal: 0x3fb8af,
  /** 두 번째 우물 쌍. 첫 쌍(portal)과 색 · 물 무늬를 함께 달리해 짝을 알아본다 */
  portalB: 0x9b5fd0,
  corn: 0xffd23f,
  cornShade: 0xe0a81e,
  husk: 0x7cb342,
  huskLight: 0x9ccc55,
  fox: 0xf26b1d,
  gold: 0xffc531,
} as const;

/** 텍스트용 CSS 색 문자열 (주황 · 갈색 위 글자처럼 테마와 무관한 것) */
export const CSS = {
  ink: '#3A2A1E',
} as const;
