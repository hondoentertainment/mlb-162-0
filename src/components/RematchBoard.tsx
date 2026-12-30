import { useEffect, useState } from 'react';
import {
  fetchChallengeBoard,
  type ChallengeBoardEntry,
} from '../game/challengeBoard';
import { StatusBanner } from './StatusBanner';

export function RematchBoard({
  code,
  emptyHint = 'No finishes for this code yet. Be the first.',
}: {
  code: string;
  emptyHint?: string;
}) {
  const [entries, setEntries] = useState<ChallengeBoardEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchChallengeBoard(code).then((res) => {
      if (cancelled) return;
      setEntries(res.entries);
      setError(res.error ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [code]);

  const statusMessage = loading
    ? 'Loading friends’ records…'
    : !error && !entries.length
      ? emptyHint
      : null;
  const errorMessage =
    !loading && error
      ? `${error}. Local play still works; the shared board needs Blob.`
      : null;

  return (
    <div className="panel rematch-board" data-testid="rematch-board">
      <p className="section-label">Rematch board · {code}</p>
      <StatusBanner tone="status" className="empty-pool" as="p" message={statusMessage} />
      <StatusBanner tone="alert" className="empty-pool" as="p" message={errorMessage} />
      {!loading && !error && !!entries.length && (
        <ol className="leaderboard-list" data-testid="rematch-list">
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
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
