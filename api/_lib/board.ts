import { createHash } from 'node:crypto';
import { list, put } from '@vercel/blob';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sanitizeDisplayName } from '../../src/game/displayName.js';
import type { VerifyResult } from '../../src/game/verifyRun.js';

/**
 * Shared storage and request handling for the Daily and Challenge boards.
 * Files under `api/_lib` are not routes: Vercel skips names starting with `_`.
 */

export interface BoardEntry {
  id: string;
  wins: number;
  losses: number;
  gradeLabel: string;
  rosterNames: string[];
  createdAt: string;
  displayName?: string;
}

export type PublicBoardEntry = Omit<BoardEntry, 'id'>;

export interface SnapshotEntry extends PublicBoardEntry {
  /** Non-reversible SHA-256 hex digest of the private device id. */
  idHash: string;
}

export interface BoardSnapshot {
  version: 1;
  builtAt: string;
  entries: SnapshotEntry[];
  winHistogram: Record<string, number>;
  /** Maps idHash -> wins for deduplication and rematch replacement. */
  seen: Record<string, number>;
}

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const ENTRY_FETCH_CONCURRENCY = 12;
const CLOCK_SKEW_MS = 5_000;

/** Best-effort spam brake. Per-instance only — the WAF is the real limiter. */
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 10;
const hits = new Map<string, number[]>();

export function rateLimited(req: VercelRequest): boolean {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd;
  const key = (raw ?? 'unknown').split(',')[0]!.trim();
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > RATE_LIMIT_MAX;
}

export function cors(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export function parseBody(req: VercelRequest): Record<string, unknown> {
  let body: unknown = req.body;
  if (Buffer.isBuffer(body)) body = body.toString('utf8');
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

export function parseId(value: unknown): string | null {
  return typeof value === 'string' && ID_RE.test(value) ? value : null;
}

/** Best record first; ties go to whoever posted first. */
export function compareEntries(
  a: Pick<BoardEntry, 'wins' | 'createdAt'>,
  b: Pick<BoardEntry, 'wins' | 'createdAt'>,
): number {
  return b.wins - a.wins || a.createdAt.localeCompare(b.createdAt);
}

export function hashEntryId(id: string): string {
  return createHash('sha256').update(id).digest('hex');
}

function pathFor(prefix: string, id: string): string {
  return `${prefix}id/${id}.json`;
}

export function snapshotPathFor(prefix: string): string {
  return `${prefix}snapshot.json`;
}

interface ListedBlob {
  pathname: string;
  url: string;
  uploadedAt?: Date | string | number;
}

function uploadedAtMs(uploadedAt: Date | string | number | undefined): number | null {
  if (uploadedAt instanceof Date) return uploadedAt.getTime();
  if (typeof uploadedAt === 'number') return uploadedAt;
  if (typeof uploadedAt === 'string') {
    const parsed = Date.parse(uploadedAt);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

async function fetchJsonBlob<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function readJsonBlob<T>(pathname: string): Promise<T | null> {
  const { blobs } = await list({ prefix: pathname, limit: 1 });
  const blob = blobs.find((b) => b.pathname === pathname);
  if (!blob) return null;
  return fetchJsonBlob<T>(blob.url);
}

async function listAllEntryBlobs(prefix: string): Promise<ListedBlob[]> {
  const entryPrefix = `${prefix}id/`;
  const all: ListedBlob[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({
      prefix: entryPrefix,
      limit: 1000,
      ...(cursor ? { cursor } : {}),
    });
    all.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return all;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let next = 0;
  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await fn(items[index]!);
      }
    }),
  );
  return results;
}

function isValidSnapshot(value: unknown): value is BoardSnapshot {
  if (!value || typeof value !== 'object') return false;
  const snap = value as Partial<BoardSnapshot>;
  return (
    snap.version === 1 &&
    typeof snap.builtAt === 'string' &&
    !Number.isNaN(Date.parse(snap.builtAt)) &&
    Array.isArray(snap.entries) &&
    !!snap.winHistogram &&
    typeof snap.winHistogram === 'object' &&
    !!snap.seen &&
    typeof snap.seen === 'object'
  );
}

async function writeSnapshot(prefix: string, snapshot: BoardSnapshot): Promise<void> {
  await put(snapshotPathFor(prefix), JSON.stringify(snapshot), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: 'application/json',
  });
}

