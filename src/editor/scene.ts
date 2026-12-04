import Phaser from 'phaser';
import { ARENA, HEN_RADIUS, type StageDef } from '../core/stage';
import { areaTint, palette } from '../theme';
import { areaOf, drawBackdrop } from '../ui/backdrop';
import { createCorn, createEgg, createFox, createHen, createPortal, drawBlock, drawCurve } from '../ui/figures';
import type { View } from './view';

export interface Selection {
  /** 선택한 물체를 두르는 사각형 (논리 좌표) */
  readonly box: { x: number; y: number; w: number; h: number };
  /** 크기 손잡이 (블록만) */
  readonly handle: boolean;
}

/** 게임과 같은 그림으로 초안을 그리는 장면. 입력은 받지 않는다 (main.ts가 DOM 터치로 처리) */
export class EditorScene extends Phaser.Scene {
  private layer: Phaser.GameObjects.Container | null = null;
  private marks!: Phaser.GameObjects.Graphics;
  private stage: StageDef | null = null;
  private selection: Selection | null = null;
  private viewState: View | null = null;

  constructor(private readonly onReady: () => void) {
    super('Editor');
  }

  create(): void {
    this.marks = this.add.graphics().setDepth(10);
    this.cameras.main.setBackgroundColor(palette().background);
    this.onReady();
  }

  showStage(stage: StageDef): void {
    this.stage = stage;
    this.layer?.destroy(true);
    const t = palette();
    this.cameras.main.setBackgroundColor(t.background);
    const g = this.add.graphics();
    const area = areaOf(stage.id);
    g.fillStyle(areaTint(area, t).playfield).fillRect(ARENA.x, ARENA.y, ARENA.w, ARENA.h);
    drawBackdrop(g, area, stage.id);
    g.lineStyle(12, t.wall).strokeRect(ARENA.x - 6, ARENA.y - 6, ARENA.w + 12, ARENA.h + 12);
    stage.blocks.forEach((b) => drawBlock(g, b));
    stage.curves.forEach((cv) => drawCurve(g, cv));
    g.lineStyle(3, t.launchRing).strokeCircle(stage.launch.x, stage.launch.y, HEN_RADIUS + 10);
    this.layer = this.add.container(0, 0, [
      g,
      createEgg(this, stage.egg.x, stage.egg.y),
      createHen(this, stage.launch.x, stage.launch.y).root,
      ...stage.portals.flatMap((p, i) => {
        const n = stage.portals.length > 1 ? String(i + 1) : '';
        return [createPortal(this, p.a.x, p.a.y, `A${n}`), createPortal(this, p.b.x, p.b.y, `B${n}`)];
      }),
      ...stage.corns.map((c) => createCorn(this, c.x, c.y)),
      ...stage.foxes.map((f) => createFox(this, f.x, f.y)),
    ]);
    this.drawMarks();
  }

  showSelection(selection: Selection | null): void {
    this.selection = selection;
    this.drawMarks();
  }

  /** ratio: 캔버스 픽셀 / CSS px */
  showView(view: View, ratio: number): void {
    this.viewState = view;
    this.cameras.main.setZoom(view.scale * ratio).centerOn(view.center.x, view.center.y);
    this.drawMarks();
  }

  private drawMarks(): void {
    const g = this.marks;
    g.clear();
    if (!this.stage || !this.selection || !this.viewState) return;
    const px = 1 / this.viewState.scale;
    const { box, handle } = this.selection;
    g.lineStyle(4 * px, 0xffffff).strokeRect(box.x, box.y, box.w, box.h);
    g.lineStyle(2 * px, 0x1769ff).strokeRect(box.x, box.y, box.w, box.h);
    if (!handle) return;
    g.fillStyle(0x1769ff).fillCircle(box.x + box.w, box.y + box.h, 12 * px);
    g.lineStyle(3 * px, 0xffffff).strokeCircle(box.x + box.w, box.y + box.h, 12 * px);
  }
}
