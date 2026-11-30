/**
 * 배경 음악 (GDD 8.8). 음원 파일 없이 코드로 합성하는 8마디 루프 두 곡.
 * - menu (타이틀 · 스테이지 선택): 우쿨렐레 느낌의 스트럼 + 베이스 + 휘파람 멜로디. 느긋하고 멜로디가 있다.
 * - game (게임 플레이): 조금 빠르고 통통 튀는 뒷박 스트럼 + 걷는 베이스 + 가벼운 타악기 + 낮은 마림바.
 *   튕김 효과음('퐁')이 C5부터 장조 음계로 올라가며 몇 번째 튕김인지 알려 주므로,
 *   인게임 곡은 그 음역(C5 이상)을 비워 두고 조준하는 동안 귀에 거슬리지 않게 성기게 만든다.
 * 임시 음악이다. 출시 전에 실제 녹음 · 작곡 음원으로 바꿀 수 있다.
 * 짧은 간격으로 조금 앞의 음까지 미리 예약하는 방식(lookahead)이라 화면이 버벅여도 박자가 밀리지 않는다.
 */
export interface MusicHandle {
  stop(): void;
}

/** 스트럼 칸: d = 아래로, u = 위로, . = 쉼 */
type StrumSlot = 'd' | 'u' | '.';
/** 타악기 칸: k = 킥, h = 셰이커, . = 쉼 */
type PercSlot = 'k' | 'h' | '.';
type Row<T> = readonly T[];

export interface Track {
  readonly bpm: number;
  /** 코드 구성음 (MIDI). 스트럼은 이 순서로 친다 */
  readonly chords: Readonly<Record<string, readonly number[]>>;
  /** 코드별 베이스 근음 (MIDI) */
  readonly bass: Readonly<Record<string, number>>;
  /** 마디별 코드 이름 */
  readonly progression: readonly string[];
  /** 8분음표 8칸 */
  readonly strum: Row<StrumSlot>;
  /** 스트럼 한 번의 길이(초)와 크기. 짧을수록 끊어 치는 느낌 */
  readonly strumDecay: number;
  readonly strumGain: number;
  /** 베이스 (8칸): 근음에서 몇 반음 위인지, null = 쉼 */
  readonly bassLine: Row<number | null>;
  /** 타악기 (8칸). 없으면 치지 않는다 */
  readonly perc?: Row<PercSlot>;
  /** 마디별 멜로디 (8칸마다 MIDI 음 또는 null). 마디 자체가 null이면 멜로디 없음 */
  readonly melody: readonly (Row<number | null> | null)[];
  readonly lead: 'whistle' | 'marimba';
}

export const TRACKS = {
  menu: {
    bpm: 104,
    // 우쿨렐레 코드 (G C E A 줄 순서)
    chords: {
      C: [67, 60, 64, 72],
      G: [67, 62, 67, 71],
      Am: [69, 60, 64, 69],
      F: [69, 60, 65, 69],
    },
    bass: { C: 48, G: 43, Am: 45, F: 41 },
    progression: ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'],
    strum: ['d', '.', 'd', 'u', '.', 'u', 'd', 'u'],
    strumDecay: 0.42,
    strumGain: 0.07,
    bassLine: [0, null, null, null, 0, null, null, null],
    // 휘파람은 뒤 4마디만
    melody: [
      null,
      null,
      null,
      null,
      [79, null, 76, null, 79, null, 84, null],
      [83, null, 79, null, 74, null, null, null],
      [76, null, 81, null, 79, null, 76, null],
      [77, null, 76, null, 74, null, 72, null],
    ],
    lead: 'whistle',
  },
  game: {
    bpm: 122,
    // 낮은 자리 코드 (모두 C5 아래)
    chords: {
      F: [53, 57, 60, 65],
      G: [55, 59, 62, 67],
      Em: [52, 55, 59, 64],
      Am: [57, 60, 64, 69],
      C: [55, 60, 64, 67],
    },
    bass: { F: 41, G: 43, Em: 40, Am: 45, C: 36 },
    progression: ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'],
    // 뒷박만 짧게 끊어 친다
    strum: ['.', 'u', '.', 'u', '.', 'u', '.', 'u'],
    strumDecay: 0.16,
    strumGain: 0.055,
    bassLine: [0, null, 12, null, 0, 7, null, 7],
    perc: ['k', 'h', 'h', 'h', 'k', 'h', 'h', 'h'],
    // 낮은 마림바 (A3~A4), 뒤 4마디만 가끔
    melody: [
      null,
      null,
      null,
      null,
      [65, null, 64, null, 60, null, null, null],
      [62, null, null, 59, 62, null, 67, null],
      [64, null, 60, null, 67, null, 64, null],
      [60, null, null, null, null, null, null, null],
    ],
    lead: 'marimba',
  },
} as const satisfies Record<string, Track>;

export type TrackName = keyof typeof TRACKS;

const LOOKAHEAD = 0.2;
const TICK_MS = 40;
const FADE_IN = 0.6;

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);
const eighthOf = (track: Track) => 60 / track.bpm / 2;

