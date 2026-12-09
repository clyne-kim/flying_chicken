import Phaser from 'phaser';
import { audio } from '../audio/audio';
import { COLORS, CSS, GAME_WIDTH } from '../config';
import { FARM_SIZE, currentStageId, farmOf, isCleared, isUnlocked, totalStars, type Stars } from '../meta/progress';
import { store } from '../meta/store';
import { USES_GOLDEN_FEED } from '../platform';
import type { GimmickId } from '../core/stage';
import { STAGES } from '../stages/catalog';
import { t as tr } from '../i18n';
import { onBack } from '../native';
import { palette } from '../theme';
import { drawBlossomHills, drawRidge } from '../ui/farm';
import type { MessageKey } from '../i18n';
import { createGimmickIcon } from '../ui/figures';
import { redrawOnResize } from '../ui/viewport';
import { button, drawStar, goldenFeedChip, icons, label, type GoldenFeedChip, fitWidth, pinToScreen } from '../ui/widgets';

/** 위로 올라가는 세로 경로 맵 (GDD 7.1, 8.4, 8.5) */
const TOP_BAR = 190;
const SPACING = 170;
const BOTTOM_PAD = 260;
const XS = [360, 540, 360, 180];
const NODE_R = 52;
/** 마지막 노드에서 "업데이트 예정" 표지판까지의 높이 */
const SOON_SIGN_GAP = 150;
/** 드래그로 보는 동안 이 거리 이상 움직이면 탭이 아니다 */
const TAP_SLOP = 14;

/** 배경을 굽는 세로 조각 높이 (텍스처 한도 안쪽) */
const BAKE_CHUNK = 1024;
/** 노드 · 표지판이 화면 밖으로 이만큼 나가면 숨긴다 (별 · 글자 · 후광이 노드 중심에서 벗어난 만큼 여유) */
const CULL_MARGIN = 220;

/** 10스테이지 단위 구역 (GDD 8.4) */
const AREAS = [
  'select.area.farm',
  'select.area.barn',
  'select.area.sunset',
  'select.area.snow',
  'select.area.cabin',
  'select.area.aurora',
  'select.area.blossom',
  'select.area.orchard',
  'select.area.petal',
] as const;

export interface StageSelectData {
  /** 처음에 화면 가운데로 보여줄 스테이지 */
  readonly focusId?: number;
}

/** 2농장 (눈 덮인 산골) 지도 색: 바탕 · 풀 무더기 대신 눈 무더기 · 눈길 (GDD 5.6, 8.4) */
const FARM2_MAP = {
  light: { tint: 0xeceef6, patch: 0xf7f8fd, road: 0xdfe3ef, dash: 0xc6cce0 },
  dark: { tint: 0x181c2c, patch: 0x262c40, road: 0x40485e, dash: 0x58627e },
} as const;

/** 3농장 (벚꽃 과수원) 지도 색: 연분홍 바탕 · 꽃잎 무더기 · 분홍 길 (GDD 5.7) */
const FARM3_MAP = {
  light: { tint: 0xfdeef0, patch: 0xfff8f8, road: 0xf4d9e0, dash: 0xe8b8c6 },
  dark: { tint: 0x24181d, patch: 0x302228, road: 0x4a3040, dash: 0x6e4a5e },
} as const;

const nodePos = (id: number, worldH: number) => ({
  x: XS[(id - 1) % XS.length]!,
  y: worldH - BOTTOM_PAD - (id - 1) * SPACING,
});

export class StageSelectScene extends Phaser.Scene {
  private focusId: number | undefined;
  private chip: GoldenFeedChip | null = null;
  private areaText!: Phaser.GameObjects.Text;
  private worldH = 0;
  /** 화면 밖이면 숨기는 묶음 (노드 · 표지판). y는 월드 좌표 */
  private cullables: { root: Phaser.GameObjects.Container; y: number }[] = [];

  constructor() {
    super('StageSelect');
  }

  init(data: StageSelectData): void {
    this.focusId = data.focusId;
  }

