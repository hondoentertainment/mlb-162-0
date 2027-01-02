import { formatHistoryDay } from '../game/dailyHistory';
import { missedDailies } from '../game/pastDaily';
import { useGame } from '../state/gameStore';

/** Missed Dailies, replayed as challenges so the streak and boards stay honest. */
export function PastDailies({ limit }: { limit?: number }) {
  const { startGame } = useGame();
  const missed = missedDailies().slice(0, limit);
  if (!missed.length) return null;
  return (
    <section className="past-dailies" data-testid="past-dailies">
      <h3 className="subhead">Dailies you missed</h3>
      <p className="round-meta">
        Same spins as that day, with stats showing. They don’t count toward your streak.
      </p>
      <div className="past-dailies-row">
        {missed.map(({ dateKey, code, bestWins }) => (
          <button
            key={dateKey}
            type="button"
            className="btn btn-secondary"
            data-testid={`past-daily-${dateKey}`}
            onClick={() => startGame('challenge', undefined, code)}
          >
            {formatHistoryDay(dateKey)}
            {bestWins != null && ` · best ${bestWins}`}
          </button>
        ))}
      </div>
    </section>
  );
}
