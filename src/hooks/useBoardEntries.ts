import { useEffect, useState } from 'react';
import type { PublicBoardEntry } from '../game/boardClient';

export interface BoardEntriesState<T = PublicBoardEntry> {
  entries: T[];
  error: string | null;
  loading: boolean;
}

export function useBoardEntries<T = PublicBoardEntry>(
  fetcher: (key: string) => Promise<{ entries: T[]; error?: string }>,
  key: string,
  enabled = true,
): BoardEntriesState<T> {
  const [entries, setEntries] = useState<T[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    void fetcher(key).then((res) => {
      if (cancelled) return;
      setEntries(res.entries);
      setError(res.error ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [fetcher, key, enabled]);

  return { entries, error, loading };
}
