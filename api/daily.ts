import type { VercelRequest, VercelResponse } from '@vercel/node';
import { utcDateKey } from '../src/game/dailySeed.js';
import { parsePicks, verifyDailyRun } from '../src/game/verifyRun.js';
import {
  computeRankFromSnapshot,
  cors,
  entryFromRun,
  parseBody,
  parseId,
  publicSnapshotEntry,
  rateLimited,
  readBoardSnapshot,
  serverError,
  updateBoardSnapshot,
  writeFirstEntry,
} from './_lib/board.js';

const MAX_ENTRIES = 100;
const LIVE_STALE_AFTER_MS = 15_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function prefixFor(dateKey: string): string {
  return `daily-boards/${dateKey}/`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ error: 'Global daily board not configured', entries: [] });
  }

  try {
    if (req.method === 'GET') {
      const dateKey = String(req.query.date ?? '');
      if (!DATE_RE.test(dateKey)) {
        return res.status(400).json({ error: 'Invalid date' });
      }
      const yesterday = utcDateKey(new Date(Date.now() - 86_400_000));
      const isClosed = dateKey < yesterday;
      res.setHeader(
        'Cache-Control',
        isClosed
          ? 'public, s-maxage=86400, stale-while-revalidate=604800'
          : 'public, s-maxage=15, stale-while-revalidate=30',
      );
      const snapshot = await readBoardSnapshot(prefixFor(dateKey), {
        maxEntries: MAX_ENTRIES,
        allowOverwrite: false,
        isClosed,
        staleAfterMs: LIVE_STALE_AFTER_MS,
      });
      return res.status(200).json({
        dateKey,
        entries: snapshot.entries.map(publicSnapshotEntry),
      });
    }

    if (req.method === 'POST') {
      if (rateLimited(req)) {
        return res.status(429).json({ error: 'Too many submissions' });
      }

      const body = parseBody(req);
      const dateKey = typeof body.dateKey === 'string' ? body.dateKey : '';
      if (!DATE_RE.test(dateKey)) {
        return res.status(400).json({ error: 'Invalid dateKey' });
      }

      // Only the current UTC day is live; yesterday is allowed for runs that
      // straddle the rollover.
      const today = utcDateKey();
      const yesterday = utcDateKey(new Date(Date.now() - 86_400_000));
      if (dateKey !== today && dateKey !== yesterday) {
        return res.status(400).json({ error: 'Board is closed for that date' });
      }

      const id = parseId(body.id);
      if (!id) return res.status(400).json({ error: 'Invalid id' });

      const picks = parsePicks(body.picks);
      if (!picks) return res.status(400).json({ error: 'Missing or malformed picks' });

      // The record is recomputed from a replay of that date's spins; whatever
      // wins the client claims is ignored.
      const verified = verifyDailyRun(dateKey, picks);
      if (!verified.ok) {
        return res.status(400).json({ error: `Run rejected: ${verified.error}` });
      }

      // One attempt a day: a repeat post from the same device (a retry after a
      // dropped connection, say) gets its first entry back, not a new score.
      const prefix = prefixFor(dateKey);
      const entry = await writeFirstEntry(
        prefix,
        entryFromRun(id, verified, body.displayName),
      );
      const snapshot = await updateBoardSnapshot(prefix, entry, {
        maxEntries: MAX_ENTRIES,
        allowOverwrite: false,
      });
      const rank = computeRankFromSnapshot(snapshot, entry) ?? 1;

      return res.status(200).json({
        ok: true,
        rank,
        wins: entry.wins,
        losses: entry.losses,
        gradeLabel: entry.gradeLabel,
      });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    return serverError(res, 'api/daily', err);
  }
}