function mergeEntriesIntoSnapshot(
  base: BoardSnapshot | null,
  incoming: BoardEntry[],
  maxEntries: number,
  allowOverwrite: boolean,
  builtAt: string,
): BoardSnapshot {
  const seen: Record<string, number> = base ? { ...base.seen } : {};
  const winHistogram: Record<string, number> = base ? { ...base.winHistogram } : {};
  const byHash = new Map<string, SnapshotEntry>(
    (base?.entries ?? []).map((e) => [e.idHash, e]),
  );

  for (const entry of incoming) {
    const idHash = hashEntryId(entry.id);
    const prevWins = seen[idHash];
    const snapEntry: SnapshotEntry = {
      idHash,
      ...publicEntry(entry),
    };

    if (prevWins === undefined) {
      seen[idHash] = entry.wins;
      const key = String(entry.wins);
      winHistogram[key] = (winHistogram[key] ?? 0) + 1;
      byHash.set(idHash, snapEntry);
    } else if (allowOverwrite) {
      const existing = byHash.get(idHash);
      if (!existing || entry.createdAt >= existing.createdAt) {
        if (prevWins !== entry.wins) {
          const oldKey = String(prevWins);
          const nextOld = (winHistogram[oldKey] ?? 1) - 1;
          if (nextOld <= 0) delete winHistogram[oldKey];
          else winHistogram[oldKey] = nextOld;

          const newKey = String(entry.wins);
          winHistogram[newKey] = (winHistogram[newKey] ?? 0) + 1;
          seen[idHash] = entry.wins;
        }
        byHash.set(idHash, snapEntry);
      }
    }
  }

  const entries = [...byHash.values()].sort(compareEntries).slice(0, maxEntries);

  return {
    version: 1,
    builtAt,
    entries,
    winHistogram,
    seen,
  };
}

async function fetchEntryBlobs(blobs: ListedBlob[]): Promise<BoardEntry[]> {
  const fetched = await mapWithConcurrency(blobs, ENTRY_FETCH_CONCURRENCY, (blob) =>
    fetchJsonBlob<BoardEntry>(blob.url),
  );
  return fetched.filter((e): e is BoardEntry => !!e);
}

export async function readBoardSnapshot(
  prefix: string,
  options: {
    maxEntries: number;
    allowOverwrite: boolean;
    isClosed: boolean;
    staleAfterMs: number;
  },
): Promise<BoardSnapshot> {
  const now = Date.now();
  const raw = await readJsonBlob<unknown>(snapshotPathFor(prefix));
  const current = isValidSnapshot(raw) ? raw : null;

  if (current) {
    const ageMs = now - Date.parse(current.builtAt);
    if (options.isClosed || ageMs < options.staleAfterMs) {
      return current;
    }
  }

  const allBlobs = await listAllEntryBlobs(prefix);
  const builtAt = new Date(now).toISOString();

  if (!current) {
    if (allBlobs.length === 0) {
      return {
        version: 1,
        builtAt,
        entries: [],
        winHistogram: {},
        seen: {},
      };
    }
    const entries = await fetchEntryBlobs(allBlobs);
    const snapshot = mergeEntriesIntoSnapshot(
      null,
      entries,
      options.maxEntries,
      options.allowOverwrite,
      builtAt,
    );
    await writeSnapshot(prefix, snapshot);
    return snapshot;
  }

  const cutoff = Date.parse(current.builtAt) - CLOCK_SKEW_MS;
  const deltaBlobs = allBlobs.filter((blob) => {
    const ts = uploadedAtMs(blob.uploadedAt);
    return ts === null || ts >= cutoff;
  });
  const deltaEntries = await fetchEntryBlobs(deltaBlobs);
  const snapshot = mergeEntriesIntoSnapshot(
    current,
    deltaEntries,
    options.maxEntries,
    options.allowOverwrite,
    builtAt,
  );
  await writeSnapshot(prefix, snapshot);
  return snapshot;
}

