import { POSITIONS } from '../config/constants.js';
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
}): string {
  const { result, modeLabel, rosterNames, dateKey, challengeCode } = input;
  const lines = [
    `162-0 · ${result.wins}-${result.losses} · ${result.gradeLabel}`,
    dateKey ? `${modeLabel} ${dateKey}` : `Mode: ${modeLabel}`,
    ratingSquares(result),
  ];
  // Everyone gets the same spins in the seeded modes, so names would give them
  // away to anyone who has not played yet.
  if (!dateKey && !challengeCode) lines.push(rosterNames.join(' · '));
  lines.push('Can you go 162-0?');
  lines.push(
    challengeCode ? challengeShareUrl(challengeCode) : `${window.location.origin}/`,
  );
  return lines.join('\n');
}
