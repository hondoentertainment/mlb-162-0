import {
  DECADES,
  MODE_LABELS,
  POSITIONS,
  STORAGE_KEYS,
  type Decade,
  type GameMode,
} from '../config/constants.js';
import type { SpinResult } from '../types/game.js';
import { previousUtcDateKey } from './career.js';
import { utcDateKey } from './dailySeed.js';
import { readStorage, removeStorage, writeStorage } from './storage.js';
import type { SubmittedPick } from './submittedPick.js';

/**
 * An unfinished draft, kept so a refresh or a closed tab does not lose it.
 *
 * Daily gets its own slot. Otherwise reloading, or starting another mode, would
 * hand out a second attempt at a board that allows one.
 */
export interface SavedDraft {
  mode: GameMode;
  picks: SubmittedPick[];
  /** The spin each pick was made from. */
  spins: SpinResult[];
  /** The spin on the table, if its pick has not been made. */
  spin: SpinResult | null;
  teamSkips: number;
  decadeSkips: number;
  randSeed: number;
  dateKey: string | null;
  lockedFranchiseId: string | null;
  lockedDecade: Decade | null;
  challengeCode: string | null;
}

export type DraftSlot = 'daily' | 'open';

export function slotForMode(mode: GameMode): DraftSlot {
  return mode === 'daily' ? 'daily' : 'open';
}

function keyFor(slot: DraftSlot): string {
  return slot === 'daily' ? STORAGE_KEYS.savedDaily : STORAGE_KEYS.savedDraft;
}

function isSpin(value: unknown): value is SpinResult {
  const spin = value as SpinResult | null;
  return (
    !!spin && typeof spin.franchiseId === 'string' && DECADES.includes(spin.decade)
  );
}

function isSavedDraft(value: unknown): value is SavedDraft {
  const d = value as SavedDraft | null;
  return (
    !!d &&
    typeof d === 'object' &&
    Object.hasOwn(MODE_LABELS, d.mode) &&
    Array.isArray(d.picks) &&
    d.picks.length <= POSITIONS.length &&
    d.picks.every((p) => p && POSITIONS.includes(p.position) && typeof p.playerId === 'string') &&
    Array.isArray(d.spins) &&
    d.spins.length === d.picks.length &&
    d.spins.every(isSpin) &&
    (d.spin === null || isSpin(d.spin)) &&
    [d.teamSkips, d.decadeSkips, d.randSeed].every(Number.isFinite)
  );
}

export function saveDraft(draft: SavedDraft): void {
  writeStorage(keyFor(slotForMode(draft.mode)), JSON.stringify(draft));
}

export function clearDraft(slot: DraftSlot): void {
  removeStorage(keyFor(slot));
}

export function loadDraft(slot: DraftSlot, today = utcDateKey()): SavedDraft | null {
  const raw = readStorage(keyFor(slot));
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isSavedDraft(parsed) || slotForMode(parsed.mode) !== slot) return null;
  // The board takes yesterday's runs, so a draft that crossed midnight UTC can
  // still be finished. Anything older has nowhere to go.
  if (
    slot === 'daily' &&
    parsed.dateKey !== today &&
    parsed.dateKey !== previousUtcDateKey(today)
  ) {
    return null;
  }
  return parsed;
}
