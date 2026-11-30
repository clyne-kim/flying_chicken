import Phaser from 'phaser';
import { showRewardedAd } from '../ads';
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
import { ARENA, HEN_RADIUS, buildWorld, type GimmickId, type StageDef, type World } from '../core/stage';
import { length, sub, vec, type Vec2 } from '../core/vector';
import { formatCountdown } from '../meta/drumsticks';
import { store } from '../meta/store';
import { USES_DRUMSTICKS } from '../platform';
import { STAGES } from '../stages/loadStages';
import { palette } from '../theme';
import { readTuning, type Tuning } from '../tuning';
import { createChick, createCorn, createEgg, createFox, createHen, createPortal, drawBlock, drawCurve } from '../ui/figures';
import { button, drawCard, drawDrumstick, drumstickChip, icons, label, scrim, type DrumstickChip } from '../ui/widgets';
import type { ResultData } from './ResultScene';

/**
 * 닭(발사 위치)에서 이 거리 안이면 조준하지 않고, 여기서 손을 떼면 발사 취소 (GDD 7.3).
 * 닭에 너무 가까우면 방향이 크게 흔들리기 때문이기도 하다.
 */
const CANCEL_RADIUS = 80;
const DOT_SPACING = 28;
const SEGMENT_ALPHA = [1, 0.72, 0.48, 0.3];

/** 새 기믹 소개 팝업 문구 (GDD 7.1) */
const GIMMICK_INFO: Record<GimmickId, { title: string; text: string }> = {
  trampoline: { title: 'Trampoline', text: "Bounce off it for free —\nit doesn't use up your bounces." },
  straw: { title: 'Straw wall', text: 'Touch it and the flight ends.\nFly around it!' },
  fence: { title: 'Fence', text: 'Breaks after one bounce.\nThe way opens from your next shot.' },
  portal: { title: 'Nest portal', text: 'Fly into one nest,\npop out of its twin.' },
  corn: { title: 'Corn', text: 'Eat it for +1 bounce\non this shot.' },
  fox: { title: 'Fox', text: 'Keep away from the fox!\nTouching it ends the flight.' },
};

type Phase = 'intro' | 'ready' | 'aiming' | 'flying' | 'hatching';

export interface GameData {
  readonly stageId: number;
}

/** 인게임: 조준 · 점선 미리보기 · 비행 · 기믹 · 닭다리 소모 · 클리어 연출 */
export class GameScene extends Phaser.Scene {
  private tuning!: Tuning;
  private stage!: StageDef;
  private world!: World;
  private phase: Phase = 'ready';
  private paused = false;
  private flight: Flight | null = null;
  private accumulator = 0;
  private shots = 0;
  /** 부서진 울타리 (스테이지를 다시 시작할 때까지 유지) */
  private broken: number[] = [];

  private aimDir: Vec2 | null = null;

  private stageLayer!: Phaser.GameObjects.Graphics;
  private gimmickObjects: Phaser.GameObjects.GameObject[] = [];
  private cornObjects: Phaser.GameObjects.Container[] = [];
  private previewGfx!: Phaser.GameObjects.Graphics;
  private bounceLabels: Phaser.GameObjects.Text[] = [];
  private hen!: Phaser.GameObjects.Container;
  private henFace!: Phaser.GameObjects.Container;
  private egg!: Phaser.GameObjects.Container;
  private shotsText!: Phaser.GameObjects.Text;
  private dotsGfx!: Phaser.GameObjects.Graphics;
  private chip: DrumstickChip | null = null;
  private emptyCard: Phaser.GameObjects.Container | null = null;
  private emptyTimer: Phaser.GameObjects.Text | null = null;
  private pauseLayer: Phaser.GameObjects.Container | null = null;
  private introLayer: Phaser.GameObjects.Container | null = null;
  private hatchSkip: (() => void) | null = null;

  constructor() {
    super('Game');
  }

  init(data: Partial<GameData>): void {
    const id = data.stageId ?? 1;
    this.stage = STAGES.find((s) => s.id === id) ?? STAGES[0]!;
  }

