import { describe, expect, it } from 'vitest';
import { POSITIONS } from '../config/constants';
import type { SpinResult } from '../types/game';
import { bestNineFromSpins } from './hindsight';
import { personKey, playersOnSpin } from './spin';

const spins: SpinResult[] = [
  '1950s',
  '1960s',
  '1970s',
  '1980s',
  '1990s',
  '2000s',
  '2010s',
  '2020s',
  '1950s',
].map(decade => ({ franchiseId: 'nyy', decade: decade as SpinResult['decade'] }));

describe('bestNineFromSpins', () => {
  it('fields a legal nine with one player from each spin', () => {
    const best = bestNineFromSpins(spins)!;
    const players = best.roster.map(s => s.player!);
    expect(best.roster.map(s => s.position)).toEqual([...POSITIONS]);
    best.roster.forEach(s => expect(s.player!.positions).toContain(s.position));
    expect(new Set(players.map(personKey)).size).toBe(9);

    const used = (s: SpinResult) =>
      players.filter(p => p.decade === s.decade && playersOnSpin(s).includes(p)).length;
    expect(used(spins[0]!)).toBe(2);
    expect(used(spins[1]!)).toBe(1);
  });

  it('has nothing to say about an unfinished draft', () => {
    expect(bestNineFromSpins(spins.slice(0, 4))).toBeNull();
  });
});
