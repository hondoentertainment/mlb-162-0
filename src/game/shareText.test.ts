import { describe, expect, it } from 'vitest';
import { POSITIONS } from '../config/constants';
import type { SeasonResult } from '../types/game';
import { buildShareText } from './shareText';

const result = {
  wins: 120,
  losses: 42,
  gradeLabel: 'CONTENDER',
  contributions: POSITIONS.map((position, i) => ({
    position,
    playerName: 'x',
    rating: i === 0 ? 0.8 : i === 1 ? 0.5 : 0.2,
    delta: 0,
  })),
} as SeasonResult;
const base = { result, modeLabel: 'Classic', rosterNames: ['Yogi Berra'] };

describe('buildShareText', () => {
  it('links back to the game and lists the roster', () => {
    const text = buildShareText(base);
    expect(text).toContain('🟩🟨🟥');
    expect(text).toContain('Yogi Berra');
    expect(text).toContain(window.location.origin);
  });

  it('does not give away the seeded spins', () => {
    expect(buildShareText({ ...base, dateKey: '2026-05-02' })).not.toContain('Yogi');
    const challenge = buildShareText({ ...base, challengeCode: 'ABCDEF' });
    expect(challenge).not.toContain('Yogi');
    expect(challenge).toContain('ABCDEF');
  });

  it('says how the run did against the House', () => {
    expect(buildShareText({ ...base, houseWins: 112 })).toContain('Beat the House (112-50)');
    expect(buildShareText({ ...base, houseWins: 120 })).toContain('Tied the House');
    expect(buildShareText({ ...base, houseWins: 130 })).toContain('Lost to the House');
    expect(buildShareText(base)).not.toContain('House');
  });
});
