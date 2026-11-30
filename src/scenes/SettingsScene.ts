import Phaser from 'phaser';
import { GAME_WIDTH } from '../config';
import { store } from '../meta/store';
import { palette, readThemePref, setThemePref, type ThemePref } from '../theme';
import { button, drawCard, icons, label } from '../ui/widgets';

export interface SettingsData {
  /** 닫을 때 돌아갈 장면 */
  readonly returnTo: string;
  readonly returnData?: object;
}

/**
 * 설정 (GDD 7.6): 테마, 사운드, 진동, 진행 초기화.
 * 언어 선택은 다국어 작업(M4)에서 추가한다. 사운드 · 진동 값은 저장만 하고 M4/M5에서 사용.
 */
export class SettingsScene extends Phaser.Scene {
  private back!: SettingsData;
  private confirmReset = false;

  constructor() {
    super('Settings');
  }

  init(data: Partial<SettingsData>): void {
    this.back = { returnTo: data.returnTo ?? 'Title', returnData: data.returnData };
    this.confirmReset = false;
  }

  create(): void {
    const t = palette();
    const cx = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(t.background);

    button(this, {
      x: 70,
      y: 96,
      w: 84,
      h: 84,
      icon: icons.back,
      ariaLabel: 'Back',
      onTap: () => this.scene.start(this.back.returnTo, this.back.returnData ?? {}),
    });
    label(this, cx, 96, 'Settings', { size: 48 });

    // 테마: System · Light · Dark (GDD 8.3.1)
    const card = this.add.graphics();
    drawCard(card, cx, 340, 640, 220);
    label(this, 80, 278, 'Theme', { size: 32 }).setOrigin(0, 0.5);
    const pref = readThemePref();
    const options: ThemePref[] = ['system', 'light', 'dark'];
    const names: Record<ThemePref, string> = { system: 'System', light: 'Light', dark: 'Dark' };
    options.forEach((opt, i) => {
      const selected = pref === opt;
      button(this, {
        x: cx - 200 + i * 200,
        y: 372,
        w: 184,
        h: 84,
        text: names[opt],
        primary: selected,
        size: 30,
        onTap: () => {
          // 이 화면만 떠 있으므로 다시 그리면 새 팔레트가 적용된다
          setThemePref(opt, () => undefined);
          this.scene.restart(this.sys.settings.data);
        },
      });
    });

    // 사운드 · 진동
    const toggles: { key: 'sound' | 'vibration'; text: string; y: number }[] = [
      { key: 'sound', text: 'Sound', y: 570 },
      { key: 'vibration', text: 'Vibration', y: 700 },
    ];
    for (const tg of toggles) {
      const g = this.add.graphics();
      drawCard(g, cx, tg.y, 640, 104);
      label(this, 80, tg.y, tg.text, { size: 32 }).setOrigin(0, 0.5);
      const on = store.settings[tg.key];
      button(this, {
        x: cx + 210,
        y: tg.y - 3,
        w: 160,
        h: 72,
        text: on ? 'On' : 'Off',
        primary: on,
        size: 30,
        onTap: () => {
          store.setSettings({ [tg.key]: !store.settings[tg.key] });
          this.scene.restart(this.sys.settings.data);
        },
      });
    }

    // 진행 초기화: 두 번 눌러야 실행 (브라우저 확인창은 쓰지 않음)
    const reset = button(this, {
      x: cx,
      y: 900,
      w: 640,
      h: 96,
      text: 'Reset progress',
      size: 32,
      onTap: () => {
        if (!this.confirmReset) {
          this.confirmReset = true;
          reset.setText('Tap again to reset everything');
          this.time.delayedCall(3000, () => {
            this.confirmReset = false;
            reset.setText('Reset progress');
          });
          return;
        }
        store.resetProgress();
        this.confirmReset = false;
        reset.setText('Progress reset');
      },
    });
    label(this, cx, 990, 'Clears stars, stages and drumsticks.', { size: 24, bold: false, color: t.css.muted });
  }
}
