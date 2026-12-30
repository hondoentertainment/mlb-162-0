import { afterEach, describe, expect, it, vi } from 'vitest';
import { submitChallengeBoard } from './challengeBoard';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('submitChallengeBoard', () => {
  it('stores the returned editToken and sends it on rematch submissions', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, rank: 2, editToken: 'tok_abc123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, rank: 1, editToken: 'tok_abc123' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const first = await submitChallengeBoard({
      code: 'ABCD1234',
      picks: [],
      displayName: 'Kay',
    });
    expect(first).toEqual({ rank: 2 });
    const firstBody = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(firstBody.editToken).toBeUndefined();

    const rematch = await submitChallengeBoard({
      code: 'ABCD1234',
      picks: [],
      displayName: 'Kay',
    });
    expect(rematch).toEqual({ rank: 1 });
    const rematchBody = JSON.parse(fetchMock.mock.calls[1]![1].body as string);
    expect(rematchBody.editToken).toBe('tok_abc123');
    expect(rematchBody.id).toBe(firstBody.id);
  });
});