  create(): void {
    audio.setTrack('menu');
    const t = palette();
    const progress = store.progress;
    const count = STAGES.length;
    onBack(this, () => this.scene.start('Title'));
    const current = currentStageId(progress, count);
    this.worldH = TOP_BAR + BOTTOM_PAD + (count - 1) * SPACING + 260;
    // 가로는 설계 영역 가운데에 고정, 세로는 아래에서 직접 스크롤한다 (카메라 bounds는 쓰지 않음: 넓은 화면에서 왼쪽으로 붙어 버림)
    const v = redrawOnResize(this);
    const cam = this.cameras.main;
    cam.setBackgroundColor(t.background);
    const maxScroll = Math.max(0, this.worldH - v.height);
    const clampScroll = (y: number) => Phaser.Math.Clamp(y, 0, maxScroll);

    // 풀 무더기 · 흙길. 화면이 넓으면 바깥쪽에도 풀을 깐다
    const bg = this.add.graphics();
    const wide = v.left < -100;
    // 농장마다 지도 색이 다르다. 1농장은 풀색 (기본 팔레트), 2 · 3농장은 아래 표
    const farmMaps: Record<number, { readonly tint: number; readonly patch: number; readonly road: number; readonly dash: number }> = {
      2: FARM2_MAP[t.name],
      3: FARM3_MAP[t.name],
    };
    const farmCount = farmOf(count);
    // 농장 경계: 한 농장의 마지막 · 다음 농장의 첫 스테이지 사이 지점. 위쪽 바탕을 그 농장 색으로 칠하고 능선(2농장: 눈 덮인 산, 3농장: 꽃 핀 언덕)을 얹는다
    const boundaryOf = (farm: number): number => (nodePos((farm - 1) * FARM_SIZE, this.worldH).y + nodePos((farm - 1) * FARM_SIZE + 1, this.worldH).y) / 2;
    // 위쪽(높은 번호) 농장이 아래쪽 농장 바탕 위에 덮이도록 낮은 번호 농장부터 칠한다
    for (let farm = 2; farm <= farmCount; farm++) {
      bg.fillStyle(farmMaps[farm]!.tint, 1).fillRect(v.left - 200, 0, v.width + 400, boundaryOf(farm));
    }
    for (let i = 0; i < count; i += 2) {
      const p = nodePos(i + 1, this.worldH);
      const farm = farmOf(i + 1);
      bg.fillStyle(farm >= 2 ? farmMaps[farm]!.patch : t.grassPatch).fillCircle(p.x > 360 ? 90 : 640, p.y - 60, 110);
      if (wide) bg.fillCircle(p.x > 360 ? v.right - 70 : v.left + 70, p.y + 40, 100);
    }
    for (let farm = 2; farm <= farmCount; farm++) {
      const ridge = { left: v.left - 200, right: v.right + 200, baseY: boundaryOf(farm) + 30, bottomY: boundaryOf(farm) + 90, wavy: true, scale: 0.9 };
      if (farm === 2) drawRidge(bg, ridge);
      else drawBlossomHills(bg, ridge);
    }
    const pts = STAGES.map((s) => {
      const p = nodePos(s.id, this.worldH);
      return new Phaser.Math.Vector2(p.x, p.y);
    });
    const spline = new Phaser.Curves.Spline(pts);
    const road = spline.getPoints(count * 12);
    // 길도 농장마다 색이 다르다 (농장 마지막 → 첫 스테이지 구간 가운데부터 다음 농장 길)
    const drawRoad = (from: number, to: number, color: number, dash: number): void => {
      bg.lineStyle(34, color).strokePoints(road.slice(from, to + 1));
      for (let i = from; i <= to; i++) if (i % 3 === 0) bg.fillStyle(dash).fillCircle(road[i]!.x, road[i]!.y, 3);
    };
    const swapAt = (farm: number): number => ((farm - 1) * FARM_SIZE - 1) * 12 + 6;
    drawRoad(0, Math.min(farmCount >= 2 ? swapAt(2) : road.length, road.length - 1), t.road, t.roadDash);
    for (let farm = 2; farm <= farmCount; farm++) {
      const to = farm < farmCount ? swapAt(farm + 1) : road.length - 1;
      drawRoad(swapAt(farm), to, farmMaps[farm]!.road, farmMaps[farm]!.dash);
    }
    // 배경 · 길은 움직이지 않으니 한 번만 텍스처로 구워 둔다. Graphics는 매 프레임 경로를 다시 계산해서 스크롤이 버벅인다
    this.bake(bg, v.left, v.width);

    // 농장 입구 표지판: 능선 위에 농장 이름 (앞 농장 마지막 스테이지를 깨기 전에는 잠금 안내)
    for (let farm = 2; farm <= farmCount; farm++) {
      const farmUnlocked = isUnlocked(progress, (farm - 1) * FARM_SIZE + 1);
      const by = boundaryOf(farm) - 8;
      const bx = 190;
      const groupStart = this.children.length;
      const title = label(this, bx, by - 22, tr(`farm.${farm}.label` as MessageKey), { size: 22, color: '#FFF4E0', maxWidth: 300 });
      const name = label(this, bx, by + 14, tr((farmUnlocked ? `select.farm${farm}.gate` : `select.farm${farm}.locked`) as MessageKey), { size: farmUnlocked ? 28 : 22, color: '#FFF4E0', maxWidth: 290 });
      const bw = Math.max(title.displayWidth, name.displayWidth) + 48;
      const sg = this.add.graphics();
      sg.fillStyle(0x6b4423).fillRoundedRect(bx - bw / 2, by - 48, bw, 96, 24);
      sg.lineStyle(4, 0x3a2a1e).strokeRoundedRect(bx - bw / 2, by - 48, bw, 96, 24);
      if (!farmUnlocked) sg.setAlpha(0.85);
      title.setDepth(1);
      name.setDepth(1);
      this.groupSince(groupStart, by);
    }

    // 구역 표지판
    for (let a = 0; a < AREAS.length; a++) {
      const first = a * 10 + 1;
      if (first > count) break;
      // 2 · 3농장 첫 구역은 입구 표지판이 대신한다
      if (first > 1 && (first - 1) % FARM_SIZE === 0) continue;
      const p = nodePos(first, this.worldH);
      const groupStart = this.children.length;
      const sign = label(this, GAME_WIDTH / 2, p.y + 165, tr(AREAS[a]!), { size: 24, color: '#FFF4E0', maxWidth: 560 });
      const sg = this.add.graphics();
      sg.fillStyle(0x6b4423).fillRoundedRect(GAME_WIDTH / 2 - sign.displayWidth / 2 - 20, p.y + 165 - 22, sign.displayWidth + 40, 44, 22);
      sign.setDepth(1);
      this.groupSince(groupStart, p.y + 165);
    }

    // 스테이지 노드
    const nodes: { id: number; x: number; y: number }[] = [];
    for (const s of STAGES) {
      const p = nodePos(s.id, this.worldH);
      const stars = progress.best[s.id];
      const unlocked = isUnlocked(progress, s.id);
      const groupStart = this.children.length;
      this.drawNode(s.id, p.x, p.y, stars, unlocked && s.id === current && stars === undefined, s.newGimmick, unlocked);
      this.groupSince(groupStart, p.y);
      if (unlocked) nodes.push({ id: s.id, ...p });
    }

    // 전부 클리어: 마지막 노드 위의 "업데이트 예정" 표지판. 누르면 전부 클리어 화면
    const soon = isCleared(progress, count) ? this.drawSoonSign(nodePos(count, this.worldH).y - SOON_SIGN_GAP) : null;

    // 상단 바 (고정)
    const bar = this.add.graphics().setScrollFactor(0).setDepth(10);
    // 상단 바는 스크롤과 무관하게 화면 좌표로 그린다 (0 ~ 화면 폭)
    const sw = v.width;
    bar.fillStyle(t.background).fillRect(0, 0, sw, TOP_BAR);
    bar.fillStyle(t.wall).fillRect(0, TOP_BAR - 8, sw, 8);
    // 자식(터치 영역)까지 고정해야 스크롤된 상태에서도 눌린다
    pinToScreen(
      button(this, { x: 70, y: 96, w: 84, h: 84, icon: icons.back, ariaLabel: tr('common.back'), onTap: () => this.scene.start('Title') }).root,
    ).setDepth(11);
    this.areaText = label(this, sw / 2, 78, '', { size: 36 }).setScrollFactor(0).setDepth(11);
    const starLine = this.add.graphics().setScrollFactor(0).setDepth(11);
    const st = label(this, sw / 2 + 18, 130, `${totalStars(progress)} / ${count * 3}`, { size: 26, color: t.css.muted })
      .setScrollFactor(0)
      .setDepth(11);
    drawStar(starLine, sw / 2 - st.width / 2 - 8, 130, 15, true);
    if (USES_GOLDEN_FEED) {
      this.chip = goldenFeedChip(this, sw - 104, 84);
      pinToScreen(this.chip.root).setDepth(11);
    } else {
      this.chip = null;
    }

    // 처음 위치: 지정한 스테이지(없으면 현재 스테이지)를 화면 가운데에
    const focus = nodePos(Math.min(this.focusId ?? current, count), this.worldH);
    cam.scrollY = clampScroll(focus.y - v.height / 2 - 60);
    this.cull();

    // 드래그 스크롤 + 탭
    let downY = 0;
    let downScroll = 0;
    let moved = 0;
    let dragging = false;
    let velocity = 0;
    let lastY = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      dragging = true;
      downY = p.y;
      lastY = p.y;
      downScroll = cam.scrollY;
      moved = 0;
      velocity = 0;
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!dragging) return;
      moved = Math.max(moved, Math.abs(p.y - downY));
      velocity = lastY - p.y;
      lastY = p.y;
      cam.scrollY = clampScroll(downScroll - (p.y - downY));
      this.cull();
    });
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (!dragging) return;
      dragging = false;
      if (moved > TAP_SLOP) return;
      if (p.y < TOP_BAR) return;
      const wx = p.x + cam.scrollX;
      const wy = p.y + cam.scrollY;
      if (soon?.contains(wx, wy)) {
        audio.play('ui');
        this.scene.start('AllClear', {});
        return;
      }
      const hit = nodes.find((n) => Phaser.Math.Distance.Between(wx, wy, n.x, n.y) <= NODE_R + 16);
      if (hit) {
        audio.play('ui');
        this.scene.start('Game', { stageId: hit.id });
      }
    });
    this.input.on('wheel', (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
      cam.scrollY = clampScroll(cam.scrollY + dy);
      this.cull();
    });
    this.events.on('update', () => {
      if (!dragging && Math.abs(velocity) > 0.5) {
        cam.scrollY = clampScroll(cam.scrollY + velocity);
        velocity *= 0.92;
        this.cull();
      }
    });
  }

  override update(): void {
    this.chip?.refresh();
    // 화면 가운데 스테이지가 속한 구역 이름
    const cam = this.cameras.main;
    const mid = cam.scrollY + cam.height / 2;
    const idx = Math.round((this.worldH - BOTTOM_PAD - mid) / SPACING);
    const area = tr(AREAS[Phaser.Math.Clamp(Math.floor(idx / 10), 0, AREAS.length - 1)]!);
    // 황금모이 칩(앱)이 있으면 칩과 겹치지 않게 더 좁힌다
    if (this.areaText.text !== area) fitWidth(this.areaText.setText(area), this.chip ? 240 : 380);
  }

  /** "업데이트 예정" 표지판. 돌려주는 사각형은 탭 판정 영역 (월드 좌표) */
  private drawSoonSign(y: number): Phaser.Geom.Rectangle {
    const t = palette();
    const x = GAME_WIDTH / 2;
    const groupStart = this.children.length;
    const text = label(this, x + 24, y, tr('allClear.sign'), { size: 28, color: CSS.ink, maxWidth: 360 }).setDepth(1);
    const w = text.displayWidth + 120;
    const g = this.add.graphics();
    g.fillStyle(t.edge).fillRoundedRect(x - w / 2, y - 36 + 7, w, 72, 24);
    g.fillStyle(COLORS.gold).fillRoundedRect(x - w / 2, y - 36, w, 72, 24);
    g.lineStyle(5, t.edge).strokeRoundedRect(x - w / 2, y - 36, w, 72, 24);
    drawStar(g, x - w / 2 + 40, y, 18, true);
    this.groupSince(groupStart, y);
    return new Phaser.Geom.Rectangle(x - w / 2, y - 44, w, 96);
  }

  /** 정적 배경(Graphics)을 세로 조각 텍스처로 굽고 원본은 버린다. 한 조각이 너무 크면 모바일 텍스처 한도를 넘는다 */
  private bake(src: Phaser.GameObjects.Graphics, x0: number, width: number): void {
    for (let y0 = 0; y0 < this.worldH; y0 += BAKE_CHUNK) {
      const h = Math.min(BAKE_CHUNK, this.worldH - y0);
      const rt = this.add.renderTexture(x0, y0, width, h).setOrigin(0, 0);
      rt.draw(src, -x0, -y0);
      rt.render();
    }
    src.destroy();
  }

  /** startIndex 이후에 만들어진 오브젝트를 하나로 묶어 화면 밖일 때 통째로 숨길 수 있게 한다 */
  private groupSince(startIndex: number, y: number): void {
    const made = this.children.list.slice(startIndex) as Phaser.GameObjects.GameObject[];
    // 묶으면 depth가 무시되므로 depth 순서로 미리 정렬 (표지판 글자가 판 위에 오도록)
    made.sort((a, b) => ((a as { depth?: number }).depth ?? 0) - ((b as { depth?: number }).depth ?? 0));
    const root = this.add.container(0, 0, made);
    this.cullables.push({ root, y });
  }

  /** 보이는 범위(위아래 여유 포함) 밖의 묶음은 그리지 않는다 */
  private cull(): void {
    const cam = this.cameras.main;
    const top = cam.scrollY - CULL_MARGIN;
    const bottom = cam.scrollY + cam.height + CULL_MARGIN;
    for (const c of this.cullables) c.root.setVisible(c.y >= top && c.y <= bottom);
  }

  private drawNode(
    id: number,
    x: number,
    y: number,
    stars: Stars | undefined,
    current: boolean,
    gimmick: GimmickId | null,
    unlocked: boolean,
  ): void {
    const t = palette();
    const g = this.add.graphics();
    if (current) {
      // 지금 할 스테이지: 주황 큰 원 + PLAY
      const pulse = this.add.circle(x, y, NODE_R + 14, COLORS.accent, 0.3);
      this.tweens.add({ targets: pulse, scale: 1.25, alpha: 0, duration: 1100, repeat: -1 });
      g.fillStyle(t.edge).fillCircle(x, y + 7, NODE_R + 8);
      g.fillStyle(COLORS.accent).fillCircle(x, y, NODE_R + 8);
      g.lineStyle(6, t.edge).strokeCircle(x, y, NODE_R + 8);
      label(this, x, y, String(id), { size: 44, color: CSS.ink });
      label(this, x, y + NODE_R + 38, tr('select.play'), { size: 24, maxWidth: 150 });
    } else if (stars !== undefined) {
      // 클리어: 별점별 후광 (GDD 8.5)
      if (stars === 3) {
        const glow = this.add.circle(x, y, NODE_R + 26, COLORS.gold, 0.35);
        this.tweens.add({ targets: glow, alpha: 0.1, scale: 1.12, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
        g.lineStyle(10, COLORS.gold).strokeCircle(x, y, NODE_R + 10);
        g.lineStyle(3, 0xc98b00).strokeCircle(x, y, NODE_R + 15);
      } else if (stars === 2) {
        g.lineStyle(9, 0xc9ced6).strokeCircle(x, y, NODE_R + 9);
        g.lineStyle(3, 0x8e96a3).strokeCircle(x, y, NODE_R + 14);
      } else {
        g.lineStyle(6, t.name === 'dark' ? 0xf7ebd8 : 0xffffff).strokeCircle(x, y, NODE_R + 7);
        g.lineStyle(2, t.name === 'dark' ? 0x8a7a66 : 0xe2cfae).strokeCircle(x, y, NODE_R + 10);
      }
      g.fillStyle(t.edge).fillCircle(x, y + 6, NODE_R);
      g.fillStyle(t.surface).fillCircle(x, y, NODE_R);
      g.lineStyle(5, t.edge).strokeCircle(x, y, NODE_R);
      label(this, x, y, String(id), { size: 38 });
      const sg = this.add.graphics();
      for (let i = 0; i < 3; i++) drawStar(sg, x - 34 + i * 34, y + NODE_R + 30, 15, i < stars);
    } else {
      // 잠김
      g.fillStyle(t.lockFill).fillCircle(x, y, NODE_R);
      g.lineStyle(5, t.lockEdge).strokeCircle(x, y, NODE_R);
      const lc = t.muted;
      g.lineStyle(6, lc).beginPath().arc(x, y - 6, 13, Math.PI, 0).strokePath();
      g.fillStyle(lc).fillRoundedRect(x - 19, y - 6, 38, 28, 6);
    }
    if (gimmick) this.drawGimmickBadge(x + NODE_R - 2, y - NODE_R + 2, gimmick, stars !== undefined, unlocked);
  }

  /**
   * 새 기믹 표시: 처음 등장하는 기믹 그림을 노드 오른쪽 위에 붙인다.
   * 아직 안 깼으면 통통 튀며 반짝이고, 깬 뒤에는 작게 멈춰 있다. 잠긴 스테이지는 흐리게
   */
  private drawGimmickBadge(x: number, y: number, gimmick: GimmickId, cleared: boolean, unlocked: boolean): void {
    const fresh = !cleared;
    const r = fresh ? 30 : 24;
    const parts: Phaser.GameObjects.GameObject[] = [];
    if (fresh && unlocked) {
      const glow = this.add.circle(0, 0, r + 10, COLORS.gold, 0.45);
      this.tweens.add({ targets: glow, alpha: 0.1, scale: 1.25, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
      parts.push(glow);
    }
    parts.push(this.add.circle(0, 3, r, COLORS.ink));
    parts.push(this.add.circle(0, 0, r, 0xfff4e0).setStrokeStyle(4, COLORS.ink));
    parts.push(createGimmickIcon(this, 0, 0, gimmick, r * 1.45));
    const badge = this.add.container(x, y, parts).setDepth(2);
    if (!unlocked) badge.setAlpha(0.5);
    else if (fresh) {
      this.tweens.add({ targets: badge, y: y - 7, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.InOut' });
    }
  }
}
