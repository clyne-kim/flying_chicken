import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { store } from '../meta/store';
import { startMusic, TRACKS, type MusicHandle, type TrackName } from './music';
import { SFX, type SfxName, type SfxOpts, type Synth } from './sfx';

/**
 * 소리 (GDD 8.8). 효과음과 배경 음악을 WebAudio로 코드에서 합성한다 (음원 파일 없음).
 * - 모바일(특히 iOS)은 사용자가 화면을 탭하기 전에는 소리를 낼 수 없어,
 *   첫 탭(pointerup / touchend / click)에서 AudioContext를 만들고 깨운다 (잠금 해제).
 * - 장면을 다시 만들어도(테마 변경, 다시 하기) 음악이 끊기지 않도록 게임 전체에서 하나만 쓴다.
 * - 배경 음악은 두 곡: 메뉴(타이틀 · 스테이지 선택)와 게임 플레이. 장면이 setTrack으로 고르고,
 *   이미 그 곡이 나오고 있으면 그대로 두며, 다른 곡이면 천천히 바꾼다(크로스페이드).
 * - 앱이 백그라운드로 가면 멈추고, 돌아오면 다시 재생한다.
 */
class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private music: MusicHandle | null = null;
  /** 지금 나와야 할 곡 (잠금 해제 전에도 기억해 둔다) */
  private wantedTrack: TrackName = 'menu';
  /** 지금 실제로 나오는 곡 */
  private playingTrack: TrackName | null = null;
  private installed = false;
  /** 소리를 멈춘 이유들 (화면 숨김 · 앱 백그라운드 · 광고). 하나라도 있으면 멈춘다 */
  private pauseReasons = new Set<string>();

  /** 첫 사용자 입력에서 소리를 켜도록 등록한다 (main에서 한 번) */
  installUnlock(): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    const unlock = () => {
      this.unlock();
      if (this.ctx?.state === 'running') {
        for (const ev of EVENTS) window.removeEventListener(ev, unlock, true);
      }
    };
    const EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
    for (const ev of EVENTS) window.addEventListener(ev, unlock, true);
    document.addEventListener('visibilitychange', () => this.setPaused(document.hidden, 'hidden'));
  }

  /** 소리를 낼 수 있는 상태인지 (잠금 해제 + 실행 중) */
  get ready(): boolean {
    return this.ctx?.state === 'running';
  }

  /** 테스트 · 자동화 확인용 */
  get state(): AudioContextState | 'none' {
    return this.ctx?.state ?? 'none';
  }

  /** 테스트 · 자동화 확인용: 지금 나오는 곡 */
  get track(): TrackName | null {
    return this.playingTrack;
  }

  /** 장면에서 배경 음악 곡을 고른다. 같은 곡이면 아무것도 하지 않아 음악이 끊기지 않는다 */
  setTrack(name: TrackName): void {
    if (this.wantedTrack === name && this.playingTrack === name) return;
    this.wantedTrack = name;
    this.applySettings();
  }

  private unlock(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!this.ctx) {
      this.ctx = new Ctor();
      const master = this.ctx.createGain();
      master.gain.value = 0.9;
      // 소리가 겹쳐도 찢어지지 않게
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      master.connect(comp).connect(this.ctx.destination);
      this.sfxBus = this.ctx.createGain();
      this.musicBus = this.ctx.createGain();
      this.sfxBus.connect(master);
      this.musicBus.connect(master);
      // iOS: 사용자 입력 안에서 무음 버퍼를 한 번 재생해야 이후 소리가 난다
      const silent = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.ctx.destination);
      src.start(0);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().then(() => this.applySettings());
    else this.applySettings();
  }

  /** 저장된 설정(효과음 · 음악)을 반영한다 */
  applySettings(): void {
    if (!this.ctx || !this.sfxBus || !this.musicBus) return;
    const { sound, music } = store.settings;
    const now = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(sound ? 1 : 0, now, 0.01);
    this.musicBus.gain.setTargetAtTime(music ? 0.55 : 0, now, 0.15);
    if (music && this.playingTrack !== this.wantedTrack) {
      // 다른 곡이 나오고 있으면 그 곡은 천천히 줄이고 새 곡을 천천히 키운다
      this.music?.stop();
      this.music = startMusic(this.ctx, this.musicBus, TRACKS[this.wantedTrack]);
      this.playingTrack = this.wantedTrack;
    }
    if (!music && this.music) {
      const m = this.music;
      this.music = null;
      this.playingTrack = null;
      setTimeout(() => m.stop(), 600);
    }
  }

  /** 소리 멈춤 · 재개. 이유별로 관리해, 모든 이유가 풀려야 다시 재생한다 */
  setPaused(paused: boolean, reason = 'app'): void {
    if (paused) this.pauseReasons.add(reason);
    else this.pauseReasons.delete(reason);
    if (!this.ctx) return;
    if (this.pauseReasons.size > 0) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  /** 효과음 재생. 잠금 해제 전이거나 효과음이 꺼져 있으면 아무것도 하지 않는다 */
  play(name: SfxName, opts: SfxOpts = {}): void {
    if (!this.ready || !this.ctx || !this.sfxBus || !store.settings.sound) return;
    (SFX[name] as Synth)(this.ctx, this.sfxBus, opts);
  }

  /** 짧은 진동. 앱은 네이티브 햅틱, 웹은 navigator.vibrate (Android 브라우저만) */
  vibrate(ms: number | number[]): void {
    if (!store.settings.vibration) return;
    if (Capacitor.isNativePlatform()) {
      const first = Array.isArray(ms) ? Math.max(...ms) : ms;
      const style = first <= 12 ? ImpactStyle.Light : first <= 22 ? ImpactStyle.Medium : ImpactStyle.Heavy;
      void Haptics.impact({ style }).catch(() => undefined);
      return;
    }
    try {
      navigator.vibrate?.(ms);
    } catch {
      // 지원하지 않는 브라우저
    }
  }
}

export const audio = new AudioManager();