const pluck = (ctx: AudioContext, out: AudioNode, t: number, freq: number, gain: number, decay: number) => {
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = freq;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3200, t);
  lp.frequency.exponentialRampToValueAtTime(900, t + Math.min(0.25, decay * 0.6));
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
  o.connect(lp).connect(g).connect(out);
  o.start(t);
  o.stop(t + decay + 0.03);
};

const bass = (ctx: AudioContext, out: AudioNode, t: number, freq: number, len: number) => {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len * 0.9);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len);
};

const whistle = (ctx: AudioContext, out: AudioNode, t: number, freq: number, eighth: number) => {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq * 0.97, t);
  o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
  const vib = ctx.createOscillator();
  const depth = ctx.createGain();
  vib.frequency.value = 5.5;
  depth.gain.value = freq * 0.008;
  vib.connect(depth).connect(o.frequency);
  const g = ctx.createGain();
  const len = eighth * 1.7;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.07, t + 0.04);
  g.gain.setValueAtTime(0.07, t + len - 0.06);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  vib.start(t);
  o.stop(t + len + 0.02);
  vib.stop(t + len + 0.02);
};

/** 나무 건반 느낌: 사인파 + 짧게 사라지는 4배음 */
const marimba = (ctx: AudioContext, out: AudioNode, t: number, freq: number) => {
  for (const [mult, peak, decay] of [
    [1, 0.11, 0.38],
    [4, 0.025, 0.06],
  ] as const) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = freq * mult;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + decay + 0.02);
  }
};

const kick = (ctx: AudioContext, out: AudioNode, t: number) => {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.18);
};

let noiseBuffer: AudioBuffer | null = null;
const shaker = (ctx: AudioContext, out: AudioNode, t: number, accent: boolean) => {
  if (!noiseBuffer || noiseBuffer.sampleRate !== ctx.sampleRate) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource();
  s.buffer = noiseBuffer;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 6500;
  const g = ctx.createGain();
  const peak = accent ? 0.035 : 0.018;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  s.connect(hp).connect(g).connect(out);
  s.start(t);
  s.stop(t + 0.06);
};

/** 루프 재생 시작 (천천히 커진다). stop()을 부르면 다음 예약부터 멈추고 천천히 작아진다 */
export const startMusic = (ctx: AudioContext, out: AudioNode, track: Track): MusicHandle => {
  const eighth = eighthOf(track);
  const bus = ctx.createGain();
  bus.gain.setValueAtTime(0.0001, ctx.currentTime);
  bus.gain.exponentialRampToValueAtTime(1, ctx.currentTime + FADE_IN);
  bus.connect(out);
  let step = 0;
  let next = ctx.currentTime + 0.1;

  const schedule = () => {
    while (next < ctx.currentTime + LOOKAHEAD) {
      const bar = Math.floor(step / 8) % track.progression.length;
      const slot = step % 8;
      const chord = track.progression[bar]!;
      const s = track.strum[slot]!;
      if (s !== '.') {
        const notes = s === 'd' ? track.chords[chord]! : [...track.chords[chord]!].reverse();
        // 줄마다 조금씩 늦게 (스트럼 느낌), 위로 칠 때는 더 작게
        const gain = s === 'd' ? track.strumGain : track.strumGain * 0.65;
        notes.forEach((n, i) => pluck(ctx, bus, next + i * 0.012, midi(n), gain, track.strumDecay));
      }
      const b = track.bassLine[slot];
      if (b !== null && b !== undefined) {
        // 다음 베이스 음까지의 길이 (최대 2칸)
        const gap = track.bassLine[slot + 1] === null ? 2 : 1;
        bass(ctx, bus, next, midi(track.bass[chord]! + b), eighth * gap);
      }
      const p = track.perc?.[slot];
      if (p === 'k') kick(ctx, bus, next);
      else if (p === 'h') shaker(ctx, bus, next, slot % 2 === 0);
      const m = track.melody[bar]?.[slot];
      if (m !== null && m !== undefined) {
        if (track.lead === 'whistle') whistle(ctx, bus, next, midi(m), eighth);
        else marimba(ctx, bus, next, midi(m));
      }
      next += eighth;
      step += 1;
    }
  };
  schedule();
  const timer = setInterval(schedule, TICK_MS);

  return {
    stop: () => {
      clearInterval(timer);
      const now = ctx.currentTime;
      // 커지는 도중에 멈춰도 소리가 튀지 않게 지금 크기에서 이어서 줄인다
      if (typeof bus.gain.cancelAndHoldAtTime === 'function') bus.gain.cancelAndHoldAtTime(now);
      else bus.gain.cancelScheduledValues(now);
      bus.gain.setTargetAtTime(0.0001, now, 0.15);
      setTimeout(() => bus.disconnect(), 1200);
    },
  };
};

/** 루프 한 바퀴 길이 (초) */
export const loopSeconds = (track: Track): number => eighthOf(track) * 8 * track.progression.length;
