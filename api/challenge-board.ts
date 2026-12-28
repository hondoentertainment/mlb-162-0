import type { VercelRequest, VercelResponse } from '@vercel/node';
import { decodeChallengeSeed, encodeChallengeSeed } from '../src/game/challenge.js';
import { parsePicks, verifyChallengeRun } from '../src/game/verifyRun.js';
import {
  cors,
  entryFromRun,
  parseBody,
  parseId,
  publicEntry,
  rateLimited,
  readTopEntries,
  serverError,
  writeEntry,
} from './_lib/board.js';

const MAX_ENTRIES = 50;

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
      const entries = await readTopEntries(prefixFor(challenge.code), MAX_ENTRIES);
      return res.status(200).json({ code: challenge.code, entries: entries.map(publicEntry) });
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

      const after = await readTopEntries(prefix, MAX_ENTRIES);
      const rank = after.findIndex((e) => e.id === id) + 1;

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
    return serverError(res, 'api/challenge-board', err);
  }
}
