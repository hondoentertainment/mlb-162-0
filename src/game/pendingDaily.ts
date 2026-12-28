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
 * Yesterday's board is still open, so two days can be waiting at once.
 */
export interface PendingDaily {
  dateKey: string;
  picks: SubmittedPick[];
}

export type DailyPostResult =
  | { status: 'posted'; rank: number | null }
  | { status: 'waiting' }
  | { status: 'rejected' };

/** Every waiting run whose board is still open. */
export function loadPendingDailies(today = utcDateKey()): PendingDaily[] {
  let stored: unknown;
  try {
    stored = JSON.parse(readStorage(STORAGE_KEYS.pendingDaily) ?? '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  const open = [today, previousUtcDateKey(today)];
  return stored.flatMap((raw: Partial<PendingDaily> | null) => {
    const picks = parsePicks(raw?.picks);
    return raw?.dateKey && picks && open.includes(raw.dateKey)
      ? [{ dateKey: raw.dateKey, picks }]
      : [];
  });
}

function withoutDay(dateKey: string): PendingDaily[] {
  return loadPendingDailies().filter((p) => p.dateKey !== dateKey);
}

function store(pending: PendingDaily[]): void {
  if (pending.length) writeStorage(STORAGE_KEYS.pendingDaily, JSON.stringify(pending));
  else removeStorage(STORAGE_KEYS.pendingDaily);
}

export function savePendingDaily(pending: PendingDaily): void {
  store([...withoutDay(pending.dateKey), pending]);
}

const inFlight = new Map<string, Promise<DailyPostResult>>();

/**
 * Finishing, retrying and coming back online can all send the same day at once.
 * They share one request, so a slow failure cannot follow a success.
 */
export function postDaily(pending: PendingDaily): Promise<DailyPostResult> {
  const { dateKey } = pending;
  const current = inFlight.get(dateKey);
  if (current) return current;
  const request = send(pending).finally(() => inFlight.delete(dateKey));
  inFlight.set(dateKey, request);
  return request;
}

async function send(pending: PendingDaily): Promise<DailyPostResult> {
  const sent = await submitDailyBoard({
    ...pending,
    displayName: loadDisplayName() || undefined,
  });
  if (sent.error && sent.retryable) return { status: 'waiting' };
  store(withoutDay(pending.dateKey));
  return sent.error ? { status: 'rejected' } : { status: 'posted', rank: sent.rank ?? null };
}
