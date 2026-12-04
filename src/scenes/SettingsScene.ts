import Phaser from 'phaser';
import { trackOnce } from '../analytics/analytics';
import { audio } from '../audio/audio';
import { COLORS, GAME_HEIGHT, GAME_WIDTH } from '../config';
import {
  FONT_STACKS,
  LOCALES,
  NATIVE_NAMES,
  detectLocale,
  locale,
  readLangPref,
  resolveLocale,
  saveLangPref,
  t as tr,
  type LangPref,
} from '../i18n';
import { CHOICE_WAIT_MS, loadFontsFor, loadNativeNameFonts } from '../i18n/fonts';
import { store } from '../meta/store';
import { isNativeApp, onBack } from '../native';
import { passAvailable } from '../purchases';
import { createPassCard } from '../ui/passCard';
import { palette, readThemePref, resetThemeChoice, setThemePref, type ThemePref } from '../theme';
import { redrawOnResize } from '../ui/viewport';
import { button, drawCard, icons, label, scrim, type Button } from '../ui/widgets';

export interface SettingsData {
  /** 닫을 때 돌아갈 장면 */
  readonly returnTo: string;
  readonly returnData?: object;
}

type Toggle = 'sound' | 'music' | 'vibration';

/** 글꼴을 받고 다시 그린 "지금 언어 | 기기 언어" */
const namesDrawn = new Set<string>();

const deviceLocale = () => detectLocale(navigator.languages ?? [navigator.language]);

/** 설정 (GDD 7.6): 언어, 테마, 효과음, 음악, 진동, (QA) 초기화 */
export class SettingsScene extends Phaser.Scene {
  private back!: SettingsData;
  private confirmReset = false;
  /** 초기화 뒤 다시 그리는 중. init에서 지우지 않아 다시 만든 화면이 완료 문구를 보여준다 */
  private resetDone = false;
  private langLayer: Phaser.GameObjects.Container | null = null;
  /** 고른 언어의 글꼴을 받는 중. 그동안은 아무 조작도 받지 않는다 */
  private switching = false;
  /** 프리패스 카드 닫기 (열려 있을 때만) */
  private passClose: (() => void) | null = null;

  constructor() {
    super('Settings');
  }

  init(data: Partial<SettingsData>): void {
    this.back = { returnTo: data.returnTo ?? 'Title', returnData: data.returnData };
    this.confirmReset = false;
    this.langLayer = null;
    this.switching = false;
    this.passClose = null;
  }

