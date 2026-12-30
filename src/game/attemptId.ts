import { readStorage, writeStorage } from './storage.js';

/** Used when storage is blocked. Lasts until the page is closed. */
const inMemory = new Map<string, string>();

function generateRandomSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A random id that ties this device to its entry on a shared board. */
export function getOrCreateAttemptId(key: string, prefix: string): string {
  const existing = readStorage(key) ?? inMemory.get(key);
  if (existing) return existing;
  const id = `${prefix}_${generateRandomSuffix()}`;
  if (!writeStorage(key, id)) inMemory.set(key, id);
  return id;
}
