import { useId, useMemo, useState } from 'react';
import type { Position } from '../config/constants';
import { formatStats } from '../game/formatStats';
import { formatSalary, playerSalary } from '../game/salary';
import { comparePlayers, personKey } from '../game/spin';
import type { Player, RosterSlot } from '../types/game';

function tierDots(tier: number): string {
  return '●'.repeat(tier) + '○'.repeat(5 - tier);
}

export function PlayerPicker({
  players,
  roster,
  showStats,
  showRatings,
  salaryMode,
  salaryRemaining,
  onPick,
}: {
  players: Player[];
  roster: RosterSlot[];
  showStats: boolean;
  /** False in Diamond IQ: tiers, HOF badges and best-first order all give the answer away. */
  showRatings: boolean;
  salaryMode: boolean;
  salaryRemaining: number | null;
  onPick: (player: Player, position: Position) => void;
}) {
  const open = useMemo(
    () => new Set(roster.filter((s) => !s.player).map((s) => s.position)),
    [roster],
  );
  const drafted = useMemo(
    () => new Set(roster.filter((s) => s.player).map((s) => personKey(s.player!))),
    [roster],
  );
  const [filter, setFilter] = useState<Position | 'all'>('all');
  const [showRest, setShowRest] = useState(false);
  const restListId = useId();

  const groups = useMemo(() => {
    const compare = showRatings
      ? comparePlayers
      : (a: Player, b: Player) => a.name.localeCompare(b.name);
    const available: Player[] = [];
    const already: Player[] = [];
    const rest: Player[] = [];
    for (const player of players) {
      if (drafted.has(personKey(player))) {
        already.push(player);
        continue;
      }
      const eligible = player.positions.filter((p) => open.has(p));
      if (eligible.length) available.push(player);
      else rest.push(player);
    }
    return {
      available: available.sort(compare),
      already: already.sort(compare),
      rest: rest.sort(compare),
    };
  }, [drafted, open, players, showRatings]);

  const filteredAvailable =
    filter === 'all'
      ? groups.available
      : groups.available.filter((p) => p.positions.includes(filter));

  if (!players.length) {
    return (
      <div className="empty-pool" data-testid="empty-pool">
        This franchise and decade have no players in the pool.
      </div>
    );
  }

  const renderCard = (player: Player, kind: 'available' | 'already' | 'rest') => {
    const eligible = player.positions.filter((p) => open.has(p));
    const salary = playerSalary(player);
    const unaffordable = salaryMode && salaryRemaining != null && salary > salaryRemaining;
    const already = kind === 'already';
    const noOpenSlot = kind === 'rest';
    return (
      <div
        key={player.id}
        className={`player-card${showRatings && player.hof ? ' hof-card' : ''}${unaffordable ? ' unaffordable' : ''}${noOpenSlot || already ? ' no-slot' : ''}`}
        data-testid={`player-${player.id}`}
        data-fits={kind === 'available' && !unaffordable ? 'true' : 'false'}
        data-already={already ? 'true' : 'false'}
      >
        <div className="player-top">
          <div>
            <div className="player-name">{player.name}</div>
            <div className="badges">
              {showRatings && (
                <span className="tier-dots" aria-label={`Tier ${player.tier}`}>
                  {tierDots(player.tier)}
                </span>
              )}
              {showRatings && player.hof && <span className="badge hof">HOF</span>}
              {salaryMode && <span className="badge salary">{formatSalary(salary)}</span>}
              {player.positions.map((p) => (
                <span key={p} className={`badge${open.has(p) ? ' badge-open' : ''}`}>
                  {p}
                </span>
              ))}
            </div>
          </div>
        </div>

        {showStats && (
          <div className="stats">
            <span>{formatStats(player)}</span>
            {player.statsSource !== 'lahman' && <span className="stats-approx">approx</span>}
          </div>
        )}

        {already ? (
          <div className="player-note" data-testid={`already-${player.id}`}>
            Already on your roster
          </div>
        ) : unaffordable ? (
          <div className="player-note">Over remaining cap</div>
        ) : noOpenSlot ? (
          <div className="player-note" data-testid={`no-slot-${player.id}`}>
            No open slot for this player
          </div>
        ) : (
          <div className="pos-picks">
            {eligible.map((pos) => (
              <button
                key={pos}
                type="button"
                aria-label={`Draft ${player.name} to ${pos}`}
                data-testid={`draft-${player.id}-${pos}`}
                onClick={() => onPick(player, pos)}
              >
                Draft to {pos}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  const openList = [...open];
  const availableHof = showRatings ? filteredAvailable.filter((p) => p.hof) : [];
  const availableOthers = showRatings ? filteredAvailable.filter((p) => !p.hof) : filteredAvailable;
  const restHof = showRatings ? groups.rest.filter((p) => p.hof) : [];
  const restOthers = showRatings ? groups.rest.filter((p) => !p.hof) : groups.rest;

  return (
    <div className="player-list" data-testid="player-list">
      {openList.length > 1 && groups.available.length > 0 && (
        <div className="pos-filter" data-testid="pos-filter">
          <button
            type="button"
            className={`chip${filter === 'all' ? ' chip-on' : ''}`}
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            All fits
          </button>
          {openList.map((pos) => (
            <button
              key={pos}
              type="button"
              className={`chip${filter === pos ? ' chip-on' : ''}`}
              aria-pressed={filter === pos}
              onClick={() => setFilter(pos)}
            >
              {pos}
            </button>
          ))}
        </div>
      )}

      {availableHof.length > 0 && (
        <p className="list-kicker" data-testid="hof-heading">
          Hall of Fame
        </p>
      )}
      {availableHof.map((p) => renderCard(p, 'available'))}
      {availableOthers.map((p) => renderCard(p, 'available'))}
      {groups.already.map((p) => renderCard(p, 'already'))}

      {groups.rest.length > 0 && (
        <div className="player-rest">
          <button
            type="button"
            className="btn btn-ghost"
            data-testid="toggle-rest"
            aria-expanded={showRest}
            aria-controls={restListId}
            onClick={() => setShowRest((v) => !v)}
          >
            {showRest ? 'Hide' : 'Show'} {groups.rest.length} who do not fit an open slot
          </button>
          <div id={restListId} className="player-rest" hidden={!showRest}>
            {showRest && restHof.length > 0 && (
              <p className="list-kicker" data-testid="hof-heading-rest">
                Hall of Fame
              </p>
            )}
            {showRest && restHof.map((p) => renderCard(p, 'rest'))}
            {showRest && restOthers.map((p) => renderCard(p, 'rest'))}
          </div>
        </div>
      )}
    </div>
  );
}
