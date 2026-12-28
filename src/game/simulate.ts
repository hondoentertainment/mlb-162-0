import { POSITIONS, SEASON_GAMES, type Position } from '../config/constants.js';
import type { Player, RosterSlot, SeasonResult, SlotContribution } from '../types/game.js';
import { gradeForWins, scoreFromWins } from './grades.js';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function hitterScore(player: Player): number {
  const b = player.batting;
  if (!b) return 0.2;
  // Peak reference roughly Bonds/Trout/Williams territory
  const ops = b.obp + b.slg;
  const opsPart = clamp((ops - 0.62) / (1.12 - 0.62), 0, 1);
  const avgPart = clamp((b.avg - 0.22) / (0.33 - 0.22), 0, 1);
  const tierPart = (player.tier - 1) / 4;
  const hofBonus = player.hof ? 0.06 : 0;
  return clamp(opsPart * 0.5 + avgPart * 0.18 + tierPart * 0.26 + hofBonus, 0, 1);
}

function pitcherScore(player: Player): number {
  const p = player.pitching;
  if (!p) return 0.2;
  const eraPart = clamp((4.8 - p.era) / (4.8 - 1.9), 0, 1);
  const whipPart = clamp((1.45 - p.whip) / (1.45 - 0.9), 0, 1);
  const kPart = clamp((p.k9 - 5) / (12 - 5), 0, 1);
  const tierPart = (player.tier - 1) / 4;
  const hofBonus = player.hof ? 0.06 : 0;
  return clamp(eraPart * 0.38 + whipPart * 0.22 + kPart * 0.14 + tierPart * 0.2 + hofBonus, 0, 1);
}

export function playerRating(player: Player, position: Position): number {
  const fit = player.positions.includes(position) ? 1 : 0.75;
  const base = position === 'SP' ? pitcherScore(player) : hitterScore(player);
  return clamp(base * fit, 0, 1);
}

/** Season strength each Hall of Famer or tier-5 star adds on top of his line. */
export const LEGEND_BONUS = 0.014;

export function isLegend(player: Player): boolean {
  return player.tier >= 5 || player.hof;
}

/**
 * Season strength → wins, joined by straight lines.
 *
 * Set from simulated drafts (see calibration.test.ts), because strength is an
 * average over nine slots and real drafts never get near 1. The best nine that
 * a random set of spins offers lands around 0.61, and above 0.675 in roughly
 * one set in ten. Those are the drafts where 162-0 is on the board.
 */
const WIN_CURVE: readonly (readonly [strength: number, wins: number])[] = [
  [0, 20],
  [0.2, 45],
  [0.35, 65],
  [0.45, 85],
  [0.51, 100],
  [0.61, 140],
  [0.675, SEASON_GAMES],
];

function winsFromStrength(strength: number, filled: number): number {
  // Incomplete roster hard-caps wins
  if (filled < POSITIONS.length) {
    const penalty = (POSITIONS.length - filled) * 18;
    const raw = 40 + strength * 70;
    return clamp(Math.round(raw - penalty), 0, 120);
  }

  for (let i = 1; i < WIN_CURVE.length; i++) {
    const [s0, w0] = WIN_CURVE[i - 1]!;
    const [s1, w1] = WIN_CURVE[i]!;
    if (strength < s1) return Math.round(w0 + ((strength - s0) / (s1 - s0)) * (w1 - w0));
  }
  return SEASON_GAMES;
}

export function simulateSeason(roster: RosterSlot[]): SeasonResult {
  const ratings: { position: Position; player: Player | null; rating: number }[] =
    roster.map((slot) => ({
      position: slot.position,
      player: slot.player,
      rating: slot.player ? playerRating(slot.player, slot.position) : 0,
    }));

  const filled = ratings.filter((r) => r.player).length;
  const mean =
    filled === 0
      ? 0
      : ratings.reduce((sum, r) => sum + r.rating, 0) / POSITIONS.length;

  // Balance: punish variance / weak links
  const filledRatings = ratings.filter((r) => r.player).map((r) => r.rating);
  const min = filledRatings.length ? Math.min(...filledRatings) : 0;
  const max = filledRatings.length ? Math.max(...filledRatings) : 0;
  const balance = filledRatings.length ? 1 - (max - min) * 0.35 : 0;
  const legendCount = ratings.filter((r) => r.player && isLegend(r.player)).length;
  const legendBonus = legendCount * LEGEND_BONUS;

  const strength = clamp(mean * 0.8 + min * 0.08 + balance * 0.04 + legendBonus, 0, 1);
  const wins = winsFromStrength(strength, filled);
  const losses = SEASON_GAMES - wins;
  const grade = gradeForWins(wins);

  const sorted = [...ratings].filter((r) => r.player).sort((a, b) => b.rating - a.rating);
  const best = sorted[0] ?? null;
  const worst = [...ratings].sort((a, b) => a.rating - b.rating)[0] ?? null;

  const strengths: string[] = [];
  const weaknesses: string[] = [];

  if (best?.player) {
    strengths.push(`Best pick: ${best.player.name} at ${best.position}`);
  }
  if (mean >= 0.65) strengths.push('Elite overall production');
  if (balance >= 0.9) strengths.push('Balanced across the diamond');
  if (ratings.some((r) => r.position === 'SP' && r.rating >= 0.85)) {
    strengths.push('Ace-level starting pitching');
  }

  if (filled < POSITIONS.length) {
    weaknesses.push(`Incomplete roster (${filled}/${POSITIONS.length})`);
  }
  if (worst && worst.rating < 0.45) {
    weaknesses.push(
      worst.player
        ? `Weak link: ${worst.position} (${worst.player.name})`
        : `Empty ${worst.position}`,
    );
  }
  if (max - min > 0.35 && filled === POSITIONS.length) {
    weaknesses.push('Lopsided talent distribution');
  }
  if (!strengths.length) strengths.push('A few bright spots to build on');
  if (!weaknesses.length) weaknesses.push('No glaring holes — chase perfection');

  const filledMean = filled
    ? filledRatings.reduce((sum, r) => sum + r, 0) / filled
    : 0;
  const contributions: SlotContribution[] = ratings.map((r) => ({
    position: r.position,
    playerName: r.player?.name ?? null,
    rating: r.rating,
    delta: r.player ? r.rating - filledMean : -filledMean,
  }));

  return {
    wins,
    losses,
    score: scoreFromWins(wins),
    gradeId: grade.id,
    gradeLabel: grade.label,
    strengths: strengths.slice(0, 3),
    weaknesses: weaknesses.slice(0, 3),
    bestPickId: best?.player?.id ?? null,
    weakestSlot: worst?.position ?? null,
    contributions,
  };
}