export async function updateBoardSnapshot(
  prefix: string,
  entry: BoardEntry,
  options: {
    maxEntries: number;
    allowOverwrite: boolean;
  },
): Promise<BoardSnapshot> {
  const now = Date.now();
  const builtAt = new Date(now).toISOString();
  const raw = await readJsonBlob<unknown>(snapshotPathFor(prefix));
  const current = isValidSnapshot(raw) ? raw : null;
  const selfPath = pathFor(prefix, entry.id);

  const allBlobs = await listAllEntryBlobs(prefix);
  const blobsToFetch = current
    ? allBlobs.filter((blob) => {
        if (blob.pathname === selfPath) return false;
        const ts = uploadedAtMs(blob.uploadedAt);
        return ts === null || ts >= Date.parse(current.builtAt) - CLOCK_SKEW_MS;
      })
    : allBlobs.filter((blob) => blob.pathname !== selfPath);

  const deltaEntries = await fetchEntryBlobs(blobsToFetch);
  const snapshot = mergeEntriesIntoSnapshot(
    current,
    [...deltaEntries, entry],
    options.maxEntries,
    options.allowOverwrite,
    builtAt,
  );
  await writeSnapshot(prefix, snapshot);
  return snapshot;
}

export function computeRankFromSnapshot(
  snapshot: BoardSnapshot,
  entry: BoardEntry,
  { topOnly = false } = {},
): number | null {
  const idHash = hashEntryId(entry.id);
  const topIndex = snapshot.entries.findIndex((e) => e.idHash === idHash);
  if (topIndex >= 0) return topIndex + 1;
  if (topOnly) return null;

  let higherWins = 0;
  for (const [winsStr, count] of Object.entries(snapshot.winHistogram)) {
    if (Number(winsStr) > entry.wins) higherWins += count;
  }
  const sameWinsCount = snapshot.winHistogram[String(entry.wins)] ?? 1;
  const sameWinsBefore = Math.max(0, sameWinsCount - 1);
  return 1 + higherWins + sameWinsBefore;
}

export async function readTopEntries(prefix: string, limit: number): Promise<BoardEntry[]> {
  const blobs = await listAllEntryBlobs(prefix);
  const entries = await fetchEntryBlobs(blobs);
  return entries.sort(compareEntries).slice(0, limit);
}

/** One blob per entry, so concurrent submissions cannot overwrite one another. */
export async function writeEntry(
  prefix: string,
  entry: BoardEntry,
  { allowOverwrite = true } = {},
): Promise<void> {
  await put(pathFor(prefix, entry.id), JSON.stringify(entry), {
    access: 'public',
    addRandomSuffix: false,
    allowOverwrite,
    contentType: 'application/json',
  });
}

/**
 * Stores the entry unless this id already has one, and returns whichever
 * stands. Storage itself refuses the second write, so this holds even when two
 * requests arrive together.
 */
export async function writeFirstEntry(prefix: string, entry: BoardEntry): Promise<BoardEntry> {
  try {
    await writeEntry(prefix, entry, { allowOverwrite: false });
    return entry;
  } catch (err) {
    const existing = await readJsonBlob<BoardEntry>(pathFor(prefix, entry.id));
    if (existing) return existing;
    throw err;
  }
}

export function entryFromRun(
  id: string,
  run: Extract<VerifyResult, { ok: true }>,
  rawName: unknown,
): BoardEntry {
  const displayName = typeof rawName === 'string' ? sanitizeDisplayName(rawName) : null;
  return {
    id,
    wins: run.result.wins,
    losses: run.result.losses,
    gradeLabel: run.result.gradeLabel,
    rosterNames: run.roster.map((s) => s.player?.name ?? '—'),
    createdAt: new Date().toISOString(),
    ...(displayName ? { displayName } : {}),
  };
}

/** Ids stay private: holding one is what lets a device replace its own entry. */
export function publicEntry({ id: _id, ...rest }: BoardEntry): PublicBoardEntry {
  return rest;
}

export function publicSnapshotEntry({ idHash: _idHash, ...rest }: SnapshotEntry): PublicBoardEntry {
  return rest;
}

export function serverError(res: VercelResponse, route: string, err: unknown): VercelResponse {
  console.error(`[${route}]`, err);
  return res.status(500).json({ error: 'Board unavailable' });
}
