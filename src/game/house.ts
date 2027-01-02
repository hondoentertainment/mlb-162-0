import { POSITIONS, type Position } from '../config/constants.js';
import type { Player, RosterSlot, SeasonResult, SpinResult } from '../types/game.js';
import { decodeChallengeSeed } from './challenge.js';
import { spinForRound } from './draftSequence.js';
import { LEGEND_BONUS, isLegend, playerRating, simulateSeason } from './simulate.js';
import { getAvailablePlayers, personKey } from './spin.js';
import type { SubmittedPick } from './submittedPick.js';

/** A seeded draft everyone gets the same spins for. */
export type SeededDraft = { dateKey: string } | { challengeCode: string };

export interface HouseSeason {
  roster: RosterSlot[];
  spins: SpinResult[];
  picks: SubmittedPick[];
  result: SeasonResult;
}

/** What a pick adds, on the scale the season formula uses. */
function pickValue(player: Player, position: Position): number {
  return (
    (playerRating(player, position) * 0.8) / POSITIONS.length +
    (isLegend(player) ? LEGEND_BONUS : 0)
  );
}

/** Takes the most valuable legal pick every round and never looks ahead. */
function draft(seed: { mode: 'daily' | 'challenge'; randSeed: number; dateKey?: string }) {
  const roster: RosterSlot[] = POSITIONS.map((position) => ({ position, player: null }));
  const spins: SpinResult[] = [];
  const picks: SubmittedPick[] = [];

  for (let round = 1; round <= POSITIONS.length; round++) {
    const open = roster.filter((s) => !s.player).map((s) => s.position);
    const drafted = new Set(roster.flatMap((s) => (s.player ? [personKey(s.player)] : [])));
    const spin = spinForRound({ ...seed, round, openPositions: open, drafted });
    let best: { player: Player; position: Position; value: number } | null = null;
    for (const player of getAvailablePlayers(spin, open, drafted)) {
      for (const position of player.positions) {
        if (!open.includes(position)) continue;
        const value = pickValue(player, position);
        if (!best || value > best.value) best = { player, position, value };
      }
    }
    if (!best) return null;
    const { player, position } = best;
    roster.find((s) => s.position === position)!.player = player;
    spins.push(spin);
    picks.push({ position, playerId: player.id });
  }
  return { roster, spins, picks, result: simulateSeason(roster) };
}

const cache = new Map<string, HouseSeason | null>();

/**
 * The House: a computer manager who drafts the same seed as everyone else, so
 * there is a score to beat before anyone has posted one. Needs the player pool.
 */
export function houseSeason(seeded: SeededDraft): HouseSeason | null {
  const key = 'dateKey' in seeded ? seeded.dateKey : `#${seeded.challengeCode}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  let season: HouseSeason | null = null;
  if ('dateKey' in seeded) {
    season = draft({ mode: 'daily', randSeed: 0, dateKey: seeded.dateKey });
  } else {
    const randSeed = decodeChallengeSeed(seeded.challengeCode);
    if (randSeed != null) season = draft({ mode: 'challenge', randSeed });
  }
  cache.set(key, season);
  return season;
}

/** Which seeded draft a game belongs to, if any. */
export function seededDraft(game: {
  dateKey: string | null;
  challengeCode: string | null;
}): SeededDraft | null {
  if (game.dateKey) return { dateKey: game.dateKey };
  return game.challengeCode ? { challengeCode: game.challengeCode } : null;
}

export function houseVerdict(wins: number, houseWins: number): string {
  const gap = Math.abs(wins - houseWins);
  if (!gap) return 'You tied the House.';
  const margin = `${gap} ${gap === 1 ? 'win' : 'wins'}`;
  return wins > houseWins ? `You beat the House by ${margin}.` : `The House beat you by ${margin}.`;
}