  create(): void {
    const t = palette();
    const v = redrawOnResize(this);
    const cx = GAME_WIDTH / 2;
    this.cameras.main.setBackgroundColor(t.background);

    // 언어 목록의 다른 언어 이름(한국어 · 简体中文 …) 글꼴을 받은 뒤 한 번 다시 그린다
    const device = deviceLocale();
    const namesKey = `${locale()}|${device}`;
    if (!namesDrawn.has(namesKey)) {
      void loadNativeNameFonts(locale(), device).then(() => {
        // 언어를 바꾸는 중이면 그쪽에서 다시 그린다
        if (this.switching || !this.scene.isActive()) return;
        namesDrawn.add(namesKey);
        this.scene.restart(this.sys.settings.data);
      });
    }

    const goBack = () => this.scene.start(this.back.returnTo, this.back.returnData ?? {});
    onBack(this, () => {
      if (this.switching) return;
      if (this.passClose) this.passClose();
      else if (this.langLayer) this.closeLanguages();
      else goBack();
    });
    button(this, {
      x: v.left + 70,
      y: 96,
      w: 84,
      h: 84,
      icon: icons.back,
      ariaLabel: tr('common.back'),
      onTap: goBack,
    });
    label(this, cx, 96, tr('common.settings'), { size: 48, maxWidth: 440 });

    // 언어 (GDD 9.3): 누르면 목록
    const lg = this.add.graphics();
    drawCard(lg, cx, 250, 640, 112);
    label(this, 80, 250, tr('settings.language'), { size: 32, maxWidth: 230 }).setOrigin(0, 0.5);
    const pref = readLangPref();
    button(this, {
      x: cx + 150,
      y: 247,
      w: 300,
      h: 76,
      text: pref === 'auto' ? `${tr('settings.language.auto')} · ${NATIVE_NAMES[locale()]}` : NATIVE_NAMES[pref],
      fontFamily: pref === 'auto' ? undefined : FONT_STACKS[pref],
      size: 28,
      onTap: () => this.showLanguages(),
    });

    // 테마: System · Light · Dark (GDD 8.3.1)
    const card = this.add.graphics();
    drawCard(card, cx, 470, 640, 220);
    label(this, 80, 408, tr('settings.theme'), { size: 32, maxWidth: 400 }).setOrigin(0, 0.5);
    const theme = readThemePref();
    const options: ThemePref[] = ['system', 'light', 'dark'];
    options.forEach((opt, i) => {
      button(this, {
        x: cx - 200 + i * 200,
        y: 502,
        w: 184,
        h: 84,
        text: tr(`settings.theme.${opt}`),
        primary: theme === opt,
        size: 30,
        onTap: () => {
          // 이 화면만 떠 있으므로 다시 그리면 새 팔레트가 적용된다
          setThemePref(opt, () => undefined);
          this.scene.restart(this.sys.settings.data);
        },
      });
    });

    // 효과음 · 음악 · 진동
    const toggles: { key: Toggle; y: number }[] = [
      { key: 'sound', y: 680 },
      { key: 'music', y: 800 },
      { key: 'vibration', y: 920 },
    ];
    for (const tg of toggles) {
      const g = this.add.graphics();
      drawCard(g, cx, tg.y, 640, 104);
      label(this, 80, tg.y, tr(`settings.${tg.key}`), { size: 32, maxWidth: 380 }).setOrigin(0, 0.5);
      const on = store.settings[tg.key];
      button(this, {
        x: cx + 210,
        y: tg.y - 3,
        w: 160,
        h: 72,
        text: tr(on ? 'settings.on' : 'settings.off'),
        primary: on,
        size: 30,
        onTap: () => {
          store.setSettings({ [tg.key]: !store.settings[tg.key] });
          audio.applySettings();
          if (tg.key === 'sound' && store.settings.sound) audio.play('ui');
          if (tg.key === 'vibration' && store.settings.vibration) audio.vibrate(30);
          this.scene.restart(this.sys.settings.data);
        },
      });
    }

    // 광고 프리패스 (GDD 9.7): 구매 · 복원. 팔 수 있거나 이미 가진 경우에만 보인다
    const showPass = passAvailable() || store.adFree;
    if (showPass) {
      if (!store.adFree) trackOnce('pass_offer', { placement: 'settings' });
      const pg = this.add.graphics();
      drawCard(pg, cx, 1040, 640, 104);
      label(this, 80, 1040, tr('pass.name'), { size: 32, maxWidth: 330 }).setOrigin(0, 0.5);
      button(this, {
        x: cx + 180,
        y: 1037,
        w: 220,
        h: 72,
        text: tr(store.adFree ? 'pass.owned' : 'pass.view'),
        textWidth: 190,
        primary: !store.adFree,
        size: 28,
        onTap: () => {
          if (this.passClose) return;
          const card = createPassCard(this, 'settings', () => {
            this.passClose = null;
            this.scene.restart(this.sys.settings.data);
          });
          this.passClose = card.close;
        },
      });
    }
    if (!isNativeApp()) this.addQaReset(showPass ? 1180 : 1080);
  }

