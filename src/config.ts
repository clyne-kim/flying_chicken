/** 논리 해상도 (세로). 390×844(iPhone 기준)의 약 1.85배로 선명도를 확보한다. */
export const GAME_WIDTH = 720;
export const GAME_HEIGHT = 1560;

/** GDD 8.3 색 팔레트 */
export const COLORS = {
  background: 0xfff4e0,
  wall: 0x6b4423,
  ink: 0x3a2a1e,
  accent: 0xff9a3c,
  aimPath: 0xe8762b,
  trampoline: 0x4a90e2,
  straw: 0xf4c542,
  fence: 0xb07444,
  portal: 0x3fb8af,
  corn: 0xffd23f,
  fox: 0xf26b1d,
  gold: 0xffc531,
} as const;

/** 텍스트용 CSS 색 문자열 */
export const CSS = {
  background: '#FFF4E0',
  ink: '#3A2A1E',
  muted: '#7A6352',
} as const;
