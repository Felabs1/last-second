import { describe, expect, it } from 'vitest';
import { TRICKS, turned, type Sim, type Trick } from '../src/sim';

const at = (o: Partial<Sim>) => turned({ phase: 'falling', t: 5, trick: 0, trickT: 0, ...o } as Sim), whole = Math.PI * 2;
describe('what others see when somebody does a trick', () => {
  it('goes right round, the way that was asked for', () => { const end = (trick: Trick) => at({ trick, trickT: TRICKS[trick].time }); expect(end(1).yaw).toBeCloseTo(-whole); expect(end(2).yaw).toBeCloseTo(whole); expect(end(3).pitch).toBeCloseTo(whole); expect(end(4).pitch).toBeCloseTo(-whole); });
  it('is upside down half way through a flip', () => { expect(at({ trick: 4, trickT: TRICKS[4].time / 2 }).pitch).toBeCloseTo(-Math.PI); });
  it('goes over once out of the door, then falls flat', () => { expect(at({ t: 1.05 }).pitch).toBeCloseTo(-Math.PI); expect(at({})).toEqual({ yaw: 0, pitch: 0 }); expect(at({ phase: 'open', trick: 4, trickT: 0.4 })).toEqual({ yaw: 0, pitch: 0 }); });
});
