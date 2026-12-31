import { fetchChallengeBoard } from '../game/challengeBoard';
import { useBoardEntries } from '../hooks/useBoardEntries';
import { BoardList } from './BoardList';

export function RematchBoard({
  code,
  emptyHint = 'No finishes for this code yet. Be the first.',
}: {
  code: string;
  emptyHint?: string;
}) {
  const { entries, error, loading } = useBoardEntries(fetchChallengeBoard, code);

  return (
    <div className="panel rematch-board" data-testid="rematch-board">
      <p className="section-label">Rematch board · {code}</p>
      <BoardList
        entries={entries}
        loading={loading}
        error={error}
        loadingText="Loading friends’ records…"
        errorSuffix="Local play still works; the shared board needs Blob."
        emptyText={emptyHint}
        statusTag="p"
        statusClassName="empty-pool"
        listTestId="rematch-list"
      />
    </div>
  );
}
