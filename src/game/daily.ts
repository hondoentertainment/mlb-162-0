import { writeStorage } from './storage.js';
import type { DailyRecord } from '../types/game.js';
import { STORAGE_KEYS } from '../config/constants.js';
import { utcDateKey } from './dailySeed.js';

export { dailyRng, dailySeed, utcDateKey } from './dailySeed.js';

export function loadDailyRecord(): DailyRecord | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.daily);
    if (!raw) return null;
    return JSON.parse(raw) as DailyRecord;
  } catch {
    return null;
  }
}

export function saveDailyRecord(record: DailyRecord): void {
  writeStorage(STORAGE_KEYS.daily, JSON.stringify(record));
}

export function isDailyCompletedToday(): boolean {
  const rec = loadDailyRecord();
  return Boolean(rec && rec.dateKey === utcDateKey() && rec.completed);
}
