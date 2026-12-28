import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../config/constants';
import { initialState, reducer, rosterFromPicks } from '../state/gameReducer';
import { clearDraft, loadDraft, saveDraft, type SavedDraft } from './savedDraft';

const spin = { decade: '1950s' as const, franchiseId: 'nyy' };
const draft: SavedDraft = {
  mode: 'classic',
  picks: [{ position: 'C', playerId: 'yogi-berra-nyy-1950s' }],
  spins: [spin],
  spin: null,
  teamSkips: 0,
  decadeSkips: 1,
  randSeed: 42,
  dateKey: null,
  lockedFranchiseId: null,
  lockedDecade: null,
  challengeCode: null,
};

describe('saved draft', () => {
  beforeEach(() => localStorage.clear());

  it('comes back as the same game', () => {
    saveDraft(draft);
    const saved = loadDraft('open')!;
    const state = reducer(initialState, {
      type: 'RESUME',
      draft: saved,
      roster: rosterFromPicks(saved.picks)!,
    });
    expect(state).toMatchObject({
      screen: 'draft',
      mode: 'classic',
      round: 2,
      teamSkips: 0,
      randSeed: 42,
      showStats: true,
    });
    expect(state.roster.find((s) => s.position === 'C')?.player?.name).toBe('Yogi Berra');
  });

  it('keeps Daily apart from other modes, so neither replaces the other', () => {
    saveDraft({ ...draft, mode: 'daily', dateKey: '2026-05-02' });
    saveDraft(draft);
    expect(loadDraft('daily', '2026-05-02')?.mode).toBe('daily');
    expect(loadDraft('open')?.mode).toBe('classic');
    clearDraft('open');
    expect(loadDraft('daily', '2026-05-02')).not.toBeNull();
  });

  it('keeps a Daily for one day past midnight UTC, then drops it', () => {
    saveDraft({ ...draft, mode: 'daily', dateKey: '2026-05-02' });
    expect(loadDraft('daily', '2026-05-03')).not.toBeNull();
    expect(loadDraft('daily', '2026-05-04')).toBeNull();
  });

  it('ignores damaged saves and players no longer in the pool', () => {
    localStorage.setItem(STORAGE_KEYS.savedDraft, '{oops');
    expect(loadDraft('open')).toBeNull();
    localStorage.setItem(STORAGE_KEYS.savedDraft, JSON.stringify({ ...draft, spins: [] }));
    expect(loadDraft('open')).toBeNull();
    expect(rosterFromPicks([{ position: 'C', playerId: 'nobody' }])).toBeNull();
  });
});
