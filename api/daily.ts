import type { VercelRequest, VercelResponse } from '@vercel/node';
import { utcDateKey } from '../src/game/dailySeed.js';
import { parsePicks, verifyDailyRun } from '../src/game/verifyRun.js';
import {
  cors,
  entryFromRun,
  parseBody,
  parseId,
  publicEntry,
  rateLimited,
  readTopEntries,
  serverError,
  setBoardCacheHeaders,
  writeFirstEntry,
} from './_lib/board.js';

const MAX_ENTRIES = 100;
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
      if (await rateLimited(req, 'read')) {
        return res.status(429).json({ error: 'Too many requests' });
      }
      const dateKey = String(req.query.date ?? '');
      if (!DATE_RE.test(dateKey)) {
        return res.status(400).json({ error: 'Invalid date' });
      }
      const entries = await readTopEntries(prefixFor(dateKey), MAX_ENTRIES);
      setBoardCacheHeaders(res);
      return res.status(200).json({ dateKey, entries: entries.map(publicEntry) });
    }

    if (req.method === 'POST') {
      if (await rateLimited(req, 'write')) {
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
      const { entry, entries } = await writeFirstEntry(
        prefix,
        entryFromRun(id, verified, body.displayName),
        MAX_ENTRIES,
      );
      const rank = entries.findIndex((e) => e.id === id) + 1;

      return res.status(200).json({
        ok: true,
        rank: rank || null,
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
