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

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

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
export function compareEntries(a: BoardEntry, b: BoardEntry): number {
  return b.wins - a.wins || a.createdAt.localeCompare(b.createdAt);
}

export async function readTopEntries(prefix: string, limit: number): Promise<BoardEntry[]> {
  const { blobs } = await list({ prefix, limit: 1000 });
  const entries = await Promise.all(
    blobs.map(async (blob) => {
      try {
        const res = await fetch(blob.url, { cache: 'no-store' });
        return res.ok ? ((await res.json()) as BoardEntry) : null;
      } catch {
        return null;
      }
    }),
  );
  return entries
    .filter((e): e is BoardEntry => !!e)
    .sort(compareEntries)
    .slice(0, limit);
}

function pathFor(prefix: string, id: string): string {
  return `${prefix}id/${id}.json`;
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
    const [existing] = await readTopEntries(pathFor(prefix, entry.id), 1);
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
export function publicEntry({ id: _id, ...rest }: BoardEntry): Omit<BoardEntry, 'id'> {
  return rest;
}

export function serverError(res: VercelResponse, route: string, err: unknown): VercelResponse {
  console.error(`[${route}]`, err);
  return res.status(500).json({ error: 'Board unavailable' });
}