  create(): void {
    // 같은 인스턴스가 다시 쓰이므로 (재시작 · 테마 변경) 이전 상태를 비운다
    this.bounceLabels = [];
    this.gimmickObjects = [];
    this.cornObjects = [];
    this.chip = null;
    this.emptyCard = null;
    this.emptyTimer = null;
    this.pauseLayer = null;
    this.introLayer = null;
    this.hatchSkip = null;
    this.paused = false;
    this.flight = null;
    this.accumulator = 0;
    this.aimDir = null;
    this.shots = 0;
    this.broken = [];

    this.cameras.main.setBackgroundColor(palette().background);
    this.tuning = readTuning();
    this.world = buildWorld(this.stage);
    this.stageLayer = this.add.graphics();
    this.drawStage();
    this.egg = createEgg(this, this.stage.egg.x, this.stage.egg.y);
    this.previewGfx = this.add.graphics().setDepth(5);
    for (let i = 0; i < 3; i++) {
      this.bounceLabels.push(
        label(this, 0, 0, String(i + 1), { size: 22, color: CSS.ink }).setDepth(6).setVisible(false),
      );
    }
    const hen = createHen(this);
    this.hen = hen.root.setDepth(4);
    this.henFace = hen.face;
    this.createHud();

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);

    this.resetHen();
    const g = this.stage.newGimmick;
    if (g && !store.progress.seenIntros.includes(g)) this.showIntro(g);
  }

  private bounceLimit(): number {
    return this.tuning.bounceOverride ?? this.stage.bounceLimit;
  }

  private restartStage(): void {
    this.scene.restart({ stageId: this.stage.id } satisfies GameData);
  }

  private resetHen(): void {
    const { launch } = this.stage;
    this.flight = null;
    this.phase = this.introLayer ? 'intro' : 'ready';
    this.hen.setPosition(launch.x, launch.y).setAlpha(1).setScale(1);
    this.henFace.setRotation(0);
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    // 옥수수는 발사마다 다시 나타난다
    this.cornObjects.forEach((o) => o.setVisible(true).setScale(1));
    this.updateHud(this.bounceLimit());
    this.updateEmptyCard();
  }

  private drawStage(): void {
    const g = this.stageLayer;
    const t = palette();
    g.clear();
    this.gimmickObjects.forEach((o) => o.destroy());
    this.gimmickObjects = [];
    this.cornObjects = [];

    g.fillStyle(t.playfield).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    g.lineStyle(12, t.wall).strokeRect(ARENA.x - 6, ARENA.y - 6, ARENA.w + 12, ARENA.h + 12);
    this.stage.blocks.forEach((b, i) => {
      if (!this.broken.includes(i)) drawBlock(g, b);
    });
    this.stage.curves.forEach((cv) => drawCurve(g, cv));
    g.lineStyle(3, t.launchRing).strokeCircle(this.stage.launch.x, this.stage.launch.y, HEN_RADIUS + 10);

    this.stage.portals.forEach((p) => {
      this.gimmickObjects.push(createPortal(this, p.a.x, p.a.y, 'A'), createPortal(this, p.b.x, p.b.y, 'B'));
    });
    this.stage.corns.forEach((c) => {
      const corn = createCorn(this, c.x, c.y);
      this.cornObjects.push(corn);
      this.gimmickObjects.push(corn);
    });
    this.stage.foxes.forEach((f) => this.gimmickObjects.push(createFox(this, f.x, f.y)));
  }

  // ---------------------------------------------------------------- HUD

  private createHud(): void {
    const t = palette();
    button(this, { x: 70, y: 96, w: 84, h: 84, icon: icons.pause, ariaLabel: 'Pause', onTap: () => this.showPause() });

    const pill = this.add.graphics();
    const stageLabel = label(this, GAME_WIDTH / 2, 84, `Stage ${this.stage.id}`, { size: 34, color: '#FFF4E0' });
    const pw = stageLabel.width + 48;
    pill.fillStyle(0x6b4423).fillRoundedRect(GAME_WIDTH / 2 - pw / 2, 84 - 32, pw, 64, 32);
    if (t.name === 'dark') pill.lineStyle(4, t.wall).strokeRoundedRect(GAME_WIDTH / 2 - pw / 2, 84 - 32, pw, 64, 32);
    this.shotsText = label(this, GAME_WIDTH / 2, 140, '', { size: 24, color: t.css.muted });

    if (USES_DRUMSTICKS) {
      this.chip = drumstickChip(this, GAME_WIDTH - 104, 84);
    } else {
      button(this, {
        x: GAME_WIDTH - 70,
        y: 96,
        w: 84,
        h: 84,
        icon: icons.retry,
        ariaLabel: 'Retry',
        onTap: () => this.restartStage(),
      });
    }

    this.dotsGfx = this.add.graphics();
    label(this, GAME_WIDTH / 2, ARENA.y + ARENA.h + 92, 'BOUNCES', { size: 22 });

    if (this.tuning.active) {
      const p = this.tuning.params;
      const n = this.tuning.bounceOverride;
      label(
        this,
        GAME_WIDTH / 2,
        GAME_HEIGHT - 26,
        `speed ${p.launchSpeed} · decay ${p.decay} · min ${p.minSpeed}${n === null ? '' : ` · n ${n}`}`,
        { size: 18, bold: false, color: t.css.muted },
      );
    }
  }

  private updateHud(remaining: number, limit: number = this.bounceLimit()): void {
    this.shotsText.setText(`Shots ${this.shots}`);
    const g = this.dotsGfx;
    const t = palette();
    g.clear();
    const gap = 46;
    const y = ARENA.y + ARENA.h + 50;
    const x0 = GAME_WIDTH / 2 - ((limit - 1) * gap) / 2;
    for (let i = 0; i < limit; i++) {
      const x = x0 + i * gap;
      if (i < remaining) g.fillStyle(t.dotFill).fillCircle(x, y, 15);
      g.lineStyle(5, i < remaining ? t.edge : t.off).strokeCircle(x, y, 15);
    }
  }

  // ---------------------------------------------------------------- drumsticks

  /** 닭다리가 0개면 발사 위치에 광고 버튼 + 충전 타이머 (GDD 7.4) */
  private updateEmptyCard(): void {
    const show = USES_DRUMSTICKS && this.phase === 'ready' && !store.canLaunch();
    if (!show) {
      this.emptyCard?.destroy();
      this.emptyCard = null;
      this.emptyTimer = null;
      return;
    }
    if (this.emptyCard) return;
    const cx = GAME_WIDTH / 2;
    const cy = this.stage.launch.y - 240;
    const g = this.add.graphics();
    drawCard(g, 0, 0, 620, 300);
    const title = label(this, 0, -96, 'Out of drumsticks!', { size: 38 });
    const sub = label(this, 0, -50, 'Mom needs a snack to fly.', { size: 26, color: palette().css.muted });
    const ad = button(this, {
      x: 0,
      y: 30,
      w: 540,
      h: 92,
      text: 'Watch ad  · +3',
      primary: true,
      size: 34,
      icon: (ig) => drawDrumstick(ig, 200, 0, 40),
      onTap: () => {
        ad.setEnabled(false);
        void showRewardedAd().then((ok) => {
          if (ok) store.rewardAd();
          this.chip?.bump();
          ad.setEnabled(true);
          this.updateEmptyCard();
        });
      },
    });
    this.emptyTimer = label(this, 0, 112, '', { size: 24, color: palette().css.muted });
    this.emptyCard = this.add.container(cx, cy, [g, title, sub, ad.root, this.emptyTimer]).setDepth(8);
    this.refreshEmptyTimer();
  }

  private refreshEmptyTimer(): void {
    const ms = store.msToNextDrumstick();
    this.emptyTimer?.setText(ms === null ? '' : `or wait · next one in ${formatCountdown(ms)}`);
  }

  // ---------------------------------------------------------------- overlays

  private showIntro(g: GimmickId): void {
    this.phase = 'intro';
    const info = GIMMICK_INFO[g];
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const parts: Phaser.GameObjects.GameObject[] = [scrim(this, GAME_WIDTH, GAME_HEIGHT)];
    const card = this.add.graphics();
    drawCard(card, cx, cy, 600, 560);
    parts.push(card);
    parts.push(label(this, cx, cy - 214, 'NEW GIMMICK', { size: 24, color: palette().css.muted }));
    // 기믹 그림
    const art = this.add.graphics();
    const ax = cx;
    const ay = cy - 90;
    if (g === 'trampoline' || g === 'straw' || g === 'fence') {
      drawBlock(art, { x: ax - 120, y: ay - 22, w: 240, h: 44, type: g });
      parts.push(art);
    } else if (g === 'portal') {
      parts.push(createPortal(this, ax - 90, ay, 'A'), createPortal(this, ax + 90, ay, 'B'));
    } else if (g === 'corn') {
      parts.push(createCorn(this, ax - 10, ay).setScale(1.6));
    } else {
      parts.push(createFox(this, ax, ay + 10).setScale(1.4));
    }
    parts.push(label(this, cx, cy + 20, info.title, { size: 46 }));
    parts.push(label(this, cx, cy + 104, info.text, { size: 28, bold: false }).setLineSpacing(8));
    const ok = button(this, {
      x: cx,
      y: cy + 210,
      w: 300,
      h: 84,
      text: 'Got it!',
      primary: true,
      onTap: () => {
        store.markIntroSeen(g);
        this.introLayer?.destroy();
        this.introLayer = null;
        this.phase = 'ready';
        this.updateEmptyCard();
      },
    });
    parts.push(ok.root);
    this.introLayer = this.add.container(0, 0, parts).setDepth(20);
  }

  private showPause(): void {
    if (this.pauseLayer || this.phase === 'hatching') return;
    this.paused = true;
    this.cancelAim();
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const card = this.add.graphics();
    drawCard(card, cx, cy, 560, 640);
    const close = () => {
      this.pauseLayer?.destroy();
      this.pauseLayer = null;
      this.paused = false;
    };
    const items: Phaser.GameObjects.GameObject[] = [
      scrim(this, GAME_WIDTH, GAME_HEIGHT),
      card,
      label(this, cx, cy - 236, 'Paused', { size: 48 }),
      button(this, { x: cx, y: cy - 120, w: 440, h: 92, text: 'Resume', primary: true, size: 34, onTap: close }).root,
      button(this, { x: cx, y: cy - 4, w: 440, h: 84, text: 'Retry', onTap: () => this.restartStage() }).root,
      button(this, { x: cx, y: cy + 104, w: 440, h: 84, text: 'Stages', onTap: () => this.scene.start('StageSelect', { focusId: this.stage.id }) })
        .root,
      button(this, {
        x: cx,
        y: cy + 212,
        w: 440,
        h: 84,
        text: 'Settings',
        onTap: () => this.scene.start('Settings', { returnTo: 'Game', returnData: { stageId: this.stage.id } }),
      }).root,
    ];
    this.pauseLayer = this.add.container(0, 0, items).setDepth(30);
  }

  // ---------------------------------------------------------------- input

  private cancelAim(): void {
    if (this.phase !== 'aiming') return;
    this.aimDir = null;
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    this.phase = 'ready';
  }

  private onPointerDown(p: Phaser.Input.Pointer): void {
    if (this.paused) return;
    if (this.phase === 'hatching') {
      this.hatchSkip?.();
      return;
    }
    if (this.phase !== 'ready') return;
    if (p.y < ARENA.y - 20) return; // 상단 HUD 영역은 조준 시작 안 함
    if (!store.canLaunch()) return; // 닭다리 0개: 광고 카드가 떠 있음
    this.phase = 'aiming';
    this.aimDir = null;
    this.aimAt(vec(p.x, p.y)); // 누르는 순간부터 조준 (닭 → 손가락 방향)
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (this.phase !== 'aiming' || this.paused) return;
    this.aimAt(vec(p.x, p.y));
  }

  /** 닭(고정 시작점)에서 손가락 쪽으로 발사 방향을 정한다 (GDD 7.3) */
  private aimAt(finger: Vec2): void {
    const toFinger = sub(finger, this.stage.launch);
    if (length(toFinger) < CANCEL_RADIUS) {
      this.aimDir = null;
      this.drawAim(finger, null);
      return;
    }
    this.aimDir = toFinger;
    this.henFace.setRotation(Math.atan2(toFinger.y, toFinger.x));
    const path = previewPath(this.world, this.stage.launch, toFinger, this.bounceLimit(), this.broken);
    this.drawAim(finger, path);
  }

  private onPointerUp(): void {
    if (this.phase !== 'aiming') return;
    const dir = this.aimDir;
    this.aimDir = null;
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    // 취소이거나 닭다리가 없으면 발사하지 않음 (취소는 닭다리 소모 없음)
    if (!dir || !store.spendForLaunch()) {
      this.phase = 'ready';
      this.updateEmptyCard();
      return;
    }
    this.chip?.bump();
    this.shots += 1;
    this.flight = createFlight(this.stage.launch, dir, this.bounceLimit(), this.tuning.params, this.broken);
    this.accumulator = 0;
    this.phase = 'flying';
    this.updateHud(this.bounceLimit());
  }

  private drawAim(finger: Vec2, path: PreviewPath | null): void {
    const g = this.previewGfx;
    const t = palette();
    g.clear();
    this.bounceLabels.forEach((l) => l.setVisible(false));
    const hen = this.stage.launch;

    // 취소 영역: 닭 주변 원. 손가락이 안에 있으면 진하게 (여기서 떼면 취소)
    const inCancel = path === null;
    g.fillStyle(t.muted, inCancel ? 0.25 : 0.08).fillCircle(hen.x, hen.y, CANCEL_RADIUS);
    g.lineStyle(3, t.muted, inCancel ? 0.9 : 0.4).strokeCircle(hen.x, hen.y, CANCEL_RADIUS);
    // 손가락 위치
    g.fillStyle(COLORS.accent, 0.25).fillCircle(finger.x, finger.y, 30);
    g.lineStyle(4, COLORS.aimPath, 0.8).strokeCircle(finger.x, finger.y, 30);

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
          const k = count === 0 ? 0 : i / count;
          const alpha = isTail ? baseAlpha * (1 - k) : baseAlpha;
          g.fillStyle(COLORS.aimPath, alpha).fillCircle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 7);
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
      g.lineStyle(6, t.warning);
      g.lineBetween(end.x - 16, end.y - 16, end.x + 16, end.y + 16);
      g.lineBetween(end.x - 16, end.y + 16, end.x + 16, end.y - 16);
    }
  }

  // ---------------------------------------------------------------- flight

  override update(_time: number, deltaMs: number): void {
    this.chip?.refresh();
    if (this.emptyCard) {
      this.refreshEmptyTimer();
      if (store.canLaunch()) this.updateEmptyCard(); // 시간 충전으로 다시 발사 가능
    }
    if (this.paused || this.phase !== 'flying' || !this.flight) return;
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
        const corn = this.cornObjects[ev.index];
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
    this.phase = 'hatching'; // 사라지는 동안 입력 막기 (아래 resetHen에서 ready로)
    this.flight = null;
    this.hen.setPosition(at.x, at.y);
    this.tweens.add({
      targets: this.hen,
      alpha: 0,
      scale: 0.4,
      duration: 260,
      onComplete: () => this.resetHen(),
    });
  }

  /** 클리어: 기록 저장 → 부화 연출(약 1.5초, 탭하면 건너뛰기) → 결과 화면 (GDD 7.5) */
  private onCleared(): void {
    this.applyBreaks();
    this.phase = 'hatching';
    if (this.flight) this.hen.setPosition(this.flight.pos.x, this.flight.pos.y);
    this.flight = null;
    const res = store.recordClear(this.stage.id, this.shots);
    const data: ResultData = {
      stageId: this.stage.id,
      shots: this.shots,
      stars: res.stars,
      firstClear: res.firstClear,
      improved: res.improved,
      reward: res.reward,
    };
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      this.scene.start('Result', data);
    };
    this.hatchSkip = finish;

    const { x, y } = this.stage.egg;
    const side = x > GAME_WIDTH / 2 ? -1 : 1;
    this.tweens.chain({
      targets: this.egg,
      tweens: [
        { angle: -10, duration: 90, yoyo: true, repeat: 2 },
        { angle: 10, duration: 90, yoyo: true, repeat: 1 },
        {
          scale: 0,
          duration: 140,
          onComplete: () => {
            const chick = createChick(this, x, y).setScale(0).setDepth(4);
            this.tweens.add({ targets: chick, scale: 1, duration: 260, ease: 'Back.Out' });
            this.tweens.add({ targets: this.hen, x: x + side * 90, y: y + 10, angle: 0, duration: 320, ease: 'Sine.Out' });
            this.henFace.setRotation(side > 0 ? Math.PI : 0);
            this.time.delayedCall(800, finish);
          },
        },
      ],
    });
  }
}
