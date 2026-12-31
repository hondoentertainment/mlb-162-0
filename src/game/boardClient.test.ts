import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBoard, submitBoard, type PublicBoardEntry } from './boardClient';
import { fetchChallengeBoard, submitChallengeBoard } from './challengeBoard';
import { fetchDailyBoard, submitDailyBoard } from './dailyBoard';

const sampleEntry: PublicBoardEntry = {
  wins: 108,
  losses: 54,
  gradeLabel: 'S',
  rosterNames: ['Shohei Ohtani', 'Aaron Judge', 'Mookie Betts', 'Juan Soto'],
  createdAt: '2026-07-04T18:30:00.000Z',
  displayName: 'Ace',
};

function stubFetchJson(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

describe('boardClient', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fetchBoard', () => {
    it('returns entries on 200 OK', async () => {
      const fetchMock = stubFetchJson(200, { entries: [sampleEntry] });
      const res = await fetchBoard('/api/daily?date=2026-07-04');
      expect(res).toEqual({ entries: [sampleEntry] });
      expect(fetchMock).toHaveBeenCalledWith('/api/daily?date=2026-07-04');
    });

    it('defaults to an empty array when entries is omitted', async () => {
      stubFetchJson(200, {});
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [] });
    });

    it('returns server error or fallback on 4xx', async () => {
      stubFetchJson(400, { error: 'Invalid date' });
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Invalid date' });

      stubFetchJson(404, {});
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Board unavailable' });
    });

    it('returns server error or fallback on 429', async () => {
      stubFetchJson(429, { error: 'Too many requests' });
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Too many requests' });

      stubFetchJson(429, {});
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Board unavailable' });
    });

    it('returns server error or fallback on 5xx', async () => {
      stubFetchJson(503, { error: 'Storage offline' });
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Storage offline' });

      stubFetchJson(500, {});
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Board unavailable' });
    });

    it('returns fallback error on network failure', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
      expect(await fetchBoard('/api/daily')).toEqual({ entries: [], error: 'Board unavailable' });
    });
  });

  describe('submitBoard', () => {
    it('posts JSON payload and returns rank on 200 OK', async () => {
      const fetchMock = stubFetchJson(200, { rank: 4 });
      const payload = { dateKey: '2026-07-04', picks: [], id: 'd_2026-07-04_abc' };
      const res = await submitBoard('/api/daily', payload);

      expect(res).toEqual({ rank: 4 });
      expect(fetchMock).toHaveBeenCalledWith('/api/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    });

    it('normalizes null rank to undefined on success', async () => {
      stubFetchJson(200, { rank: null });
      expect(await submitBoard('/api/daily', {})).toEqual({ rank: undefined });
    });

    it('marks 4xx errors as non-retryable with server or fallback message', async () => {
      stubFetchJson(400, { error: 'Run rejected' });
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Run rejected',
        retryable: false,
      });

      stubFetchJson(422, {});
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Submit failed',
        retryable: false,
      });
    });

    it('marks 429 errors as retryable', async () => {
      stubFetchJson(429, { error: 'Rate limited' });
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Rate limited',
        retryable: true,
      });

      stubFetchJson(429, {});
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Submit failed',
        retryable: true,
      });
    });

    it('marks 5xx errors as retryable', async () => {
      stubFetchJson(500, { error: 'Server error' });
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Server error',
        retryable: true,
      });

      stubFetchJson(503, {});
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Submit failed',
        retryable: true,
      });
    });

    it('marks network errors as retryable with fallback message', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
      expect(await submitBoard('/api/daily', {})).toEqual({
        error: 'Submit failed',
        retryable: true,
      });
    });
  });

  describe('dailyBoard and challengeBoard wrappers', () => {
    it('delegates daily fetch and submit with daily attempt ID key', async () => {
      const fetchMock = stubFetchJson(200, { entries: [sampleEntry] });
      expect(await fetchDailyBoard('2026-07-04')).toEqual({ entries: [sampleEntry] });
      expect(fetchMock).toHaveBeenCalledWith('/api/daily?date=2026-07-04');

      const postMock = stubFetchJson(200, { rank: 1 });
      const res = await submitDailyBoard({
        dateKey: '2026-07-04',
        picks: [{ position: 'C', playerId: 'p1' }],
        displayName: 'Ace',
      });
      expect(res).toEqual({ rank: 1 });
      const storedId = localStorage.getItem('mlb1620_daily_attempt_2026-07-04');
      expect(storedId).toBeTruthy();
      expect(postMock).toHaveBeenCalledWith('/api/daily', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateKey: '2026-07-04',
          picks: [{ position: 'C', playerId: 'p1' }],
          id: storedId,
          displayName: 'Ace',
        }),
      });
    });

    it('delegates challenge fetch and submit with challenge attempt ID key', async () => {
      const fetchMock = stubFetchJson(200, { entries: [sampleEntry] });
      expect(await fetchChallengeBoard('ABCD12')).toEqual({ entries: [sampleEntry] });
      expect(fetchMock).toHaveBeenCalledWith('/api/challenge-board?code=ABCD12');

      const postMock = stubFetchJson(200, { rank: 2 });
      const res = await submitChallengeBoard({
        code: 'ABCD12',
        picks: [{ position: '1B', playerId: 'p2' }],
        displayName: 'Slugger',
      });
      expect(res).toEqual({ rank: 2 });
      const storedId = localStorage.getItem('mlb1620_challenge_attempt_ABCD12');
      expect(storedId).toBeTruthy();
      expect(postMock).toHaveBeenCalledWith('/api/challenge-board', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'ABCD12',
          picks: [{ position: '1B', playerId: 'p2' }],
          id: storedId,
          displayName: 'Slugger',
        }),
      });
    });
  });
});
