import { useState } from 'react';
import { ACHIEVEMENT_BY_ID } from '../game/achievements';
import { shouldCelebrate } from '../game/celebrate';
import { challengeShareUrl } from '../game/challenge';
import { buildShareText } from '../game/shareText';
import { useGame } from '../state/gameStore';
import { Confetti } from './Confetti';
import { ContributionChart } from './ContributionChart';
import { HindsightPanel } from './HindsightPanel';
import { RematchBoard } from './RematchBoard';
import { RosterBoard } from './RosterBoard';
import { ShareCard } from './ShareCard';
import { StatusBanner } from './StatusBanner';

export function ResultCard() {
  const { state, goHome, startGame, retryDaily, modeLabel, setScreen } = useGame();
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const result = state.result;
  if (!result) return null;

  const celebrate = shouldCelebrate(result.gradeId);
  const names = state.roster.map((s) => s.player?.name ?? '—');
  const share = buildShareText({
    result,
    modeLabel,
    rosterNames: names,
    dateKey: state.dateKey,
    challengeCode: state.challengeCode,
  });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(share);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const copyChallengeLink = async () => {
    if (!state.challengeCode) return;
    try {
      await navigator.clipboard.writeText(challengeShareUrl(state.challengeCode));
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  return (
    <section data-testid="result">
      <div className="panel result-hero" style={{ textAlign: 'center' }}>
        {celebrate && <Confetti />}
        <h1 className="section-label">Final record</h1>
        <div className="win-counter" data-testid="final-record">
          {result.wins}-{result.losses}
        </div>
        <div
          className={['grade-tag', celebrate ? 'celebrate' : '', result.gradeId === 'perfection' ? 'perfection' : '']
            .filter(Boolean)
            .join(' ')}
          data-testid="final-grade"
          data-celebrate={celebrate ? '1' : '0'}
        >
          {result.gradeLabel}
        </div>
        <p className="lede" style={{ margin: '0.5rem auto 0', textAlign: 'center' }}>
          Score {result.score}/1000 · {modeLabel}
        </p>
        {state.madeLeaderboard && (
          <p className="toast">You made the local all-time board (140+ Classic wins).</p>
        )}
        {state.dailyRank != null && (
          <p className="toast">Global daily rank: #{state.dailyRank}</p>
        )}
        <StatusBanner
          tone="status"
          testId="board-status"
          className={state.boardStatus === 'sending' ? 'round-meta' : undefined}
          as={state.boardStatus === 'sending' ? 'p' : 'div'}
        >
          {state.mode === 'daily' && state.boardStatus === 'sending' ? (
            'Posting to the global board…'
          ) : state.mode === 'daily' && state.boardStatus === 'waiting' ? (
            <>
              <p className="round-meta">
                Your score is saved here but has not reached the global board. It will be sent again
                next time you open the game, until the day after this Daily.
              </p>
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="board-retry"
                onClick={retryDaily}
              >
                Try again now
              </button>
            </>
          ) : null}
        </StatusBanner>
        <StatusBanner
          tone="alert"
          className="round-meta"
          as="p"
          testId="board-status"
          message={
            state.boardStatus === 'rejected'
              ? 'This season is saved on this device, but it did not post to the shared board.'
              : null
          }
        />
        {state.challengeCode && (
          <p className="toast" data-testid="result-challenge-code">
            Challenge code: {state.challengeCode}
          </p>
        )}
      </div>

      {state.newAchievements.length > 0 && (
        <div className="panel unlock-panel" data-testid="new-achievements">
          <p className="section-label">New badges</p>
          <ul className="unlock-list">
            {state.newAchievements.map((id) => (
              <li key={id}>
                <strong>{ACHIEVEMENT_BY_ID[id].title}</strong>
                <span>{ACHIEVEMENT_BY_ID[id].description}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="result-grid">
        <div className="panel">
          <p className="section-label">Strengths</p>
          <ul>
            {result.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div className="panel">
          <p className="section-label">Weaknesses</p>
          <ul>
            {result.weaknesses.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </div>

      <ContributionChart contributions={result.contributions} />

      {state.mode !== 'salary' && (
        <HindsightPanel
          spins={state.spins}
          roster={state.roster}
          wins={result.wins}
          hideNames={state.mode === 'challenge'}
        />
      )}

      <p className="section-label">Roster</p>
      <RosterBoard roster={state.roster} />

      {/* Wait for the post, so your own run is on the board when it loads. */}
      {state.challengeCode && state.boardStatus !== 'sending' && (
        <RematchBoard code={state.challengeCode} />
      )}

      <div className="panel" style={{ marginTop: '1.5rem' }}>
        <p className="section-label">Share card</p>
        <ShareCard
          wins={result.wins}
          losses={result.losses}
          gradeLabel={result.gradeLabel}
          gradeId={result.gradeId}
          modeLabel={modeLabel}
          rosterNames={names}
          challengeCode={state.challengeCode}
        />
      </div>

      <div className="panel" style={{ marginTop: '1.5rem' }}>
        <p className="section-label">Share text</p>
        <div className="share-box">{share}</div>
        <div className="btn-row" style={{ marginTop: '1rem' }}>
          <button type="button" className="btn btn-primary" onClick={copy}>
            Copy result
          </button>
          {state.challengeCode && (
            <button
              type="button"
              className="btn btn-secondary"
              data-testid="copy-challenge-link"
              onClick={copyChallengeLink}
            >
              Copy challenge link
            </button>
          )}
          {state.mode && state.mode !== 'daily' && state.mode !== 'challenge' && (
            <button
              type="button"
              className="btn btn-secondary"
              data-testid="challenge-this-board"
              onClick={() => startGame('challenge')}
            >
              Challenge a friend
            </button>
          )}
          {state.mode && state.mode !== 'daily' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                state.mode === 'challenge' && state.challengeCode
                  ? startGame('challenge', undefined, state.challengeCode)
                  : startGame(
                      state.mode!,
                      state.lockedFranchiseId ?? undefined,
                      undefined,
                      state.lockedDecade ?? undefined,
                    )
              }
            >
              Play again
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => setScreen('career')}>
            Career
          </button>
          <button type="button" className="btn btn-ghost" data-testid="result-home" onClick={goHome}>
            Home
          </button>
        </div>
        <StatusBanner
          tone="status"
          className="toast"
          as="p"
          message={copied ? 'Copied to clipboard.' : null}
        />
        <StatusBanner
          tone="status"
          className="toast"
          as="p"
          message={linkCopied ? 'Challenge link copied.' : null}
        />
      </div>
    </section>
  );
}
