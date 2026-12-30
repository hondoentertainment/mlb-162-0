import { createHmac, timingSafeEqual } from 'node:crypto';
import { get, put } from '@vercel/blob';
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

interface BoardIndex {
  entries: BoardEntry[];
}

export type RateLimitScope = 'read' | 'write';

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX: Record<RateLimitScope, number> = {
  read: 60,
  write: 10,
};
const MAX_FALLBACK_KEYS = 5_000;
const MAX_WRITE_RETRIES = 6;

const fallbackHits = new Map<string, number[]>();

export function resetRateLimitForTests(): void {
  fallbackHits.clear();
}

function lastHeaderValue(header: string | string[] | undefined): string | null {
  if (!header) return null;
  const raw = Array.isArray(header) ? header.join(',') : header;
  const parts = raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1]! : null;
}

/**
 * Extracts the client IP from Vercel's trusted headers or the rightmost
 * proxy-appended hop, never the client-spoofable leftmost X-Forwarded-For.
 */
export function getClientIp(req: VercelRequest): string {
  const headers = req.headers ?? {};
  return (
    lastHeaderValue(headers['x-real-ip']) ??
    lastHeaderValue(headers['x-vercel-forwarded-for']) ??
    lastHeaderValue(headers['x-forwarded-for']) ??
    req.socket?.remoteAddress ??
    'unknown'
  );
}

function distributedRateLimitConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

function allowInMemoryFallback(): boolean {
  return (
    Boolean(process.env.VITEST) ||
    process.env.NODE_ENV !== 'production' ||
    process.env.BOARD_RATE_LIMIT_FALLBACK === 'memory'
  );
}

