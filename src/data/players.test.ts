import { describe, expect, it } from 'vitest';
import { DECADES, POSITIONS } from '../config/constants';
import { FRANCHISES } from './franchises';
import { PLAYERS, playersForSpin } from './players';

function uniqueOnSpin(franchiseId: string, decade: string) {
  const best = new Map<string, (typeof PLAYERS)[number]>();
  for (const player of playersForSpin(franchiseId, decade)) {
    const prev = best.get(player.name);
    if (!prev || player.tier > prev.tier) best.set(player.name, player);
  }
  return [...best.values()];
}

/** True when nine distinct players can cover C through SP. */
function canFieldStartingNine(players: ReturnType<typeof uniqueOnSpin>): boolean {
  const match = new Array<number>(POSITIONS.length).fill(-1);
  const search = (u: number, seen: boolean[]): boolean => {
    for (let v = 0; v < POSITIONS.length; v++) {
      if (seen[v] || !players[u].positions.includes(POSITIONS[v])) continue;
      seen[v] = true;
      if (match[v] === -1 || search(match[v], seen)) {
        match[v] = u;
        return true;
      }
    }
    return false;
  };
  for (let u = 0; u < players.length; u++)
    search(
      u,
      POSITIONS.map(() => false)
    );
  return match.every(u => u !== -1);
}

describe('player pool coverage', () => {
  it('has a deep historical catalog', () => {
    expect(PLAYERS.length).toBeGreaterThanOrEqual(2500);
    expect(new Set(PLAYERS.map(p => p.name)).size).toBeGreaterThanOrEqual(1800);
  });

  it('gives every franchise-decade a distinct starting nine', () => {
    const thin: string[] = [];
    for (const franchise of FRANCHISES) {
      for (const decade of DECADES) {
        if (!franchise.decades.includes(decade)) continue;
        const players = uniqueOnSpin(franchise.id, decade);
        if (players.length < 9 || !canFieldStartingNine(players)) {
          thin.push(`${franchise.id}|${decade} (${players.length})`);
        }
      }
    }
    expect(thin).toEqual([]);
  });

  // An unmatched name means the player never appeared for that club that decade.
  it('sources every line from Lahman franchise-decade totals', () => {
    expect(PLAYERS.filter(p => p.statsSource !== 'lahman').map(p => p.id)).toEqual([]);
    const mantle = PLAYERS.find(p => p.id === 'mickey-mantle-nyy-1950s');
    expect(mantle?.statsSource).toBe('lahman');
    expect(mantle?.batting?.avg).toBeGreaterThan(0.25);
  });

  it('covers the 2020s through the 2025 season', () => {
    const judge = PLAYERS.find(p => p.id === 'aaron-judge-nyy-2020s');
    expect(judge?.batting).toEqual({ avg: 0.304, obp: 0.423, slg: 0.645 });
  });

  it('gives two-way players both lines', () => {
    const twoWay = PLAYERS.filter(p => p.positions.includes('SP') && p.positions.length > 1);
    expect(twoWay.length).toBeGreaterThan(0);
    for (const player of twoWay) {
      expect(player.pitching, player.id).toBeDefined();
      expect(player.batting, player.id).toBeDefined();
    }
  });

  it('gives every franchise-decade at least twelve unique names', () => {
    const thin: string[] = [];
    for (const franchise of FRANCHISES) {
      for (const decade of DECADES) {
        if (!franchise.decades.includes(decade)) continue;
        const players = uniqueOnSpin(franchise.id, decade);
        if (players.length < 12) thin.push(`${franchise.id}|${decade} (${players.length})`);
      }
    }
    expect(thin).toEqual([]);
  });
});
