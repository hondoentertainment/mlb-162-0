import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POSITIONS } from '../config/constants';
import { utcDateKey } from './dailySeed';
import { loadPendingDaily, postDaily, savePendingDaily } from './pendingDaily';

const pending = {
  dateKey: utcDateKey(),
  picks: POSITIONS.map((position) => ({ position, playerId: `p-${position}` })),
};

function respond(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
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
    expect(loadPendingDaily()).toBeNull();
  });

  it('waits when offline or the server is failing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    expect(await postDaily(pending)).toEqual({ status: 'waiting' });
    respond(503, { error: 'not configured' });
    expect(await postDaily(pending)).toEqual({ status: 'waiting' });
    expect(loadPendingDaily()).toEqual(pending);
  });

  it('gives up on a run the server rejects', async () => {
    respond(400, { error: 'Run rejected' });
    expect(await postDaily(pending)).toEqual({ status: 'rejected' });
    expect(loadPendingDaily()).toBeNull();
  });

  it('drops a run whose board has closed', () => {
    savePendingDaily({ ...pending, dateKey: '2020-01-01' });
    expect(loadPendingDaily()).toBeNull();
  });
});
