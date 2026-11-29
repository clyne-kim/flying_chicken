import Phaser from 'phaser';
import { COLORS, CSS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import {
  FIXED_DT,
  createFlight,
  previewPath,
  step,
  type Flight,
  type FlightEvent,
  type PreviewPath,
} from '../core/sim';
import { ARENA, EGG_RADIUS, HEN_RADIUS, buildWorld, type StageDef, type World } from '../core/stage';
import { length, scale, sub, vec, type Vec2 } from '../core/vector';
import { TEST_STAGES } from '../stages/testStages';
import { readTuning, type Tuning } from '../tuning';

/** 이 거리보다 덜 당기고 놓으면 발사 취소 (GDD 7.3) */
const CANCEL_RADIUS = 48;
const DOT_SPACING = 28;
const SEGMENT_ALPHA = [1, 0.72, 0.48, 0.3];
const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

type Phase = 'ready' | 'aiming' | 'flying' | 'cleared';

/** M1 코어 프로토타입: 조준 · 점선 미리보기 · 반사 · 감속 · N회 튕김 · 재발사 */
export class GameScene extends Phaser.Scene {
  private tuning!: Tuning;
  private stageIndex = 0;
  private world!: World;
  private phase: Phase = 'ready';
  private flight: Flight | null = null;
  private accumulator = 0;
  private shots = 0;

  private aimStart: Vec2 | null = null;
  private aimDir: Vec2 | null = null;

  private stageLayer!: Phaser.GameObjects.Graphics;
  private previewGfx!: Phaser.GameObjects.Graphics;
  private bounceLabels: Phaser.GameObjects.Text[] = [];
  private hen!: Phaser.GameObjects.Container;
  private henFace!: Phaser.GameObjects.Container;
  private egg!: Phaser.GameObjects.Container;
  private stageText!: Phaser.GameObjects.Text;
  private shotsText!: Phaser.GameObjects.Text;
  private dotsGfx!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Container;
  private overlayStars!: Phaser.GameObjects.Text;
  private overlayShots!: Phaser.GameObjects.Text;

  constructor() {
    super('Game');
  }

  create(): void {
    this.tuning = readTuning();
    this.stageLayer = this.add.graphics();
    this.egg = this.createEgg();
    this.previewGfx = this.add.graphics();
    for (let i = 0; i < 3; i++) {
      this.bounceLabels.push(
        this.add
          .text(0, 0, String(i + 1), { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: CSS.ink })
          .setOrigin(0.5)
          .setVisible(false),
      );
    }
    this.hen = this.createHen();
    this.createHud();
    this.overlay = this.createOverlay();

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);

    this.loadStage(0);
  }

  // ---------------------------------------------------------------- stage

  private currentStage(): StageDef {
    const stage = TEST_STAGES[this.stageIndex];
    if (!stage) throw new Error(`No stage at index ${this.stageIndex}`);
    return stage;
  }

  private bounceLimit(): number {
    return this.tuning.bounceOverride ?? this.currentStage().bounceLimit;
  }

  private loadStage(index: number): void {
    this.stageIndex = (index + TEST_STAGES.length) % TEST_STAGES.length;
    const stage = this.currentStage();
    this.world = buildWorld(stage);
    this.shots = 0;
    this.drawStage(stage);
    this.egg.setPosition(stage.egg.x, stage.egg.y).setScale(1).setAlpha(1);
    this.stageText.setText(`Stage ${stage.id}`);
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
    this.updateHud(this.bounceLimit());
  }

  private drawStage(stage: StageDef): void {
    const g = this.stageLayer;
    g.clear();
    // 플레이 영역 바닥 + 벽 테두리
    g.fillStyle(0xfffbf2).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    g.lineStyle(12, COLORS.wall).strokeRect(ARENA.x - 6, ARENA.y - 6, ARENA.w + 12, ARENA.h + 12);
    // 내부 벽
    for (const b of stage.blocks) {
      g.fillStyle(COLORS.wall).fillRoundedRect(b.x, b.y, b.w, b.h, 6);
    }
    // 발사 위치 표시
    g.lineStyle(3, 0xe2cfae).strokeCircle(stage.launch.x, stage.launch.y, HEN_RADIUS + 10);
  }

  // ---------------------------------------------------------------- objects

  private createHen(): Phaser.GameObjects.Container {
    const comb = [
      this.add.circle(-11, -36, 10, 0xe8463b).setStrokeStyle(4, COLORS.ink),
      this.add.circle(2, -40, 11, 0xe8463b).setStrokeStyle(4, COLORS.ink),
      this.add.circle(14, -34, 9, 0xe8463b).setStrokeStyle(4, COLORS.ink),
    ];
    const body = this.add.circle(0, 0, HEN_RADIUS, 0xffffff).setStrokeStyle(5, COLORS.ink);
    // 진행 방향을 바라보는 부리 + 눈 (오른쪽 = 0 rad 기준)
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

  private createHud(): void {
    const button = (x: number, label: string, onTap: () => void) => {
      const bg = this.add.rectangle(x, 110, 72, 72, 0xffffff).setStrokeStyle(5, COLORS.ink).setInteractive();
      this.add.text(x, 110, label, { fontFamily: FONT, fontSize: '34px', fontStyle: 'bold', color: CSS.ink }).setOrigin(0.5);
      bg.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, e: Phaser.Types.Input.EventData) => {
        e.stopPropagation();
        onTap();
      });
    };
    button(70, '◀', () => this.loadStage(this.stageIndex - 1));
    button(GAME_WIDTH - 70, '▶', () => this.loadStage(this.stageIndex + 1));
    button(GAME_WIDTH - 160, '↻', () => this.loadStage(this.stageIndex));

    this.stageText = this.add
      .text(GAME_WIDTH / 2 - 40, 92, '', { fontFamily: FONT, fontSize: '36px', fontStyle: 'bold', color: CSS.ink })
      .setOrigin(0.5);
    this.shotsText = this.add
      .text(GAME_WIDTH / 2 - 40, 134, '', { fontFamily: FONT, fontSize: '24px', color: CSS.muted })
      .setOrigin(0.5);

    this.dotsGfx = this.add.graphics();
    this.add
      .text(GAME_WIDTH / 2, ARENA.y + ARENA.h + 92, 'BOUNCES', { fontFamily: FONT, fontSize: '22px', fontStyle: 'bold', color: CSS.ink })
      .setOrigin(0.5);

    const p = this.tuning.params;
    const n = this.tuning.bounceOverride;
    this.add
      .text(
        GAME_WIDTH / 2,
        GAME_HEIGHT - 26,
        `speed ${p.launchSpeed} · decay ${p.decay} · min ${p.minSpeed}${n === null ? '' : ` · n ${n}`}`,
        { fontFamily: FONT, fontSize: '18px', color: CSS.muted },
      )
      .setOrigin(0.5);
  }

  private updateHud(remaining: number): void {
    this.shotsText.setText(`Shots ${this.shots}`);
    const limit = this.bounceLimit();
    const g = this.dotsGfx;
    g.clear();
    const gap = 46;
    const y = ARENA.y + ARENA.h + 50;
    const x0 = GAME_WIDTH / 2 - ((limit - 1) * gap) / 2;
    for (let i = 0; i < limit; i++) {
      const x = x0 + i * gap;
      if (i < remaining) g.fillStyle(0xffffff).fillCircle(x, y, 15);
      g.lineStyle(5, i < remaining ? COLORS.ink : 0xcdbb9c).strokeCircle(x, y, 15);
    }
  }

  private createOverlay(): Phaser.GameObjects.Container {
    const shade = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0xfff4e0, 0.82);
    const card = this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 560, 420, 0xffffff).setStrokeStyle(6, COLORS.ink);
    const title = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 120, 'Hatched!', { fontFamily: FONT, fontSize: '64px', fontStyle: 'bold', color: CSS.ink })
      .setOrigin(0.5);
    this.overlayStars = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 10, '', { fontFamily: FONT, fontSize: '80px', color: '#D99400' })
      .setOrigin(0.5);
    this.overlayShots = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 80, '', { fontFamily: FONT, fontSize: '30px', color: CSS.muted })
      .setOrigin(0.5);
    const hint = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 150, 'Tap for next stage', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: CSS.ink })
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
    const path = previewPath(this.world, this.currentStage().launch, this.aimDir, this.bounceLimit());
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
    this.flight = createFlight(this.currentStage().launch, dir, this.bounceLimit(), this.tuning.params);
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
    g.lineStyle(4, 0x7a6352, 0.8).strokeCircle(start.x, start.y, 18);
    g.lineStyle(4, 0x7a6352, 0.5).lineBetween(start.x, start.y, finger.x, finger.y);
    g.fillStyle(COLORS.accent, 0.3).fillCircle(finger.x, finger.y, 30);
    g.lineStyle(4, COLORS.aimPath).strokeCircle(finger.x, finger.y, 30);

    if (!path) return;
    const pts = path.points;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const isTail = path.end === 'tail' && s === pts.length - 2;
      const baseAlpha = SEGMENT_ALPHA[Math.min(s, SEGMENT_ALPHA.length - 1)]!;
      const segLen = length(sub(b, a));
      const count = Math.floor(segLen / DOT_SPACING);
      for (let i = 0; i <= count; i++) {
        const t = count === 0 ? 0 : i / count;
        const alpha = isTail ? baseAlpha * (1 - t) : baseAlpha;
        g.fillStyle(COLORS.aimPath, alpha).fillCircle(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 7);
      }
    }

    // 튕김 번호
    // points = [시작, 튕김1..k, 끝] → 튕김 수 k = 길이 - 2
    const bounceCount = Math.min(3, pts.length - 2);
    for (let i = 0; i < bounceCount; i++) {
      const p = pts[i + 1]!;
      g.fillStyle(COLORS.aimPath).fillCircle(p.x, p.y, 20);
      g.lineStyle(4, COLORS.ink).strokeCircle(p.x, p.y, 20);
      this.bounceLabels[i]?.setPosition(p.x, p.y).setVisible(true);
    }

    // 끝 표시
    const end = pts[pts.length - 1]!;
    if (path.end === 'cleared') {
      g.lineStyle(6, COLORS.gold).strokeCircle(end.x, end.y, HEN_RADIUS);
    } else if (path.end === 'vanished') {
      g.lineStyle(6, 0xb3261e);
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
    if (ev.kind === 'bounce') {
      this.updateHud(this.bounceLimit() - ev.index);
      this.tweens.add({ targets: this.hen, scaleX: 1.18, scaleY: 0.82, duration: 60, yoyo: true });
    } else if (ev.kind === 'vanished') {
      this.phase = 'ready';
      const vanishing = this.flight;
      this.flight = null;
      if (vanishing) this.hen.setPosition(vanishing.pos.x, vanishing.pos.y);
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
    } else {
      this.onCleared();
    }
  }

  private onCleared(): void {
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
