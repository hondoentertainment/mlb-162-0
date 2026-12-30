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

/** In-memory stand-in for Vercel Blob with uploadedAt and cursor pagination. */
interface StoredBlob {
  body: string;
  uploadedAt: Date;
}
const store = vi.hoisted(() => new Map<string, StoredBlob>());
const blobMocks = vi.hoisted(() => ({
  put: vi.fn(async (path: string, body: string, opts: { allowOverwrite: boolean }) => {
    if (store.has(path) && !opts.allowOverwrite) throw new Error('This blob already exists');
    store.set(path, { body, uploadedAt: new Date() });
  }),
  list: vi.fn(
    async ({
      prefix,
      limit = 1000,
      cursor,
    }: {
      prefix: string;
      limit?: number;
      cursor?: string;
    }) => {
      const matching = [...store.entries()]
        .filter(([pathname]) => pathname.startsWith(prefix))
        .map(([pathname, { uploadedAt }]) => ({
          pathname,
          url: `blob:${pathname}`,
          uploadedAt,
        }));
      const start = cursor ? Number(cursor) : 0;
      const page = matching.slice(start, start + limit);
      const next = start + page.length;
      const hasMore = next < matching.length;
      return {
        blobs: page,
        hasMore,
        ...(hasMore ? { cursor: String(next) } : {}),
      };
    },
  ),
}));
vi.mock('@vercel/blob', () => blobMocks);

type Handler = typeof dailyHandler;
let caller = 0;

function entryBlobCount(): number {
  return [...store.keys()].filter((k) => k.includes('/id/')).length;
}

