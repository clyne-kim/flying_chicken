import { describe, expect, it } from 'vitest';
import { loopSeconds, TRACKS, type Track } from '../src/audio/music';

// 곡 데이터 오타는 타입 검사로 잡히지 않고, 재생 중 매 박자 예외가 나서 소리가 안 난다
describe('배경 음악 곡 데이터', () => {
  for (const [name, track] of Object.entries(TRACKS) as [string, Track][]) {
    describe(name, () => {
      it('진행의 모든 코드에 구성음과 베이스가 있다', () => {
        for (const c of track.progression) {
          expect(track.chords[c], c).toBeDefined();
          expect(track.chords[c]!.length).toBeGreaterThan(0);
          expect(track.bass[c], c).toBeTypeOf('number');
        }
      });

      it('패턴은 모두 8칸이다', () => {
        expect(track.strum).toHaveLength(8);
        expect(track.bassLine).toHaveLength(8);
        if (track.perc) expect(track.perc).toHaveLength(8);
        for (const row of track.melody) if (row) expect(row).toHaveLength(8);
      });

      it('멜로디 마디 수가 진행과 같다', () => {
        expect(track.melody).toHaveLength(track.progression.length);
      });

      it('루프 길이가 적당하다', () => {
        expect(loopSeconds(track)).toBeGreaterThan(10);
        expect(loopSeconds(track)).toBeLessThan(40);
      });
    });
  }

  it('인게임 곡은 튕김 효과음 음역(C5 = MIDI 72 이상)을 비워 둔다', () => {
    const g = TRACKS.game as Track;
    const notes = [...Object.values(g.chords).flat(), ...g.melody.flatMap((r) => r ?? []).filter((n) => n !== null)];
    for (const n of notes) expect(n).toBeLessThan(72);
  });

  it('두 곡은 서로 다르다', () => {
    expect(TRACKS.menu.bpm).not.toBe(TRACKS.game.bpm);
    expect(TRACKS.menu.progression).not.toEqual(TRACKS.game.progression);
  });
});
