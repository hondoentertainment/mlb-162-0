import { POSITIONS } from '../config/constants.js';
import { PLAYERS } from '../data/players.js';
import { isPoolLoaded, setPool } from '../data/pool.js';
import { spinForRound } from './draftSequence.js';
import { simulateSeason } from './simulate.js';
import { getAvailablePlayers, personKey } from './spin.js';
import { parsePicks, type SubmittedPick } from './submittedPick.js';
import type { Player, RosterSlot, SeasonResult } from '../types/game.js';

export { parsePicks, type SubmittedPick };

export type VerifyResult =
  | { ok: true; roster: RosterSlot[]; result: SeasonResult }
  | { ok: false; error: string };

const PLAYER_BY_ID: Map<string, Player> = new Map(PLAYERS.map((p) => [p.id, p]));

function verifySeededRun(
  mode: 'daily' | 'challenge',
  picks: SubmittedPick[],
  opts: { dateKey?: string; randSeed?: number },
): VerifyResult {
  // Server-side there is no bundle to protect, so prime the pool directly.
  if (!isPoolLoaded()) setPool(PLAYERS);

  if (picks.length !== POSITIONS.length) {
    return { ok: false, error: `Expected ${POSITIONS.length} picks` };
  }

  const roster: RosterSlot[] = POSITIONS.map((position) => ({ position, player: null }));

  for (let i = 0; i < picks.length; i++) {
    const pick = picks[i]!;
    const round = i + 1;

    const slot = roster.find((s) => s.position === pick.position);
    if (!slot) return { ok: false, error: `Unknown position at round ${round}` };
    if (slot.player) return { ok: false, error: `Position ${pick.position} filled twice` };

    const player = PLAYER_BY_ID.get(pick.playerId);
    if (!player) return { ok: false, error: `Unknown player at round ${round}` };
    if (!player.positions.includes(pick.position)) {
      return { ok: false, error: `${player.name} cannot play ${pick.position}` };
    }

    const open = roster.filter((s) => !s.player).map((s) => s.position);
    const drafted = new Set(
      roster.filter((s) => s.player).map((s) => personKey(s.player!)),
    );
    if (drafted.has(personKey(player))) {
      return { ok: false, error: `${player.name} drafted twice` };
    }

    const spin = spinForRound({
      mode,
      round,
      randSeed: opts.randSeed ?? 0,
      dateKey: opts.dateKey,
      openPositions: open,
      drafted,
    });

    const available = getAvailablePlayers(spin, open, drafted);
    if (!available.some((p) => p.id === player.id)) {
      return { ok: false, error: `${player.name} was not available in round ${round}` };
    }

    slot.player = player;
  }

  return { ok: true, roster, result: simulateSeason(roster) };
}

/**
 * Replays a Daily run against that date's seed. Every pick must have been
 * legally available on the spin its round actually produced, so a client
 * cannot post a roster it never drafted or a record it never earned.
 */
export function verifyDailyRun(dateKey: string, picks: SubmittedPick[]): VerifyResult {
  return verifySeededRun('daily', picks, { dateKey });
}

/** Same replay rules as Daily, keyed off a challenge code's seed. */
export function verifyChallengeRun(randSeed: number, picks: SubmittedPick[]): VerifyResult {
  return verifySeededRun('challenge', picks, { randSeed });
}
