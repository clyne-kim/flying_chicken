/**
 * 배경 음악 (GDD 8.8): 우쿨렐레 느낌의 스트럼 + 베이스 + 휘파람 멜로디를 코드로 합성하는 8마디 루프.
 * 임시 음악이다. 출시 전에 실제 녹음 · 작곡 음원으로 바꿀 수 있다.
 * 짧은 간격으로 조금 앞의 음까지 미리 예약하는 방식(lookahead)이라 화면이 버벅여도 박자가 밀리지 않는다.
 */
export interface MusicHandle {
  stop(): void;
}

const BPM = 104;
const EIGHTH = 60 / BPM / 2;
const BAR = EIGHTH * 8;
const LOOKAHEAD = 0.2;
const TICK_MS = 40;

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/** 우쿨렐레 코드 (G C E A 줄 순서의 MIDI 음) */
const CHORDS: Record<string, readonly number[]> = {
  C: [67, 60, 64, 72],
  G: [67, 62, 67, 71],
  Am: [69, 60, 64, 69],
  F: [69, 60, 65, 69],
};
const BASS: Record<string, number> = { C: 48, G: 43, Am: 45, F: 41 };
const PROGRESSION = ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'] as const;
/** 스트럼 패턴 (8분음표 8칸): d = 아래로, u = 위로, . = 쉼 */
const STRUM = ['d', '.', 'd', 'u', '.', 'u', 'd', 'u'] as const;
/** 휘파람 멜로디 (뒤 4마디, 8분음표 칸마다 MIDI 음 또는 null) */
const MELODY: readonly (readonly (number | null)[])[] = [
  [79, null, 76, null, 79, null, 84, null],
  [83, null, 79, null, 74, null, null, null],
  [76, null, 81, null, 79, null, 76, null],
  [77, null, 76, null, 74, null, 72, null],
];

const pluck = (ctx: AudioContext, out: AudioNode, t: number, freq: number, gain: number) => {
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = freq;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3200, t);
  lp.frequency.exponentialRampToValueAtTime(900, t + 0.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
  o.connect(lp).connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.45);
};

const bass = (ctx: AudioContext, out: AudioNode, t: number, freq: number) => {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + EIGHTH * 1.8);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + EIGHTH * 2);
};

const whistle = (ctx: AudioContext, out: AudioNode, t: number, freq: number) => {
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
  const len = EIGHTH * 1.7;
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

/** 루프 재생 시작. stop()을 부르면 다음 예약부터 멈춘다 */
export const startMusic = (ctx: AudioContext, out: AudioNode): MusicHandle => {
  const bus = ctx.createGain();
  bus.gain.value = 1;
  bus.connect(out);
  let step = 0;
  let next = ctx.currentTime + 0.1;

  const schedule = () => {
    while (next < ctx.currentTime + LOOKAHEAD) {
      const bar = Math.floor(step / 8) % PROGRESSION.length;
      const slot = step % 8;
      const chord = PROGRESSION[bar]!;
      const s = STRUM[slot]!;
      if (s !== '.') {
        const notes = s === 'd' ? CHORDS[chord]! : [...CHORDS[chord]!].reverse();
        // 줄마다 조금씩 늦게 (스트럼 느낌), 위로 칠 때는 더 작게
        notes.forEach((n, i) => pluck(ctx, bus, next + i * 0.012, midi(n), s === 'd' ? 0.07 : 0.045));
      }
      if (slot === 0 || slot === 4) bass(ctx, bus, next, midi(BASS[chord]!));
      if (bar >= 4) {
        const m = MELODY[bar - 4]![slot];
        if (m !== null && m !== undefined) whistle(ctx, bus, next, midi(m));
      }
      next += EIGHTH;
      step += 1;
    }
  };
  schedule();
  const timer = setInterval(schedule, TICK_MS);

  return {
    stop: () => {
      clearInterval(timer);
      bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.05);
      setTimeout(() => bus.disconnect(), 500);
    },
  };
};

/** 루프 한 바퀴 길이 (초) */
export const LOOP_SECONDS = BAR * PROGRESSION.length;
