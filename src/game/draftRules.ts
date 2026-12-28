import type { GameMode } from '../config/constants.js';

/** Daily and Challenge: same spins for everyone, so no skips or extra chances. */
export function isFairnessMode(mode: GameMode | null): boolean {
  return mode === 'daily' || mode === 'challenge';
}

/** Ironman opts out of every safety net; seeded modes cannot offer one. */
export function allowsRedraw(mode: GameMode | null): boolean {
  return !isFairnessMode(mode) && mode !== 'ironman';
}

/** Undo is off in the seeded modes and in Ironman. */
export function canUndoLastPick(mode: GameMode | null): boolean {
  return (
    mode === 'classic' ||
    mode === 'diamondiq' ||
    mode === 'salary' ||
    mode === 'franchise' ||
    mode === 'eralock'
  );
}

export type EmptyPoolKind = 'none' | 'no-fits' | 'over-cap';

export function emptyPoolKind(input: {
  mode: GameMode | null;
  hasSpin: boolean;
  spinning: boolean;
  availableCount: number;
  affordableCount: number;
}): EmptyPoolKind {
  if (!input.hasSpin || input.spinning) return 'none';
  if (input.availableCount === 0) return 'no-fits';
  if (input.mode === 'salary' && input.affordableCount === 0) return 'over-cap';
  return 'none';
}

/** Empty / unaffordable spins may redraw only in modes that allow one. */
export function canRespinEmptyPool(mode: GameMode | null, kind: EmptyPoolKind): boolean {
  return kind !== 'none' && allowsRedraw(mode);
}

export function emptyPoolCopy(
  kind: EmptyPoolKind,
  noRedraw: boolean,
  alreadyOnRoster = 0,
): string {
  if (kind === 'over-cap') {
    return 'Nobody on this spin fits the remaining salary cap.';
  }
  if (alreadyOnRoster > 0) {
    const who =
      alreadyOnRoster === 1
        ? 'The only fit for an open slot is already on your roster'
        : 'The only fits for your open slots are already on your roster';
    if (noRedraw) {
      return `${who}. This mode does not allow a redraw.`;
    }
    return `${who}.`;
  }
  if (noRedraw) {
    return 'This franchise and decade have no legal picks for your open positions. This mode does not allow a redraw.';
  }
  return 'This franchise and decade have no legal picks for your open positions.';
}
