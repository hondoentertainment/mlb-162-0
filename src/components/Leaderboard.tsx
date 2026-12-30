import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { LEADERBOARD_MIN_WINS } from '../config/constants';
import { previousUtcDateKey } from '../game/career';
import { utcDateKey } from '../game/daily';
import { fetchDailyBoard, type GlobalDailyEntry } from '../game/dailyBoard';
import { loadLeaderboard } from '../game/leaderboard';
import { StatusBanner } from './StatusBanner';

type Tab = 'classic' | 'daily' | 'yesterday';

const TABS: { id: Tab; label: string; testId?: string }[] = [
  { id: 'daily', label: 'Daily global' },
  { id: 'yesterday', label: 'Yesterday', testId: 'yesterday-board' },
  { id: 'classic', label: 'Local Classic' },
];

function DailyList({
  entries,
  loading,
  error,
  empty,
}: {
  entries: GlobalDailyEntry[];
  loading: boolean;
  error: string | null;
  empty: string;
}) {
  const statusMessage = loading ? 'Loading global board…' : !error && !entries.length ? empty : null;
  const errorMessage =
    !loading && error ? `${error}. Local daily still saves on this device.` : null;

  return (
    <>
      <StatusBanner tone="status" className="panel empty-pool" message={statusMessage} />
      <StatusBanner tone="alert" className="panel empty-pool" message={errorMessage} />
      {!loading && !error && entries.length > 0 && (
        <ol className="leaderboard-list">
          {entries.map((e, i) => (
            <li key={`${e.createdAt}-${i}`}>
              <span>{i + 1}</span>
              <div>
                <strong>
                  {e.wins}-{e.losses}
                </strong>{' '}
                · {e.gradeLabel}
                {e.displayName && (
                  <div style={{ fontSize: '0.85rem', marginTop: 2 }}>{e.displayName}</div>
                )}
                <div style={{ fontSize: '0.8rem', opacity: 0.75, marginTop: 2 }}>
                  {e.rosterNames.slice(0, 3).join(', ')}
                  {e.rosterNames.length > 3 ? '…' : ''}
                </div>
              </div>
              <span style={{ opacity: 0.6, fontSize: '0.8rem' }}>
                {new Date(e.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

export function Leaderboard() {
  const [tab, setTab] = useState<Tab>('daily');
  const local = loadLeaderboard();
  const [dailyEntries, setDailyEntries] = useState<GlobalDailyEntry[]>([]);
  const [dailyError, setDailyError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({
    daily: null,
    yesterday: null,
    classic: null,
  });
  const today = utcDateKey();
  const yesterday = previousUtcDateKey(today);
  const dateKey = tab === 'yesterday' ? yesterday : today;

  useEffect(() => {
    if (tab === 'classic') return;
    let cancelled = false;
    setLoading(true);
    void fetchDailyBoard(dateKey).then((res) => {
      if (cancelled) return;
      setDailyEntries(res.entries);
      setDailyError(res.error ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [tab, dateKey]);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TABS.length - 1;
    }
    if (nextIndex == null) return;
    event.preventDefault();
    const nextTab = TABS[nextIndex].id;
    setTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  return (
    <section data-testid="leaderboard">
      <h1 className="headline" style={{ marginTop: 0 }}>
        Leaderboards
      </h1>

      <div
        className="btn-row"
        role="tablist"
        aria-label="Leaderboard boards"
        style={{ marginBottom: '1.25rem' }}
      >
        {TABS.map((item, index) => {
          const selected = tab === item.id;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[item.id] = el;
              }}
              type="button"
              role="tab"
              id={`leaderboard-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`leaderboard-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              className={`btn ${selected ? 'btn-primary' : 'btn-secondary'}`}
              data-testid={item.testId}
              onClick={() => setTab(item.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`leaderboard-panel-${tab}`}
        aria-labelledby={`leaderboard-tab-${tab}`}
      >
        {tab === 'classic' ? (
          <>
            <p className="lede">
              Classic only · {LEADERBOARD_MIN_WINS}+ wins · stored on this device
            </p>
            <StatusBanner
              tone="status"
              className="panel empty-pool"
              message={
                !local.length
                  ? `No qualifying runs yet. Hit ${LEADERBOARD_MIN_WINS} wins in Classic.`
                  : null
              }
            />
            {local.length > 0 && (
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
            <DailyList
              entries={tab === 'yesterday' ? dailyEntries.slice(0, 10) : dailyEntries}
              loading={loading}
              error={dailyError}
              empty={
                tab === 'yesterday'
                  ? 'No global entries from yesterday.'
                  : 'No global entries yet today. Be the first.'
              }
            />
          </>
        )}
      </div>
    </section>
  );
}