  /**
   * QA 전용 초기화 (진행 · 테마 선택 · 라이트모드 팝업 기록). 웹에만 있고 앱에는 보이지 않으며, 번역하지 않는다.
   * 두 번 눌러야 실행 (브라우저 확인창은 쓰지 않음)
   */
  private addQaReset(y: number): void {
    const cx = GAME_WIDTH / 2;
    const name = '(QA) 초기화';
    const reset = button(this, {
      x: cx,
      y,
      w: 640,
      h: 96,
      text: name,
      size: 32,
      onTap: () => {
        if (!this.confirmReset) {
          this.confirmReset = true;
          reset.setText('(QA) 한 번 더 누르면 초기화');
          this.time.delayedCall(3000, () => {
            this.confirmReset = false;
            reset.setText(name);
          });
          return;
        }
        store.resetProgress();
        this.confirmReset = false;
        resetThemeChoice();
        // 색과 테마 버튼의 선택 표시를 새로 그린다
        this.resetDone = true;
        this.scene.restart(this.sys.settings.data);
      },
    });
    if (this.resetDone) {
      this.resetDone = false;
      reset.setText('(QA) 초기화 완료');
    }
    label(this, cx, y + 90, '진행 상황, 테마 선택, 다크모드 팝업 기록을 지워요.', {
      size: 24,
      bold: false,
      color: palette().css.muted,
      maxWidth: 640,
    });
  }

  /** 언어 목록: 자동 + 7개 언어. 각 이름은 그 언어의 글꼴로 */
  private showLanguages(): void {
    if (this.langLayer) return;
    const cx = GAME_WIDTH / 2;
    const items: LangPref[] = ['auto', ...LOCALES];
    const gap = 88;
    const h = items.length * gap + 150;
    const top = GAME_HEIGHT / 2 - h / 2;
    const card = this.add.graphics();
    drawCard(card, cx, GAME_HEIGHT / 2, 600, h);
    const current = readLangPref();
    const device = NATIVE_NAMES[deviceLocale()];
    const parts: Phaser.GameObjects.GameObject[] = [
      scrim(this).on('pointerup', () => this.closeLanguages()),
      card,
      label(this, cx, top + 70, tr('settings.language'), { size: 40, maxWidth: 520 }),
    ];
    const rows: Button[] = items.map((it, i) =>
      button(this, {
        x: cx,
        y: top + 160 + i * gap,
        w: 500,
        h: 72,
        text: it === 'auto' ? `${tr('settings.language.auto')} · ${device}` : NATIVE_NAMES[it],
        fontFamily: it === 'auto' ? undefined : FONT_STACKS[it],
        primary: it === current,
        size: 30,
        onTap: () => {
          if (this.switching) return;
          rows.forEach((row, j) => j !== i && row.setEnabled(false));
          this.showSpinner(rows[i]!, it === current);
          void this.chooseLanguage(it);
        },
      }),
    );
    parts.push(...rows.map((row) => row.root));
    this.langLayer = this.add.container(0, 0, parts).setDepth(30);
  }

  /** 고른 줄의 이름 자리에 도는 표시. 새 문구 없이 기다리는 중임을 알린다 */
  private showSpinner(row: Button, primary: boolean): void {
    const color = primary ? COLORS.ink : Phaser.Display.Color.HexStringToColor(palette().css.text).color;
    const g = this.add.graphics();
    g.lineStyle(6, color).beginPath();
    g.arc(0, 0, 17, 0, Math.PI * 1.5).strokePath();
    row.setText('');
    row.root.add(g);
    this.tweens.add({ targets: g, angle: 360, duration: 800, repeat: -1 });
  }

  private closeLanguages(): void {
    if (this.switching) return;
    this.langLayer?.destroy();
    this.langLayer = null;
  }

  private async chooseLanguage(pref: LangPref): Promise<void> {
    this.switching = true;
    // 맨 위에 투명한 막을 덮어 목록과 뒤 화면의 탭을 막는다
    this.langLayer?.add(scrim(this).setAlpha(0.001));
    saveLangPref(pref);
    const l = resolveLocale();
    document.documentElement.lang = l;
    try {
      await loadFontsFor(l, CHOICE_WAIT_MS);
    } finally {
      this.switching = false;
      if (this.scene.isActive()) this.scene.restart(this.sys.settings.data);
    }
  }
}
