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

/** In-memory stand-in for Vercel Blob. */
const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@vercel/blob', () => ({
  put: vi.fn(async (path: string, body: string, opts: { allowOverwrite: boolean }) => {
    if (store.has(path) && !opts.allowOverwrite) throw new Error('This blob already exists');
    store.set(path, body);
  }),
  list: vi.fn(async ({ prefix }: { prefix: string }) => ({
    blobs: [...store.keys()]
      .filter(pathname => pathname.startsWith(prefix))
      .map(pathname => ({ pathname, url: `blob:${pathname}` })),
  })),
}));

type Handler = typeof dailyHandler;
let caller = 0;

async function call(handler: Handler, req: { method: string; query?: object; body?: unknown }) {
  const out = { status: 0, body: undefined as any };
  const res = {
    setHeader: () => res,
    status: (code: number) => ((out.status = code), res),
    json: (body: unknown) => ((out.body = body), res),
    end: () => res,
  };
  await handler(
    // A new address each time, so the rate limiter stays out of the way.
    {
      query: {},
      headers: { 'x-forwarded-for': `10.0.0.${++caller}` },
      ...req,
    } as unknown as VercelRequest,
    res as unknown as VercelResponse
  );
  return out;
}

function legalPicks(seed: { dateKey: string } | { randSeed: number }, take: 'first' | 'last') {
  const roster: RosterSlot[] = POSITIONS.map(position => ({ position, player: null }));
  const picks: SubmittedPick[] = [];
  for (let round = 1; round <= POSITIONS.length; round++) {
    const open = roster.filter(s => !s.player).map(s => s.position);
    const drafted = new Set(roster.flatMap(s => (s.player ? [personKey(s.player)] : [])));
    const spin = spinForRound({
      mode: 'dateKey' in seed ? 'daily' : 'challenge',
      round,
      randSeed: 0,
      openPositions: open,
      drafted,
      ...seed,
    });
    const player = getAvailablePlayers(spin, open, drafted).at(take === 'first' ? 0 : -1)!;
    const position = player.positions.find(p => open.includes(p))!;
    roster.find(s => s.position === position)!.player = player;
    picks.push({ position, playerId: player.id });
  }
  return picks;
}

beforeEach(() => {
  store.clear();
  vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => new Response(store.get(url.replace('blob:', ''))))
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
    expect(store.size).toBe(1);

    const board = await call(challengeHandler, { method: 'GET', query: { code } });
    expect(board.body.entries).toHaveLength(1);
    expect(board.body.entries[0].wins).toBe(rematch.body.wins);
  });

  it('rejects a code that is not one', async () => {
    expect((await call(challengeHandler, { method: 'GET', query: { code: '!!' } })).status).toBe(
      400
    );
  });
});
