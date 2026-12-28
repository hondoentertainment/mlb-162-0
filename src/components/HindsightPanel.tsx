import { useMemo } from 'react';
import { SEASON_GAMES } from '../config/constants';
import { bestNineFromSpins } from '../game/hindsight';
import { personKey } from '../game/spin';
import type { RosterSlot, SpinResult } from '../types/game';

/** What the nine spins had to offer, so a finished season says what was missed. */
export function HindsightPanel({
  spins,
  roster,
  wins,
  hideNames,
}: {
  spins: SpinResult[];
  roster: RosterSlot[];
  wins: number;
  /** Challenge codes get replayed, so show the target but not the answer. */
  hideNames: boolean;
}) {
  const best = useMemo(() => bestNineFromSpins(spins), [spins]);
  if (!best) return null;

  const missed = best.result.wins - wins;
  const mine = new Set(roster.flatMap((s) => (s.player ? [personKey(s.player)] : [])));

  return (
    <div className="panel result-panel" data-testid="hindsight">
      <p className="section-label">The nine you could have had</p>
      {missed <= 0 ? (
        <p className="round-meta">
          You drafted as well as these spins allowed. We found no better nine in them.
        </p>
      ) : (
        <>
          <p className="round-meta">
            Your nine spins had a{' '}
            <strong data-testid="hindsight-record">
              {best.result.wins}-{SEASON_GAMES - best.result.wins}
            </strong>{' '}
            team in them, {missed} {missed === 1 ? 'win' : 'wins'} better than yours.
            {hideNames && ' Play the code again to find it.'}
          </p>
          {!hideNames && (
            <ul className="hindsight-list" data-testid="hindsight-list">
              {best.roster.map(({ position, player }) => {
                const had = !!player && mine.has(personKey(player));
                return (
                  <li key={position} className={had ? 'had' : undefined}>
                    <span className="contrib-pos">{position}</span>
                    <span>{player?.name}</span>
                    {had && <span className="hindsight-had">On your roster</span>}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
