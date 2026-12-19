import {
  StadiumBallEvent,
  StadiumBallRecord,
  StadiumConfig,
  StadiumDifficulty,
  StadiumHandNum,
  StadiumInningsSummary,
  StadiumMatchState,
  StadiumPlayer,
  StadiumSide,
} from '../types/stadiumTest';

const ALL_HANDS: StadiumHandNum[] = [0, 1, 2, 3, 4, 5, 6];

export function formatStadiumOvers(balls: number): string {
  const completed = Math.floor(balls / 6);
  const rem = balls % 6;
  return `${completed}.${rem}`;
}

export function getEffectiveStadiumLimits(state: StadiumMatchState): {
  maxWickets: number;
  maxBalls: number | null;
} {
  if (state.isSuperOver) {
    return { maxWickets: 1, maxBalls: 6 };
  }
  return {
    maxWickets: state.config.wickets,
    maxBalls: state.config.overs === 'unlimited' ? null : state.config.overs * 6,
  };
}

export function buildStadiumPlayers(config: StadiumConfig): StadiumPlayer[] {
  const userName = config.playerName.trim() || 'You';
  if (config.mode === '1v1') {
    return [
      {
        id: 'a1',
        name: userName,
        shortLabel: userName.slice(0, 8),
        team: 'A',
        isAI: false,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
      },
      {
        id: 'a2',
        name: 'Partner',
        shortLabel: 'Runner',
        team: 'A',
        isAI: true,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
      },
      {
        id: 'b1',
        name: config.difficulty === 'pro' ? 'CyberBot' : 'Rival AI',
        shortLabel: config.difficulty === 'pro' ? 'CyberBot' : 'Rival AI',
        team: 'B',
        isAI: true,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
      },
      {
        id: 'b2',
        name: 'Rival Runner',
        shortLabel: 'Runner',
        team: 'B',
        isAI: true,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
      },
    ];
  }

  return [
    {
      id: 'a1',
      name: `${userName} (A1)`,
      shortLabel: 'A1 · You',
      team: 'A',
      isAI: false,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      outs: 0,
    },
    {
      id: 'a2',
      name: 'Nova AI (A2)',
      shortLabel: 'A2 · AI',
      team: 'A',
      isAI: true,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      outs: 0,
    },
    {
      id: 'b1',
      name: 'Viper AI (B1)',
      shortLabel: 'B1 · AI',
      team: 'B',
      isAI: true,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      outs: 0,
    },
    {
      id: 'b2',
      name: 'Pulse AI (B2)',
      shortLabel: 'B2 · AI',
      team: 'B',
      isAI: true,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      outs: 0,
    },
  ];
}

function assignInningsLineup(
  players: StadiumPlayer[],
  battingSide: StadiumSide
): { strikerId: string; nonStrikerId: string; activeBowlerId: string } {
  const bowlingSide: StadiumSide = battingSide === 'A' ? 'B' : 'A';
  const batters = players.filter((p) => p.team === battingSide);
  const bowlers = players.filter((p) => p.team === bowlingSide);
  return {
    strikerId: batters[0]?.id ?? 'a1',
    nonStrikerId: batters[1]?.id ?? batters[0]?.id ?? 'a2',
    activeBowlerId: bowlers[0]?.id ?? 'b1',
  };
}

export function createInitialStadiumMatch(
  config: StadiumConfig,
  phase: StadiumMatchState['phase'] = 'TOSS'
): StadiumMatchState {
  const players = buildStadiumPlayers(config);
  const lineup = assignInningsLineup(players, 'A');

  return {
    config,
    phase,
    toss: {
      stage: 'PICK_COIN',
      playerCall: null,
      coinResult: null,
      winner: null,
      firstBatter: null,
    },
    innings: 1,
    isSuperOver: false,
    battingSide: 'A',
    players,
    strikerId: lineup.strikerId,
    nonStrikerId: lineup.nonStrikerId,
    activeBowlerId: lineup.activeBowlerId,
    strikerAtBottom: true,
    score: 0,
    wickets: 0,
    ballsInInnings: 0,
    target: null,
    innings1: null,
    innings2: null,
    superOver1: null,
    superOver2: null,
    ballLog: [],
    lastBallEvent: null,
    winner: null,
    winMarginText: '',
  };
}

export function startInningsFromToss(
  state: StadiumMatchState,
  firstBatter: StadiumSide
): StadiumMatchState {
  const lineup = assignInningsLineup(state.players, firstBatter);
  return {
    ...state,
    phase: 'PLAYING',
    battingSide: firstBatter,
    strikerId: lineup.strikerId,
    nonStrikerId: lineup.nonStrikerId,
    activeBowlerId: lineup.activeBowlerId,
    strikerAtBottom: true,
    toss: {
      ...state.toss,
      firstBatter,
    },
  };
}

