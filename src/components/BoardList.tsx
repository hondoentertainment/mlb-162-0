import type { PublicBoardEntry } from '../game/boardClient';

export interface BoardListProps {
  entries: PublicBoardEntry[];
  loading: boolean;
  error: string | null;
  loadingText: string;
  errorSuffix: string;
  emptyText: string;
  statusTag?: 'div' | 'p';
  statusClassName?: string;
  listTestId?: string;
  showTimestamp?: boolean;
}

export function BoardList({
  entries,
  loading,
  error,
  loadingText,
  errorSuffix,
  emptyText,
  statusTag = 'div',
  statusClassName = 'panel empty-pool',
  listTestId,
  showTimestamp = false,
}: BoardListProps) {
  const Status = statusTag;

  if (loading) return <Status className={statusClassName}>{loadingText}</Status>;
  if (error) {
    return (
      <Status className={statusClassName}>
        {error}. {errorSuffix}
      </Status>
    );
  }
  if (!entries.length) return <Status className={statusClassName}>{emptyText}</Status>;

  return (
    <ol className="leaderboard-list" data-testid={listTestId}>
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
          {showTimestamp && (
            <span style={{ opacity: 0.6, fontSize: '0.8rem' }}>
              {new Date(e.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