function fallbackRateLimited(bucketKey: string, limit: number): boolean {
  const now = Date.now();
  const recent = (fallbackHits.get(bucketKey) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  // Refresh insertion order so eviction drops the stalest key instead of wiping all buckets.
  fallbackHits.delete(bucketKey);
  fallbackHits.set(bucketKey, recent);

  if (fallbackHits.size > MAX_FALLBACK_KEYS) {
    for (const [k, timestamps] of fallbackHits) {
      const live = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (live.length === 0) {
        fallbackHits.delete(k);
      } else {
        fallbackHits.set(k, live);
      }
      if (fallbackHits.size <= MAX_FALLBACK_KEYS) break;
    }
    while (fallbackHits.size > MAX_FALLBACK_KEYS) {
      const oldestKey = fallbackHits.keys().next().value;
      if (oldestKey === undefined) break;
      fallbackHits.delete(oldestKey);
    }
  }

  return recent.length > limit;
}

export async function rateLimited(
  req: VercelRequest,
  scope: RateLimitScope = 'write',
): Promise<boolean> {
  const ip = getClientIp(req);
  const limit = RATE_LIMIT_MAX[scope];
  const bucketKey = `mlb1620:rl:${scope}:${ip}`;
  const distributed = distributedRateLimitConfig();

  if (distributed) {
    try {
      const res = await fetch(`${distributed.url}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${distributed.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([
          ['INCR', bucketKey],
          ['PEXPIRE', bucketKey, RATE_LIMIT_WINDOW_MS, 'NX'],
        ]),
      });
      if (!res.ok) {
        console.error(`[rateLimited] distributed store returned ${res.status}`);
        return true;
      }
      const data = (await res.json()) as Array<{ result?: unknown }>;
      const count = typeof data?.[0]?.result === 'number' ? data[0].result : null;
      if (count === null) {
        console.error('[rateLimited] unexpected distributed store response');
        return true;
      }
      return count > limit;
    } catch (err) {
      console.error('[rateLimited] distributed store error', err);
      return true;
    }
  }

  if (!allowInMemoryFallback()) {
    console.error('[rateLimited] distributed rate-limit store not configured in production');
    return true;
  }

  return fallbackRateLimited(bucketKey, limit);
}

export function cors(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

export function setBoardCacheHeaders(res: VercelResponse): void {
  res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=60');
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
export function compareEntries(a: BoardEntry, b: BoardEntry): number {
  return b.wins - a.wins || a.createdAt.localeCompare(b.createdAt);
}

function indexPath(prefix: string): string {
  return `${prefix}index.json`;
}

function isNotFoundError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'BlobNotFoundError' || err.message.toLowerCase().includes('not found'))
  );
}

function isConflictError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'BlobPreconditionFailedError' ||
    msg.includes('already exists') ||
    msg.includes('precondition') ||
    msg.includes('etag')
  );
}

async function readIndex(prefix: string): Promise<{ entries: BoardEntry[]; etag?: string }> {
  try {
    const result = await get(indexPath(prefix), { access: 'private', useCache: false });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return { entries: [] };
    }
    const parsed = (await new Response(result.stream).json()) as Partial<BoardIndex> | null;
    const entries = Array.isArray(parsed?.entries)
      ? parsed.entries.filter((e): e is BoardEntry => Boolean(e && typeof e.id === 'string'))
      : [];
    return { entries: entries.sort(compareEntries), etag: result.blob.etag };
  } catch (err) {
    if (isNotFoundError(err)) return { entries: [] };
    throw err;
  }
}

async function writeIndex(prefix: string, entries: BoardEntry[], etag?: string): Promise<void> {
  const payload: BoardIndex = { entries };
  await put(indexPath(prefix), JSON.stringify(payload), {
    access: 'private',
    addRandomSuffix: false,
    allowOverwrite: etag !== undefined,
    ...(etag !== undefined ? { ifMatch: etag } : {}),
    contentType: 'application/json',
  });
}

export async function readTopEntries(prefix: string, limit: number): Promise<BoardEntry[]> {
  const { entries } = await readIndex(prefix);
  return entries.slice(0, limit);
}

export type UpsertEntryResult =
  | { ok: true; entry: BoardEntry; entries: BoardEntry[]; stored: boolean }
  | { ok: false; reason: 'forbidden' };

/**
 * Inserts or updates an entry in a bounded private board index using optimistic
 * concurrency control (`ifMatch` ETag). Existing entries require authorization
 * via `canOverwrite` before replacement.
 */
export async function upsertEntry(
  prefix: string,
  entry: BoardEntry,
  options: {
    maxEntries: number;
    canOverwrite: () => boolean;
  },
): Promise<UpsertEntryResult> {
  for (let attempt = 0; attempt < MAX_WRITE_RETRIES; attempt++) {
    const { entries, etag } = await readIndex(prefix);
    const existingIndex = entries.findIndex((e) => e.id === entry.id);

    if (existingIndex >= 0 && !options.canOverwrite()) {
      return { ok: false, reason: 'forbidden' };
    }

    if (existingIndex < 0 && entries.length >= options.maxEntries) {
      const worst = entries[entries.length - 1]!;
      if (compareEntries(entry, worst) >= 0) {
        return { ok: true, entry, entries, stored: false };
      }
    }

    const next =
      existingIndex >= 0
        ? entries.map((e, i) => (i === existingIndex ? entry : e))
        : [...entries, entry];
    const bounded = next.sort(compareEntries).slice(0, options.maxEntries);

    try {
      await writeIndex(prefix, bounded, etag);
      return { ok: true, entry, entries: bounded, stored: true };
    } catch (err) {
      if (isConflictError(err) && attempt + 1 < MAX_WRITE_RETRIES) continue;
      throw err;
    }
  }
  throw new Error('Could not update board index due to concurrent writes');
}

/**
 * Stores the entry unless this id already has one, and returns whichever
 * stands alongside the bounded board entries. Optimistic concurrency control
 * ensures first-write-wins even when two requests arrive together.
 */
export async function writeFirstEntry(
  prefix: string,
  entry: BoardEntry,
  maxEntries: number,
): Promise<{ entry: BoardEntry; entries: BoardEntry[] }> {
  for (let attempt = 0; attempt < MAX_WRITE_RETRIES; attempt++) {
    const { entries, etag } = await readIndex(prefix);
    const existing = entries.find((e) => e.id === entry.id);
    if (existing) {
      return { entry: existing, entries };
    }

    if (entries.length >= maxEntries) {
      const worst = entries[entries.length - 1]!;
      if (compareEntries(entry, worst) >= 0) {
        return { entry, entries };
      }
    }

    const bounded = [...entries, entry].sort(compareEntries).slice(0, maxEntries);
    try {
      await writeIndex(prefix, bounded, etag);
      return { entry, entries: bounded };
    } catch (err) {
      if (isConflictError(err) && attempt + 1 < MAX_WRITE_RETRIES) continue;
      throw err;
    }
  }
  throw new Error('Could not write board entry due to concurrent writes');
}

function getEditTokenSecret(): Buffer {
  const dedicated = process.env.BOARD_EDIT_TOKEN_SECRET;
  if (dedicated) return Buffer.from(dedicated, 'utf8');
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (blobToken) {
    return createHmac('sha256', 'mlb-162-0:board-edit-token-v1').update(blobToken).digest();
  }
  throw new Error('Missing server secret for board edit tokens');
}

export function mintEditToken(code: string, id: string): string {
  return createHmac('sha256', getEditTokenSecret())
    .update(`challenge-edit:v1:${code}:${id}`)
    .digest('base64url');
}

export function verifyEditToken(code: string, id: string, token: unknown): boolean {
  if (typeof token !== 'string' || token.length === 0) return false;
  const expected = Buffer.from(mintEditToken(code, id), 'utf8');
  const provided = Buffer.from(token, 'utf8');
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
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
export function publicEntry({ id: _id, ...rest }: BoardEntry): Omit<BoardEntry, 'id'> {
  return rest;
}

export function serverError(res: VercelResponse, route: string, err: unknown): VercelResponse {
  console.error(`[${route}]`, err);
  return res.status(500).json({ error: 'Board unavailable' });
}
