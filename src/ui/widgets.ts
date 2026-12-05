import Phaser from 'phaser';
import { COLORS, CSS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import { audio } from '../audio/audio';
import { GOLDEN_FEED, formatCountdown } from '../meta/goldenFeed';
import { store } from '../meta/store';
import { fontFamily, t as tr } from '../i18n';
import { palette } from '../theme';

/** 공통 UI 조각: 버튼, 카드, 별, 황금모이 칩 (비주얼 시안 v1 · 다크모드 v1) */

/** 현재 언어의 글꼴 (GDD 8.7). 언어를 바꾸면 장면을 다시 만들므로 그릴 때마다 읽는다 */
export const font = (): string => fontFamily();

const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

export interface TextOpts {
  size?: number;
  bold?: boolean;
  color?: string;
  /** 이 너비를 넘으면 글자를 줄인다 (번역이 길 때) */
  maxWidth?: number;
  /** 글꼴을 따로 지정 (로고 · 다른 언어 이름) */
  fontFamily?: string;
}

/** 글자가 maxWidth를 넘으면 비율을 유지한 채 줄인다 */
export const fitWidth = <T extends Phaser.GameObjects.Text>(text: T, maxWidth: number): T => {
  text.setScale(1);
  if (text.width > maxWidth) text.setScale(maxWidth / text.width);
  return text;
};

/**
 * 글자에서 실제로 칠해진 영역 (글자 상자 왼쪽 위 기준, 배율 적용 전).
 * 글꼴의 위아래 여백과 글자 옆 빈칸(!, 전각 ！) 때문에 글자 상자의 중앙은 눈에 보이는 중앙과 다르다.
 */
export const inkBounds = (text: Phaser.GameObjects.Text): { left: number; right: number; top: number; bottom: number } => {
  const { width: w, height: h } = text.canvas;
  const data = text.context.getImageData(0, 0, w, h).data;
  let left = w;
  let right = 0;
  let top = h;
  let bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3]! < 128) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  const k = text.width / w;
  if (right === 0) return { left: 0, right: text.width, top: 0, bottom: text.height };
  return { left: left * k, right: right * k, top: top * k, bottom: bottom * k };
};

export const label = (scene: Phaser.Scene, x: number, y: number, text: string, o: TextOpts = {}): Phaser.GameObjects.Text => {
  const obj = scene.add
    .text(x, y, text, {
      fontFamily: o.fontFamily ?? font(),
      fontSize: `${o.size ?? 28}px`,
      fontStyle: o.bold === false ? 'normal' : 'bold',
      color: o.color ?? palette().css.text,
      align: 'center',
    })
    .setOrigin(0.5);
  return o.maxWidth ? fitWidth(obj, o.maxWidth) : obj;
};

/** 둥근 카드 (외곽선 + 아래 그림자) */
export const drawCard = (
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: number = palette().surface,
  radius = 28,
  shadow = 8,
): void => {
  const t = palette();
  if (shadow > 0) g.fillStyle(t.edge).fillRoundedRect(x - w / 2, y - h / 2 + shadow, w, h, radius);
  g.fillStyle(fill).fillRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  g.lineStyle(5, t.edge).strokeRoundedRect(x - w / 2, y - h / 2, w, h, radius);
};

export interface ButtonOpts {
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  primary?: boolean;
  size?: number;
  /** 글자 대신 그릴 아이콘 (버튼 중심 기준 좌표) */
  icon?: (g: Phaser.GameObjects.Graphics, color: number) => void;
  ariaLabel?: string;
  /** 글꼴을 따로 지정 (언어 이름 등) */
  fontFamily?: string;
  /** 글자가 들어갈 너비 (기본: 버튼 너비 - 40) */
  textWidth?: number;
  onTap: () => void;
}

export interface Button {
  readonly root: Phaser.GameObjects.Container;
  setText(text: string): void;
  setEnabled(enabled: boolean): void;
}

