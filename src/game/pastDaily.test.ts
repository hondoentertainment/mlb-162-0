import { beforeEach, describe, expect, it } from 'vitest';
import { decodeChallengeSeed } from './challenge';
import { recordDailyHistory } from './dailyHistory';
import { dailySeed } from './dailySeed';
import { appendGameRecord } from './gameLog';
import { houseSeason } from './house';
import { missedDailies } from './pastDaily';

const today = '2026-05-20';

describe('missed Dailies', () => {
  beforeEach(() => localStorage.clear());

  it('offers closed days only, newest first', () => {
    const days = missedDailies(today).map((d) => d.dateKey);
    expect(days).toHaveLength(12);
    expect(days[0]).toBe('2026-05-18');
    expect(days).not.toContain('2026-05-19');
  });

  it('leaves out days already played', () => {
    recordDailyHistory({ dateKey: '2026-05-18', wins: 90, losses: 72, gradeLabel: 'P' }, today);
    expect(missedDailies(today)[0]!.dateKey).toBe('2026-05-17');
  });

  it('replays the very same spins', () => {
    for (const { dateKey, code } of missedDailies(today)) {
      expect(decodeChallengeSeed(code)).toBe(dailySeed(dateKey));
      expect(houseSeason({ challengeCode: code })!.picks).toEqual(houseSeason({ dateKey })!.picks);
    }
  });

  it('remembers the best replay', () => {
    const { code } = missedDailies(today)[0]!;
    const row = { mode: 'challenge' as const, losses: 0, gradeLabel: '', score: 0, rosterNames: [], createdAt: '' };
    appendGameRecord({ ...row, id: 'a', wins: 80, challengeCode: code });
    appendGameRecord({ ...row, id: 'b', wins: 95, challengeCode: code });
    expect(missedDailies(today)[0]!.bestWins).toBe(95);
  });
});
