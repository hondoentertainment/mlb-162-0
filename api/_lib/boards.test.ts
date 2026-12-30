// @vitest-environment node
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POSITIONS } from '../../src/config/constants';
import { encodeChallengeSeed } from '../../src/game/challenge';
import { utcDateKey } from '../../src/game/dailySeed';
import { spinForRound } from '../../src/game/draftSequence';
import { getAvailablePlayers, personKey } from '../../src/game/spin';
import type { SubmittedPick } from '../../src/game/submittedPick';
import type { RosterSlot } from '../../src/types/game';
import challengeHandler from '../challenge-board';
import dailyHandler from '../daily';
import { resetRateLimitForTests } from './board';

/** In-memory stand-in for Vercel Blob with private access and ETag concurrency. */
const blobMocks = vi.hoisted(() => {
  const store = new Map<string, { body: string; etag: string; access: string }>();
  let version = 0;

  const put = vi.fn(
    async (
      path: string,
      body: string,
      opts: { access: string; allowOverwrite?: boolean; ifMatch?: string },
    ) => {
      const existing = store.get(path);
      if (existing && !opts.allowOverwrite) {
        throw new Error('This blob already exists');
      }
      if (opts.ifMatch !== undefined && existing?.etag !== opts.ifMatch) {
        const err = new Error('Precondition failed');
        err.name = 'BlobPreconditionFailedError';
        throw err;
      }
      const etag = `etag-${++version}`;
      store.set(path, { body, etag, access: opts.access });
      return { pathname: path, url: `blob:${path}`, etag };
    },
  );

  const get = vi.fn(async (path: string, opts: { access: string }) => {
    const record = store.get(path);
    if (!record || record.access !== opts.access) return null;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(record.body));
        controller.close();
      },
    });
    return {
      statusCode: 200 as const,
      stream,
      headers: new Headers({ 'content-type': 'application/json' }),
      blob: {
        pathname: path,
        url: `blob:${path}`,
        downloadUrl: `blob:${path}`,
        contentDisposition: 'inline',
        cacheControl: 'no-cache',
        uploadedAt: new Date(),
        etag: record.etag,
        contentType: 'application/json',
        size: record.body.length,
      },
    };
  });

  const list = vi.fn(async ({ prefix }: { prefix: string }) => ({
    blobs: [...store.keys()]
      .filter((pathname) => pathname.startsWith(prefix))
      .map((pathname) => ({ pathname, url: `blob:${pathname}` })),
  }));

  return { store, put, get, list };
});

const { store } = blobMocks;
vi.mock('@vercel/blob', () => ({
  put: blobMocks.put,
  get: blobMocks.get,
  list: blobMocks.list,
}));

type Handler = typeof dailyHandler;
let caller = 0;

async function call(
  handler: Handler,
  req: { method: string; query?: object; body?: unknown; headers?: Record<string, string> },
) {
  const out = { status: 0, body: undefined as any, headers: {} as Record<string, string> };
  const res = {
    setHeader: (name: string, value: string) => {
      out.headers[name.toLowerCase()] = value;
      return res;
    },
    status: (code: number) => ((out.status = code), res),
    json: (body: unknown) => ((out.body = body), res),
    end: () => res,
  };
  await handler(
    // A new address each time by default, so the rate limiter stays out of the way.
    {
      query: {},
      headers: req.headers ?? { 'x-real-ip': `10.0.0.${++caller}` },
      ...req,
    } as unknown as VercelRequest,
    res as unknown as VercelResponse,
  );
  return out;
}

function legalPicks(seed: { dateKey: string } | { randSeed: number }, take: 'first' | 'last') {
  const roster: RosterSlot[] = POSITIONS.map((position) => ({ position, player: null }));
  const picks: SubmittedPick[] = [];
  for (let round = 1; round <= POSITIONS.length; round++) {
    const open = roster.filter((s) => !s.player).map((s) => s.position);
    const drafted = new Set(roster.flatMap((s) => (s.player ? [personKey(s.player)] : [])));
    const spin = spinForRound({
      mode: 'dateKey' in seed ? 'daily' : 'challenge',
      round,
      randSeed: 0,
      openPositions: open,
      drafted,
      ...seed,
    });
    const player = getAvailablePlayers(spin, open, drafted).at(take === 'first' ? 0 : -1)!;
    const position = player.positions.find((p) => open.includes(p))!;
    roster.find((s) => s.position === position)!.player = player;
    picks.push({ position, playerId: player.id });
  }
  return picks;
}

