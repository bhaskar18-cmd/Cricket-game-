import {
  AIDifficulty,
  BallLogEntry,
  GameMode,
  HandNumber,
  InningsSummary,
  MatchState,
  PlayerSide,
  WicketOption,
} from '../types/game';

export function createInitialMatchState(params: {
  mode: GameMode;
  maxWickets: WicketOption;
  aiDifficulty: AIDifficulty;
  hostName: string;
  guestName: string;
  phase: MatchState['phase'];
}): MatchState {
  return {
    phase: params.phase,
    mode: params.mode,
    maxWickets: params.maxWickets,
    aiDifficulty: params.aiDifficulty,
    hostName: params.hostName,
    guestName: params.guestName,
    toss: {
      stage: 'PICK_SIDE',
      guestCall: null,
      coinResult: null,
      winnerSide: null,
      firstBatterSide: null,
    },
    innings: 1,
    battingSide: 'host',
    score: 0,
    wickets: 0,
    ballsInInnings: 0,
    target: null,
    innings1: null,
    innings2: null,
    currentStreakRuns: 0,
    bestStreakRuns: 0,
    ballLog: [],
    hostLocked: false,
    guestLocked: false,
    reveal: null,
    winnerSide: null,
    winMarginText: '',
    hostRematchReady: false,
    guestRematchReady: false,
  };
}

export function createRematchState(prev: MatchState): MatchState {
  return createInitialMatchState({
    mode: prev.mode,
    maxWickets: prev.maxWickets,
    aiDifficulty: prev.aiDifficulty,
    hostName: prev.hostName,
    guestName: prev.guestName,
    phase: 'TOSS',
  });
}

function summarizeInnings(
  batterSide: PlayerSide,
  runs: number,
  wickets: number,
  balls: number,
  bestStreak: number,
  log: BallLogEntry[],
  inningsNumber: 1 | 2
): InningsSummary {
  const inningsBalls = log.filter((b) => b.innings === inningsNumber);
  return {
    batterSide,
    runs,
    wickets,
    balls,
    fours: inningsBalls.filter((b) => !b.isWicket && b.runs === 4).length,
    sixes: inningsBalls.filter((b) => !b.isWicket && b.runs === 6).length,
    highestStreak: bestStreak,
  };
}

export function resolveBallOutcome(
  state: MatchState,
  hostPick: HandNumber,
  guestPick: HandNumber
): {
  nextState: MatchState;
  runsScored: number;
  isWicket: boolean;
  isDot: boolean;
} {
  const batterSide = state.battingSide;
  const batterPick = batterSide === 'host' ? hostPick : guestPick;
  const bowlerPick = batterSide === 'host' ? guestPick : hostPick;

  const isWicket = batterPick === bowlerPick;
  const isDot = !isWicket && batterPick === 0;
  const runsScored = isWicket ? 0 : batterPick;

  const newScore = state.score + runsScored;
  const newWickets = state.wickets + (isWicket ? 1 : 0);
  const newBalls = state.ballsInInnings + 1;

  const newCurrentStreak = isWicket ? 0 : state.currentStreakRuns + runsScored;
  const newBestStreak = Math.max(state.bestStreakRuns, newCurrentStreak);

  const entry: BallLogEntry = {
    id: state.ballLog.length + 1,
    innings: state.innings,
    batterSide,
    batterPick,
    bowlerPick,
    runs: runsScored,
    isWicket,
  };

  const nextLog = [...state.ballLog, entry];
  const allOut = newWickets >= state.maxWickets;
  const targetChased = state.innings === 2 && state.target !== null && newScore >= state.target;

  let nextPhase: MatchState['phase'] = 'PLAYING';
  let innings1 = state.innings1;
  let innings2 = state.innings2;
  let winnerSide: MatchState['winnerSide'] = state.winnerSide;
  let winMarginText = state.winMarginText;
  let target = state.target;

  if (state.innings === 1 && allOut) {
    innings1 = summarizeInnings(
      batterSide,
      newScore,
      newWickets,
      newBalls,
      newBestStreak,
      nextLog,
      1
    );
    target = newScore + 1;
    nextPhase = 'INNINGS_BREAK';
  } else if (state.innings === 2 && (targetChased || allOut)) {
    innings2 = summarizeInnings(
      batterSide,
      newScore,
      newWickets,
      newBalls,
      newBestStreak,
      nextLog,
      2
    );
    const inn1Runs = innings1?.runs ?? 0;
    const inn1Batter = innings1?.batterSide ?? (batterSide === 'host' ? 'guest' : 'host');
    const inn1Name = inn1Batter === 'host' ? state.hostName : state.guestName;
    const inn2Name = batterSide === 'host' ? state.hostName : state.guestName;

    if (newScore > inn1Runs) {
      winnerSide = batterSide;
      const wicketsLeft = state.maxWickets - newWickets;
      winMarginText = `${inn2Name} won by ${wicketsLeft} ${wicketsLeft === 1 ? 'wicket' : 'wickets'}`;
    } else if (newScore < inn1Runs) {
      winnerSide = inn1Batter;
      const runMargin = inn1Runs - newScore;
      winMarginText = `${inn1Name} won by ${runMargin} ${runMargin === 1 ? 'run' : 'runs'}`;
    } else {
      winnerSide = 'TIE';
      winMarginText = `Scores level at ${newScore} — Match Tied!`;
    }
    nextPhase = 'MATCH_OVER';
  }

  const nextState: MatchState = {
    ...state,
    phase: nextPhase,
    score: newScore,
    wickets: newWickets,
    ballsInInnings: newBalls,
    target,
    innings1,
    innings2,
    currentStreakRuns: newCurrentStreak,
    bestStreakRuns: newBestStreak,
    ballLog: nextLog,
    hostLocked: false,
    guestLocked: false,
    reveal: {
      ballNumber: entry.id,
      hostPick,
      guestPick,
      batterSide,
      runsScored,
      isWicket,
      isDot,
      stage: 'REVEALED',
    },
    winnerSide,
    winMarginText,
  };

  return {
    nextState,
    runsScored,
    isWicket,
    isDot,
  };
}

export function transitionToSecondInnings(state: MatchState): MatchState {
  const nextBatter: PlayerSide = state.battingSide === 'host' ? 'guest' : 'host';
  return {
    ...state,
    phase: 'PLAYING',
    innings: 2,
    battingSide: nextBatter,
    score: 0,
    wickets: 0,
    ballsInInnings: 0,
    currentStreakRuns: 0,
    bestStreakRuns: 0,
    hostLocked: false,
    guestLocked: false,
    reveal: null,
  };
}
