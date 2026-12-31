import { getOrCreateAttemptId } from './attemptId.js';
import { fetchBoard, submitBoard, type PublicBoardEntry } from './boardClient.js';
import { utcDateKey } from './dailySeed.js';
import type { SubmittedPick } from './submittedPick.js';

export type GlobalDailyEntry = PublicBoardEntry;

function attemptIdKey(dateKey: string): string {
  return `mlb1620_daily_attempt_${dateKey}`;
}

export function getOrCreateDailyAttemptId(dateKey = utcDateKey()): string {
  return getOrCreateAttemptId(attemptIdKey(dateKey), `d_${dateKey}`);
}

export function fetchDailyBoard(dateKey = utcDateKey()): Promise<{
  entries: GlobalDailyEntry[];
  error?: string;
}> {
  return fetchBoard<GlobalDailyEntry>(`/api/daily?date=${encodeURIComponent(dateKey)}`);
}

/**
 * Sends the draft order rather than a claimed record — the server replays the
 * picks against the day's seed and computes the result itself.
 */
export function submitDailyBoard(input: {
  dateKey: string;
  picks: SubmittedPick[];
  displayName?: string;
}): Promise<{ rank?: number; error?: string; retryable?: boolean }> {
  return submitBoard('/api/daily', {
    dateKey: input.dateKey,
    picks: input.picks,
    id: getOrCreateDailyAttemptId(input.dateKey),
    displayName: input.displayName,
  });
}
