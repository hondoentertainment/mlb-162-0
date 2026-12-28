import { STORAGE_KEYS } from '../config/constants.js';
import { previousUtcDateKey } from './career.js';
import { submitDailyBoard } from './dailyBoard.js';
import { utcDateKey } from './dailySeed.js';
import { loadDisplayName } from './displayName.js';
import { readStorage, removeStorage, writeStorage } from './storage.js';
import { parsePicks, type SubmittedPick } from './submittedPick.js';

/**
 * A finished Daily that the global board has not confirmed. It stays here until
 * the server accepts or rejects it, so going offline does not cost the score.
 */
export interface PendingDaily {
  dateKey: string;
  picks: SubmittedPick[];
}

export type DailyPostResult =
  | { status: 'posted'; rank: number | null }
  | { status: 'waiting' }
  | { status: 'rejected' };

export function savePendingDaily(pending: PendingDaily): void {
  writeStorage(STORAGE_KEYS.pendingDaily, JSON.stringify(pending));
}

export function loadPendingDaily(today = utcDateKey()): PendingDaily | null {
  try {
    const raw = JSON.parse(readStorage(STORAGE_KEYS.pendingDaily) ?? 'null') as PendingDaily | null;
    const picks = parsePicks(raw?.picks);
    if (!raw || !picks) return null;
    // The board has closed for anything older than yesterday.
    if (raw.dateKey !== today && raw.dateKey !== previousUtcDateKey(today)) return null;
    return { dateKey: raw.dateKey, picks };
  } catch {
    return null;
  }
}

export async function postDaily(pending: PendingDaily): Promise<DailyPostResult> {
  const sent = await submitDailyBoard({
    ...pending,
    displayName: loadDisplayName() || undefined,
  });
  if (sent.error && sent.retryable) return { status: 'waiting' };
  // Only clear what was sent: a newer day may have been queued meanwhile.
  if (loadPendingDaily()?.dateKey === pending.dateKey) removeStorage(STORAGE_KEYS.pendingDaily);
  return sent.error ? { status: 'rejected' } : { status: 'posted', rank: sent.rank ?? null };
}

/** Sends anything left over from an earlier visit. */
export async function flushPendingDaily(): Promise<void> {
  const pending = loadPendingDaily();
  if (pending) await postDaily(pending);
}
