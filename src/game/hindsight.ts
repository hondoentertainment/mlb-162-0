import { POSITIONS } from '../config/constants.js';
import type { Player, RosterSlot, SeasonResult, SpinResult } from '../types/game.js';
import { LEGEND_BONUS, isLegend, playerRating, simulateSeason } from './simulate.js';
import { personKey, playersOnSpin } from './spin.js';

export interface HindsightNine {
  roster: RosterSlot[];
  result: SeasonResult;
}

interface Partial {
  value: number;
  picks: { slot: number; player: Player }[];
  people: Set<string>;
}

/**
 * The strongest nine these spins offered: one player per spin, one per slot.
 *
 * Works round by round over which slots are filled, keeping the best partial
 * roster for each combination. It optimises the average rating and legend
 * bonus, which carry nearly all of the season formula, so treat the result as
 * a nine that was really there rather than a proven ceiling.
 */
export function bestNineFromSpins(spins: readonly SpinResult[]): HindsightNine | null {
  if (spins.length !== POSITIONS.length) return null;

  let frontier = new Map<number, Partial>([[0, { value: 0, picks: [], people: new Set() }]]);

  for (const spin of spins) {
    const options = playersOnSpin(spin).flatMap((player) =>
      player.positions.map((position) => ({
        player,
        person: personKey(player),
        slot: POSITIONS.indexOf(position),
        value:
          (playerRating(player, position) * 0.8) / POSITIONS.length +
          (isLegend(player) ? LEGEND_BONUS : 0),
      })),
    );
    const next = new Map<number, Partial>();
    for (const [filled, partial] of frontier) {
      for (const option of options) {
        const bit = 1 << option.slot;
        if (filled & bit || partial.people.has(option.person)) continue;
        const value = partial.value + option.value;
        const current = next.get(filled | bit);
        if (current && current.value >= value) continue;
        next.set(filled | bit, {
          value,
          picks: [...partial.picks, { slot: option.slot, player: option.player }],
          people: new Set(partial.people).add(option.person),
        });
      }
    }
    frontier = next;
  }

  const best = frontier.get((1 << POSITIONS.length) - 1);
  if (!best) return null;
  const roster: RosterSlot[] = POSITIONS.map((position, slot) => ({
    position,
    player: best.picks.find((pick) => pick.slot === slot)?.player ?? null,
  }));
  return { roster, result: simulateSeason(roster) };
}