beforeEach(() => {
  store.clear();
  resetRateLimitForTests();
  blobMocks.put.mockClear();
  blobMocks.get.mockClear();
  blobMocks.list.mockClear();
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test');
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('unexpected fetch', { status: 500 })),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('/api/daily', () => {
  const dateKey = utcDateKey();
  const post = (body: object) => call(dailyHandler, { method: 'POST', body: { dateKey, ...body } });

  it('ranks a legal run and lists it without its id', async () => {
    const picks = legalPicks({ dateKey }, 'first');
    const posted = await post({ id: 'a', picks, displayName: 'Kay', wins: 162 });
    expect(posted).toMatchObject({ status: 200, body: { rank: 1 } });

    const board = await call(dailyHandler, { method: 'GET', query: { date: dateKey } });
    expect(board.body.entries).toHaveLength(1);
    expect(board.body.entries[0]).toMatchObject({ displayName: 'Kay', wins: posted.body.wins });
    expect(board.body.entries[0]).not.toHaveProperty('id');
    expect(board.headers['cache-control']).toContain('s-maxage=');
  });

  it('keeps the first run when the same device posts again', async () => {
    const first = await post({ id: 'a', picks: legalPicks({ dateKey }, 'last') });
    const again = await post({ id: 'a', picks: legalPicks({ dateKey }, 'first') });
    expect(again.body.wins).toBe(first.body.wins);
    expect(store.size).toBe(1);
  });

  it('keeps the first run when two posts from one device arrive together', async () => {
    const both = await Promise.all([
      post({ id: 'a', picks: legalPicks({ dateKey }, 'last') }),
      post({ id: 'a', picks: legalPicks({ dateKey }, 'first') }),
    ]);
    expect(store.size).toBe(1);
    expect(both[0].body.wins).toBe(both[1].body.wins);
  });

  it('orders the board by wins', async () => {
    const low = await post({ id: 'low', picks: legalPicks({ dateKey }, 'last') });
    const high = await post({ id: 'high', picks: legalPicks({ dateKey }, 'first') });
    expect(high.body.wins).toBeGreaterThan(low.body.wins);
    expect(high.body.rank).toBe(1);
  });

  it('refuses illegal runs, closed days and bad ids', async () => {
    const picks = legalPicks({ dateKey }, 'first');
    const swapped = picks.map((p, i) => (i === 0 ? { ...p, playerId: 'nobody' } : p));
    expect((await post({ id: 'a', picks: swapped })).status).toBe(400);
    expect((await post({ id: 'a', picks, dateKey: '2020-01-01' })).status).toBe(400);
    expect((await post({ id: '../a', picks })).status).toBe(400);
    expect(store.size).toBe(0);
  });

  it('says so when storage is not set up', async () => {
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', '');
    expect((await call(dailyHandler, { method: 'GET' })).status).toBe(503);
  });

  it('rate-limits GET requests from the same trusted client IP', async () => {
    const headers = { 'x-real-ip': '198.51.100.7' };
    const statuses: number[] = [];
    for (let i = 0; i < 65; i++) {
      const res = await call(dailyHandler, { method: 'GET', query: { date: dateKey }, headers });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 60).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(60).every((s) => s === 429)).toBe(true);
  });
});

