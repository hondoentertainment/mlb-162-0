export interface PublicBoardEntry {
  wins: number;
  losses: number;
  gradeLabel: string;
  rosterNames: string[];
  createdAt: string;
  displayName?: string;
}

export async function fetchBoard<T = PublicBoardEntry>(
  url: string,
): Promise<{ entries: T[]; error?: string }> {
  try {
    const res = await fetch(url);
    const data = (await res.json()) as {
      entries?: T[];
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

export async function submitBoard(
  url: string,
  payload: Record<string, unknown>,
): Promise<{ rank?: number; error?: string; retryable?: boolean }> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { rank?: number | null; error?: string };
    if (!res.ok) {
      // A 4xx means this run will never be accepted; 429 and 5xx may clear up.
      const retryable = res.status === 429 || res.status >= 500;
      return { error: data.error ?? 'Submit failed', retryable };
    }
    return { rank: data.rank ?? undefined };
  } catch {
    return { error: 'Submit failed', retryable: true };
  }
}
