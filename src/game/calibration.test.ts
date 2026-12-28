import { describe, expect, it } from 'vitest';
import { LEADERBOARD_MIN_WINS, POSITIONS, SEASON_GAMES } from '../config/constants';
import type { RosterSlot, SpinResult } from '../types/game';
import { spinForRound } from './draftSequence';
import { bestNineFromSpins } from './hindsight';
import { mulberry32 } from './rng';
import { isLegend, playerRating, simulateSeason } from './simulate';
import { getAvailablePlayers, personKey } from './spin';

/**
 * Plays seeded drafts to check that the grades mean something. The game is
 * named after 162-0, so a perfect season has to be rare but really reachable.
 */
const DRAFTS = 400;

function playDraft(seed: number, choose: 'best' | 'random') {
  const rand = mulberry32(seed + 1);
  const roster: RosterSlot[] = POSITIONS.map((position) => ({ position, player: null }));
  const spins: SpinResult[] = [];
  for (let round = 1; round <= POSITIONS.length; round++) {
    const open = roster.filter((s) => !s.player).map((s) => s.position);
    const drafted = new Set(roster.flatMap((s) => (s.player ? [personKey(s.player)] : [])));
    const spin = spinForRound({
      mode: 'challenge',
      round,
      randSeed: seed,
      openPositions: open,
      drafted,
    });
    spins.push(spin);
    const options = getAvailablePlayers(spin, open, drafted).flatMap((player) =>
      player.positions
        .filter((position) => open.includes(position))
        .map((position) => ({
          player,
          position,
          value: playerRating(player, position) + (isLegend(player) ? 0.15 : 0),
        })),
    );
    const pick =
      choose === 'random'
        ? options[Math.floor(rand() * options.length)]!
        : options.reduce((a, b) => (b.value > a.value ? b : a));
    roster.find((s) => s.position === pick.position)!.player = pick.player;
  }
  return { spins, wins: simulateSeason(roster).wins };
}

const seeds = Array.from({ length: DRAFTS }, (_, i) => (i + 1) * 7919);
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]!;
const share = (list: number[], min: number) => list.filter((w) => w >= min).length / list.length;

describe('win curve calibration', () => {
  const strong = seeds.map((seed) => playDraft(seed, 'best'));
  const strongWins = strong.map((d) => d.wins);
  const hindsight = strong.map((d) => bestNineFromSpins(d.spins)!.result.wins);

  it('rewards good picks over random ones', () => {
    const random = median(seeds.map((seed) => playDraft(seed, 'random').wins));
    expect(random).toBeLessThan(85);
    expect(median(strongWins)).toBeGreaterThan(random + 30);
    expect(median(strongWins)).toBeGreaterThanOrEqual(100);
    expect(median(strongWins)).toBeLessThan(125);
  });

  it('puts a Dynasty within reach of strong drafting', () => {
    expect(share(strongWins, LEADERBOARD_MIN_WINS)).toBeGreaterThan(0.05);
    expect(share(strongWins, LEADERBOARD_MIN_WINS)).toBeLessThan(0.25);
  });

  it('makes a perfect season possible but rare', () => {
    expect(share(hindsight, SEASON_GAMES)).toBeGreaterThan(0.04);
    expect(share(hindsight, SEASON_GAMES)).toBeLessThan(0.2);
    expect(share(strongWins, SEASON_GAMES)).toBeLessThan(0.04);
  });

  it('almost always finds a nine in hindsight at least as good as the one drafted', () => {
    const beaten = strong.filter((d, i) => hindsight[i]! < d.wins).length;
    expect(beaten / DRAFTS).toBeLessThan(0.02);
  });
});
