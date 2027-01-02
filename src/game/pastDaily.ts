import { encodeChallengeSeed } from './challenge.js';
import { dailyHistoryGrid } from './dailyHistory.js';
import { dailySeed, utcDateKey } from './dailySeed.js';
import { loadGameLog } from './gameLog.js';

export interface PastDaily {
  dateKey: string;
  /** The same spins as that Daily, as a challenge code. */
  code: string;
  /** Best replay of it on this device. */
  bestWins: number | null;
}

/**
 * Missed Dailies whose boards have closed, newest first. Yesterday is left out
 * because its board still takes scores, and a replay would be a free look.
 */
export function missedDailies(today = utcDateKey()): PastDaily[] {
  const log = loadGameLog();
  return dailyHistoryGrid(today)
    .slice(0, -2)
    .filter((day) => !day.entry)
    .reverse()
    .map(({ dateKey }) => {
      const code = encodeChallengeSeed(dailySeed(dateKey));
      const wins = log.filter((g) => g.challengeCode === code).map((g) => g.wins);
      return { dateKey, code, bestWins: wins.length ? Math.max(...wins) : null };
    });
}