async function call(handler: Handler, req: { method: string; query?: object; body?: unknown }) {
  const out = {
    status: 0,
    body: undefined as any,
    headers: new Map<string, string>(),
  };
  const res = {
    setHeader: (name: string, value: string) => (out.headers.set(name.toLowerCase(), value), res),
    status: (code: number) => ((out.status = code), res),
    json: (body: unknown) => ((out.body = body), res),
    end: () => res,
  };
  await handler(
    // A new address each time, so the rate limiter stays out of the way.
    { query: {}, headers: { 'x-forwarded-for': `10.0.0.${++caller}` }, ...req } as unknown as VercelRequest,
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

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  store.clear();
  blobMocks.put.mockClear();
  blobMocks.list.mockClear();
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test');
  fetchMock = vi.fn(async (url: string) => {
    const item = store.get(url.replace('blob:', ''));
    return item ? new Response(item.body) : new Response('Not found', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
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
  });

  it('keeps the first run when the same device posts again', async () => {
    const first = await post({ id: 'a', picks: legalPicks({ dateKey }, 'last') });
    const again = await post({ id: 'a', picks: legalPicks({ dateKey }, 'first') });
    expect(again.body.wins).toBe(first.body.wins);
    expect(entryBlobCount()).toBe(1);
  });

  it('keeps the first run when two posts from one device arrive together', async () => {
    const both = await Promise.all([
      post({ id: 'a', picks: legalPicks({ dateKey }, 'last') }),
      post({ id: 'a', picks: legalPicks({ dateKey }, 'first') }),
    ]);
    expect(entryBlobCount()).toBe(1);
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
});

describe('/api/challenge-board', () => {
  const randSeed = 123456789;
  const code = encodeChallengeSeed(randSeed);

  it('replaces a device’s run on a rematch, however the code was typed', async () => {
    const post = (typed: string, take: 'first' | 'last') =>
      call(challengeHandler, {
        method: 'POST',
        body: { code: typed, id: 'a', picks: legalPicks({ randSeed }, take) },
      });
    await post(code, 'last');
    const rematch = await post(` ${code.toLowerCase()}/`, 'first');
    expect(rematch.status).toBe(200);
    expect(entryBlobCount()).toBe(1);
    expect(rematch.body.entries).toHaveLength(1);
    expect(rematch.body.entries[0].wins).toBe(rematch.body.wins);
    expect(rematch.body.entries[0]).not.toHaveProperty('id');

    const board = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(board.body.entries).toHaveLength(1);
    expect(board.body.entries[0].wins).toBe(rematch.body.wins);
  });

  it('rejects a code that is not one', async () => {
    expect((await call(challengeHandler, { method: 'GET', query: { code: '!!' } })).status).toBe(400);
  });

  it('sets Cache-Control header on GET /api/challenge-board', async () => {
    const res = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('public, s-maxage=10, stale-while-revalidate=30');
  });
});

function seedEntryBlob(
  prefix: string,
  id: string,
  wins: number,
  createdAt: string,
  uploadedAt: Date,
) {
  store.set(`${prefix}id/${id}.json`, {
    body: JSON.stringify({
      id,
      wins,
      losses: 162 - wins,
      gradeLabel: 'Contender',
      rosterNames: ['Player A'],
      createdAt,
      displayName: `User ${id}`,
    }),
    uploadedAt,
  });
}

describe('materialized snapshots, pagination, and caching', () => {
  const today = utcDateKey();
  const yesterday = utcDateKey(new Date(Date.now() - 86_400_000));
  const closedDate = '2025-01-15';

  it('serves fresh GET in <= 2 Blob HTTP calls and POST with O(1) delta fetches on a 150-entry board', async () => {
    const prefix = `daily-boards/${today}/`;
    const oldTime = new Date(Date.now() - 60_000);
    for (let i = 0; i < 150; i++) {
      const wins = 70 + (i % 50);
      const createdAt = new Date(Date.now() - 120_000 - i * 10).toISOString();
      seedEntryBlob(prefix, `seed-${i}`, wins, createdAt, oldTime);
    }

    // First GET materializes snapshot.json from the 150 entry blobs.
    const initial = await call(dailyHandler, { method: 'GET', query: { date: today } });
    expect(initial.status).toBe(200);
    expect(initial.body.entries).toHaveLength(100);

    // Snapshot must never expose raw device ids.
    const rawSnapshot = store.get(`${prefix}snapshot.json`)?.body ?? '';
    expect(rawSnapshot).not.toBe('');
    expect(rawSnapshot).not.toContain('"seed-0"');
    expect(rawSnapshot).not.toContain('"seed-149"');

    // Subsequent GET on fresh snapshot must execute at most 2 Blob HTTP requests (1 list + 1 fetch).
    blobMocks.list.mockClear();
    fetchMock.mockClear();
    const cachedGet = await call(dailyHandler, { method: 'GET', query: { date: today } });
    expect(cachedGet.status).toBe(200);
    expect(cachedGet.body.entries).toHaveLength(100);
    expect(blobMocks.list.mock.calls.length + fetchMock.mock.calls.length).toBeLessThanOrEqual(2);

    // Subsequent POST must only fetch the snapshot (and at most tiny recent deltas), never all 150 blobs.
    blobMocks.list.mockClear();
    fetchMock.mockClear();
    const picks = legalPicks({ dateKey: today }, 'first');
    const posted = await call(dailyHandler, {
      method: 'POST',
      body: { dateKey: today, id: 'new-player', picks, displayName: 'Newbie' },
    });
    expect(posted.status).toBe(200);
    expect(posted.body.ok).toBe(true);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2);

    // Duplicate POST conflict fallback fetches only the single conflicting entry blob, not all 150.
    blobMocks.list.mockClear();
    fetchMock.mockClear();
    const dup = await call(dailyHandler, {
      method: 'POST',
      body: { dateKey: today, id: 'new-player', picks: legalPicks({ dateKey: today }, 'last') },
    });
    expect(dup.status).toBe(200);
    expect(dup.body.wins).toBe(posted.body.wins);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('paginates boards with >1,000 blobs via cursors and computes exact rank from the snapshot histogram', async () => {
    const prefix = `daily-boards/${today}/`;
    const oldTime = new Date(Date.now() - 60_000);
    // 150 entries with 150 wins (fills top 100 completely), 900 entries with 40 wins -> 1,050 total.
    for (let i = 0; i < 150; i++) {
      seedEntryBlob(
        prefix,
        `high-${i}`,
        150,
        new Date(Date.now() - 300_000 - i * 10).toISOString(),
        oldTime,
      );
    }
    for (let i = 0; i < 900; i++) {
      seedEntryBlob(
        prefix,
        `low-${i}`,
        40,
        new Date(Date.now() - 300_000 - i * 10).toISOString(),
        oldTime,
      );
    }

    blobMocks.list.mockClear();
    const board = await call(dailyHandler, { method: 'GET', query: { date: today } });
    expect(board.status).toBe(200);
    expect(board.body.entries).toHaveLength(100);
    // list() called once for snapshot check + at least 2 pages for 1,050 entry blobs.
    const entryListCalls = blobMocks.list.mock.calls.filter(
      ([args]) => args.prefix === `${prefix}id/`,
    );
    expect(entryListCalls.length).toBeGreaterThanOrEqual(2);

    // Post a legal run (between 41 and 149 wins): must rank #151 (behind the 150 high-win entries,
    // ahead of the 900 40-win entries), computed directly from winHistogram without scanning 1,050 blobs.
    fetchMock.mockClear();
    const picks = legalPicks({ dateKey: today }, 'last');
    const posted = await call(dailyHandler, {
      method: 'POST',
      body: { dateKey: today, id: 'mid-player', picks },
    });
    expect(posted.status).toBe(200);
    expect(posted.body.wins).toBeGreaterThan(40);
    expect(posted.body.wins).toBeLessThan(150);
    expect(posted.body.rank).toBe(151);
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('sets long Cache-Control headers for closed dates and short headers for live dates', async () => {
    const closedRes = await call(dailyHandler, { method: 'GET', query: { date: closedDate } });
    expect(closedRes.status).toBe(200);
    expect(closedRes.headers.get('cache-control')).toBe(
      'public, s-maxage=86400, stale-while-revalidate=604800',
    );

    const todayRes = await call(dailyHandler, { method: 'GET', query: { date: today } });
    expect(todayRes.status).toBe(200);
    expect(todayRes.headers.get('cache-control')).toBe(
      'public, s-maxage=15, stale-while-revalidate=30',
    );

    const yesterdayRes = await call(dailyHandler, { method: 'GET', query: { date: yesterday } });
    expect(yesterdayRes.status).toBe(200);
    expect(yesterdayRes.headers.get('cache-control')).toBe(
      'public, s-maxage=15, stale-while-revalidate=30',
    );
  });
});
