import { useEffect, useState } from 'react';
import { SEASON_GAMES } from '../config/constants';
import { ensurePool, isPoolLoaded } from '../data/pool';
import { houseSeason, houseVerdict, type SeededDraft } from '../game/house';

function record(wins: number): string {
  return `${wins}-${SEASON_GAMES - wins}`;
}

/** The score to beat, shown wherever a shared board is. */
export function HouseLine({ seeded }: { seeded: SeededDraft }) {
  const [ready, setReady] = useState(isPoolLoaded);
  useEffect(() => {
    if (ready) return;
    let cancelled = false;
    ensurePool().then(
      () => {
        if (!cancelled) setReady(true);
      },
      () => {
        /* No pool, no House. The board still shows. */
      },
    );
    return () => {
      cancelled = true;
    };
  }, [ready]);

  const house = ready ? houseSeason(seeded) : null;
  if (!house) return null;
  return (
    <p className="round-meta" data-testid="house-line">
      The House went <strong>{record(house.result.wins)}</strong> on these spins.
    </p>
  );
}

/** How a finished seeded season compares with the House. */
export function HousePanel({
  seeded,
  wins,
  hideNames,
}: {
  seeded: SeededDraft;
  wins: number;
  /** Challenge codes get replayed, so keep the House's picks to itself. */
  hideNames: boolean;
}) {
  const house = houseSeason(seeded);
  if (!house) return null;
  return (
    <div className="panel result-panel" data-testid="house">
      <p className="section-label">You against the House</p>
      <p className="house-verdict" data-testid="house-verdict">
        {houseVerdict(wins, house.result.wins)}
      </p>
      <p className="round-meta">
        The House went <strong data-testid="house-record">{record(house.result.wins)}</strong>. It
        drafts the same seed as you, takes the strongest pick every round, and never plans ahead.
      </p>
      {!hideNames && (
        <details className="house-nine">
          <summary>See the House’s nine</summary>
          <ul className="hindsight-list">
            {house.roster.map(({ position, player }) => (
              <li key={position}>
                <span className="contrib-pos">{position}</span>
                <span>{player?.name}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