function summarizeStadiumInnings(
  battingSide: StadiumSide,
  runs: number,
  wickets: number,
  balls: number,
  log: StadiumBallRecord[],
  innings: 1 | 2,
  isSuperOver: boolean
): StadiumInningsSummary {
  const slice = log.filter(
    (b) => b.innings === innings && b.isSuperOver === isSuperOver
  );
  return {
    battingSide,
    runs,
    wickets,
    balls,
    fours: slice.filter((b) => !b.isWicket && b.runs === 4).length,
    sixes: slice.filter((b) => !b.isWicket && b.runs === 6).length,
  };
}

function pickShotAngle(runs: number, isWicket: boolean): number {
  if (isWicket) return Math.PI / 2;
  if (runs === 0) return Math.PI / 2;
  // Spread across realistic cricket shot sectors (cover, midwicket, point, long-on, long-off, fine leg)
  const sectors = [-2.55, -2.05, -1.05, -0.55, 0.38, 2.75, -1.55];
  const base = sectors[Math.floor(Math.random() * sectors.length)];
  const jitter = (Math.random() - 0.5) * 0.28;
  return base + jitter;
}

export function resolveStadiumBall(
  state: StadiumMatchState,
  teamAPick: StadiumHandNum,
  teamBPick: StadiumHandNum
): StadiumMatchState {
  const battingSide = state.battingSide;
  const batterPick = battingSide === 'A' ? teamAPick : teamBPick;
  const bowlerPick = battingSide === 'A' ? teamBPick : teamAPick;

  // Exact Hand Cricket Rules:
  // - Striker === Bowler => OUT (Wicket!)
  // - Striker === 0 && Bowler !== 0 => Batter scores Bowler's number
  // - Otherwise => Batter scores Striker's own number
  const isWicket = batterPick === bowlerPick;
  const isZeroSteal = !isWicket && batterPick === 0;
  const runsScored = isWicket ? 0 : isZeroSteal ? bowlerPick : batterPick;

  const newScore = state.score + runsScored;
  const newWickets = state.wickets + (isWicket ? 1 : 0);
  const newBalls = state.ballsInInnings + 1;

  const preStriker = state.players.find((p) => p.id === state.strikerId);
  const preNonStriker = state.players.find((p) => p.id === state.nonStrikerId);
  const preBowler = state.players.find((p) => p.id === state.activeBowlerId);

  const updatedPlayers = state.players.map((p) => {
    if (p.id !== state.strikerId) return p;
    return {
      ...p,
      runs: p.runs + runsScored,
      balls: p.balls + 1,
      fours: p.fours + (!isWicket && runsScored === 4 ? 1 : 0),
      sixes: p.sixes + (!isWicket && runsScored === 6 ? 1 : 0),
      outs: p.outs + (isWicket ? 1 : 0),
    };
  });

  const record: StadiumBallRecord = {
    id: state.ballLog.length + 1,
    innings: state.innings,
    isSuperOver: state.isSuperOver,
    battingSide,
    batterName: preStriker?.name ?? 'Batter',
    bowlerName: preBowler?.name ?? 'Bowler',
    batterPick,
    bowlerPick,
    runs: runsScored,
    isWicket,
    isZeroSteal,
  };

  const nextLog = [...state.ballLog, record];
  const { maxWickets, maxBalls } = getEffectiveStadiumLimits(state);

  const allOut = newWickets >= maxWickets;
  const oversComplete = maxBalls !== null && newBalls >= maxBalls;
  const inningsEndedByLimits = allOut || oversComplete;
  const targetChased =
    state.innings === 2 && state.target !== null && newScore >= state.target;

  const is2v2 = state.config.mode === '2v2';
  let nextStrikerId = state.strikerId;
  let nextNonStrikerId = state.nonStrikerId;
  let nextBowlerId = state.activeBowlerId;
  let wicketSwapped = false;
  let strikerSwapsEnd = false;
  const overEnded = newBalls % 6 === 0;

  if (!inningsEndedByLimits && !targetChased) {
    if (is2v2) {
      if (isWicket) {
        // On a Wicket (while wickets remain), Non-Striker takes strike & OUT batter rotates to Non-Striker
        const temp = nextStrikerId;
        nextStrikerId = nextNonStrikerId;
        nextNonStrikerId = temp;
        wicketSwapped = true;
      } else if (runsScored === 1 || runsScored === 3 || runsScored === 5) {
        const temp = nextStrikerId;
        nextStrikerId = nextNonStrikerId;
        nextNonStrikerId = temp;
        strikerSwapsEnd = true;
      }

      // Every 6 legal balls (in BOTH Limited & Unlimited Overs): swap batting ends + switch active bowler
      if (overEnded) {
        const temp = nextStrikerId;
        nextStrikerId = nextNonStrikerId;
        nextNonStrikerId = temp;

        const bowlTeam: StadiumSide = battingSide === 'A' ? 'B' : 'A';
        const bowlers = updatedPlayers.filter((p) => p.team === bowlTeam);
        if (bowlers.length >= 2) {
          nextBowlerId =
            bowlers[0].id === nextBowlerId ? bowlers[1].id : bowlers[0].id;
        }
      }
    } else if (!isWicket && (runsScored === 1 || runsScored === 3 || runsScored === 5)) {
      // In 1v1 visual stadium, also let runner cross visually on 1/3/5
      strikerSwapsEnd = true;
    }
  }

  let nextPhase: StadiumMatchState['phase'] = 'PLAYING';
  let innings1 = state.innings1;
  let innings2 = state.innings2;
  let superOver1 = state.superOver1;
  let superOver2 = state.superOver2;
  let winner = state.winner;
  let winMarginText = state.winMarginText;
  let target = state.target;
  let isSuperOver = state.isSuperOver;
  let nextInnings = state.innings;
  let nextBattingSide = state.battingSide;

  const teamLabel = (side: StadiumSide) => {
    if (state.config.mode === '2v2') {
      return side === 'A' ? 'Team A' : 'Team B';
    }
    return side === 'A'
      ? state.config.playerName.trim() || 'You'
      : state.config.difficulty === 'pro'
        ? 'CyberBot AI'
        : 'Rival AI';
  };

  if (!state.isSuperOver) {
    if (state.innings === 1 && inningsEndedByLimits) {
      innings1 = summarizeStadiumInnings(
        battingSide,
        newScore,
        newWickets,
        newBalls,
        nextLog,
        1,
        false
      );
      target = newScore + 1;
      nextPhase = 'INNINGS_BREAK';
    } else if (state.innings === 2 && (targetChased || inningsEndedByLimits)) {
      innings2 = summarizeStadiumInnings(
        battingSide,
        newScore,
        newWickets,
        newBalls,
        nextLog,
        2,
        false
      );
      const inn1Runs = innings1?.runs ?? 0;
      const inn1Side = innings1?.battingSide ?? (battingSide === 'A' ? 'B' : 'A');

      if (newScore > inn1Runs) {
        winner = battingSide;
        const wkLeft = maxWickets - newWickets;
        winMarginText = `${teamLabel(battingSide)} won by ${wkLeft} ${
          wkLeft === 1 ? 'wicket' : 'wickets'
        }`;
        nextPhase = 'MATCH_OVER';
      } else if (newScore < inn1Runs) {
        winner = inn1Side;
        const runDiff = inn1Runs - newScore;
        winMarginText = `${teamLabel(inn1Side)} won by ${runDiff} ${
          runDiff === 1 ? 'run' : 'runs'
        }`;
        nextPhase = 'MATCH_OVER';
      } else {
        // Tied match -> 1-Over Super Over!
        isSuperOver = true;
        nextInnings = 1;
        nextBattingSide = battingSide;
        target = null;
        nextPhase = 'INNINGS_BREAK';
      }
    }
  } else {
    if (state.innings === 1 && inningsEndedByLimits) {
      superOver1 = summarizeStadiumInnings(
        battingSide,
        newScore,
        newWickets,
        newBalls,
        nextLog,
        1,
        true
      );
      target = newScore + 1;
      nextPhase = 'INNINGS_BREAK';
    } else if (state.innings === 2 && (targetChased || inningsEndedByLimits)) {
      superOver2 = summarizeStadiumInnings(
        battingSide,
        newScore,
        newWickets,
        newBalls,
        nextLog,
        2,
        true
      );
      const so1Runs = superOver1?.runs ?? 0;
      const so1Side = superOver1?.battingSide ?? (battingSide === 'A' ? 'B' : 'A');

      if (newScore > so1Runs) {
        winner = battingSide;
        winMarginText = `${teamLabel(battingSide)} won the Super Over!`;
      } else if (newScore < so1Runs) {
        winner = so1Side;
        const diff = so1Runs - newScore;
        winMarginText = `${teamLabel(so1Side)} won the Super Over by ${diff} ${
          diff === 1 ? 'run' : 'runs'
        }!`;
      } else {
        winner = 'TIE';
        winMarginText = `Super Over tied at ${newScore} — Match Tied!`;
      }
      nextPhase = 'MATCH_OVER';
    }
  }

  const runCrossings = isWicket
    ? 0
    : runsScored === 1 || runsScored === 2 || runsScored === 3 || runsScored === 5
      ? runsScored
      : 0;

  const ballEvent: StadiumBallEvent = {
    seq: Math.max(state.lastBallEvent?.seq ?? 0, state.ballLog.length) + 1,
    batterPick,
    bowlerPick,
    runs: runsScored,
    isWicket,
    isZeroSteal,
    strikerName: preStriker?.shortLabel ?? 'Striker',
    nonStrikerName: preNonStriker?.shortLabel ?? 'Non-Striker',
    bowlerName: preBowler?.shortLabel ?? 'Bowler',
    shotAngleRad: pickShotAngle(runsScored, isWicket),
    runCrossings,
    strikerStartsAtBottom: state.strikerAtBottom,
    strikerSwapsEnd,
    overEnded,
    wicketSwapped,
    preStrikerName: preStriker?.shortLabel ?? 'Striker',
    preNonStrikerName: preNonStriker?.shortLabel ?? 'Non-Striker',
    preBowlerName: preBowler?.shortLabel ?? 'Bowler',
  };

  return {
    ...state,
    phase: nextPhase,
    innings: nextInnings,
    isSuperOver,
    battingSide: nextBattingSide,
    players: updatedPlayers,
    strikerId: nextStrikerId,
    nonStrikerId: nextNonStrikerId,
    activeBowlerId: nextBowlerId,
    strikerAtBottom: true,
    score: newScore,
    wickets: newWickets,
    ballsInInnings: newBalls,
    target,
    innings1,
    innings2,
    superOver1,
    superOver2,
    ballLog: nextLog,
    lastBallEvent: ballEvent,
    winner,
    winMarginText,
  };
}

