import Phaser from 'phaser';
import { COLORS, CSS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import {
  FIXED_DT,
  brokenAfter,
  createFlight,
  previewPath,
  step,
  type Flight,
  type FlightEvent,
  type PreviewPath,
} from '../core/sim';
import {
  ARENA,
  CORN_RADIUS,
  EGG_RADIUS,
  FOX_RADIUS,
  HEN_RADIUS,
  PORTAL_RADIUS,
  buildWorld,
  type Block,
  type GimmickId,
  type StageDef,
  type World,
} from '../core/stage';
import { length, scale, sub, vec, type Vec2 } from '../core/vector';
import { STAGES } from '../stages/loadStages';
import { palette } from '../theme';
import { readTuning, type Tuning } from '../tuning';

/** 이 거리보다 덜 당기고 놓으면 발사 취소 (GDD 7.3) */
const CANCEL_RADIUS = 48;
const DOT_SPACING = 28;
const SEGMENT_ALPHA = [1, 0.72, 0.48, 0.3];
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

const GIMMICK_INFO: Record<GimmickId, string> = {
  trampoline: 'NEW · Trampoline: free bounce — it doesn\'t use up your bounces',
  straw: 'NEW · Straw wall: touching it ends the flight',
  fence: 'NEW · Fence: breaks after one bounce (until restart)',
  portal: 'NEW · Nest portal: fly in, pop out the twin nest',
  corn: 'NEW · Corn: eat it for +1 bounce this shot',
  fox: 'NEW · Fox: keep away from it!',
};

type Phase = 'ready' | 'aiming' | 'flying' | 'cleared';

/** 코어 플레이: 조준 · 점선 미리보기 · 반사 · 감속 · N회 튕김 · 재발사 · 기믹 6종 */
export class GameScene extends Phaser.Scene {
  private tuning!: Tuning;
  private stageIndex = 0;
  private world!: World;
  private phase: Phase = 'ready';
  private flight: Flight | null = null;
  private accumulator = 0;
  private shots = 0;
  /** 부서진 울타리 (스테이지를 다시 시작할 때까지 유지) */
  private broken: number[] = [];

  private aimStart: Vec2 | null = null;
  private aimDir: Vec2 | null = null;

  private stageLayer!: Phaser.GameObjects.Graphics;
  private gimmickObjects: Phaser.GameObjects.GameObject[] = [];
  private cornObjects: Phaser.GameObjects.GameObject[] = [];
  private previewGfx!: Phaser.GameObjects.Graphics;
  private bounceLabels: Phaser.GameObjects.Text[] = [];
  private hen!: Phaser.GameObjects.Container;
  private henFace!: Phaser.GameObjects.Container;
  private egg!: Phaser.GameObjects.Container;
  private stageText!: Phaser.GameObjects.Text;
  private shotsText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private dotsGfx!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Container;
  private overlayStars!: Phaser.GameObjects.Text;
  private overlayShots!: Phaser.GameObjects.Text;

  constructor() {
    super('Game');
  }

  create(): void {
    // 테마 변경 시 restart()로 다시 만들어지므로 이전 객체 참조를 비운다
    this.bounceLabels = [];
    this.gimmickObjects = [];
    this.cornObjects = [];
    this.phase = 'ready';
    this.flight = null;
    this.accumulator = 0;
    this.aimStart = null;
    this.aimDir = null;
    this.cameras.main.setBackgroundColor(palette().background);
    this.tuning = readTuning();
    this.stageLayer = this.add.graphics();
    this.egg = this.createEgg();
    this.previewGfx = this.add.graphics().setDepth(5);
    for (let i = 0; i < 3; i++) {
      this.bounceLabels.push(
        this.add
          .text(0, 0, String(i + 1), { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: CSS.ink })
          .setOrigin(0.5)
          .setDepth(6)
          .setVisible(false),
      );
    }
    this.hen = this.createHen().setDepth(4);
    this.createHud();
    this.overlay = this.createOverlay();

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);

    const kept = this.registry.get('stageIndex') as number | undefined;
    const fromUrl = Number(new URLSearchParams(window.location.search).get('stage'));
    this.loadStage(kept ?? (Number.isInteger(fromUrl) && fromUrl >= 1 ? fromUrl - 1 : 0));
  }

  // ---------------------------------------------------------------- stage

  private currentStage(): StageDef {
    const stage = STAGES[this.stageIndex];
    if (!stage) throw new Error(`No stage at index ${this.stageIndex}`);
    return stage;
  }

  private bounceLimit(): number {
    return this.tuning.bounceOverride ?? this.currentStage().bounceLimit;
  }

  private loadStage(index: number): void {
    this.stageIndex = ((index % STAGES.length) + STAGES.length) % STAGES.length;
    this.registry.set('stageIndex', this.stageIndex);
    const stage = this.currentStage();
    this.world = buildWorld(stage);
    this.shots = 0;
    this.broken = [];
    this.drawStage();
    this.egg.setPosition(stage.egg.x, stage.egg.y).setScale(1).setAlpha(1);
    this.stageText.setText(`Stage ${stage.id}`);
    this.banner.setText(stage.newGimmick ? GIMMICK_INFO[stage.newGimmick] : '').setVisible(!!stage.newGimmick);
    this.overlay.setVisible(false);
    this.resetHen();
  }

  private resetHen(): void {
    const { launch } = this.currentStage();
    this.flight = null;
    this.phase = 'ready';
    this.hen.setPosition(launch.x, launch.y).setAlpha(1).setScale(1);
    this.henFace.setRotation(0);
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    // 옥수수는 발사마다 다시 나타난다
    this.cornObjects.forEach((o) => (o as Phaser.GameObjects.Container).setVisible(true).setScale(1));
    this.updateHud(this.bounceLimit());
  }

  private drawStage(): void {
    const stage = this.currentStage();
    const g = this.stageLayer;
    g.clear();
    this.gimmickObjects.forEach((o) => o.destroy());
    this.gimmickObjects = [];
    this.cornObjects = [];

    g.fillStyle(palette().playfield).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    g.lineStyle(12, palette().wall).strokeRect(ARENA.x - 6, ARENA.y - 6, ARENA.w + 12, ARENA.h + 12);
    stage.blocks.forEach((b, i) => {
      if (!this.broken.includes(i)) this.drawBlock(g, b);
    });
    g.lineStyle(3, palette().launchRing).strokeCircle(stage.launch.x, stage.launch.y, HEN_RADIUS + 10);

    stage.portals.forEach((p) => {
      this.gimmickObjects.push(this.createPortal(p.a, 'A'), this.createPortal(p.b, 'B'));
    });
    stage.corns.forEach((c) => {
      const corn = this.createCorn(c);
      this.cornObjects.push(corn);
      this.gimmickObjects.push(corn);
    });
    stage.foxes.forEach((f) => this.gimmickObjects.push(this.createFox(f)));
  }

  private drawBlock(g: Phaser.GameObjects.Graphics, b: Block): void {
    const horizontal = b.w >= b.h;
    switch (b.type) {
      case 'wall':
        g.fillStyle(palette().wall).fillRoundedRect(b.x, b.y, b.w, b.h, 6);
        return;
      case 'trampoline': {
        g.fillStyle(COLORS.trampoline).fillRect(b.x, b.y, b.w, b.h);
        g.lineStyle(4, 0xffffff);
        const pts: Phaser.Math.Vector2[] = [];
        const span = horizontal ? b.w : b.h;
        const thick = horizontal ? b.h : b.w;
        for (let s = 6, k = 0; s < span - 6; s += 12, k++) {
          const off = k % 2 === 0 ? thick * 0.25 : thick * 0.75;
          pts.push(horizontal ? new Phaser.Math.Vector2(b.x + s, b.y + off) : new Phaser.Math.Vector2(b.x + off, b.y + s));
        }
        g.strokePoints(pts);
        break;
      }
      case 'straw': {
        g.fillStyle(COLORS.straw).fillRect(b.x, b.y, b.w, b.h);
        g.lineStyle(3, 0xd9a21e);
        const span = horizontal ? b.w : b.h;
        const thick = horizontal ? b.h : b.w;
        for (let s = 0; s < span - thick; s += 12) {
          if (horizontal) g.lineBetween(b.x + s, b.y + b.h, b.x + s + thick, b.y);
          else g.lineBetween(b.x, b.y + s + thick, b.x + b.w, b.y + s);
        }
        break;
      }
      case 'fence': {
        g.fillStyle(COLORS.fence).fillRect(b.x, b.y, b.w, b.h);
        g.lineStyle(3, 0x7a4a26);
        const span = horizontal ? b.w : b.h;
        for (let s = 18; s < span; s += 18) {
          if (horizontal) g.lineBetween(b.x + s, b.y, b.x + s, b.y + b.h);
          else g.lineBetween(b.x, b.y + s, b.x + b.w, b.y + s);
        }
        break;
      }
    }
    g.lineStyle(4, COLORS.ink).strokeRect(b.x, b.y, b.w, b.h);
  }

  // ---------------------------------------------------------------- objects

  private createHen(): Phaser.GameObjects.Container {
    const comb = [
      this.add.circle(-11, -36, 10, 0xe8463b).setStrokeStyle(4, COLORS.ink),
      this.add.circle(2, -40, 11, 0xe8463b).setStrokeStyle(4, COLORS.ink),
      this.add.circle(14, -34, 9, 0xe8463b).setStrokeStyle(4, COLORS.ink),
    ];
    const body = this.add.circle(0, 0, HEN_RADIUS, 0xffffff).setStrokeStyle(5, COLORS.ink);
    const beak = this.add.triangle(HEN_RADIUS + 6, 0, 0, -9, 16, 0, 0, 9, COLORS.accent).setStrokeStyle(3, COLORS.ink);
    const eye = this.add.circle(16, -10, 5, COLORS.ink);
    this.henFace = this.add.container(0, 0, [beak, eye]);
    return this.add.container(0, 0, [...comb, body, this.henFace]);
  }

  private createEgg(): Phaser.GameObjects.Container {
    const nest = this.add.ellipse(0, 26, 92, 30, 0xc08a4e).setStrokeStyle(4, COLORS.ink);
    const egg = this.add.ellipse(0, -2, EGG_RADIUS * 1.6, EGG_RADIUS * 2.1, 0xfffdf7).setStrokeStyle(5, COLORS.ink);
    return this.add.container(0, 0, [nest, egg]);
  }

  private createPortal(p: Vec2, label: string): Phaser.GameObjects.Container {
    const nest = this.add.ellipse(0, 0, PORTAL_RADIUS * 2.3, PORTAL_RADIUS * 1.5, 0xc08a4e).setStrokeStyle(4, COLORS.ink);
    const hole = this.add.ellipse(0, 0, PORTAL_RADIUS * 1.5, PORTAL_RADIUS * 0.9, COLORS.portal).setStrokeStyle(3, COLORS.ink);
    const text = this.add
      .text(0, 0, label, { fontFamily: FONT, fontSize: '24px', fontStyle: 'bold', color: CSS.ink })
      .setOrigin(0.5);
    return this.add.container(p.x, p.y, [nest, hole, text]);
  }

  private createCorn(p: Vec2): Phaser.GameObjects.Container {
    const kernel = this.add.ellipse(0, 0, CORN_RADIUS * 1.8, CORN_RADIUS * 2.2, COLORS.corn).setStrokeStyle(4, COLORS.ink);
    const shine = this.add.ellipse(-5, -7, 8, 5, 0xfff3b8);
    const plus = this.add
      .text(CORN_RADIUS + 14, 0, '+1', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: palette().css.text })
      .setOrigin(0.5);
    return this.add.container(p.x, p.y, [kernel, shine, plus]);
  }

  private createFox(p: Vec2): Phaser.GameObjects.Container {
    const r = FOX_RADIUS;
    const ears = this.add.graphics();
    for (const side of [-1, 1]) {
      const pts = [
        new Phaser.Math.Vector2(side * r * 0.95, -r * 0.15),
        new Phaser.Math.Vector2(side * r * 0.7, -r * 1.3),
        new Phaser.Math.Vector2(side * r * 0.15, -r * 0.6),
      ];
      ears.fillStyle(COLORS.fox).fillPoints(pts, true);
      ears.lineStyle(4, COLORS.ink).strokePoints(pts, true);
    }
    const head = this.add.circle(0, 0, r, COLORS.fox).setStrokeStyle(4, COLORS.ink);
    const muzzle = this.add.ellipse(0, r * 0.45, r * 1.1, r * 0.7, 0xffffff).setStrokeStyle(3, COLORS.ink);
    const eyeL = this.add.circle(-r * 0.38, -r * 0.1, 4, COLORS.ink);
    const eyeR = this.add.circle(r * 0.38, -r * 0.1, 4, COLORS.ink);
    const nose = this.add.ellipse(0, r * 0.3, 10, 7, COLORS.ink);
    return this.add.container(p.x, p.y, [ears, head, muzzle, eyeL, eyeR, nose]);
  }

  private createHud(): void {
    const button = (x: number, label: string, onTap: () => void) => {
      const t = palette();
      const bg = this.add.rectangle(x, 110, 72, 72, t.surface).setStrokeStyle(5, t.edge).setInteractive();
      this.add.text(x, 110, label, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: t.css.text }).setOrigin(0.5);
      bg.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        onTap();
      });
    };
    button(70, '◀', () => this.loadStage(this.stageIndex - 1));
    button(GAME_WIDTH - 70, '▶', () => this.loadStage(this.stageIndex + 1));
    button(GAME_WIDTH - 160, '↻', () => this.loadStage(this.stageIndex));

    this.stageText = this.add
      .text(GAME_WIDTH / 2 - 40, 92, '', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: palette().css.text })
      .setOrigin(0.5);
    this.shotsText = this.add
      .text(GAME_WIDTH / 2 - 40, 134, '', { fontFamily: FONT, fontSize: '24px', color: palette().css.muted })
      .setOrigin(0.5);
    this.banner = this.add
      .text(GAME_WIDTH / 2, ARENA.y + 30, '', {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#FFF4E0',
        backgroundColor: '#6B4423',
        padding: { x: 14, y: 8 },
      })
      .setOrigin(0.5, 0)
      .setDepth(7);

    this.dotsGfx = this.add.graphics();
    this.add
      .text(GAME_WIDTH / 2, ARENA.y + ARENA.h + 92, 'BOUNCES', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: palette().css.text })
      .setOrigin(0.5);

    const p = this.tuning.params;
    const n = this.tuning.bounceOverride;
    this.add
      .text(
        GAME_WIDTH / 2,
        GAME_HEIGHT - 26,
        `speed ${p.launchSpeed} · decay ${p.decay} · min ${p.minSpeed}${n === null ? '' : ` · n ${n}`}`,
        { fontFamily: FONT, fontSize: '18px', color: palette().css.muted },
      )
      .setOrigin(0.5);
  }

  private updateHud(remaining: number, limit: number = this.bounceLimit()): void {
    this.shotsText.setText(`Shots ${this.shots}`);
    const g = this.dotsGfx;
    g.clear();
    const gap = 46;
    const y = ARENA.y + ARENA.h + 50;
    const x0 = GAME_WIDTH / 2 - ((limit - 1) * gap) / 2;
    for (let i = 0; i < limit; i++) {
      const x = x0 + i * gap;
      const t = palette();
      if (i < remaining) g.fillStyle(t.dotFill).fillCircle(x, y, 15);
      g.lineStyle(5, i < remaining ? t.edge : t.off).strokeCircle(x, y, 15);
    }
  }

  private createOverlay(): Phaser.GameObjects.Container {
    const t = palette();
    const shade = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, t.background, 0.82);
    const card = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 560, 420, t.surface).setStrokeStyle(6, t.edge);
    const title = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 120, 'Hatched!', { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: t.css.text })
      .setOrigin(0.5);
    this.overlayStars = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 10, '', { fontFamily: FONT, fontSize: '80px', color: '#D99400' })
      .setOrigin(0.5);
    this.overlayShots = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 80, '', { fontFamily: FONT, fontSize: '30px', color: t.css.muted })
      .setOrigin(0.5);
    const hint = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 150, 'Tap for next stage', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: t.css.text })
      .setOrigin(0.5);
    return this.add.container(0, 0, [shade, card, title, this.overlayStars, this.overlayShots, hint]).setDepth(10).setVisible(false);
  }

  // ---------------------------------------------------------------- input

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.phase === 'cleared') {
      this.loadStage(this.stageIndex + 1);
      return;
    }
    if (this.phase !== 'ready') return;
    if (p.y < ARENA.y - 20) return; // 상단 HUD 영역은 조준 시작 안 함
    this.banner.setVisible(false);
    this.phase = 'aiming';
    this.aimStart = vec(p.x, p.y);
    this.aimDir = null;
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (this.phase !== 'aiming' || !this.aimStart) return;
    const pull = sub(vec(p.x, p.y), this.aimStart);
    if (length(pull) < CANCEL_RADIUS) {
      this.aimDir = null;
      this.drawAim(vec(p.x, p.y), null);
      return;
    }
    // 당긴 방향의 반대로 발사 (GDD 7.3)
    this.aimDir = scale(pull, -1);
    this.henFace.setRotation(Math.atan2(this.aimDir.y, this.aimDir.x));
    const path = previewPath(this.world, this.currentStage().launch, this.aimDir, this.bounceLimit(), this.broken);
    this.drawAim(vec(p.x, p.y), path);
  }

  private onPointerUp(): void {
    if (this.phase !== 'aiming') return;
    const dir = this.aimDir;
    this.aimStart = null;
    this.aimDir = null;
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    if (!dir) {
      this.phase = 'ready'; // 취소: 닭다리 소모 없음
      return;
    }
    this.shots += 1;
    this.flight = createFlight(this.currentStage().launch, dir, this.bounceLimit(), this.tuning.params, this.broken);
    this.accumulator = 0;
    this.phase = 'flying';
    this.updateHud(this.bounceLimit());
  }

  private drawAim(finger: Vec2, path: PreviewPath | null): void {
    const g = this.previewGfx;
    g.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    const start = this.aimStart;
    if (!start) return;

    // 당김 표시: 시작점 링 + 손가락 위치
    g.lineStyle(4, palette().muted, 0.8).strokeCircle(start.x, start.y, 18);
    g.lineStyle(4, palette().muted, 0.5).lineBetween(start.x, start.y, finger.x, finger.y);
    g.fillStyle(COLORS.accent, 0.3).fillCircle(finger.x, finger.y, 30);
    g.lineStyle(4, COLORS.aimPath).strokeCircle(finger.x, finger.y, 30);

    if (!path) return;

    // 점선: 튕길 때마다 흐려지고, 마지막 꼬리는 점점 사라진다
    let bouncesSoFar = 0;
    path.legs.forEach((leg, legIndex) => {
      if (legIndex > 0) {
        const entry = path.legs[legIndex - 1]!.at(-1)!;
        g.lineStyle(4, COLORS.portal).strokeCircle(entry.x, entry.y, 24);
        g.lineStyle(4, COLORS.portal).strokeCircle(leg[0]!.x, leg[0]!.y, 24);
      }
      for (let s = 0; s < leg.length - 1; s++) {
        const a = leg[s]!;
        const b = leg[s + 1]!;
        const isTail = path.end === 'tail' && legIndex === path.legs.length - 1 && s === leg.length - 2;
        const baseAlpha = SEGMENT_ALPHA[Math.min(bouncesSoFar, SEGMENT_ALPHA.length - 1)]!;
        const count = Math.floor(length(sub(b, a)) / DOT_SPACING);
        for (let i = 0; i <= count; i++) {
          const t = count === 0 ? 0 : i / count;
          const alpha = isTail ? baseAlpha * (1 - t) : baseAlpha;
          g.fillStyle(COLORS.aimPath, alpha).fillCircle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 7);
        }
        if (path.bounces.includes(b)) bouncesSoFar += 1;
      }
    });

    path.bounces.slice(0, 3).forEach((p, i) => {
      g.fillStyle(COLORS.aimPath).fillCircle(p.x, p.y, 20);
      g.lineStyle(4, COLORS.ink).strokeCircle(p.x, p.y, 20);
      this.bounceLabels[i]?.setPosition(p.x, p.y).setVisible(true);
    });

    // 트램펄린 튕김: 번호 없이 스프링 색 링 (N을 쓰지 않음)
    path.freeBounces.forEach((p) => {
      g.fillStyle(COLORS.trampoline, 0.35).fillCircle(p.x, p.y, 16);
      g.lineStyle(4, COLORS.trampoline).strokeCircle(p.x, p.y, 16);
    });

    const end = path.endPoint;
    if (path.end === 'cleared') {
      g.lineStyle(6, COLORS.gold).strokeCircle(end.x, end.y, HEN_RADIUS);
    } else if (path.end === 'vanished') {
      g.lineStyle(6, palette().warning);
      g.lineBetween(end.x - 16, end.y - 16, end.x + 16, end.y + 16);
      g.lineBetween(end.x - 16, end.y + 16, end.x + 16, end.y - 16);
    }
  }

  // ---------------------------------------------------------------- flight

  override update(_time: number, deltaMs: number): void {
    if (this.phase !== 'flying' || !this.flight) return;
    this.accumulator = Math.min(this.accumulator + deltaMs / 1000, 0.25);
    while (this.accumulator >= FIXED_DT && this.flight && this.phase === 'flying') {
      this.accumulator -= FIXED_DT;
      const res = step(this.flight, this.world, this.tuning.params);
      this.flight = res.flight;
      for (const ev of res.events) this.handleEvent(ev);
    }
    if (this.flight) {
      this.hen.setPosition(this.flight.pos.x, this.flight.pos.y);
      this.henFace.setRotation(Math.atan2(this.flight.dir.y, this.flight.dir.x));
    }
  }

  private handleEvent(ev: FlightEvent): void {
    const f = this.flight;
    switch (ev.kind) {
      case 'bounce':
        if (f) this.updateHud(f.bounceLimit - ev.index, f.bounceLimit);
        this.tweens.add({ targets: this.hen, scaleX: 1.18, scaleY: 0.82, duration: 60, yoyo: true });
        if (ev.surface === 'trampoline') this.cameras.main.shake(80, 0.004);
        break;
      case 'break':
        // 금이 간 울타리 표시. 실제로는 다음 발사부터 통과할 수 있다
        this.drawCrack(ev.point);
        this.cameras.main.shake(120, 0.006);
        break;
      case 'corn': {
        const corn = this.cornObjects[ev.index] as Phaser.GameObjects.Container | undefined;
        if (corn) this.tweens.add({ targets: corn, scale: 0, duration: 150, onComplete: () => corn.setVisible(false) });
        if (f) this.updateHud(f.bounceLimit - f.bounces, f.bounceLimit);
        break;
      }
      case 'portal':
        this.tweens.add({ targets: this.hen, scale: 0.6, duration: 70, yoyo: true });
        break;
      case 'vanished':
        this.onVanished(ev.point);
        break;
      case 'cleared':
        this.onCleared();
        break;
    }
  }

  /** 울타리에 금이 간 표시 (다음 발사 전에 사라짐) */
  private drawCrack(at: Vec2): void {
    const g = this.stageLayer;
    g.lineStyle(5, COLORS.ink);
    g.lineBetween(at.x - 10, at.y - 30, at.x + 6, at.y - 4);
    g.lineBetween(at.x + 6, at.y - 4, at.x - 6, at.y + 12);
    g.lineBetween(at.x - 6, at.y + 12, at.x + 8, at.y + 32);
  }

  /** 비행이 끝나면 이번에 부순 울타리를 지운다 */
  private applyBreaks(): void {
    if (!this.flight) return;
    const next = brokenAfter(this.flight);
    if (next.length !== this.broken.length) {
      this.broken = next;
      this.drawStage();
    }
  }

  private onVanished(at: Vec2): void {
    this.applyBreaks();
    this.phase = 'ready';
    this.flight = null;
    this.hen.setPosition(at.x, at.y);
    this.input.enabled = false;
    this.tweens.add({
      targets: this.hen,
      alpha: 0,
      scale: 0.4,
      duration: 260,
      onComplete: () => {
        this.input.enabled = true;
        this.resetHen();
      },
    });
  }

  private onCleared(): void {
    this.applyBreaks();
    this.phase = 'cleared';
    if (this.flight) this.hen.setPosition(this.flight.pos.x, this.flight.pos.y);
    this.flight = null;
    const stars = this.shots <= 1 ? 3 : this.shots === 2 ? 2 : 1; // GDD 4.4
    this.overlayStars.setText('★'.repeat(stars) + '☆'.repeat(3 - stars));
    this.overlayShots.setText(`Cleared in ${this.shots} shot${this.shots === 1 ? '' : 's'}`);
    this.tweens.add({
      targets: this.egg,
      scale: 1.3,
      duration: 140,
      yoyo: true,
      onComplete: () => this.overlay.setVisible(true),
    });
  }
}
