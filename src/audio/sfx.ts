/**
 * 효과음 합성 (GDD 8.8). 모두 짧은 오실레이터 · 잡음 조합이라 음원 파일이 필요 없다.
 * 소리 크기는 보수적으로 잡았다 (실제 기기에서 들어 보고 조정).
 */
export interface SfxOpts {
  /** 튕김: 몇 번째 튕김인지 (1부터). 올라갈수록 음이 높아진다 */
  readonly index?: number;
}

export type Synth = (ctx: AudioContext, out: AudioNode, o: SfxOpts) => void;

/** 감쇠 엔벨로프가 걸린 게인 노드 */
const env = (ctx: AudioContext, out: AudioNode, t0: number, peak: number, attack: number, decay: number): GainNode => {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  g.connect(out);
  return g;
};

const osc = (
  ctx: AudioContext,
  out: AudioNode,
  type: OscillatorType,
  t0: number,
  dur: number,
  f0: number,
  f1: number = f0,
): OscillatorNode => {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  o.connect(out);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
  return o;
};

let noiseBuffer: AudioBuffer | null = null;
const noise = (ctx: AudioContext, out: AudioNode, t0: number, dur: number): AudioBufferSourceNode => {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer;
  s.connect(out);
  s.start(t0);
  s.stop(t0 + dur);
  return s;
};

