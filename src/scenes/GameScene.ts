import Phaser from 'phaser';
import { preloadRewardedAd, showRewardedAd } from '../ads';
import { beginStage, countShot, currentRun, endStage, setUserProperty, track } from '../analytics/analytics';
import type { PathSource } from '../analytics/events';
import { flag } from '../analytics/stageRun';
import { audio } from '../audio/audio';
import { COLORS, CSS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import {
  FIXED_DT,
  createFlight,
  previewBouncesFor,
  previewDropAt,
  previewPath,
  starBounces,
  step,
  type Flight,
  type FlightEvent,
  type PreviewPath,
} from '../core/sim';
import { ARENA, HEN_RADIUS, buildWorld, type GimmickId, type StageDef, type World, portalPairAt } from '../core/stage';
import { length, sub, vec, type Vec2 } from '../core/vector';
import { formatCountdown } from '../meta/goldenFeed';
import { PATH_ITEM, pathItemUseful, previewWithItem, shouldSuggestPathItem } from '../meta/pathItem';
import { farmIntroAt, isCleared, maxCleared, starsForBounces, type Stars } from '../meta/progress';
import { store } from '../meta/store';
import { USES_GOLDEN_FEED } from '../platform';
import { STAGES } from '../stages/catalog';
import { PLAYTEST, backToEditor } from '../playtest';
import { layoutKey } from '../stages/stageFile';
import { t as tr, tn } from '../i18n';
import { onBack } from '../native';
import { passAvailable } from '../purchases';
import { areaTint, palette } from '../theme';
import { readTuning, type Tuning } from '../tuning';
import { areaOf, drawBackdrop, drawSurround } from '../ui/backdrop';
import { createChick, createCorn, createEgg, createFlower, createFox, createHen, createVineLeaf, createPortal, createSnowCoat, createSnowPile, createSnowman, drawBlock, drawCurve, drawEggCrack, drawVineDoor, portalColor, type HenFigure } from '../ui/figures';
import { button, drawCard, drawGoldenFeed, drawStar, goldenFeedChip, fitWidth, icons, label, scrim, type GoldenFeedChip } from '../ui/widgets';
import { createFarmIntro } from '../ui/farm';
import { createPassCard } from '../ui/passCard';
import { fitCamera, type View } from '../ui/viewport';
import type { ResultData } from './ResultScene';

/**
 * 닭(발사 위치)에서 이 거리 안이면 조준하지 않고, 여기서 손을 떼면 발사 취소 (GDD 7.3).
 * 닭에 너무 가까우면 방향이 크게 흔들리기 때문이기도 하다.
 */
const CANCEL_RADIUS = 80;
const DOT_SPACING = 28;
const SEGMENT_ALPHA = [1, 0.72, 0.48, 0.3];
/** 경로보기 아이템으로 끝까지 그릴 때: 천천히 흐려지고 이 값 아래로는 내려가지 않는다 */
const FULL_PATH_FADE = 0.08;
const FULL_PATH_MIN_ALPHA = 0.5;

/** 새 기믹 소개 팝업 문구 (GDD 7.1) */
const gimmickInfo = (g: GimmickId) => ({
  title: tr(`gimmick.${g}.title`),
  text: tr(`gimmick.${g}.text`),
});

/** ★2 구간 점 색 (스테이지 선택 화면의 ★2 후광과 같은 은색) */
const SILVER = 0xc9ced6;

const V = (x: number, y: number) => new Phaser.Math.Vector2(x, y);

/** 꽃 스위치 연출 시간 (ms): 덩굴이 풀리는 시간 · 그동안 비행을 멈추는 시간 · 다시 자라는 시간 */
const VINE_UNWIND_MS = 650;
const VINE_HOLD_MS = 360;
const VINE_GROW_MS = 420;
/** 비행 중 두 번째부터의 여닫힘: 덩굴이 빠르게 움직인다 */
const VINE_TOGGLE_MS = 160;
/** 두 번째부터의 멈춤: 덩굴이 다 움직인 것을 보고 다시 날아간다 */
const VINE_TOGGLE_HOLD_MS = 200;

type Phase = 'intro' | 'ready' | 'aiming' | 'flying' | 'hatching';

export interface GameData {
  readonly stageId: number;
  /** 경로보기 아이템을 이번 판에 쓰고 있는지 (다시하기 · 설정 왕복에도 유지, GDD 4.3.1) */
  readonly pathItem?: boolean;
  /** 연속 실패 수 (경로보기 제안용) */
  readonly failStreak?: number;
  /** 이 스테이지에서 경로보기 제안을 이미 띄웠는지 (한 스테이지에 한 번만) */
  readonly pathSuggested?: boolean;
}

/** 인게임: 조준 · 점선 미리보기 · 비행 · 기믹 · 황금모이 소모 · 클리어 연출 */
export class GameScene extends Phaser.Scene {
  private tuning!: Tuning;
  private stage!: StageDef;
  private world!: World;
  private phase: Phase = 'ready';
  private paused = false;
  private flight: Flight | null = null;
  private accumulator = 0;
  private shots = 0;
  /** 이번 비행에서 부서진 울타리 (비행이 끝나면 복원, GDD 4.2.1-2) */
  private broken: number[] = [];

  private aimDir: Vec2 | null = null;

  /** 경로보기 아이템 사용 중 (이 스테이지 한 판 동안, GDD 4.3.1) */
  private pathActive = false;
  /** 이 판의 연속 실패 수. 제안을 보여주면 0으로 돌아간다 */
  private failStreak = 0;
  private pathSuggested = false;
  private pathBtn: Phaser.GameObjects.Container | null = null;
  private pathBtnKey = '';
  private pathCard: Phaser.GameObjects.Container | null = null;
  private pathCardTimer: Phaser.GameObjects.Text | null = null;
  /** 카드를 만들 때의 보유 수 (광고 카드가 떠 있는 동안 충전되면 다시 그림) */
  private pathCardCount = 0;
  private pathCardAdFree = false;
  private pathCardRebuild: (() => void) | null = null;

  private stageLayer!: Phaser.GameObjects.Graphics;
  /** 울타리만 따로 그린다 (부서지고 복원될 때 이 층만 다시 그림) */
  private fenceLayer!: Phaser.GameObjects.Graphics;
  private gimmickObjects: Phaser.GameObjects.GameObject[] = [];
  private cornObjects: Phaser.GameObjects.Container[] = [];
  private foxObjects: Phaser.GameObjects.Container[] = [];
  private snowObjects: Phaser.GameObjects.Container[] = [];
  private flowerObjects: Phaser.GameObjects.Container[] = [];
  /** 이번 비행에서 꽃 스위치를 지나 덩굴 문이 열렸는지 */
  private vinesOpen = false;
  /** 이번 발사에서 덩굴 연출 멈춤을 이미 보여줬는지 */
  private vineHeld = false;
  /** 덩굴 문이 풀린 정도 (0 닫힘 ~ 1 모두 풀려 사라짐). 풀리고 다시 자라는 연출 때 바뀐다 */
  private vineState = { open: 0 };
  private vineLayer!: Phaser.GameObjects.Graphics;
  /** 꽃 스위치를 지난 직후 비행을 잠깐 멈춰 덩굴이 풀리는 모습을 보여주는 남은 시간 (ms) */
  private holdMs = 0;
  /** 이번 비행에서 여우 자리에 세운 눈사람 */
  private snowmanObjects: Phaser.GameObjects.Container[] = [];
  /** 엄마닭이 입은 눈옷 (입었을 때만 보인다) */
  private snowCoat: Phaser.GameObjects.Graphics[] = [];
  private previewGfx!: Phaser.GameObjects.Graphics;
  private bounceLabels: Phaser.GameObjects.Text[] = [];
  private hen!: Phaser.GameObjects.Container;
  private henFigure!: HenFigure;
  private egg!: Phaser.GameObjects.Container;
  private shotsText!: Phaser.GameObjects.Text;
  private dotsGfx!: Phaser.GameObjects.Graphics;
  /** 튕김 점 옆에 지금 받을 별 (GDD 7.2) */
  private tierGfx!: Phaser.GameObjects.Graphics;
  private shownTier: Stars | null = null;
  private chip: GoldenFeedChip | null = null;
  private emptyCard: Phaser.GameObjects.Container | null = null;
  private emptyTimer: Phaser.GameObjects.Text | null = null;
  private pauseLayer: Phaser.GameObjects.Container | null = null;
  private introLayer: Phaser.GameObjects.Container | null = null;
  private hatchSkip: (() => void) | null = null;
  /** 일시정지 창 닫기 (열려 있을 때만) */
  private pauseClose: (() => void) | null = null;
  /** 화면 좌우 가장자리에 붙는 HUD (창 크기가 바뀌면 다시 붙인다) */
  private edgeItems: { obj: Phaser.GameObjects.Container; side: 'left' | 'right'; inset: number }[] = [];

  constructor() {
    super('Game');
  }

  init(data: Partial<GameData>): void {
    const id = data.stageId ?? 1;
    // 편집기 테스트는 초안을 경로보기 상태로 (아이템 보유 수와 무관)
    this.stage = PLAYTEST?.stage ?? STAGES.find((s) => s.id === id) ?? STAGES[0]!;
    this.pathActive = PLAYTEST?.stage ? true : data.pathItem === true;
    this.failStreak = data.failStreak ?? 0;
    this.pathSuggested = data.pathSuggested === true;
  }

  create(): void {
    audio.setTrack('game');
    // 같은 인스턴스가 다시 쓰이므로 (재시작 · 테마 변경) 이전 상태를 비운다
    this.pauseClose = null;
    onBack(this, () => {
      if (this.pauseClose) this.pauseClose();
      else if (this.phase !== 'intro') this.showPause();
    });
    this.bounceLabels = [];
    this.gimmickObjects = [];
    this.cornObjects = [];
    this.snowmanObjects = [];
    this.chip = null;
    this.emptyCard = null;
    this.emptyTimer = null;
    this.pathBtn = null;
    this.pathBtnKey = '';
    this.pathCard = null;
    this.pathCardTimer = null;
    this.pathCardRebuild = null;
    this.pauseLayer = null;
    this.introLayer = null;
    this.hatchSkip = null;
    this.paused = false;
    this.flight = null;
    this.accumulator = 0;
    this.aimDir = null;
    this.shots = 0;
    this.broken = [];
    this.vinesOpen = false;
    this.vineHeld = false;
    this.vineState = { open: 0 };
    this.holdMs = 0;
    this.edgeItems = [];

    // 진행 중인 판이 날아가지 않게, 창 크기가 바뀌면 다시 시작하지 않고 카메라와 가장자리 HUD만 옮긴다
    // 바깥 장식도 넓어진 화면에 맞춰 다시 그린다 (GDD 8.4)
    const area = areaOf(this.stage.id);
    const surround = this.add.graphics();
    const v = fitCamera(this, (nv) => {
      drawSurround(surround, area, this.stage.id, nv);
      this.placeEdges(nv);
    });
    drawSurround(surround, area, this.stage.id, v);
    this.cameras.main.setBackgroundColor(areaTint(area).background);
    this.tuning = readTuning();
    this.world = buildWorld(this.stage);
    this.stageLayer = this.add.graphics();
    this.fenceLayer = this.add.graphics();
    this.vineLayer = this.add.graphics();
    this.drawStage();
    this.drawVines();
    this.egg = createEgg(this, this.stage.egg.x, this.stage.egg.y);
    this.previewGfx = this.add.graphics().setDepth(5);
    const hen = createHen(this);
    this.hen = hen.root.setDepth(4);
    this.henFigure = hen;
    const coat = createSnowCoat(this);
    hen.root.addAt(coat.back, 0);
    hen.root.add(coat.front);
    this.snowCoat = [coat.back, coat.front];
    this.createHud();
    this.placeEdges(v);
    if (!PLAYTEST) beginStage(this.stage.id, layoutKey(this.stage), this.basePreview(), isCleared(store.progress, this.stage.id));

    this.input.on('pointerdown', this.onPointerDown, this);
    this.input.on('pointermove', this.onPointerMove, this);
    this.input.on('pointerup', this.onPointerUp, this);
    this.input.on('pointerupoutside', this.onPointerUp, this);

    this.resetHen();
    const g = this.stage.newGimmick;
    const drop = previewDropAt(this.stage.id);
    const farm = farmIntroAt(this.stage.id);
    // 테스트는 안내 카드를 건너뛴다 (본 기록을 남기지 않는다)
    if (PLAYTEST) this.showPlaytestBadge();
    else if (farm !== null && !store.progress.seenFarms.includes(farm)) this.showFarmIntro(farm);
    else if (g && !store.progress.seenIntros.includes(g)) this.showIntro(g);
    else if (drop !== null && !isCleared(store.progress, this.stage.id)) this.showPreviewDrop(drop);
    else this.showGoal();
  }

  /** 편집기 테스트 중임을 늘 알린다 (원본 스테이지와 헷갈리지 않게) */
  private showPlaytestBadge(): void {
    // 아래쪽 튕김 표시보다 밑
    const y = ARENA.y + ARENA.h + 145;
    const t = label(this, GAME_WIDTH / 2, y, `테스트 · ${this.stage.id}번 편집본 · 저장 안 됨`, { size: 26, maxWidth: 620 }).setDepth(40);
    const g = this.add.graphics().setDepth(39);
    drawCard(g, GAME_WIDTH / 2, y, t.displayWidth + 48, 52, palette().surface, 26, 3);
  }

  /** 편집기 테스트의 클리어: 결과 화면 대신 (결과 화면은 원본 스테이지와 다음 판으로 이어진다) */
  private showPlaytestResult(bounces: number, stars: Stars): void {
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const card = this.add.graphics();
    drawCard(card, cx, cy, 560, 460);
    this.add
      .container(0, 0, [
        scrim(this),
        card,
        label(this, cx, cy - 150, `클리어! ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`, { size: 48, maxWidth: 500 }),
        label(this, cx, cy - 70, `별 기준 튕김 ${bounces}번 (원본 ★3 기준 ${this.stage.designMinBounces}번 이하)`, { size: 24, maxWidth: 500 }),
        button(this, { x: cx, y: cy + 30, w: 440, h: 92, text: '다시 하기', primary: true, size: 34, onTap: () => this.restartStage() }).root,
        button(this, { x: cx, y: cy + 144, w: 440, h: 84, text: '편집기로', onTap: backToEditor }).root,
      ])
      .setDepth(50);
  }

  /** HUD를 화면 가장자리에서 inset만큼 안쪽에 둔다 */
  private pinEdge(obj: Phaser.GameObjects.Container, side: 'left' | 'right', inset: number): void {
    this.edgeItems.push({ obj, side, inset });
  }

  private placeEdges(v: View): void {
    for (const { obj, side, inset } of this.edgeItems) obj.setX(side === 'left' ? v.left + inset : v.right - inset);
  }

  private bounceLimit(): number {
    return this.tuning.bounceOverride ?? this.stage.bounceLimit;
  }

  /** 기본 점선 미리보기 튕김 수 (GDD 5.2: 스테이지 구간별로 3 → 2 → 1) */
  private basePreview(): number {
    return this.tuning.previewOverride ?? previewBouncesFor(this.stage.id);
  }

  /** 지금 점선 미리보기 튕김 수 (경로보기 아이템을 쓰면 3, GDD 4.3.1) */
  private previewBounces(): number {
    return previewWithItem(this.basePreview(), this.pathActive);
  }

  /** 경로보기를 쓸 수 있는 판인지: 앱이고, 기본 미리보기가 3보다 짧을 때만 (1~10스테이지는 효과가 없어 숨김) */
  private pathUsable(): boolean {
    return USES_GOLDEN_FEED && pathItemUseful(this.basePreview());
  }

  /** 다시 시작해도 이어지는 이번 판 상태 */
  private carry(): GameData {
    return { stageId: this.stage.id, pathItem: this.pathActive, failStreak: this.failStreak, pathSuggested: this.pathSuggested };
  }

  /**
   * 테마 · 언어가 바뀌면 restartActiveScenes가 처음 시작할 때의 data로 장면을 다시 시작한다.
   * 이미 쓴 경로보기가 사라지지 않게, 판 상태가 바뀔 때마다 그 data도 맞춰 둔다
   */
  private syncCarry(): void {
    this.sys.settings.data = this.carry();
  }

  private restartStage(): void {
    this.scene.restart(this.carry());
  }

  private resetHen(): void {
    const { launch } = this.stage;
    this.flight = null;
    this.phase = this.introLayer ? 'intro' : 'ready';
    this.hen.setPosition(launch.x, launch.y).setAlpha(1).setScale(1);
    this.henFigure.resetLook();
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    // 부서진 울타리는 비행이 끝나면 복원된다
    if (this.broken.length > 0) {
      this.broken = [];
      this.drawFences();
      this.fenceLayer.setAlpha(0);
      this.tweens.add({ targets: this.fenceLayer, alpha: 1, duration: 220 });
    }
    // 덩굴 문이 열린 채 비행이 끝나면 다시 닫힌다
    if (this.vinesOpen) {
      this.vinesOpen = false;
      this.growVines();
    }
    this.vineHeld = false;
    this.holdMs = 0;
    this.flowerObjects.forEach((o) => o.setVisible(true).setScale(1));
    // 옥수수는 발사마다 다시 나타난다
    this.cornObjects.forEach((o) => o.setVisible(true).setScale(1));
    // 눈옷 · 눈더미 · 눈사람도 발사마다 처음으로 돌아간다
    this.wearSnow(false);
    this.snowObjects.forEach((o) => o.setVisible(true).setScale(1));
    this.foxObjects.forEach((o) => o.setVisible(true));
    this.snowmanObjects.forEach((o) => {
      this.tweens.killTweensOf(o);
      o.destroy();
    });
    this.snowmanObjects = [];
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
    this.foxObjects = [];
    this.snowObjects = [];
    this.flowerObjects = [];

    const area = areaOf(this.stage.id);
    g.fillStyle(areaTint(area, t).playfield).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    drawBackdrop(g, area, this.stage.id);
    g.lineStyle(12, t.wall).strokeRect(ARENA.x - 6, ARENA.y - 6, ARENA.w + 12, ARENA.h + 12);
    this.stage.blocks.forEach((b) => {
      if (b.type !== 'fence' && b.type !== 'vine') drawBlock(g, b);
    });
    this.drawFences();
    this.stage.curves.forEach((cv) => drawCurve(g, cv));
    g.lineStyle(3, t.launchRing).strokeCircle(this.stage.launch.x, this.stage.launch.y, HEN_RADIUS + 10);

    this.stage.portals.forEach((p, i) => {
      this.gimmickObjects.push(createPortal(this, p.a.x, p.a.y, i), createPortal(this, p.b.x, p.b.y, i));
    });
    this.stage.corns.forEach((c) => {
      const corn = createCorn(this, c.x, c.y);
      this.cornObjects.push(corn);
      this.gimmickObjects.push(corn);
    });
    this.stage.foxes.forEach((f) => {
      const fox = createFox(this, f.x, f.y);
      this.foxObjects.push(fox);
      this.gimmickObjects.push(fox);
    });
    this.stage.snows.forEach((s) => {
      const pile = createSnowPile(this, s.x, s.y);
      this.snowObjects.push(pile);
      this.gimmickObjects.push(pile);
    });
    this.stage.flowers.forEach((f) => {
      const flower = createFlower(this, f.x, f.y);
      this.flowerObjects.push(flower);
      this.gimmickObjects.push(flower);
    });
  }

  private wearSnow(on: boolean): void {
    this.snowCoat.forEach((g) => g.setVisible(on));
  }

  private drawFences(): void {
    const g = this.fenceLayer;
    g.clear();
    this.stage.blocks.forEach((b, i) => {
      if (b.type === 'fence' && !this.broken.includes(i)) drawBlock(g, b);
    });
  }

  // ---------------------------------------------------------------- HUD

  private createHud(): void {
    const t = palette();
    const pause = button(this, { x: 70, y: 96, w: 84, h: 84, icon: icons.pause, ariaLabel: tr('common.pause'), onTap: () => this.showPause() });
    this.pinEdge(pause.root, 'left', 70);

    const pill = this.add.graphics();
    const stageLabel = label(this, GAME_WIDTH / 2, 84, tr('game.stage', { n: this.stage.id }), { size: 34, color: '#FFF4E0', maxWidth: 300 });
    const pw = stageLabel.displayWidth + 48;
    pill.fillStyle(0x6b4423).fillRoundedRect(GAME_WIDTH / 2 - pw / 2, 84 - 32, pw, 64, 32);
    if (t.name === 'dark') pill.lineStyle(4, t.wall).strokeRoundedRect(GAME_WIDTH / 2 - pw / 2, 84 - 32, pw, 64, 32);
    this.shotsText = label(this, GAME_WIDTH / 2, 140, '', { size: 24, color: t.css.muted });

    if (USES_GOLDEN_FEED) {
      this.chip = goldenFeedChip(this, GAME_WIDTH - 104, 84);
      this.pinEdge(this.chip.root, 'right', 104);
    } else {
      const retry = button(this, {
        x: GAME_WIDTH - 70,
        y: 96,
        w: 84,
        h: 84,
        icon: icons.retry,
        ariaLabel: tr('common.retry'),
        onTap: () => this.restartStage(),
      });
      this.pinEdge(retry.root, 'right', 70);
    }

    this.dotsGfx = this.add.graphics();
    this.tierGfx = this.add.graphics();
    this.shownTier = null;
    label(this, GAME_WIDTH / 2, ARENA.y + ARENA.h + 92, tr('game.bounces'), { size: 22, maxWidth: 400 });

    if (this.pathUsable()) {
      this.pathBtn = this.add.container(70, ARENA.y + ARENA.h + 60).setDepth(7);
      this.pinEdge(this.pathBtn, 'left', 70);
      this.refreshPathButton();
    }

    if (this.tuning.active) {
      const p = this.tuning.params;
      const n = this.tuning.bounceOverride;
      const pv = this.tuning.previewOverride;
      label(
        this,
        GAME_WIDTH / 2,
        GAME_HEIGHT - 26,
        `speed ${p.launchSpeed} · decay ${p.decay} · min ${p.minSpeed}${n === null ? '' : ` · n ${n}`}${pv === null ? '' : ` · preview ${pv}`}`,
        { size: 18, bold: false, color: t.css.muted },
      );
    }
  }

  /**
   * 튕김 점 + 별 구간 (GDD 7.2). 점은 오른쪽부터 꺼진다.
   * 오른쪽 B개(+ 먹은 옥수수)는 금색: 다 써도 ★3. 그다음 1개는 은색: 쓰면 ★2. 나머지는 ★1 구간.
   * 남은 점 수 ≥ N − B 이면 ★3 (= 별점 튕김 수 ≤ B, 옥수수를 먹어도 경계 위치는 그대로).
   */
  private updateHud(remaining: number, limit: number = this.bounceLimit()): void {
    this.shotsText.setText(tr('game.shots', { n: this.shots }));
    const g = this.dotsGfx;
    const t = palette();
    g.clear();
    const gap = 46;
    const y = ARENA.y + ARENA.h + 50;
    const x0 = GAME_WIDTH / 2 - ((limit - 1) * gap) / 2;
    const gold = this.bounceLimit() - this.stage.designMinBounces;
    for (let i = 0; i < limit; i++) {
      const x = x0 + i * gap;
      const zone = i >= gold ? COLORS.gold : i === gold - 1 ? SILVER : t.dotFill;
      if (i < remaining) g.fillStyle(zone).fillCircle(x, y, 15);
      else if (zone !== t.dotFill) g.lineStyle(3, zone, 0.8).strokeCircle(x, y, 9);
      g.lineStyle(5, i < remaining ? t.edge : t.off).strokeCircle(x, y, 15);
    }
    const tier: Stars = remaining >= gold ? 3 : remaining >= gold - 1 ? 2 : 1;
    this.drawTier(tier);
  }

  /** 지금 받을 별 3개 (튕김 점 오른쪽). 별이 줄어들면 살짝 튄다 */
  private drawTier(tier: Stars): void {
    // 별 묶음 가운데를 원점으로 두고 그려야 크기 트윈이 제자리에서 튄다
    const g = this.tierGfx.setPosition(GAME_WIDTH - 94, ARENA.y + ARENA.h + 50);
    g.clear();
    for (let i = 0; i < 3; i++) drawStar(g, (i - 1) * 34, 0, 15, i < tier);
    if (this.shownTier !== null && tier < this.shownTier) {
      this.tweens.add({ targets: g, scale: { from: 1.06, to: 1 }, duration: 160, ease: 'Back.Out' });
    }
    this.shownTier = tier;
  }

  /** 스테이지 시작: ★3 기준을 잠깐 보여준다 (GDD 7.2) */
  private showGoal(): void {
    const cx = GAME_WIDTH / 2;
    const cy = ARENA.y + 70;
    const text = label(this, cx + 62, cy, tn('stars.goal', this.stage.designMinBounces), { size: 28, maxWidth: 440 }).setDepth(40);
    const w = text.displayWidth + 180;
    const g = this.add.graphics().setDepth(39);
    drawCard(g, cx, cy, w, 76, palette().surface, 38, 4);
    const left = cx + 62 - text.displayWidth / 2 - 104;
    for (let i = 0; i < 3; i++) drawStar(g, left + i * 34, cy, 15, true);
    this.tweens.add({ targets: [text, g], alpha: 0, delay: 2600, duration: 400, onComplete: () => { text.destroy(); g.destroy(); } });
  }

  // ---------------------------------------------------------------- goldenFeed

  /** 황금모이가 0개면 발사 위치에 광고 버튼 + 충전 타이머 (GDD 7.4) */
  private updateEmptyCard(): void {
    const show = USES_GOLDEN_FEED && this.phase === 'ready' && !store.canLaunch();
    if (!show) {
      this.emptyCard?.destroy();
      this.emptyCard = null;
      this.emptyTimer = null;
      return;
    }
    if (this.emptyCard) return;
    preloadRewardedAd();
    const cx = GAME_WIDTH / 2;
    // 프리패스를 팔 수 있으면 카드 아래에 보조 버튼 한 줄을 더한다
    const upsell = passAvailable();
    const run = currentRun();
    if (run && !run.emptyCardSeen) {
      run.emptyCardSeen = true;
      track('feed_empty_card', { stage: this.stage.id, pass_offer: flag(upsell) });
    }
    const cy = this.stage.launch.y - (upsell ? 300 : 240);
    const g = this.add.graphics();
    drawCard(g, 0, upsell ? 45 : 0, 620, upsell ? 390 : 300);
    const title = label(this, 0, -96, tr('game.empty.title'), { size: 38, maxWidth: 560 });
    const sub = label(this, 0, -50, tr('game.empty.sub'), { size: 26, color: palette().css.muted, maxWidth: 560 });
    const ad = button(this, {
      x: 0,
      y: 30,
      w: 540,
      h: 92,
      text: tr('game.empty.ad'),
      textWidth: 380,
      primary: true,
      size: 34,
      icon: (ig) => drawGoldenFeed(ig, 230, 0, 40),
      onTap: () => {
        ad.setEnabled(false);
        void showRewardedAd('feed').then((res) => {
          if (res === 'rewarded') store.rewardAd();
          else if (res === 'failed') this.toast(tr('game.empty.adFailed'));
          this.chip?.bump();
          ad.setEnabled(true);
          this.updateEmptyCard();
        });
      },
    });
    this.emptyTimer = label(this, 0, 112, '', { size: 24, color: palette().css.muted });
    this.emptyCard = this.add.container(cx, cy, [g, title, sub, ad.root, this.emptyTimer]).setDepth(8);
    if (upsell) {
      const pass = button(this, { x: 0, y: 180, w: 420, h: 68, text: tr('pass.upsell'), textWidth: 380, size: 26, onTap: () => this.showPassCard('feed') });
      this.emptyCard.add(pass.root);
    }
    this.refreshEmptyTimer();
  }

  /** 광고 프리패스 구매 카드 (GDD 9.7). 사용자가 버튼을 눌렀을 때만 띄운다 */
  private showPassCard(placement: 'feed' | 'path'): void {
    if (this.pauseClose) return;
    this.cancelAim();
    this.paused = true;
    const card = createPassCard(this, placement, () => {
      this.pauseClose = null;
      this.paused = false;
      this.chip?.bump();
      this.refreshPathButton();
      this.updateEmptyCard();
    });
    this.pauseClose = card.close;
  }

  private refreshEmptyTimer(): void {
    const ms = store.msToNextGoldenFeed();
    if (this.emptyTimer) fitWidth(this.emptyTimer.setText(ms === null ? '' : tr('game.empty.wait', { time: formatCountdown(ms) })), 560);
  }

  // ---------------------------------------------------------------- path view item (GDD 4.3.1)

  /** 왼쪽 아래 경로보기 버튼: 보유 수 배지, 사용 중이면 주황 */
  private refreshPathButton(): void {
    const root = this.pathBtn;
    if (!root) return;
    const n = store.pathItems();
    const key = `${this.pathActive}|${n}`;
    if (key === this.pathBtnKey) return;
    this.pathBtnKey = key;
    root.removeAll(true);
    const t = palette();
    const btn = button(this, {
      x: 0,
      y: 0,
      w: 84,
      h: 84,
      primary: this.pathActive,
      icon: icons.path,
      ariaLabel: tr('path.name'),
      onTap: () => {
        if (this.pathActive) this.toast(tr('path.on'), ARENA.y + 160);
        else if (this.phase === 'ready') this.showPathCard(false);
      },
    });
    root.add(btn.root);
    // 배지: 사용 중이면 체크, 아니면 보유 수
    const badge = this.add.graphics();
    const bx = 34;
    const by = -34;
    badge.fillStyle(this.pathActive ? COLORS.gold : n === 0 ? t.off : COLORS.accent).fillCircle(bx, by, 18);
    badge.lineStyle(4, t.edge).strokeCircle(bx, by, 18);
    root.add(badge);
    if (this.pathActive) {
      badge.lineStyle(5, COLORS.ink).beginPath();
      badge.moveTo(bx - 8, by).lineTo(bx - 2, by + 7).lineTo(bx + 9, by - 7).strokePath();
    } else {
      root.add(label(this, bx, by, String(n), { size: 22, color: CSS.ink }));
    }
  }

  /** 연속으로 실패하면 경로보기를 제안한다. 닫을 수 있고, 한 스테이지에 한 번만 (기획 원칙 2) */
  private maybeSuggestPath(): void {
    if (this.pathSuggested || this.pathActive || !this.pathUsable() || this.phase !== 'ready') return;
    if (!shouldSuggestPathItem(this.failStreak)) return;
    // 가진 것도 오늘 충전 횟수도 없으면 권할 것이 없다
    if (store.pathItems() === 0 && store.pathRefillsLeft() === 0) return;
    // 황금모이 0개면 황금모이 광고 카드가 떠 있으므로 제안하지 않는다 (다음 실패 때 다시 확인)
    if (!store.canLaunch()) return;
    this.failStreak = 0;
    this.pathSuggested = true;
    this.showPathCard(true);
  }

  /**
   * 경로보기 사용 카드. 보유하고 있으면 [사용하기], 없으면 즉시 충전 버튼
   * (일반: [광고 보고 사용], 광고 없음: [바로 충전해서 사용]. 하루 3회) + 충전 타이머.
   * suggest: 연속 실패로 띄운 제안이면 제목을 바꾼다
   */
  private showPathCard(suggest: boolean): void {
    if (this.pathCard || this.pathActive) return;
    this.cancelAim();
    this.paused = true;
    const source: PathSource = suggest ? 'suggest' : 'button';
    const items = store.pathItems();
    const left = store.pathRefillsLeft();
    track('path_card', { stage: this.stage.id, via: source, item_count: items, refills_left: left, pass_offer: flag(items === 0 && left > 0 && !store.adFree && passAvailable()) });
    const close = () => {
      this.pathCard?.destroy();
      this.pathCard = null;
      this.pathCardTimer = null;
      this.pathCardRebuild = null;
      this.pauseClose = null;
      this.paused = false;
    };
    // Android 뒤로 가기로 닫는 것도 [괜찮아요]와 같다
    this.pauseClose = () => {
      this.declinePath(source);
      close();
    };
    this.buildPathCard(suggest, close);
  }

  private declinePath(source: PathSource): void {
    const run = currentRun();
    if (run) run.pathDeclined = true;
    this.trackPathAction(source, 'close');
  }

  private trackPathAction(source: PathSource, action: 'use' | 'ad' | 'refill' | 'close' | 'pass'): void {
    track('path_card_action', { stage: this.stage.id, via: source, action });
  }

  private buildPathCard(suggest: boolean, close: () => void): void {
    this.pathCard?.destroy();
    const t = palette();
    const n = store.pathItems();
    this.pathCardCount = n;
    this.pathCardAdFree = store.adFree;
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const parts: Phaser.GameObjects.GameObject[] = [scrim(this)];
    const left = store.pathRefillsLeft();
    // 오늘 충전을 다 썼으면 프리패스를 사도 더 충전할 수 없으므로 권하지 않는다
    const upsell = n === 0 && left > 0 && !store.adFree && passAvailable();
    // 충전 안내 · 프리패스 버튼이 들어가면 카드가 아래로 길어진다
    const extra = n > 0 ? 0 : upsell ? 150 : 60;
    const card = this.add.graphics();
    drawCard(card, cx, cy + extra / 2, 600, 680 + extra);
    parts.push(card);

    // 그림: 끝까지 이어지는 지그재그 점선, 모든 튕김 번호, 끝에 알 도착 표시
    const art = this.add.graphics();
    const ay = cy - 230;
    const xs = [cx - 220, cx - 110, cx, cx + 110, cx + 220];
    const pts = xs.map((x, i) => vec(x, ay + (i % 2 === 0 ? 34 : -34)));
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const count = Math.floor(length(sub(b, a)) / DOT_SPACING);
      for (let i = 0; i <= count; i++) {
        const k = i / count;
        art.fillStyle(COLORS.aimPath, Math.max(FULL_PATH_MIN_ALPHA, 1 - s * FULL_PATH_FADE)).fillCircle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 6);
      }
    }
    parts.push(art);
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i]!;
      art.fillStyle(COLORS.aimPath).fillCircle(p.x, p.y, 20);
      art.lineStyle(4, COLORS.ink).strokeCircle(p.x, p.y, 20);
      parts.push(label(this, p.x, p.y, String(i), { size: 22, color: CSS.ink }));
    }
    const end = pts.at(-1)!;
    art.lineStyle(6, COLORS.gold).strokeCircle(end.x, end.y, 22);

    parts.push(fitWidth(label(this, cx, cy - 120, tr(suggest ? 'path.suggest' : 'path.title'), { size: 38 }).setLineSpacing(6), 540));
    parts.push(fitWidth(label(this, cx, cy - 30, tr('path.text'), { size: 26, bold: false }).setLineSpacing(8), 540));
    parts.push(label(this, cx, cy + 54, tr('path.left', { n, max: PATH_ITEM.max }), { size: 24, color: t.css.muted, maxWidth: 540 }));

    const source: PathSource = suggest ? 'suggest' : 'button';
    const activate = (how: 'owned' | 'ad' | 'pass') => {
      const run = currentRun();
      if (run) run.pathUsed = true;
      track('path_used', { stage: this.stage.id, via: source, how, refills_left: store.pathRefillsLeft() });
      close();
      this.pathActive = true;
      this.failStreak = 0;
      this.syncCarry();
      this.refreshPathButton();
      this.toast(tr('path.on'), ARENA.y + 160);
    };
    const later = button(this, {
      x: cx,
      y: cy + 270 + extra,
      w: 300,
      h: 72,
      text: tr('path.later'),
      size: 28,
      onTap: () => {
        this.declinePath(source);
        close();
      },
    });
    this.pathCardTimer = null;
    if (n > 0) {
      const use = button(this, {
        x: cx,
        y: cy + 150,
        w: 440,
        h: 88,
        text: tr('path.use'),
        primary: true,
        size: 34,
        onTap: () => {
          this.trackPathAction(source, 'use');
          if (store.usePathItem()) activate('owned');
        },
      });
      parts.push(use.root);
    } else {
      const adFree = store.adFree;
      if (left > 0) {
        if (!adFree) preloadRewardedAd();
        const refillAndUse = () => {
          if (store.refillPathItem() && store.usePathItem()) activate(adFree ? 'pass' : 'ad');
        };
        const refill = button(this, {
          x: cx,
          y: cy + 150,
          w: 440,
          h: 88,
          text: tr(adFree ? 'path.refill' : 'path.ad'),
          primary: true,
          size: 32,
          onTap: () => {
            this.trackPathAction(source, adFree ? 'refill' : 'ad');
            if (adFree) {
              refillAndUse();
              return;
            }
            refill.setEnabled(false);
            later.setEnabled(false);
            void showRewardedAd('path').then((res) => {
              refill.setEnabled(true);
              later.setEnabled(true);
              if (res === 'rewarded') refillAndUse();
              else if (res === 'failed') this.toast(tr('game.empty.adFailed'));
            });
          },
        });
        parts.push(refill.root);
        parts.push(label(this, cx, cy + 218, tr('path.refillsLeft', { n: left, max: PATH_ITEM.dailyRefills }), { size: 22, color: t.css.muted, maxWidth: 540 }));
      } else {
        parts.push(fitWidth(label(this, cx, cy + 160, tr('path.refillsOut'), { size: 30 }), 540));
      }
      this.pathCardTimer = label(this, cx, cy + (left > 0 ? 252 : 214), '', { size: 22, color: t.css.muted });
      parts.push(this.pathCardTimer);
      if (upsell) {
        const pass = button(this, {
          x: cx,
          y: cy + 314,
          w: 420,
          h: 68,
          text: tr('pass.upsell'),
          textWidth: 380,
          size: 26,
          onTap: () => {
            this.trackPathAction(source, 'pass');
            close();
            this.showPassCard('path');
          },
        });
        parts.push(pass.root);
      }
    }
    parts.push(later.root);
    this.pathCard = this.add.container(0, 0, parts).setDepth(25);
    this.refreshPathTimer();
    // 다시 그릴 때 쓰도록 기억
    this.pathCardRebuild = () => this.buildPathCard(suggest, close);
  }

  private refreshPathTimer(): void {
    if (!this.pathCardTimer) return;
    const ms = store.msToNextPathItem();
    fitWidth(this.pathCardTimer.setText(ms === null ? '' : tr('path.wait', { time: formatCountdown(ms) })), 540);
  }

  /** 카드가 떠 있는 동안: 타이머 갱신, 0개에서 충전되면 [사용하기] 카드로 다시 그림 */
  private refreshPathCard(): void {
    this.refreshPathTimer();
    if (store.pathItems() !== this.pathCardCount || store.adFree !== this.pathCardAdFree) this.pathCardRebuild?.();
  }

  // ---------------------------------------------------------------- overlays

  /** 화면 위쪽에 잠깐 떴다 사라지는 안내 */
  private toast(text: string, y = ARENA.y + 70): void {
    const t = label(this, GAME_WIDTH / 2, y, text, { size: 26, maxWidth: 620 }).setDepth(40);
    const g = this.add.graphics().setDepth(39);
    drawCard(g, GAME_WIDTH / 2, y, t.displayWidth + 60, 70, palette().surface, 35, 4);
    this.tweens.add({ targets: [t, g], alpha: 0, delay: 2200, duration: 400, onComplete: () => { t.destroy(); g.destroy(); } });
  }

  /** 2농장 첫 스테이지에 처음 들어올 때 한 번: 산을 넘는 전환 연출 (GDD 5.6) */
  private showFarmIntro(farm: number): void {
    this.phase = 'intro';
    this.introLayer = createFarmIntro(this, farm, () => {
      store.markFarmSeen(farm);
      this.introLayer?.destroy();
      this.introLayer = null;
      const g = this.stage.newGimmick;
      // 농장 첫 판이 새 기믹 소개 판이면 전환 연출에 이어 기믹을 소개한다
      if (g && !store.progress.seenIntros.includes(g)) {
        this.showIntro(g);
        return;
      }
      this.phase = 'ready';
      this.updateEmptyCard();
      this.showGoal();
    }).setDepth(20);
  }

  /** 안내 카드 위쪽의 배지. 글자는 카드 제목보다 작게 두고 색 바탕으로 눈에 띄게 한다 */
  private introBadge(x: number, y: number, text: string): Phaser.GameObjects.GameObject[] {
    const tag = label(this, x, y, text, { size: 28, color: CSS.ink, maxWidth: 480 });
    const w = tag.displayWidth + 56;
    const bg = this.add.graphics();
    bg.fillStyle(COLORS.accent).fillRoundedRect(x - w / 2, y - 28, w, 56, 28);
    return [bg, tag];
  }

  private showIntro(g: GimmickId): void {
    this.phase = 'intro';
    const info = gimmickInfo(g);
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const parts: Phaser.GameObjects.GameObject[] = [scrim(this)];
    const card = this.add.graphics();
    drawCard(card, cx, cy, 600, 560);
    parts.push(card);
    parts.push(...this.introBadge(cx, cy - 214, tr('game.newGimmick')));
    // 기믹 그림
    const art = this.add.graphics();
    const ax = cx;
    const ay = cy - 90;
    if (g === 'trampoline' || g === 'straw' || g === 'fence') {
      drawBlock(art, { x: ax - 120, y: ay - 22, w: 240, h: 44, type: g });
      parts.push(art);
    } else if (g === 'portal') {
      parts.push(createPortal(this, ax - 90, ay), createPortal(this, ax + 90, ay));
    } else if (g === 'corn') {
      parts.push(createCorn(this, ax, ay).setScale(1.6));
    } else if (g === 'flower') {
      drawBlock(art, { x: ax + 30, y: ay - 22, w: 150, h: 44, type: 'vine' });
      parts.push(art);
      parts.push(createFlower(this, ax - 110, ay).setScale(1.2));
    } else if (g === 'snow') {
      parts.push(createSnowPile(this, ax - 110, ay + 8).setScale(1.2));
      parts.push(label(this, ax, ay + 8, '→', { size: 46 }));
      parts.push(createSnowman(this, ax + 110, ay + 8).setScale(1.2));
    } else {
      parts.push(createFox(this, ax, ay + 10).setScale(1.4));
    }
    parts.push(label(this, cx, cy + 20, info.title, { size: 46, maxWidth: 540 }));
    parts.push(fitWidth(label(this, cx, cy + 104, info.text, { size: 28, bold: false }).setLineSpacing(8), 540));
    const ok = button(this, {
      x: cx,
      y: cy + 210,
      w: 300,
      h: 84,
      text: tr('game.gotIt'),
      primary: true,
      onTap: () => {
        store.markIntroSeen(g);
        this.introLayer?.destroy();
        this.introLayer = null;
        this.phase = 'ready';
        this.updateEmptyCard();
        this.showGoal();
      },
    });
    parts.push(ok.root);
    this.introLayer = this.add.container(0, 0, parts).setDepth(20);
  }

  /**
   * 점선 미리보기가 줄어드는 스테이지(11, 21)에 처음 들어오면 안내 카드 (GDD 5.2).
   * 클리어하기 전까지는 들어올 때마다 보여준다.
   */
  private showPreviewDrop(bounces: number): void {
    this.phase = 'intro';
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    // 경로보기 소개 줄이 들어가면 위쪽 내용을 올린다
    const hint = this.pathUsable();
    const up = hint ? 40 : 0;
    const parts: Phaser.GameObjects.GameObject[] = [scrim(this)];
    const card = this.add.graphics();
    drawCard(card, cx, cy, 600, this.pathUsable() ? 640 : 560);
    parts.push(card);
    parts.push(...this.introBadge(cx, cy - 228 - up, tr('game.previewDrop.tag')));

    // 그림: 지그재그 점선 + 보이는 튕김 번호 (그 뒤는 흐린 꼬리)
    const art = this.add.graphics();
    const ay = cy - 110 - up;
    const xs = [cx - 210, cx - 105, cx, cx + 105, cx + 210];
    const pts = xs.map((x, i) => vec(x, ay + (i % 2 === 0 ? 40 : -40)));
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s]!;
      const b = pts[s + 1]!;
      const alpha = s < bounces ? 1 : 0.15;
      const count = Math.floor(length(sub(b, a)) / DOT_SPACING);
      for (let i = 0; i <= count; i++) {
        const k = i / count;
        art.fillStyle(COLORS.aimPath, s === bounces ? alpha * 2 * (1 - k) : alpha);
        art.fillCircle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 6);
      }
    }
    parts.push(art);
    for (let i = 0; i < bounces; i++) {
      const p = pts[i + 1]!;
      art.fillStyle(COLORS.aimPath).fillCircle(p.x, p.y, 20);
      art.lineStyle(4, COLORS.ink).strokeCircle(p.x, p.y, 20);
      parts.push(label(this, p.x, p.y, String(i + 1), { size: 22, color: CSS.ink }));
    }

    parts.push(label(this, cx, cy + 10 - up, tr('game.previewDrop.title'), { size: 44, maxWidth: 540 }));
    parts.push(fitWidth(label(this, cx, cy + 104 - up, tn('game.previewDrop.text', bounces), { size: 26, bold: false }).setLineSpacing(8), 540));
    // 경로보기 버튼 소개 (GDD 4.3.1): 막히면 쓸 수 있다는 것을 처음 짧아질 때 알려 준다
    if (hint) {
      parts.push(fitWidth(label(this, cx, cy + 172, tr('game.previewDrop.pathHint'), { size: 24, color: palette().css.muted }).setLineSpacing(6), 540));
    }
    const ok = button(this, {
      x: cx,
      y: hint ? cy + 262 : cy + 214,
      w: 300,
      h: 84,
      text: tr('game.gotIt'),
      primary: true,
      onTap: () => {
        this.introLayer?.destroy();
        this.introLayer = null;
        this.phase = 'ready';
        this.updateEmptyCard();
        this.showGoal();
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
      this.pauseClose = null;
      this.paused = false;
    };
    this.pauseClose = close;
    const items: Phaser.GameObjects.GameObject[] = [
      scrim(this),
      card,
      label(this, cx, cy - 236, tr('game.paused'), { size: 48, maxWidth: 500 }),
      button(this, { x: cx, y: cy - 120, w: 440, h: 92, text: tr('game.resume'), primary: true, size: 34, onTap: close }).root,
      button(this, { x: cx, y: cy - 4, w: 440, h: 84, text: tr('common.retry'), onTap: () => this.restartStage() }).root,
      // 테스트 중에는 목록 · 설정 대신 편집기로
      ...(PLAYTEST
        ? [button(this, { x: cx, y: cy + 104, w: 440, h: 84, text: '편집기로', onTap: backToEditor }).root]
        : [
          button(this, {
            x: cx,
            y: cy + 104,
            w: 440,
            h: 84,
            text: tr('common.stages'),
            onTap: () => {
              endStage();
              this.scene.start('StageSelect', { focusId: this.stage.id });
            },
          }).root,
          button(this, {
            x: cx,
            y: cy + 212,
            w: 440,
            h: 84,
            text: tr('common.settings'),
            onTap: () => this.scene.start('Settings', { returnTo: 'Game', returnData: this.carry() }),
          }).root,
          ]),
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
    // 카메라가 설계 영역 가운데로 옮겨져 있으므로 화면 좌표(p.x)가 아니라 월드 좌표로 본다
    if (p.worldY < ARENA.y - 20) return; // 상단 HUD 영역은 조준 시작 안 함
    if (!store.canLaunch()) return; // 황금모이 0개: 광고 카드가 떠 있음
    this.phase = 'aiming';
    this.aimDir = null;
    audio.play('aim');
    this.aimAt(vec(p.worldX, p.worldY)); // 누르는 순간부터 조준 (닭 → 손가락 방향)
  }

  private onPointerMove(p: Phaser.Input.Pointer): void {
    if (this.phase !== 'aiming' || this.paused) return;
    this.aimAt(vec(p.worldX, p.worldY));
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
    this.henFigure.look(toFinger.x, toFinger.y);
    const path = previewPath(this.world, this.stage.launch, toFinger, this.bounceLimit(), this.previewBounces());
    this.drawAim(finger, path);
  }

  private onPointerUp(): void {
    if (this.phase !== 'aiming') return;
    const dir = this.aimDir;
    this.aimDir = null;
    this.previewGfx.clear();
    this.bounceLabels.forEach((t) => t.setVisible(false));
    // 취소이거나 황금모이가 없으면 발사하지 않음 (취소는 황금모이 소모 없음)
    if (!dir || !store.spendForLaunch()) {
      const run = currentRun();
      if (!dir && run) run.aimCancels += 1;
      this.phase = 'ready';
      this.updateEmptyCard();
      return;
    }
    this.chip?.bump();
    audio.play('launch');
    audio.vibrate(15);
    this.shots += 1;
    countShot(!store.canLaunch());
    this.flight = createFlight(this.stage.launch, dir, this.bounceLimit(), this.tuning.params);
    this.accumulator = 0;
    this.phase = 'flying';
    this.updateHud(this.bounceLimit());
  }

  private bounceLabel(i: number): Phaser.GameObjects.Text {
    while (this.bounceLabels.length <= i) {
      const n = this.bounceLabels.length + 1;
      this.bounceLabels.push(label(this, 0, 0, String(n), { size: 22, color: CSS.ink }).setDepth(6).setVisible(false));
    }
    return this.bounceLabels[i]!;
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
        const color = portalColor(portalPairAt(this.stage.portals, leg[0]!));
        g.lineStyle(4, color).strokeCircle(entry.x, entry.y, 24);
        g.lineStyle(4, color).strokeCircle(leg[0]!.x, leg[0]!.y, 24);
      }
      for (let s = 0; s < leg.length - 1; s++) {
        const a = leg[s]!;
        const b = leg[s + 1]!;
        const isTail = path.end === 'tail' && legIndex === path.legs.length - 1 && s === leg.length - 2;
        const baseAlpha = this.pathActive
          ? Math.max(FULL_PATH_MIN_ALPHA, 1 - bouncesSoFar * FULL_PATH_FADE)
          : SEGMENT_ALPHA[Math.min(bouncesSoFar, SEGMENT_ALPHA.length - 1)]!;
        const count = Math.floor(length(sub(b, a)) / DOT_SPACING);
        for (let i = 0; i <= count; i++) {
          const k = count === 0 ? 0 : i / count;
          const alpha = isTail ? baseAlpha * (1 - k) : baseAlpha;
          g.fillStyle(COLORS.aimPath, alpha).fillCircle(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 7);
        }
        if (path.bounces.includes(b)) bouncesSoFar += 1;
      }
    });

    // 튕김 번호 (경로보기 아이템을 쓰면 끝까지라 최대 N + 옥수수 개수만큼, 필요할 때 만든다)
    path.bounces.forEach((p, i) => {
      g.fillStyle(COLORS.aimPath).fillCircle(p.x, p.y, 20);
      g.lineStyle(4, COLORS.ink).strokeCircle(p.x, p.y, 20);
      this.bounceLabel(i).setPosition(p.x, p.y).setVisible(true);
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
    const run = currentRun();
    // 일시정지 · 카드 · 소개 팝업이 떠 있는 시간은 빼고 센다
    if (run && !this.paused && this.phase !== 'intro') run.activeMs += deltaMs;
    if (this.pathBtn) this.refreshPathButton();
    if (this.pathCard) this.refreshPathCard();
    if (this.emptyCard) {
      this.refreshEmptyTimer();
      if (store.canLaunch()) this.updateEmptyCard(); // 시간 충전으로 다시 발사 가능
    }
    if (this.paused || this.phase !== 'flying' || !this.flight) return;
    if (this.holdMs > 0) {
      this.holdMs -= deltaMs;
      return;
    }
    this.accumulator = Math.min(this.accumulator + deltaMs / 1000, 0.25);
    while (this.accumulator >= FIXED_DT && this.flight && this.phase === 'flying' && this.holdMs <= 0) {
      this.accumulator -= FIXED_DT;
      const res = step(this.flight, this.world, this.tuning.params);
      this.flight = res.flight;
      for (const ev of res.events) this.handleEvent(ev);
    }
    if (this.flight) {
      this.hen.setPosition(this.flight.pos.x, this.flight.pos.y);
      this.henFigure.look(this.flight.dir.x, this.flight.dir.y);
    }
  }

  private handleEvent(ev: FlightEvent): void {
    const f = this.flight;
    switch (ev.kind) {
      case 'bounce':
        if (f) this.updateHud(f.bounceLimit - ev.index, f.bounceLimit);
        this.squash(ev.normal);
        this.featherBurst(ev.point, ev.normal);
        if (ev.free) {
          audio.play('trampoline');
          this.cameras.main.shake(80, 0.004);
        } else {
          audio.play('bounce', { index: ev.index });
        }
        audio.vibrate(10);
        break;
      case 'break':
        // 울타리는 바로 부서져 이번 비행 동안 지나갈 수 있다
        this.broken = [...this.broken, ev.block];
        this.drawFences();
        this.splinters(ev.point);
        this.cameras.main.shake(120, 0.006);
        audio.play('fence');
        audio.vibrate(25);
        break;
      case 'corn': {
        const corn = this.cornObjects[ev.index];
        if (corn) this.tweens.add({ targets: corn, scale: 0, duration: 150, onComplete: () => corn.setVisible(false) });
        audio.play('corn');
        if (f) this.updateHud(f.bounceLimit - f.bounces, f.bounceLimit);
        break;
      }
      case 'snow': {
        const pile = this.snowObjects[ev.index];
        if (pile) this.tweens.add({ targets: pile, scale: 0.2, duration: 120, onComplete: () => pile.setVisible(false) });
        this.wearSnow(true);
        audio.play('snow');
        break;
      }
      case 'flower': {
        // 꽃 스위치를 지날 때마다 덩굴 문이 모두 열리거나 닫힌다
        const flower = this.flowerObjects[ev.index];
        if (flower) this.tweens.add({ targets: flower, scale: 1.4, duration: 120, yoyo: true });
        if (flower) this.flowerBurst(flower.x, flower.y);
        this.vinesOpen = ev.open;
        // 여닫힐 때마다 비행을 잠깐 멈춰 문이 바뀌는 모습을 보여준다 (경로 · 판정은 그대로)
        const first = !this.vineHeld;
        this.vineHeld = true;
        if (ev.open) this.unwindVines(first ? VINE_UNWIND_MS : VINE_TOGGLE_MS);
        else this.growVines(VINE_TOGGLE_MS);
        if (this.stage.blocks.some((b) => b.type === 'vine')) this.holdMs = first ? VINE_HOLD_MS : VINE_TOGGLE_HOLD_MS;
        audio.play('flower');
        audio.play('vine');
        audio.vibrate(15);
        break;
      }
      case 'snowman': {
        const fox = this.stage.foxes[ev.index]!;
        this.foxObjects[ev.index]?.setVisible(false);
        const man = createSnowman(this, fox.x, fox.y).setScale(0.4);
        this.snowmanObjects.push(man);
        this.tweens.add({ targets: man, scale: 1, duration: 260, ease: 'Back.Out' });
        this.wearSnow(false);
        audio.play('snowman');
        audio.vibrate(25);
        break;
      }
      case 'shield':
        this.wearSnow(false);
        audio.play('snowman');
        audio.vibrate(25);
        break;
      case 'portal':
        this.tweens.add({ targets: this.hen, scale: 0.6, duration: 70, yoyo: true });
        audio.play('portal');
        break;
      case 'vanished':
        this.onVanished(ev.point);
        break;
      case 'cleared':
        this.onCleared();
        break;
    }
  }

  /** 튕길 때 squash & stretch: 부딪힌 면 쪽으로 납작해졌다가 펴진다 (GDD 8.6) */
  private squash(normal: Vec2): void {
    const flatX = Math.abs(normal.x) > Math.abs(normal.y);
    this.tweens.killTweensOf(this.hen);
    this.hen.setScale(1);
    this.tweens.add({
      targets: this.hen,
      scaleX: flatX ? 0.76 : 1.22,
      scaleY: flatX ? 1.22 : 0.76,
      duration: 55,
      yoyo: true,
      ease: 'Quad.Out',
    });
  }

  /** 튕길 때 깃털 몇 개가 면 반대쪽으로 흩날린다 (GDD 8.6) */
  private featherBurst(at: Vec2, normal: Vec2): void {
    const base = Math.atan2(normal.y, normal.x);
    for (let i = 0; i < 4; i++) {
      const a = base + Phaser.Math.FloatBetween(-1.1, 1.1);
      const d = Phaser.Math.Between(40, 80);
      const f = this.add
        .ellipse(at.x, at.y, 10, 20, i === 0 ? 0xffe9d6 : 0xffffff)
        .setStrokeStyle(2.5, COLORS.ink)
        .setAngle(Phaser.Math.Between(0, 180))
        .setDepth(5);
      this.tweens.add({
        targets: f,
        x: at.x + Math.cos(a) * d,
        y: at.y + Math.sin(a) * d + 18,
        angle: f.angle + Phaser.Math.Between(-120, 120),
        alpha: 0,
        scale: 0.6,
        duration: Phaser.Math.Between(380, 560),
        ease: 'Quad.Out',
        onComplete: () => f.destroy(),
      });
    }
  }

  /** 덩굴 문 그림을 지금 풀린 정도로 다시 그린다 */
  private drawVines(): void {
    const g = this.vineLayer;
    g.clear();
    if (this.vineState.open >= 1) return;
    for (const b of this.stage.blocks) if (b.type === 'vine') drawVineDoor(g, b, this.vineState.open);
  }

  /** 꽃 스위치: 덩굴이 풀리며 양쪽 벽으로 감겨 들어가고 잎이 떨어진다 */
  private unwindVines(duration: number): void {
    this.tweens.killTweensOf(this.vineState);
    this.tweens.add({
      targets: this.vineState,
      open: 1,
      duration,
      ease: 'Quad.Out',
      onUpdate: () => this.drawVines(),
      onComplete: () => this.drawVines(),
    });
    for (const b of this.stage.blocks) {
      if (b.type !== 'vine') continue;
      for (let i = 0; i < 9; i++) {
        const x = b.x + Phaser.Math.FloatBetween(8, Math.max(9, b.w - 8));
        const y = b.y + Phaser.Math.FloatBetween(4, Math.max(5, b.h - 4));
        const leaf = createVineLeaf(this, x, y, Phaser.Math.Between(7, 11), Phaser.Math.FloatBetween(0.1, 0.7)).setDepth(5).setAngle(Phaser.Math.Between(0, 359));
        this.tweens.add({
          targets: leaf,
          x: x + Phaser.Math.Between(-36, 36),
          y: y + Phaser.Math.Between(50, 120),
          angle: leaf.angle + Phaser.Math.Between(-200, 200),
          alpha: 0,
          delay: Phaser.Math.Between(0, 220),
          duration: Phaser.Math.Between(520, 820),
          ease: 'Quad.In',
          onComplete: () => leaf.destroy(),
        });
      }
    }
  }

  /** 문 닫힘(꽃을 다시 지남 · 다음 발사): 덩굴이 양쪽 벽에서 가운데로 다시 자라 문을 닫는다 */
  private growVines(duration = VINE_GROW_MS): void {
    this.tweens.killTweensOf(this.vineState);
    this.tweens.add({
      targets: this.vineState,
      open: 0,
      duration,
      ease: 'Sine.Out',
      onUpdate: () => this.drawVines(),
      onComplete: () => this.drawVines(),
    });
  }

  /** 꽃 스위치에 닿으면 분홍 꽃잎이 사방으로 흩날린다 */
  private flowerBurst(x: number, y: number): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.25, 0.25);
      const d = Phaser.Math.Between(50, 95);
      const petal = this.add.graphics({ x, y }).setDepth(5).setAngle(Phaser.Math.Between(0, 359));
      const size = Phaser.Math.Between(9, 13);
      petal.fillStyle(i % 2 === 0 ? COLORS.flower : 0xffd1e0, 1).fillPoints([V(size, 0), V(0, size * 0.45), V(-size * 0.7, 0), V(0, -size * 0.45)], true);
      petal.lineStyle(2, COLORS.ink).strokePoints([V(size, 0), V(0, size * 0.45), V(-size * 0.7, 0), V(0, -size * 0.45)], true);
      this.tweens.add({
        targets: petal,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d + 14,
        angle: petal.angle + Phaser.Math.Between(-220, 220),
        alpha: 0,
        duration: Phaser.Math.Between(480, 700),
        ease: 'Quad.Out',
        onComplete: () => petal.destroy(),
      });
    }
  }

  /** 울타리가 부서질 때 나무 조각이 흩어진다 */
  private splinters(at: Vec2): void {
    for (let i = 0; i < 6; i++) {
      const a = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const d = Phaser.Math.Between(40, 90);
      const p = this.add
        .rectangle(at.x, at.y, 26, 8, COLORS.fence)
        .setStrokeStyle(2.5, COLORS.ink)
        .setAngle(Phaser.Math.Between(0, 180))
        .setDepth(5);
      this.tweens.add({
        targets: p,
        x: at.x + Math.cos(a) * d,
        y: at.y + Math.sin(a) * d + 24,
        angle: p.angle + Phaser.Math.Between(-160, 160),
        alpha: 0,
        duration: Phaser.Math.Between(380, 560),
        ease: 'Quad.Out',
        onComplete: () => p.destroy(),
      });
    }
  }

  private onVanished(at: Vec2): void {
    this.phase = 'hatching'; // 사라지는 동안 입력 막기 (아래 resetHen에서 ready로)
    this.flight = null;
    this.hen.setPosition(at.x, at.y);
    audio.play('vanish');
    const run = currentRun();
    if (run) run.fails += 1;
    audio.vibrate(30);
    this.tweens.killTweensOf(this.hen);
    this.tweens.add({
      targets: this.hen,
      alpha: 0,
      scale: 0.4,
      duration: 260,
      onComplete: () => {
        this.resetHen();
        this.failStreak += 1;
        this.maybeSuggestPath();
        this.syncCarry();
      },
    });
  }

  /** 클리어: 기록 저장 → 부화 연출(약 1.5초, 탭하면 건너뛰기) → 결과 화면 (GDD 7.5) */
  private onCleared(): void {
    this.phase = 'hatching';
    if (this.flight) this.hen.setPosition(this.flight.pos.x, this.flight.pos.y);
    // 알의 금이 가려지지 않게 엄마닭이 알에서 살짝 물러난다
    const away = sub(vec(this.hen.x, this.hen.y), this.stage.egg);
    const awayLen = length(away) || 1;
    const backX = this.hen.x + (away.x / awayLen) * 46;
    const backY = this.hen.y + (away.y / awayLen) * 46;
    const bounces = this.flight ? starBounces(this.flight) : 0;
    this.flight = null;
    const stars = starsForBounces(bounces, this.stage.designMinBounces);
    // 테스트는 기록하지 않는다
    const res = PLAYTEST ? { stars, firstClear: false, improved: false, reward: 0 } : store.recordClear(this.stage.id, stars, bounces, layoutKey(this.stage));
    if (!PLAYTEST) {
      endStage({ stars: res.stars, bounces, minBounces: this.stage.designMinBounces });
      setUserProperty('max_stage', maxCleared(store.progress));
    }
    const data: ResultData = {
      stageId: this.stage.id,
      bounces,
      minBounces: this.stage.designMinBounces,
      stars: res.stars,
      firstClear: res.firstClear,
      improved: res.improved,
      reward: res.reward,
    };
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (PLAYTEST) this.showPlaytestResult(bounces, stars);
      else this.scene.start('Result', data);
    };
    this.hatchSkip = finish;

    const { x, y } = this.stage.egg;
    const side = x > GAME_WIDTH / 2 ? -1 : 1;
    // 알에 금이 3단계로 간다 (GDD 8.6)
    const cracks = this.add.graphics();
    this.egg.add(cracks);
    const crack = (level: number) => {
      drawEggCrack(cracks, level);
      audio.play('crack');
      audio.vibrate(12);
    };
    crack(1);
    this.tweens.killTweensOf(this.hen);
    this.hen.setScale(1);
    this.tweens.add({ targets: this.hen, x: backX, y: backY, duration: 160, ease: 'Quad.Out' });
    this.tweens.chain({
      targets: this.egg,
      tweens: [
        { angle: -10, duration: 90, yoyo: true, repeat: 1, onComplete: () => crack(2) },
        { angle: 10, duration: 90, yoyo: true, repeat: 1, onComplete: () => crack(3) },
        { angle: -6, duration: 70, yoyo: true },
        {
          scale: 0,
          duration: 140,
          onComplete: () => {
            audio.play('peep');
            audio.vibrate([20, 60, 30]);
            const chick = createChick(this, x, y).setScale(0).setDepth(4);
            this.tweens.add({ targets: chick, scale: 1, duration: 260, ease: 'Back.Out' });
            this.tweens.add({ targets: this.hen, x: x + side * 90, y: y + 10, angle: 0, duration: 320, ease: 'Sine.Out' });
            this.henFigure.look(-side, 0);
            this.time.delayedCall(800, finish);
          },
        },
      ],
    });
  }
}
