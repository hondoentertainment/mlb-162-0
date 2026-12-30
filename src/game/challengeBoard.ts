import { getOrCreateAttemptId } from './attemptId.js';
import type { SubmittedPick } from './submittedPick.js';

export interface ChallengeBoardEntry {
  wins: number;
  losses: number;
  gradeLabel: string;
  rosterNames: string[];
  createdAt: string;
  displayName?: string;
}

export async function fetchChallengeBoard(code: string): Promise<{
  entries: ChallengeBoardEntry[];
  error?: string;
}> {
  try {
    const res = await fetch(`/api/challenge-board?code=${encodeURIComponent(code)}`);
    const data = (await res.json()) as {
      entries?: ChallengeBoardEntry[];
      error?: string;
    };
    if (!res.ok) {
      return { entries: [], error: data.error ?? 'Board unavailable' };
    }
    return { entries: data.entries ?? [] };
  } catch {
    return { entries: [], error: 'Board unavailable' };
  }
}

function attemptIdKey(code: string): string {
  return `mlb1620_challenge_attempt_${code}`;
}

export function getOrCreateChallengeAttemptId(code: string): string {
  return getOrCreateAttemptId(attemptIdKey(code), `c_${code}`);
}

export async function submitChallengeBoard(input: {
  code: string;
  picks: SubmittedPick[];
  displayName?: string;
}): Promise<{ rank?: number; entries?: ChallengeBoardEntry[]; error?: string }> {
  try {
    const res = await fetch('/api/challenge-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: input.code,
        picks: input.picks,
        id: getOrCreateChallengeAttemptId(input.code),
        displayName: input.displayName,
      }),
    });
    const data = (await res.json()) as {
      rank?: number | null;
      entries?: ChallengeBoardEntry[];
      error?: string;
    };
    if (!res.ok) return { error: data.error ?? 'Submit failed' };
    return {
      rank: data.rank ?? undefined,
      ...(Array.isArray(data.entries) ? { entries: data.entries } : {}),
    };
  } catch {
    return { error: 'Submit failed' };
  }
}
