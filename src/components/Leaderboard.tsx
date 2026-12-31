import { useState } from 'react';
import { LEADERBOARD_MIN_WINS } from '../config/constants';
import { previousUtcDateKey } from '../game/career';
import { utcDateKey } from '../game/daily';
import { fetchDailyBoard } from '../game/dailyBoard';
import { loadLeaderboard } from '../game/leaderboard';
import { useBoardEntries } from '../hooks/useBoardEntries';
import { BoardList } from './BoardList';

type Tab = 'classic' | 'daily' | 'yesterday';

export function Leaderboard() {
  const [tab, setTab] = useState<Tab>('daily');
  const local = loadLeaderboard();
  const today = utcDateKey();
  const yesterday = previousUtcDateKey(today);
  const dateKey = tab === 'yesterday' ? yesterday : today;
  const {
    entries: dailyEntries,
    error: dailyError,
    loading,
  } = useBoardEntries(fetchDailyBoard, dateKey, tab !== 'classic');

  return (
    <section data-testid="leaderboard">
      <h2 className="headline" style={{ marginTop: 0 }}>
        Leaderboards
      </h2>

      <div className="btn-row" style={{ marginBottom: '1.25rem' }}>
        <button
          type="button"
          className={`btn ${tab === 'daily' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('daily')}
        >
          Daily global
        </button>
        <button
          type="button"
          className={`btn ${tab === 'yesterday' ? 'btn-primary' : 'btn-secondary'}`}
          data-testid="yesterday-board"
          onClick={() => setTab('yesterday')}
        >
          Yesterday
        </button>
        <button
          type="button"
          className={`btn ${tab === 'classic' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('classic')}
        >
          Local Classic
        </button>
      </div>

      {tab === 'classic' ? (
        <>
          <p className="lede">
            Classic only · {LEADERBOARD_MIN_WINS}+ wins · stored on this device
          </p>
          {!local.length ? (
            <div className="panel empty-pool">
              No qualifying runs yet. Hit {LEADERBOARD_MIN_WINS} wins in Classic.
            </div>
          ) : (
            <ol className="leaderboard-list">
              {local.map((e, i) => (
                <li key={e.id}>
                  <span>{i + 1}</span>
                  <div>
                    <strong>
                      {e.wins}-{e.losses}
                    </strong>{' '}
                    · {e.gradeLabel}
                    <div style={{ fontSize: '0.8rem', opacity: 0.75, marginTop: 2 }}>
                      {e.rosterNames.slice(0, 3).join(', ')}
                      {e.rosterNames.length > 3 ? '…' : ''}
                    </div>
                  </div>
                  <span style={{ opacity: 0.6, fontSize: '0.8rem' }}>
                    {new Date(e.createdAt).toLocaleDateString()}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </>
      ) : (
        <>
          <p className="lede">
            UTC {dateKey} · same spins for everyone
            {tab === 'yesterday' ? ' · yesterday’s top 10' : ''}
          </p>
          <BoardList
            entries={tab === 'yesterday' ? dailyEntries.slice(0, 10) : dailyEntries}
            loading={loading}
            error={dailyError}
            loadingText="Loading global board…"
            errorSuffix="Local daily still saves on this device."
            emptyText={
              tab === 'yesterday'
                ? 'No global entries from yesterday.'
                : 'No global entries yet today. Be the first.'
            }
            showTimestamp
          />
        </>
      )}
    </section>
  );
}