describe('/api/challenge-board', () => {
  const randSeed = 123456789;
  const code = encodeChallengeSeed(randSeed);

  it('replaces a device’s run on a rematch when authenticated with editToken, however the code was typed', async () => {
    const post = (typed: string, take: 'first' | 'last', editToken?: string) =>
      call(challengeHandler, {
        method: 'POST',
        body: { code: typed, id: 'a', picks: legalPicks({ randSeed }, take), editToken },
      });
    const first = await post(code, 'last');
    expect(first.status).toBe(200);
    expect(typeof first.body.editToken).toBe('string');

    const rematch = await post(` ${code.toLowerCase()}/`, 'first', first.body.editToken);
    expect(rematch.status).toBe(200);
    expect(store.size).toBe(1);

    const board = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(board.body.entries).toHaveLength(1);
    expect(board.body.entries[0].wins).toBe(rematch.body.wins);
  });

  it('rejects a code that is not one', async () => {
    expect((await call(challengeHandler, { method: 'GET', query: { code: '!!' } })).status).toBe(400);
  });

  it('blocks rotating leftmost X-Forwarded-For spoofing, avoids N+1 blob fetches on GET, and returns 403 on unauthenticated overwrites', async () => {
    const goodPicks = legalPicks({ randSeed }, 'first');
    const badPicks = legalPicks({ randSeed }, 'last');

    // 1. Seed target entry and capture original score + editToken
    const seeded = await call(challengeHandler, {
      method: 'POST',
      body: { code, id: 'player_target_01', picks: goodPicks, displayName: 'Target' },
    });
    expect(seeded.status).toBe(200);
    const originalWins = seeded.body.wins;
    expect(originalWins).toBeGreaterThan(0);

    // 2. Send 15 sequential POSTs with rotated leftmost X-Forwarded-For and fixed proxy hop 10.0.0.1
    const postStatuses: number[] = [];
    for (let n = 1; n <= 15; n++) {
      const res = await call(challengeHandler, {
        method: 'POST',
        headers: { 'x-forwarded-for': `203.0.113.${n}, 10.0.0.1` },
        body: { code, id: `spammer_${n}`, picks: badPicks },
      });
      postStatuses.push(res.status);
    }
    expect(postStatuses.slice(0, 10).every((s) => s === 200)).toBe(true);
    expect(postStatuses.slice(10).every((s) => s === 429)).toBe(true);

    // 3. Issue GET and verify single private index read with zero list() and zero parallel fetch() fan-out
    blobMocks.get.mockClear();
    blobMocks.list.mockClear();
    const fetchMock = vi.mocked(globalThis.fetch);
    fetchMock.mockClear();

    const board = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(board.status).toBe(200);
    expect(board.headers['cache-control']).toContain('s-maxage=');
    expect(blobMocks.list).not.toHaveBeenCalled();
    expect(blobMocks.get).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
    // All blobs written must be private (never public) and stored in a single index blob
    expect(store.size).toBe(1);
    expect([...store.values()].every((v) => v.access === 'private')).toBe(true);

    // 4. Attempt unauthenticated overwrite of player_target_01 without editToken -> HTTP 403
    const hijackNoToken = await call(challengeHandler, {
      method: 'POST',
      body: { code, id: 'player_target_01', picks: badPicks, displayName: 'Hijacker' },
    });
    expect(hijackNoToken.status).toBe(403);

    // Wrong editToken also rejected with HTTP 403
    const hijackWrongToken = await call(challengeHandler, {
      method: 'POST',
      body: {
        code,
        id: 'player_target_01',
        picks: badPicks,
        editToken: 'forged-invalid-token',
      },
    });
    expect(hijackWrongToken.status).toBe(403);

    // Original score and displayName preserved
    const afterHijack = await call(challengeHandler, { method: 'GET', query: { code } });
    const targetEntry = afterHijack.body.entries.find(
      (e: { displayName?: string }) => e.displayName === 'Target',
    );
    expect(targetEntry).toBeDefined();
    expect(targetEntry.wins).toBe(originalWins);
  });

  it('caps stored entries at MAX_ENTRIES and skips non-qualifying writes once full', async () => {
    const goodPicks = legalPicks({ randSeed }, 'first');
    const badPicks = legalPicks({ randSeed }, 'last');

    // Fill the board to 50 entries with strong runs
    for (let i = 0; i < 50; i++) {
      const res = await call(challengeHandler, {
        method: 'POST',
        body: { code, id: `p_${i}`, picks: goodPicks },
      });
      expect(res.status).toBe(200);
    }

    blobMocks.put.mockClear();
    const nonQualifying = await call(challengeHandler, {
      method: 'POST',
      body: { code, id: 'p_low', picks: badPicks },
    });
    expect(nonQualifying.status).toBe(200);
    expect(nonQualifying.body.rank).toBeNull();
    expect(blobMocks.put).not.toHaveBeenCalled();

    const board = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(board.body.entries).toHaveLength(50);
  });

  it('uses distributed Redis/KV rate limiting when configured and fails closed on errors', async () => {
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.test');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'secret-token');

    let count = 0;
    const fetchMock = vi.fn(async () => {
      count += 1;
      return new Response(JSON.stringify([{ result: count }, { result: 1 }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const headers = { 'x-real-ip': '203.0.113.99' };
    const first = await call(challengeHandler, { method: 'GET', query: { code }, headers });
    expect(first.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://redis.example.test/pipeline',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer secret-token' }),
      }),
    );

    // Simulate limit exceeded from distributed store
    count = 60;
    const limited = await call(challengeHandler, { method: 'GET', query: { code }, headers });
    expect(limited.status).toBe(429);

    // Simulate distributed store outage -> fail closed (429)
    fetchMock.mockRejectedValueOnce(new Error('network down'));
    const failedClosed = await call(challengeHandler, { method: 'GET', query: { code }, headers });
    expect(failedClosed.status).toBe(429);
  });

  it('fails closed in production when distributed rate-limit credentials are absent', async () => {
    vi.stubEnv('VITEST', '');
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('UPSTASH_REDIS_REST_URL', '');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '');
    vi.stubEnv('KV_REST_API_URL', '');
    vi.stubEnv('KV_REST_API_TOKEN', '');

    const res = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(res.status).toBe(429);
  });
});
