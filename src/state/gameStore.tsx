import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import {
  MODE_LABELS,
  spinDurationMs,
  type Decade,
  type GameMode,
  type Position,
} from '../config/constants';
import { FRANCHISE_BY_ID } from '../data/franchises';
import { ensurePool } from '../data/pool';
import { evaluateAchievements } from '../game/achievements';
import { recordCareerResult } from '../game/career';
import { submitChallengeBoard } from '../game/challengeBoard';
import { saveDailyRecord } from '../game/daily';
import { recordDailyHistory } from '../game/dailyHistory';
import { utcDateKey } from '../game/dailySeed';
import { loadDisplayName } from '../game/displayName';
import { spinForRound } from '../game/draftSequence';
import { canUndoLastPick } from '../game/draftRules';
import { tryAddLeaderboardEntry } from '../game/leaderboard';
import {
  loadPendingDailies,
  postDaily,
  savePendingDaily,
  type PendingDaily,
} from '../game/pendingDaily';
import {
  clearDraft,
  loadDraft,
  saveDraft,
  slotForMode,
  type DraftSlot,
} from '../game/savedDraft';
import { rosterSpend } from '../game/salary';
import { houseSeason, seededDraft } from '../game/house';
import { simulateSeason } from '../game/simulate';
import { getAvailablePlayers, playersOnSpin } from '../game/spin';
import type { Player } from '../types/game';
import {
  draftedKeys,
  initialState,
  openPositions,
  reducer,
  rosterFromPicks,
  type GameState,
  type Screen,
} from './gameReducer';

export type { Screen } from './gameReducer';

interface GameContextValue {
  state: GameState;
  startGame: (
    mode: GameMode,
    franchiseId?: string,
    challengeCode?: string,
    decade?: Decade,
  ) => void;
  startEraLock: (decade: Decade) => void;
  beginFranchiseSelect: () => void;
  beginDecadeSelect: () => void;
  spin: () => void;
  skipTeam: () => void;
  skipDecade: () => void;
  respinEmpty: () => void;
  pickPlayer: (player: Player, position: Position) => void;
  undoLastPick: () => void;
  finishReveal: () => void;
  retryDaily: () => void;
  resumeDraft: (slot: DraftSlot) => void;
  goHome: () => void;
  setScreen: (screen: Screen) => void;
  availablePlayers: Player[];
  spinPlayers: Player[];
  franchiseName: string;
  salarySpent: number;
  salaryRemaining: number | null;
  modeLabel: string;
  canUndo: boolean;
}