export function transitionStadiumNextInnings(
  state: StadiumMatchState
): StadiumMatchState {
  // Starting Super Over Innings 1 after a regular tie
  if (state.isSuperOver && state.innings === 1 && state.superOver1 === null) {
    const lineup = assignInningsLineup(state.players, state.battingSide);
    return {
      ...state,
      phase: 'PLAYING',
      innings: 1,
      strikerId: lineup.strikerId,
      nonStrikerId: lineup.nonStrikerId,
      activeBowlerId: lineup.activeBowlerId,
      strikerAtBottom: true,
      score: 0,
      wickets: 0,
      ballsInInnings: 0,
      target: null,
      lastBallEvent: null,
    };
  }

  const nextBatter: StadiumSide = state.battingSide === 'A' ? 'B' : 'A';
  const lineup = assignInningsLineup(state.players, nextBatter);
  return {
    ...state,
    phase: 'PLAYING',
    innings: 2,
    battingSide: nextBatter,
    strikerId: lineup.strikerId,
    nonStrikerId: lineup.nonStrikerId,
    activeBowlerId: lineup.activeBowlerId,
    strikerAtBottom: true,
    score: 0,
    wickets: 0,
    ballsInInnings: 0,
    lastBallEvent: null,
  };
}

export function chooseStadiumAIPick(params: {
  difficulty: StadiumDifficulty;
  role: 'BAT' | 'BOWL';
  ballLog: StadiumBallRecord[];
  score: number;
  target: number | null;
  wicketsLeft: number;
}): StadiumHandNum {
  if (params.difficulty === 'casual') {
    const pool: StadiumHandNum[] = [0, 1, 2, 3, 4, 5, 6];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  const recent = params.ballLog.slice(-12);
  const opponentHistory: StadiumHandNum[] = recent.map((b) =>
    params.role === 'BOWL' ? b.batterPick : b.bowlerPick
  );

  const weights: Record<StadiumHandNum, number> = {
    0: params.role === 'BAT' ? 0.65 : 0.75,
    1: 1.0,
    2: 1.1,
    3: 1.0,
    4: 1.35,
    5: 0.95,
    6: 1.45,
  };

  if (params.role === 'BAT' && params.target !== null) {
    const needed = params.target - params.score;
    if (needed <= 3) {
      weights[1] += 0.9;
      weights[2] += 0.8;
      weights[3] += 0.6;
      weights[6] *= 0.6;
    } else if (needed >= 12 || params.wicketsLeft >= 3) {
      weights[4] += 0.8;
      weights[6] += 1.0;
    }
  }

  const freq: Record<StadiumHandNum, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
  };
  opponentHistory.forEach((n, idx) => {
    freq[n] += 1 + idx * 0.14;
  });

  if (params.role === 'BOWL') {
    ALL_HANDS.forEach((n) => {
      weights[n] += freq[n] * 0.85;
    });
    if (
      opponentHistory.length >= 2 &&
      opponentHistory[opponentHistory.length - 1] ===
        opponentHistory[opponentHistory.length - 2]
    ) {
      const streak = opponentHistory[opponentHistory.length - 1];
      weights[streak] += 1.4;
    }
  } else {
    ALL_HANDS.forEach((n) => {
      weights[n] = Math.max(0.2, weights[n] - freq[n] * 0.16);
    });
  }

  const total = ALL_HANDS.reduce<number>((acc, n) => acc + weights[n], 0);
  let r = Math.random() * total;
  for (const n of ALL_HANDS) {
    r -= weights[n];
    if (r <= 0) return n;
  }
  return 4;
}
