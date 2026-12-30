import type { VercelRequest, VercelResponse } from '@vercel/node';
import { decodeChallengeSeed, encodeChallengeSeed } from '../src/game/challenge.js';
import { parsePicks, verifyChallengeRun } from '../src/game/verifyRun.js';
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
  writeEntry,
} from './_lib/board.js';

const MAX_ENTRIES = 50;
const STALE_AFTER_MS = 10_000;

/** Typed codes vary in case and punctuation; every spelling shares one board. */
function resolveCode(value: unknown): { code: string; seed: number } | null {
  const seed = typeof value === 'string' ? decodeChallengeSeed(value) : null;
  return seed == null ? null : { code: encodeChallengeSeed(seed), seed };
}

function prefixFor(code: string): string {
  return `challenge-boards/${code}/`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(204).end();

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return res.status(503).json({ error: 'Challenge board not configured', entries: [] });
  }

  try {
    if (req.method === 'GET') {
      const challenge = resolveCode(req.query.code);
      if (!challenge) return res.status(400).json({ error: 'Invalid code' });
      res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
      const snapshot = await readBoardSnapshot(prefixFor(challenge.code), {
        maxEntries: MAX_ENTRIES,
        allowOverwrite: true,
        isClosed: false,
        staleAfterMs: STALE_AFTER_MS,
      });
      return res.status(200).json({
        code: challenge.code,
        entries: snapshot.entries.map(publicSnapshotEntry),
      });
    }

    if (req.method === 'POST') {
      if (rateLimited(req)) {
        return res.status(429).json({ error: 'Too many submissions' });
      }

      const body = parseBody(req);
      const challenge = resolveCode(body.code);
      if (!challenge) return res.status(400).json({ error: 'Invalid code' });

      const id = parseId(body.id);
      if (!id) return res.status(400).json({ error: 'Invalid id' });

      const picks = parsePicks(body.picks);
      if (!picks) return res.status(400).json({ error: 'Missing or malformed picks' });

      const verified = verifyChallengeRun(challenge.seed, picks);
      if (!verified.ok) {
        return res.status(400).json({ error: `Run rejected: ${verified.error}` });
      }

      // Rematches are the point here, so a device's latest run replaces its last.
      const prefix = prefixFor(challenge.code);
      const entry = entryFromRun(id, verified, body.displayName);
      await writeEntry(prefix, entry);

      const snapshot = await updateBoardSnapshot(prefix, entry, {
        maxEntries: MAX_ENTRIES,
        allowOverwrite: true,
      });
      const rank = computeRankFromSnapshot(snapshot, entry, { topOnly: true });

      return res.status(200).json({
        ok: true,
        rank,
        wins: entry.wins,
        losses: entry.losses,
        gradeLabel: entry.gradeLabel,
        entries: snapshot.entries.map(publicSnapshotEntry),
      });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    return serverError(res, 'api/challenge-board', err);
  }
}
