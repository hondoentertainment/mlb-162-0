import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Leaderboard } from '../components/Leaderboard';
import { RematchBoard } from '../components/RematchBoard';
import { submitChallengeBoard, type ChallengeBoardEntry } from './challengeBoard';
import { clearDailyBoardCache, fetchDailyBoard, submitDailyBoard } from './dailyBoard';

// React 19 requires this flag when using act() in jsdom without @testing-library/react.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  clearDailyBoardCache();
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('challenge board client flow', () => {
  it('returns ranked entries from submitChallengeBoard and renders RematchBoard without a duplicate GET', async () => {
    const entries: ChallengeBoardEntry[] = [
      {
        wins: 112,
        losses: 50,
        gradeLabel: 'Pennant Contender',
        rosterNames: ['Babe Ruth', 'Willie Mays', 'Pedro Martinez'],
        createdAt: '2026-06-01T12:00:00.000Z',
        displayName: 'Ace',
      },
    ];
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        ok: true,
        rank: 1,
        wins: 112,
        losses: 50,
        gradeLabel: 'Pennant Contender',
        entries,
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const submitted = await submitChallengeBoard({
      code: 'ABCD1234',
      picks: [{ position: 'C', playerId: 'p1' }],
      displayName: 'Ace',
    });

    expect(submitted).toEqual({ rank: 1, entries });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/challenge-board');

    // Mounting RematchBoard with the returned entries must not trigger GET /api/challenge-board.
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        createElement(RematchBoard, {
          code: 'ABCD1234',
          initialEntries: submitted.entries,
        }),
      );
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('112-50');
    expect(container.textContent).toContain('Ace');

    await act(async () => {
      root.unmount();
    });
  });

  it('fetches GET /api/challenge-board when RematchBoard mounts standalone without initialEntries', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        code: 'ABCD1234',
        entries: [
          {
            wins: 105,
            losses: 57,
            gradeLabel: 'Playoff Club',
            rosterNames: ['Ken Griffey Jr.'],
            createdAt: '2026-06-01T12:00:00.000Z',
            displayName: 'Slugger',
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(createElement(RematchBoard, { code: 'ABCD1234' }));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/challenge-board?code=ABCD1234');
    expect(container.textContent).toContain('105-57');
    expect(container.textContent).toContain('Slugger');

    await act(async () => {
      root.unmount();
    });
  });
});

describe('daily board client caching', () => {
  it('reuses cached daily board responses when switching between Today and Yesterday tabs', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      jsonResponse({
        dateKey: url.split('date=')[1],
        entries: [
          {
            wins: url.includes('date=') ? 104 : 99,
            losses: 58,
            gradeLabel: 'Pennant Contender',
            rosterNames: ['Hank Aaron'],
            createdAt: '2026-06-01T12:00:00.000Z',
            displayName: url.split('date=')[1],
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(createElement(Leaderboard));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const yesterdayBtn = container.querySelector('[data-testid="yesterday-board"]') as HTMLButtonElement;
    const dailyBtn = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Daily global',
    ) as HTMLButtonElement;

    // Switch to Yesterday -> fetches yesterday once.
    await act(async () => {
      yesterdayBtn.click();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Toggle back to Today and Yesterday again -> both hit client cache (no extra fetches).
    await act(async () => {
      dailyBtn.click();
    });
    await act(async () => {
      yesterdayBtn.click();
    });
    await act(async () => {
      dailyBtn.click();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      root.unmount();
    });
  });

  it('invalidates cached dateKey after a successful submitDailyBoard', async () => {
    let reads = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return jsonResponse({ ok: true, rank: 1 });
      }
      reads += 1;
      return jsonResponse({
        dateKey: '2026-06-01',
        entries: [
          {
            wins: 90 + reads,
            losses: 72 - reads,
            gradeLabel: 'Contender',
            rosterNames: ['Willie Mays'],
            createdAt: '2026-06-01T12:00:00.000Z',
          },
        ],
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = await fetchDailyBoard('2026-06-01');
    const second = await fetchDailyBoard('2026-06-01');
    expect(first.entries[0]?.wins).toBe(91);
    expect(second.entries[0]?.wins).toBe(91);
    expect(reads).toBe(1);

    await submitDailyBoard({
      dateKey: '2026-06-01',
      picks: [{ position: 'C', playerId: 'p1' }],
    });

    const afterPost = await fetchDailyBoard('2026-06-01');
    expect(afterPost.entries[0]?.wins).toBe(92);
    expect(reads).toBe(2);
  });
});
