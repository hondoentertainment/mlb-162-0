import { getOrCreateAttemptId } from './attemptId.js';
import { readStorage, writeStorage } from './storage.js';
import type { SubmittedPick } from './submittedPick.js';

const editTokensInMemory = new Map<string, string>();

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

function editTokenKey(code: string): string {
  return `mlb1620_challenge_edit_token_${code}`;
}

function readChallengeEditToken(code: string): string | undefined {
  const key = editTokenKey(code);
  return readStorage(key) ?? editTokensInMemory.get(key);
}

function writeChallengeEditToken(code: string, token: string): void {
  const key = editTokenKey(code);
  if (!writeStorage(key, token)) editTokensInMemory.set(key, token);
}

export function getOrCreateChallengeAttemptId(code: string): string {
  return getOrCreateAttemptId(attemptIdKey(code), `c_${code}`);
}

export async function submitChallengeBoard(input: {
  code: string;
  picks: SubmittedPick[];
  displayName?: string;
}): Promise<{ rank?: number; error?: string }> {
  try {
    const editToken = readChallengeEditToken(input.code);
    const res = await fetch('/api/challenge-board', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: input.code,
        picks: input.picks,
        id: getOrCreateChallengeAttemptId(input.code),
        displayName: input.displayName,
        ...(editToken ? { editToken } : {}),
      }),
    });
    const data = (await res.json()) as {
      rank?: number | null;
      editToken?: string;
      error?: string;
    };
    if (!res.ok) return { error: data.error ?? 'Submit failed' };
    if (typeof data.editToken === 'string' && data.editToken.length > 0) {
      writeChallengeEditToken(input.code, data.editToken);
    }
    return { rank: data.rank ?? undefined };
  } catch {
    return { error: 'Submit failed' };
  }
}
