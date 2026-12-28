import type { Player } from '../types/game.js';

/** .305 — and 1.000 for the rare perfect line. */
function rate(value: number): string {
  return value.toFixed(3).replace(/^0/, '');
}

export function formatBatting(player: Player): string {
  const b = player.batting;
  return b ? `${rate(b.avg)} / ${rate(b.obp)} / ${rate(b.slg)}` : '';
}

export function formatPitching(player: Player): string {
  const p = player.pitching;
  return p ? `${p.era.toFixed(2)} ERA · ${p.whip.toFixed(2)} WHIP · ${p.k9.toFixed(1)} K/9` : '';
}

/** Pitching line, batting line, or both for a two-way player. */
export function formatStats(player: Player): string {
  return [formatPitching(player), formatBatting(player)].filter(Boolean).join(' · ');
}
