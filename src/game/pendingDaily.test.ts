import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POSITIONS } from '../config/constants';
import { previousUtcDateKey } from './career';
import { utcDateKey } from './dailySeed';
import { loadPendingDailies, postDaily, savePendingDaily } from './pendingDaily';

const pending = {
  dateKey: utcDateKey(),
  picks: POSITIONS.map(position => ({ position, playerId: `p-${position}` })),
};

function respond(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status }))
  );
}

describe('pending Daily', () => {
  beforeEach(() => {
    localStorage.clear();
    savePendingDaily(pending);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('clears once the board accepts it', async () => {
    respond(200, { rank: 3 });
    expect(await postDaily(pending)).toEqual({ status: 'posted', rank: 3 });
    expect(loadPendingDailies()).toEqual([]);
  });

  it('waits when offline or the server is failing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline')))
    );
    expect(await postDaily(pending)).toEqual({ status: 'waiting' });
    respond(503, { error: 'not configured' });
    expect(await postDaily(pending)).toEqual({ status: 'waiting' });
    expect(loadPendingDailies()).toEqual([pending]);
  });

  it('gives up on a run the server rejects', async () => {
    respond(400, { error: 'Run rejected' });
    expect(await postDaily(pending)).toEqual({ status: 'rejected' });
    expect(loadPendingDailies()).toEqual([]);
  });

  it('keeps yesterday’s run when today’s is added, and sends both', async () => {
    const yesterday = { ...pending, dateKey: previousUtcDateKey(pending.dateKey) };
    savePendingDaily(yesterday);
    expect(loadPendingDailies()).toEqual([pending, yesterday]);

    respond(200, { rank: 1 });
    await postDaily(pending);
    expect(loadPendingDailies()).toEqual([yesterday]);
    await postDaily(yesterday);
    expect(loadPendingDailies()).toEqual([]);
  });

  it('shares one request between sends that overlap', async () => {
    respond(200, { rank: 2 });
    const results = await Promise.all([postDaily(pending), postDaily(pending)]);
    expect(results).toEqual([
      { status: 'posted', rank: 2 },
      { status: 'posted', rank: 2 },
    ]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('drops a run whose board has closed', () => {
    localStorage.clear();
    savePendingDaily({ ...pending, dateKey: '2020-01-01' });
    expect(loadPendingDailies()).toEqual([]);
  });
});
