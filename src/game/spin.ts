import { DECADES, type Decade } from '../config/constants.js';
import { FRANCHISES, franchisesForDecade } from '../data/franchises.js';
import { playersForSpin } from '../data/pool.js';
import { POPULATED_KEYS as POPULATED_KEY_LIST } from '../data/poolIndex.js';
import type { Player, SpinResult } from '../types/game.js';
import { pickRandom } from './rng.js';

const POPULATED_KEYS = new Set(POPULATED_KEY_LIST);

function populatedFranchises(decade: Decade) {
  return franchisesForDecade(decade).filter((f) => POPULATED_KEYS.has(`${f.id}|${decade}`));
}

export function spinDraw(rand: () => number, opts?: { decade?: Decade }): SpinResult {
  const decadeCandidates = DECADES.filter((d) => populatedFranchises(d).length > 0);
  const decade = opts?.decade ?? pickRandom(decadeCandidates.length ? decadeCandidates : DECADES, rand);
  const pool = populatedFranchises(decade);
  const franchise = pickRandom(pool.length ? pool : FRANCHISES, rand);
  return { decade, franchiseId: franchise.id };
}

export function spinNewFranchise(
  rand: () => number,
  decade: Decade,
  excludeFranchiseId: string,
): SpinResult {
  const pool = populatedFranchises(decade).filter((f) => f.id !== excludeFranchiseId);
  if (!pool.length) {
    // Fall back to any other populated decade+franchise
    return spinDraw(rand);
  }
  const franchise = pickRandom(pool, rand);
  return { decade, franchiseId: franchise.id };
}

function uniqueByEraName(players: Player[]): Player[] {
  const best = new Map<string, Player>();
  for (const player of players) {
    const key = `${player.name}|${player.franchiseId}|${player.decade}`;
    const prev = best.get(key);
    if (!prev || player.tier > prev.tier) best.set(key, player);
  }
  return [...best.values()];
}

/** Hall of Famers first, then higher tier, then name. */
export function comparePlayers(a: Player, b: Player): number {
  return Number(b.hof) - Number(a.hof) || b.tier - a.tier || a.name.localeCompare(b.name);
}

/**
 * One human, regardless of era. Ids embed franchise and decade, so a player who
 * appears in several team-eras has several ids — keying "already drafted" off the
 * id would let the same person fill two slots.
 */
export function personKey(player: Player): string {
  const name = player.name.trim().toLowerCase();
  // Same display name can be two people (Luis Castillo P vs 2B). Role keeps
  // eras of one human together without collapsing namesakes. A two-way player
  // counts as a hitter, so his pitching era and hitting era stay one person.
  const role = player.pitching && !player.batting ? 'p' : 'h';
  return `${name}|${role}`;
}

/** Every unique player on this franchise-decade, including drafted names and non-fits. */
export function playersOnSpin(spin: SpinResult): Player[] {
  return uniqueByEraName(playersForSpin(spin.franchiseId, spin.decade)).sort(comparePlayers);
}

export function getAvailablePlayers(
  spin: SpinResult,
  openPositions: string[],
  drafted: Set<string>,
): Player[] {
  return playersOnSpin(spin)
    .filter((p) => !drafted.has(personKey(p)))
    .filter((p) => p.positions.some((pos) => openPositions.includes(pos)))
    .sort(comparePlayers);
}

export function decadesForFranchise(franchiseId: string): Decade[] {
  return DECADES.filter((d) => POPULATED_KEYS.has(`${franchiseId}|${d}`));
}

export function spinDecadeForFranchise(
  rand: () => number,
  franchiseId: string,
  excludeDecade?: Decade,
): SpinResult {
  let decades = decadesForFranchise(franchiseId);
  if (excludeDecade) {
    const filtered = decades.filter((d) => d !== excludeDecade);
    if (filtered.length) decades = filtered;
  }
  const decade = pickRandom(decades.length ? decades : DECADES, rand);
  return { decade, franchiseId };
}

/** Prefer spins that have at least one eligible player for open slots */
export function spinWithEligibility(
  rand: () => number,
  openPositions: string[],
  drafted: Set<string>,
  attempts = 40,
  lockedFranchiseId?: string | null,
  lockedDecade?: Decade | null,
): SpinResult {
  const draw = (): SpinResult =>
    lockedFranchiseId
      ? spinDecadeForFranchise(rand, lockedFranchiseId)
      : spinDraw(rand, lockedDecade ? { decade: lockedDecade } : undefined);

  let best: SpinResult | null = null;
  let bestCount = -1;
  for (let i = 0; i < attempts; i++) {
    const spin = draw();
    const count = getAvailablePlayers(spin, openPositions, drafted).length;
    if (count > bestCount) {
      best = spin;
      bestCount = count;
    }
    if (count > 0 && rand() < 0.65) return spin;
  }
  return best ?? draw();
}

/** Decades that have at least one populated franchise — the Era Lock menu. */
export function playableDecades(): Decade[] {
  return DECADES.filter((decade) =>
    FRANCHISES.some((f) => POPULATED_KEYS.has(`${f.id}|${decade}`)),
  );
}

export function franchisesInDecade(decade: Decade): number {
  return FRANCHISES.filter((f) => POPULATED_KEYS.has(`${f.id}|${decade}`)).length;
}
