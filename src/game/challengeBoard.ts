import { getOrCreateAttemptId } from './attemptId.js';
import { fetchBoard, submitBoard, type PublicBoardEntry } from './boardClient.js';
import type { SubmittedPick } from './submittedPick.js';

export type ChallengeBoardEntry = PublicBoardEntry;

export function fetchChallengeBoard(code: string): Promise<{
  entries: ChallengeBoardEntry[];
  error?: string;
}> {
  return fetchBoard<ChallengeBoardEntry>(`/api/challenge-board?code=${encodeURIComponent(code)}`);
}

function attemptIdKey(code: string): string {
  return `mlb1620_challenge_attempt_${code}`;
}

export function getOrCreateChallengeAttemptId(code: string): string {
  return getOrCreateAttemptId(attemptIdKey(code), `c_${code}`);
}

export function submitChallengeBoard(input: {
  code: string;
  picks: SubmittedPick[];
  displayName?: string;
}): Promise<{ rank?: number; error?: string }> {
  return submitBoard('/api/challenge-board', {
    code: input.code,
    picks: input.picks,
    id: getOrCreateChallengeAttemptId(input.code),
    displayName: input.displayName,
  });
}
