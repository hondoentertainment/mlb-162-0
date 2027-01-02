import { beforeEach, describe, expect, it } from 'vitest';
import { evaluateAchievements } from './achievements';
import { loadCareer, recordCareerResult } from './career';
import { decodeChallengeSeed } from './challenge';
import { houseSeason, houseVerdict, seededDraft } from './house';
import { verifyChallengeRun, verifyDailyRun } from './verifyRun';

describe('the House', () => {
  it('plays by the rules the server holds players to', () => {
    for (const dateKey of ['2026-05-02', '2026-12-31', '2027-01-02']) {
      const house = houseSeason({ dateKey })!;
      const replay = verifyDailyRun(dateKey, house.picks);
      expect(replay.ok && replay.result.wins).toBe(house.result.wins);
    }
    const house = houseSeason({ challengeCode: 'ABCDEF' })!;
    const replay = verifyChallengeRun(decodeChallengeSeed('ABCDEF')!, house.picks);
    expect(replay.ok && replay.result.wins).toBe(house.result.wins);
  });

  it('only plays seeded drafts with a valid code', () => {
    expect(seededDraft({ dateKey: null, challengeCode: null })).toBeNull();
    expect(houseSeason({ challengeCode: '!' })).toBeNull();
  });

  it('words the margin', () => {
    expect(houseVerdict(113, 112)).toBe('You beat the House by 1 win.');
    expect(houseVerdict(100, 112)).toBe('The House beat you by 12 wins.');
    expect(houseVerdict(112, 112)).toBe('You tied the House.');
  });
});

describe('the record against the House', () => {
  beforeEach(() => localStorage.clear());
  const result = { ...houseSeason({ dateKey: '2026-05-02' })!.result, wins: 100, losses: 62 };

  it('counts Dailies but not replayable Challenges', () => {
    recordCareerResult({ mode: 'daily', dateKey: '2026-05-02', result, houseWins: 90 });
    recordCareerResult({ mode: 'daily', dateKey: '2026-05-03', result, houseWins: 110 });
    recordCareerResult({ mode: 'challenge', result, houseWins: 90 });
    expect(loadCareer().house).toEqual({ won: 1, lost: 1, tied: 0 });
  });

  it('starts from zero on a device whose career predates it', () => {
    recordCareerResult({ mode: 'classic', result });
    const { house: _, ...old } = loadCareer();
    localStorage.setItem('mlb1620_career', JSON.stringify(old));
    expect(loadCareer().house).toEqual({ won: 0, lost: 0, tied: 0 });
  });

  it('gives a badge for winning only', () => {
    const run = { mode: 'challenge' as const, result, rosterPlayers: [], career: loadCareer() };
    expect(evaluateAchievements({ ...run, houseWins: 100 })).not.toContain('beat_house');
    expect(evaluateAchievements({ ...run, houseWins: 99 })).toContain('beat_house');
  });
});