/**
 * 누르면 살짝 눌리고, 버튼 위에서 손을 떼면 실행된다.
 * 장면 전체의 pointerdown(조준 시작)으로 전달되지 않는다.
 */
export const button = (scene: Phaser.Scene, o: ButtonOpts): Button => {
  const t = palette();
  const fill = o.primary ? COLORS.accent : t.surface;
  const textColor = o.primary ? CSS.ink : t.css.text;
  const iconColor = o.primary ? COLORS.ink : Phaser.Display.Color.HexStringToColor(t.css.text).color;
  const radius = Math.min(24, o.h / 3);
  const shadowG = scene.add.graphics();
  shadowG.fillStyle(t.edge).fillRoundedRect(-o.w / 2, -o.h / 2 + 7, o.w, o.h, radius);
  const face = scene.add.container(0, 0);
  const faceG = scene.add.graphics();
  faceG.fillStyle(fill).fillRoundedRect(-o.w / 2, -o.h / 2, o.w, o.h, radius);
  faceG.lineStyle(5, t.edge).strokeRoundedRect(-o.w / 2, -o.h / 2, o.w, o.h, radius);
  face.add(faceG);
  let text: Phaser.GameObjects.Text | null = null;
  if (o.icon) {
    const ig = scene.add.graphics();
    o.icon(ig, iconColor);
    face.add(ig);
  }
  if (o.text !== undefined) {
    text = scene.add
      .text(0, 0, o.text, { fontFamily: o.fontFamily ?? font(), fontSize: `${o.size ?? 32}px`, fontStyle: 'bold', color: textColor, align: 'center' })
      .setOrigin(0.5);
    fitWidth(text, o.textWidth ?? o.w - 40);
    face.add(text);
  }
  const hit = scene.add.rectangle(0, 0, o.w, o.h + 8, 0x000000, 0).setInteractive({ useHandCursor: true });
  const root = scene.add.container(o.x, o.y, [shadowG, face, hit]);
  if (o.ariaLabel) root.setName(o.ariaLabel);

  let pressed = false;
  let enabled = true;
  const release = () => {
    pressed = false;
    face.y = 0;
  };
  hit.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    if (!enabled) return;
    pressed = true;
    face.y = 5;
  });
  hit.on('pointerup', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
    e.stopPropagation();
    if (!pressed) return;
    release();
    audio.play('ui');
    o.onTap();
  });
  hit.on('pointerout', release);

  return {
    root,
    setText: (s) => {
      if (text) fitWidth(text.setText(s), o.textWidth ?? o.w - 40);
    },
    setEnabled: (on) => {
      enabled = on;
      root.setAlpha(on ? 1 : 0.45);
    },
  };
};

/**
 * 컨테이너와 그 안의 모든 자식을 화면에 고정한다 (카메라 스크롤 무시).
 * Container.setScrollFactor(x, y, true)는 Phaser 내부 SetAll이 hasOwnProperty로 거르기 때문에
 * 기본값(프로토타입)인 자식에는 적용되지 않는다. 입력 판정은 자식 자신의 scrollFactor를 쓰므로 직접 넣어 준다
 */
export const pinToScreen = <T extends Phaser.GameObjects.Container>(root: T): T => {
  const pin = (o: Phaser.GameObjects.GameObject) => {
    (o as unknown as Phaser.GameObjects.Components.ScrollFactor).setScrollFactor?.(0);
    if (o instanceof Phaser.GameObjects.Container) o.list.forEach(pin);
  };
  pin(root);
  return root;
};

/** 별 외곽선 기본 굵기 (크기에 비례) */
export const starLineWidth = (r: number): number => Math.max(2, r * 0.1);

