import { POSITIONS, SEASON_GAMES } from '../config/constants.js';
import type { SeasonResult } from '../types/game.js';
import { challengeShareUrl } from './challenge.js';

/** One square per slot, C through SP, by how strong the pick was. */
export function ratingSquares(result: SeasonResult): string {
  return POSITIONS.map((position) => {
    const rating = result.contributions.find((c) => c.position === position)?.rating ?? 0;
    if (rating >= 0.6) return '🟩';
    return rating >= 0.4 ? '🟨' : '🟥';
  }).join('');
}

export function buildShareText(input: {
  result: SeasonResult;
  modeLabel: string;
  rosterNames: string[];
  dateKey?: string | null;
  challengeCode?: string | null;
  /** Seeded modes only: the computer's wins on the same seed. */
  houseWins?: number | null;
}): string {
  const { result, modeLabel, rosterNames, dateKey, challengeCode, houseWins } = input;
  const lines = [
    `162-0 · ${result.wins}-${result.losses} · ${result.gradeLabel}`,
    dateKey ? `${modeLabel} ${dateKey}` : `Mode: ${modeLabel}`,
    ratingSquares(result),
  ];
  if (houseWins != null) {
    const verdict =
      result.wins > houseWins ? 'Beat' : result.wins < houseWins ? 'Lost to' : 'Tied';
    lines.push(`${verdict} the House (${houseWins}-${SEASON_GAMES - houseWins})`);
  }
  // Everyone gets the same spins in the seeded modes, so names would give them
  // away to anyone who has not played yet.
  if (!dateKey && !challengeCode) lines.push(rosterNames.join(' · '));
  lines.push('Can you go 162-0?');
  lines.push(
    challengeCode ? challengeShareUrl(challengeCode) : `${window.location.origin}/`,
  );
  return lines.join('\n');
}
