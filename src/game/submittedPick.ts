import { POSITIONS, type Position } from '../config/constants.js';

/** One draft pick, in the order it was made. */
export interface SubmittedPick {
  position: Position;
  playerId: string;
}

const POSITION_SET = new Set<string>(POSITIONS);

function isPosition(value: unknown): value is Position {
  return typeof value === 'string' && POSITION_SET.has(value);
}

export function parsePicks(value: unknown): SubmittedPick[] | null {
  if (!Array.isArray(value) || value.length !== POSITIONS.length) return null;
  const picks: SubmittedPick[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return null;
    const { position, playerId } = raw as Record<string, unknown>;
    if (!isPosition(position) || typeof playerId !== 'string') return null;
    picks.push({ position, playerId });
  }
  return picks;
}