/** 5각 별. on이 false면 꺼진 별. 크기가 다른 별을 같은 굵기로 두를 때는 lineWidth를 준다 */
export const drawStar = (g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, on: boolean, lineWidth = starLineWidth(r)): void => {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.48;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(V(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
  }
  g.fillStyle(on ? COLORS.gold : palette().off).fillPoints(pts, true);
  g.lineStyle(lineWidth, COLORS.ink).strokePoints(pts, true);
};

/** 황금모이 아이콘 (GDD 6.1): 반짝이는 황금 이삭. empty면 회색의 빈 이삭 */
export const drawGoldenFeed = (g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, empty = false): void => {
  const s = size / 24;
  const ink = empty ? Phaser.Display.Color.HexStringToColor(palette().css.muted).color : COLORS.ink;
  const fill = empty ? palette().off : COLORS.gold;
  // 24칸 격자 좌표 → 화면 좌표
  const X = (px: number) => x + (px - 12) * s;
  const Y = (py: number) => y + (py - 12) * s;
  // 줄기
  g.lineStyle(1.5 * s, ink).lineBetween(X(12), Y(22), X(12), Y(8));
  // 낟알 (기울어진 타원)
  const grain = (cx: number, cy: number, rot: number) => {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ex = Math.cos(a) * 2;
      const ey = Math.sin(a) * 3.4;
      pts.push(V(X(cx + ex * Math.cos(rot) - ey * Math.sin(rot)), Y(cy + ex * Math.sin(rot) + ey * Math.cos(rot))));
    }
    g.fillStyle(fill).fillPoints(pts, true);
    g.lineStyle(1.5 * s, ink).strokePoints(pts, true);
  };
  for (const gy of [16, 12, 8.5]) {
    grain(8.8, gy, -0.7);
    grain(15.2, gy, 0.7);
  }
  grain(12, 4.2, 0);
  // 반짝임 (4갈래 별)
  if (!empty) {
    const [sx, sy, r] = [19, 5, 2.4];
    const spark = [V(X(sx), Y(sy - r)), V(X(sx + r * 0.3), Y(sy - r * 0.3)), V(X(sx + r), Y(sy)), V(X(sx + r * 0.3), Y(sy + r * 0.3)), V(X(sx), Y(sy + r)), V(X(sx - r * 0.3), Y(sy + r * 0.3)), V(X(sx - r), Y(sy)), V(X(sx - r * 0.3), Y(sy - r * 0.3))];
    g.fillStyle(0xffffff).fillPoints(spark, true);
    g.lineStyle(1.3 * s, ink).strokePoints(spark, true);
  }
};

export interface GoldenFeedChip {
  readonly root: Phaser.GameObjects.Container;
  /** 개수 · 충전 타이머를 다시 그린다 (매 프레임 호출해도 됨) */
  refresh(): void;
  /** -1 / +N 튀는 연출 */
  bump(): void;
}

/** 상단 황금모이 칩: 🌾 9/10 + 아래에 다음 충전 타이머 */
export const goldenFeedChip = (scene: Phaser.Scene, x: number, y: number): GoldenFeedChip => {
  const t = palette();
  const g = scene.add.graphics();
  const count = scene.add.text(14, 0, '', { fontFamily: font(), fontSize: '30px', fontStyle: 'bold', color: t.css.text }).setOrigin(0, 0.5);
  const timer = scene.add
    .text(66, 46, '', { fontFamily: font(), fontSize: '22px', fontStyle: 'bold', color: t.css.muted })
    .setOrigin(1, 0.5);
  const pill = scene.add.container(0, 0, [g, count]);
  const root = scene.add.container(x, y, [pill, timer]);
  let last = '';
  const refresh = () => {
    const unlimited = store.adFree;
    const n = store.goldenFeed();
    const ms = store.msToNextGoldenFeed();
    const key = `${unlimited}|${n}|${ms === null ? '' : formatCountdown(ms)}`;
    if (key === last) return;
    last = key;
    const zero = !unlimited && n === 0;
    count.setText(unlimited ? '∞' : `${n}/${GOLDEN_FEED.max}`).setFontSize(unlimited ? 44 : 30).setColor(zero ? Phaser.Display.Color.IntegerToColor(t.warning).rgba : t.css.text);
    // 오른쪽 끝(70)은 고정하고, 숫자 길이에 맞춰 왼쪽으로 넓힌다
    // 양쪽 여백 PAD, 아이콘(44)과 숫자 사이 GAP
    const PAD = 22;
    const GAP = 10;
    const left = 70 - (PAD + 44 + GAP + count.width + PAD);
    count.setX(left + PAD + 44 + GAP);
    g.clear();
    g.fillStyle(zero ? t.warningFill : t.surface).fillRoundedRect(left, -30, 70 - left, 60, 30);
    g.lineStyle(5, zero ? t.warning : t.edge).strokeRoundedRect(left, -30, 70 - left, 60, 30);
    drawGoldenFeed(g, left + PAD + 22, 0, 44, zero);
    timer.setText(ms === null ? '' : tr('chip.next', { time: formatCountdown(ms) }));
  };
  refresh();
  return {
    root,
    refresh,
    bump: () => {
      last = '';
      refresh();
      scene.tweens.add({ targets: pill, scale: 1.18, duration: 90, yoyo: true });
    },
  };
};

