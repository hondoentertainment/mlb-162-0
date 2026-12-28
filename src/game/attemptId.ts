import { readStorage, writeStorage } from './storage.js';

/** Used when storage is blocked. Lasts until the page is closed. */
const inMemory = new Map<string, string>();

/** A random id that ties this device to its entry on a shared board. */
export function getOrCreateAttemptId(key: string, prefix: string): string {
  const existing = readStorage(key) ?? inMemory.get(key);
  if (existing) return existing;
  const id = `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
  if (!writeStorage(key, id)) inMemory.set(key, id);
  return id;
}
