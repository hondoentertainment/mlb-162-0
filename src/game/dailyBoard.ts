import { getOrCreateAttemptId } from './attemptId.js';
import { utcDateKey } from './dailySeed.js';
import type { SubmittedPick } from './submittedPick.js';

export interface GlobalDailyEntry {
  wins: number;
  losses: number;
  gradeLabel: string;
  rosterNames: string[];
  createdAt: string;
  displayName?: string;
}

function attemptIdKey(dateKey: string): string {
  return `mlb1620_daily_attempt_${dateKey}`;
}

export function getOrCreateDailyAttemptId(dateKey = utcDateKey()): string {
  return getOrCreateAttemptId(attemptIdKey(dateKey), `d_${dateKey}`);
}

export async function fetchDailyBoard(dateKey = utcDateKey()): Promise<{
  entries: GlobalDailyEntry[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/daily?date=${encodeURIComponent(dateKey)}`);
    const data = (await res.json()) as {
      entries?: GlobalDailyEntry[];
      error?: string;
    };
    if (!res.ok) {
      return { entries: [], error: data.error ?? 'Board unavailable' };
    }
    return { entries: data.entries ?? [] };
  } catch {
    return { entries: [], error: 'Board unavailable' };
  }
}

/**
 * Sends the draft order rather than a claimed record — the server replays the
 * picks against the day's seed and computes the result itself.
 */
export async function submitDailyBoard(input: {
  dateKey: string;
  picks: SubmittedPick[];
  displayName?: string;
}): Promise<{ rank?: number; error?: string; retryable?: boolean }> {
  try {
    const res = await fetch('/api/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        dateKey: input.dateKey,
        picks: input.picks,
        id: getOrCreateDailyAttemptId(input.dateKey),
        displayName: input.displayName,
      }),
    });
    const data = (await res.json()) as { rank?: number | null; error?: string };
    if (!res.ok) {
      // A 4xx means this run will never be accepted; 429 and 5xx may clear up.
      const retryable = res.status === 429 || res.status >= 500;
      return { error: data.error ?? 'Submit failed', retryable };
    }
    return { rank: data.rank ?? undefined };
  } catch {
    return { error: 'Submit failed', retryable: true };
  }
}