/** 막의 한 변: 어떤 화면 비율에서도 보이는 영역을 다 덮는 크기 */
const SCRIM_SIZE = 8000;

/**
 * 화면 전체를 덮는 반투명 막 (아래 장면 입력 차단).
 * 보이는 영역보다 넉넉하게 덮어서, 떠 있는 동안 창 크기가 바뀌어도 가장자리가 비지 않게 한다
 */
export const scrim = (scene: Phaser.Scene, alpha = 0.82): Phaser.GameObjects.Rectangle =>
  scene.add
    .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, SCRIM_SIZE, SCRIM_SIZE, palette().background, alpha)
    .setInteractive()
    .on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => e.stopPropagation());

/** 아이콘: 일시정지, 뒤로, 톱니, 다시하기, 재생, 경로보기 */
export const icons = {
  pause: (g: Phaser.GameObjects.Graphics, c: number) => {
    g.fillStyle(c).fillRoundedRect(-11, -14, 8, 28, 3).fillRoundedRect(3, -14, 8, 28, 3);
  },
  back: (g: Phaser.GameObjects.Graphics, c: number) => {
    g.lineStyle(6, c).strokePoints([V(6, -13), V(-7, 0), V(6, 13)]);
  },
  gear: (g: Phaser.GameObjects.Graphics, c: number) => {
    g.fillStyle(c);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.fillCircle(Math.cos(a) * 14, Math.sin(a) * 14, 5);
    }
    g.fillCircle(0, 0, 13);
    g.fillStyle(palette().surface).fillCircle(0, 0, 5.5);
  },
  retry: (g: Phaser.GameObjects.Graphics, c: number) => {
    g.lineStyle(6, c).beginPath().arc(0, 0, 12, Phaser.Math.DegToRad(-60), Phaser.Math.DegToRad(230)).strokePath();
    g.fillStyle(c).fillTriangle(4, -20, 14, -8, -1, -6);
  },
  play: (g: Phaser.GameObjects.Graphics, c: number) => {
    g.fillStyle(c).fillTriangle(-8, -13, -8, 13, 13, 0);
  },
  /** 경로보기: 튕기는 점선 */
  path: (g: Phaser.GameObjects.Graphics, c: number) => {
    const pts = [
      [-22, 12],
      [-8, -12],
      [6, 12],
      [20, -12],
    ] as const;
    g.fillStyle(c);
    for (let s = 0; s < pts.length - 1; s++) {
      const [ax, ay] = pts[s]!;
      const [bx, by] = pts[s + 1]!;
      for (let i = 0; i < 4; i++) g.fillCircle(ax + ((bx - ax) * i) / 4, ay + ((by - ay) * i) / 4, 3.5);
    }
    g.fillCircle(20, -12, 6);
  },
};