const filter = (ctx: AudioContext, out: AudioNode, type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode => {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(out);
  return f;
};

/** 튕김 음 높이: 장조 음계를 따라 올라간다 (몇 번째 튕김인지 귀로 알 수 있게) */
const BOUNCE_SEMITONES = [0, 2, 4, 7, 9, 12, 14, 16];
export const bounceFrequency = (index: number): number => {
  const i = Math.max(0, Math.min(BOUNCE_SEMITONES.length - 1, index - 1));
  return 523.25 * 2 ** (BOUNCE_SEMITONES[i]! / 12);
};

export const SFX = {
  /** 버튼 */
  ui: (ctx, out) => {
    const t = ctx.currentTime;
    osc(ctx, env(ctx, out, t, 0.18, 0.004, 0.07), 'sine', t, 0.08, 1100, 760);
  },

  /** 조준 시작: '끼익' 당김 소리 */
  aim: (ctx, out) => {
    const t = ctx.currentTime;
    const bp = filter(ctx, env(ctx, out, t, 0.07, 0.02, 0.16), 'bandpass', 1400, 6);
    osc(ctx, bp, 'sawtooth', t, 0.18, 380, 620);
  },

  /** 발사: '꼬꼬!' (짧은 두 번) */
  launch: (ctx, out) => {
    const t = ctx.currentTime;
    for (const [dt, f] of [
      [0, 720],
      [0.12, 820],
    ] as const) {
      const bp = filter(ctx, env(ctx, out, t + dt, 0.22, 0.008, 0.09), 'bandpass', 1300, 2.5);
      osc(ctx, bp, 'square', t + dt, 0.1, f, f * 0.62);
    }
  },

  /** 튕김: '퐁'. index가 클수록 높다 */
  bounce: (ctx, out, o) => {
    const t = ctx.currentTime;
    const f = bounceFrequency(o.index ?? 1);
    osc(ctx, env(ctx, out, t, 0.26, 0.003, 0.2), 'sine', t, 0.12, f * 1.5, f);
    osc(ctx, env(ctx, out, t, 0.06, 0.003, 0.08), 'triangle', t, 0.08, f * 3, f * 2);
  },

  /** 트램펄린 (N을 쓰지 않음): '보잉' 스프링 소리. 튕김 음 높이를 올리지 않는다 */
  trampoline: (ctx, out) => {
    const t = ctx.currentTime;
    const o = osc(ctx, env(ctx, out, t, 0.22, 0.005, 0.32), 'sine', t, 0.34, 180, 520);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 22;
    depth.gain.value = 40;
    lfo.connect(depth).connect(o.frequency);
    lfo.start(t);
    lfo.stop(t + 0.4);
  },

  /** 울타리 부서짐: '빠각' */
  fence: (ctx, out) => {
    const t = ctx.currentTime;
    noise(ctx, filter(ctx, env(ctx, out, t, 0.3, 0.002, 0.14), 'bandpass', 1800, 1.2), t, 0.18);
    osc(ctx, env(ctx, out, t, 0.2, 0.003, 0.12), 'triangle', t, 0.14, 160, 70);
  },

  /** 포탈: '슈욱' */
  portal: (ctx, out) => {
    const t = ctx.currentTime;
    const f = filter(ctx, env(ctx, out, t, 0.16, 0.05, 0.22), 'bandpass', 400, 3);
    f.frequency.exponentialRampToValueAtTime(3200, t + 0.26);
    noise(ctx, f, t, 0.3);
    osc(ctx, env(ctx, out, t, 0.06, 0.04, 0.2), 'sine', t, 0.25, 500, 1400);
  },

  /** 옥수수: 반짝 두 음 */
  corn: (ctx, out) => {
    const t = ctx.currentTime;
    osc(ctx, env(ctx, out, t, 0.18, 0.004, 0.1), 'triangle', t, 0.1, 1318.5);
    osc(ctx, env(ctx, out, t + 0.08, 0.18, 0.004, 0.18), 'triangle', t + 0.08, 0.18, 1975.5);
  },

  /** 눈옷 입기: '뽀득' */
  snow: (ctx, out) => {
    const t = ctx.currentTime;
    for (const dt of [0, 0.07]) noise(ctx, filter(ctx, env(ctx, out, t + dt, 0.22, 0.005, 0.07), 'bandpass', 1800, 1.5), t + dt, 0.09);
    osc(ctx, env(ctx, out, t + 0.05, 0.08, 0.004, 0.14), 'sine', t + 0.05, 0.15, 880, 1320);
  },

  /** 꽃 스위치: '뿅' 하고 열리는 소리 */
  flower: (ctx, out) => {
    const t = ctx.currentTime;
    osc(ctx, env(ctx, out, t, 0.14, 0.004, 0.12), 'sine', t, 0.14, 660, 990);
    osc(ctx, env(ctx, out, t + 0.08, 0.12, 0.004, 0.2), 'triangle', t + 0.08, 0.22, 1318.5);
  },

  /** 덩굴이 풀리는 소리: 잎이 스치는 '사르르' */
  vine: (ctx, out) => {
    const t = ctx.currentTime;
    noise(ctx, filter(ctx, env(ctx, out, t, 0.16, 0.03, 0.42), 'bandpass', 2600, 0.9), t, 0.5);
    noise(ctx, filter(ctx, env(ctx, out, t + 0.12, 0.09, 0.02, 0.3), 'highpass', 4200), t + 0.12, 0.35);
  },

  /** 눈옷이 막아 줌: '퍽' 하고 반짝 */
  snowman: (ctx, out) => {
    const t = ctx.currentTime;
    noise(ctx, filter(ctx, env(ctx, out, t, 0.26, 0.004, 0.18), 'lowpass', 900), t, 0.2);
    osc(ctx, env(ctx, out, t + 0.06, 0.14, 0.004, 0.16), 'triangle', t + 0.06, 0.18, 1046.5);
    osc(ctx, env(ctx, out, t + 0.15, 0.14, 0.004, 0.24), 'triangle', t + 0.15, 0.26, 1568);
  },

  /** 사라짐 (튕김 한도 · 지푸라기 · 여우): '푸슝' 내려가는 소리 */
  vanish: (ctx, out) => {
    const t = ctx.currentTime;
    noise(ctx, filter(ctx, env(ctx, out, t, 0.12, 0.01, 0.25), 'lowpass', 1200), t, 0.3);
    osc(ctx, env(ctx, out, t, 0.16, 0.01, 0.3), 'triangle', t, 0.32, 520, 180);
  },

  /** 알에 금 가는 소리: '빠직' (짧은 틱) */
  crack: (ctx, out) => {
    const t = ctx.currentTime;
    noise(ctx, filter(ctx, env(ctx, out, t, 0.28, 0.001, 0.05), 'highpass', 2500), t, 0.06);
    osc(ctx, env(ctx, out, t, 0.08, 0.001, 0.04), 'square', t, 0.05, 2400, 1800);
  },

  /** 병아리: '삐약' */
  peep: (ctx, out) => {
    const t = ctx.currentTime;
    for (const dt of [0, 0.16]) {
      const o = osc(ctx, env(ctx, out, t + dt, 0.16, 0.01, 0.1), 'sine', t + dt, 0.12, 1900);
      o.frequency.linearRampToValueAtTime(2700, t + dt + 0.05);
      o.frequency.linearRampToValueAtTime(2100, t + dt + 0.12);
    }
  },

  /** 결과 화면 별 하나 */
  star: (ctx, out, o) => {
    const t = ctx.currentTime;
    const f = 880 * 2 ** (((o.index ?? 1) - 1) * 4 / 12);
    osc(ctx, env(ctx, out, t, 0.16, 0.004, 0.35), 'triangle', t, 0.4, f);
    osc(ctx, env(ctx, out, t, 0.05, 0.004, 0.3), 'sine', t, 0.35, f * 2);
  },

  /** 전부 클리어 팡파르: 도-미-솔-도 */
  fanfare: (ctx, out) => {
    const t = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const at = t + i * 0.11;
      const dur = i === 3 ? 0.6 : 0.18;
      osc(ctx, env(ctx, out, at, 0.15, 0.006, dur), 'triangle', at, dur, f);
      osc(ctx, env(ctx, out, at, 0.05, 0.006, dur), 'sine', at, dur, f * 2);
    });
  },
} satisfies Record<string, Synth>;

export type SfxName = keyof typeof SFX;