const GameContext = createContext<GameContextValue | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  /** Bumped whenever the player moves on, so late async work can tell it is stale. */
  const generation = useRef(0);
  const spinTimer = useRef(0);

  const moveOn = useCallback(() => {
    window.clearTimeout(spinTimer.current);
    return ++generation.current;
  }, []);

  /** Runs `start` once the player table is in, unless the player has moved on. */
  const withPool = useCallback(
    (start: () => void) => {
      const mine = moveOn();
      ensurePool().then(
        () => {
          if (mine === generation.current) start();
        },
        () => {
          if (mine === generation.current) dispatch({ type: 'LOAD_FAILED' });
        },
      );
    },
    [moveOn],
  );

  /** False when a saved pick is no longer in the player pool. */
  const resume = useCallback((slot: DraftSlot): boolean => {
    const draft = loadDraft(slot);
    const roster = draft && rosterFromPicks(draft.picks);
    if (!draft || !roster) {
      clearDraft(slot);
      return false;
    }
    dispatch({ type: 'RESUME', draft, roster });
    return true;
  }, []);

  const resumeDraft = useCallback(
    (slot: DraftSlot) => withPool(() => void resume(slot)),
    [resume, withPool],
  );

  const startGame = useCallback(
    (mode: GameMode, franchiseId?: string, challengeCode?: string, decade?: Decade) => {
      withPool(() => {
        // One attempt a day: today's unfinished Daily continues, never restarts.
        if (mode === 'daily' && loadDraft('daily')?.dateKey === utcDateKey() && resume('daily')) {
          return;
        }
        dispatch({ type: 'START', mode, franchiseId, challengeCode, decade });
      });
    },
    [resume, withPool],
  );

  const startEraLock = useCallback(
    (decade: Decade) => startGame('eralock', undefined, undefined, decade),
    [startGame],
  );

  useEffect(() => {
    if (!state.mode || (state.screen !== 'draft' && state.screen !== 'reveal')) return;
    // An untouched draft is not worth keeping, except Daily, where opening it
    // is what uses the attempt.
    if (state.mode !== 'daily' && !state.spin && !state.picks.length) return;
    saveDraft({
      mode: state.mode,
      picks: state.picks,
      spins: state.spins,
      spin: state.spin,
      teamSkips: state.teamSkips,
      decadeSkips: state.decadeSkips,
      randSeed: state.randSeed,
      dateKey: state.dateKey,
      lockedFranchiseId: state.lockedFranchiseId,
      lockedDecade: state.lockedDecade,
      challengeCode: state.challengeCode,
    });
  }, [state]);

  const beginFranchiseSelect = useCallback(() => {
    moveOn();
    dispatch({ type: 'SET_SCREEN', screen: 'franchise-select' });
  }, [moveOn]);

  const beginDecadeSelect = useCallback(() => {
    moveOn();
    dispatch({ type: 'SET_SCREEN', screen: 'decade-select' });
  }, [moveOn]);

  const spin = useCallback(() => {
    dispatch({ type: 'SPIN_START' });
    const result = spinForRound({
      mode: state.mode,
      round: state.round,
      randSeed: state.randSeed,
      dateKey: state.dateKey,
      openPositions: openPositions(state.roster),
      drafted: draftedKeys(state.roster),
      lockedFranchiseId: state.lockedFranchiseId,
      lockedDecade: state.lockedDecade,
    });
    window.clearTimeout(spinTimer.current);
    spinTimer.current = window.setTimeout(
      () => dispatch({ type: 'SPIN_DONE', spin: result }),
      spinDurationMs(),
    );
  }, [
    state.dateKey,
    state.lockedDecade,
    state.lockedFranchiseId,
    state.mode,
    state.randSeed,
    state.roster,
    state.round,
  ]);

  const skipTeam = useCallback(() => dispatch({ type: 'SKIP_TEAM' }), []);
  const skipDecade = useCallback(() => dispatch({ type: 'SKIP_DECADE' }), []);
  const respinEmpty = useCallback(() => dispatch({ type: 'RESPIN' }), []);
  const undoLastPick = useCallback(() => dispatch({ type: 'UNDO_LAST_PICK' }), []);

  const pickPlayer = useCallback((player: Player, position: Position) => {
    dispatch({ type: 'PICK', player, position });
  }, []);

  const sendDaily = useCallback(async (pending: PendingDaily) => {
    const mine = generation.current;
    dispatch({ type: 'BOARD_STATUS', status: 'sending', dailyRank: null });
    const posted = await postDaily(pending);
    if (mine !== generation.current) return;
    dispatch({
      type: 'BOARD_STATUS',
      status: posted.status,
      dailyRank: posted.status === 'posted' ? posted.rank : null,
    });
  }, []);

  const retryDaily = useCallback(() => {
    const pending = loadPendingDailies().find((p) => p.dateKey === state.dateKey);
    if (pending) void sendDaily(pending);
  }, [sendDaily, state.dateKey]);

  const resultDay = state.screen === 'result' ? state.dateKey : null;
  const resultDayRef = useRef(resultDay);
  useEffect(() => {
    resultDayRef.current = resultDay;
  }, [resultDay]);

  // Send anything left waiting, on opening the game and whenever the connection
  // returns. A run whose result is on screen goes through sendDaily, so the
  // screen hears about it.
  useEffect(() => {
    const flush = async () => {
      for (const pending of loadPendingDailies()) {
        // It may have been sent while an earlier day was in progress.
        if (!loadPendingDailies().some((p) => p.dateKey === pending.dateKey)) continue;
        const onScreen = pending.dateKey === resultDayRef.current;
        await (onScreen ? sendDaily(pending) : postDaily(pending));
      }
    };
    const onOnline = () => void flush();
    onOnline();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [sendDaily]);

  /**
   * Records the season on this device and shows it straight away. The online
   * boards are told afterwards, so a slow or missing network never holds up,
   * or loses, a result.
   */
  const finishReveal = useCallback(() => {
    const { mode, dateKey, challengeCode, picks } = state;
    if (!mode) return;
    const result = simulateSeason(state.roster);
    const rosterNames = state.roster.map((s) => s.player?.name ?? '—');
    const { wins, losses, gradeLabel } = result;

    const madeLeaderboard = tryAddLeaderboardEntry({
      id: `${Date.now()}-${wins}`,
      wins,
      losses,
      gradeLabel,
      mode,
      rosterNames,
      createdAt: new Date().toISOString(),
    });

    const pending = mode === 'daily' && dateKey ? { dateKey, picks } : null;
    if (pending) {
      saveDailyRecord({
        dateKey: pending.dateKey,
        completed: true,
        wins,
        losses,
        gradeLabel,
        rosterNames,
      });
      recordDailyHistory({ dateKey: pending.dateKey, wins, losses, gradeLabel, rosterNames });
      savePendingDaily(pending);
    }

    const seeded = seededDraft(state);
    const houseWins = seeded && houseSeason(seeded)?.result.wins;
    const career = recordCareerResult({
      mode,
      result,
      dateKey,
      rosterNames,
      challengeCode,
      lockedFranchiseId: state.lockedFranchiseId,
      lockedDecade: state.lockedDecade,
      houseWins,
    });
    const newAchievements = evaluateAchievements({
      mode,
      result,
      rosterPlayers: state.roster.map((s) => s.player),
      career,
      houseWins,
    });
    clearDraft(slotForMode(mode));

    dispatch({
      type: 'SET_RESULT',
      result,
      madeLeaderboard,
      boardStatus: mode === 'challenge' ? 'sending' : 'idle',
      newAchievements,
    });

    if (pending) void sendDaily(pending);
    if (mode === 'challenge' && challengeCode) {
      const mine = generation.current;
      void submitChallengeBoard({
        code: challengeCode,
        picks,
        displayName: loadDisplayName() || undefined,
      }).then((sent) => {
        if (mine !== generation.current) return;
        dispatch({
          type: 'BOARD_STATUS',
          status: sent.error ? 'rejected' : 'posted',
          dailyRank: null,
        });
      });
    }
  }, [sendDaily, state]);

  const goHome = useCallback(() => {
    moveOn();
    dispatch({ type: 'RESET' });
  }, [moveOn]);
  const setScreen = useCallback((screen: Screen) => {
    moveOn();
    dispatch({ type: 'SET_SCREEN', screen });
  }, [moveOn]);

  const salarySpent = useMemo(
    () => rosterSpend(state.roster.map((s) => s.player)),
    [state.roster],
  );
  const salaryRemaining =
    state.salaryCap != null ? state.salaryCap - salarySpent : null;

  const spinPlayers = useMemo(() => {
    if (!state.spin) return [];
    return playersOnSpin(state.spin);
  }, [state.spin]);

  const availablePlayers = useMemo(() => {
    if (!state.spin) return [];
    return getAvailablePlayers(
      state.spin,
      openPositions(state.roster),
      draftedKeys(state.roster),
    );
  }, [state.roster, state.spin]);

  const franchiseName = state.spin
    ? FRANCHISE_BY_ID[state.spin.franchiseId]?.name ?? state.spin.franchiseId
    : state.lockedFranchiseId
      ? FRANCHISE_BY_ID[state.lockedFranchiseId]?.name ?? state.lockedFranchiseId
      : '';

  const modeLabel = state.mode ? MODE_LABELS[state.mode] : '';
  const canUndo = canUndoLastPick(state.mode) && state.lastPick != null;

  const value = useMemo(
    () => ({
      state,
      startGame,
      startEraLock,
      beginFranchiseSelect,
      beginDecadeSelect,
      spin,
      skipTeam,
      skipDecade,
      respinEmpty,
      pickPlayer,
      undoLastPick,
      finishReveal,
      retryDaily,
      resumeDraft,
      goHome,
      setScreen,
      availablePlayers,
      spinPlayers,
      franchiseName,
      salarySpent,
      salaryRemaining,
      modeLabel,
      canUndo,
    }),
    [
      state,
      startGame,
      startEraLock,
      beginFranchiseSelect,
      beginDecadeSelect,
      spin,
      skipTeam,
      skipDecade,
      respinEmpty,
      pickPlayer,
      undoLastPick,
      finishReveal,
      retryDaily,
      resumeDraft,
      goHome,
      setScreen,
      availablePlayers,
      spinPlayers,
      franchiseName,
      salarySpent,
      salaryRemaining,
      modeLabel,
      canUndo,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameContextValue {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame must be used within GameProvider');
  return ctx;
}
