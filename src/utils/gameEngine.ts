import {
  AIDifficulty,
  BallLogEntry,
  CricketFinalScorecard,
  CricketLobbySlot,
  CricketPlayerMatchStats,
  CricketTeamId,
  CricketTeamMode,
  CricketTeamPlayer,
  GameMode,
  HandNumber,
  InningsSummary,
  MatchFormat,
  MatchState,
  OversOption,
  PlayerSide,
  WicketOption,
} from '../types/game';

export function formatOvers(balls: number): string {
  const completedOvers = Math.floor(balls / 6);
  const remBalls = balls % 6;
  return `${completedOvers}.${remBalls}`;
}

export function getEffectiveLimits(state: MatchState): {
  maxWickets: number;
  maxBalls: number | null;
} {
  if (state.isSuperOver) {
    return { maxWickets: 1, maxBalls: 6 };
  }
  return {
    maxWickets: state.maxWickets,
    maxBalls: state.format === 'limited' ? state.maxOvers * 6 : null,
  };
}

export function createDefaultCricketSlots(hostName: string): CricketLobbySlot[] {
  return [
    {
      team: 'A',
      slotIndex: 0,
      playerId: 'host',
      playerName: hostName || 'Host',
      isHost: true,
    },
    {
      team: 'A',
      slotIndex: 1,
      playerId: null,
      playerName: null,
      isHost: false,
    },
    {
      team: 'B',
      slotIndex: 0,
      playerId: null,
      playerName: null,
      isHost: false,
    },
    {
      team: 'B',
      slotIndex: 1,
      playerId: null,
      playerName: null,
      isHost: false,
    },
  ];
}

export function syncCricketSlotsWithPlayers(
  currentSlots: CricketLobbySlot[],
  humanPlayers: { id: string; name: string; isHost: boolean }[]
): CricketLobbySlot[] {
  const humanMap = new Map(humanPlayers.map((p) => [p.id, p]));
  const baseSlots: CricketLobbySlot[] =
    currentSlots.length === 4
      ? currentSlots.map((slot) => {
          if (slot.playerId && humanMap.has(slot.playerId)) {
            const p = humanMap.get(slot.playerId)!;
            return { ...slot, playerName: p.name, isHost: p.isHost };
          }
          return { ...slot, playerId: null, playerName: null, isHost: false };
        })
      : createDefaultCricketSlots(humanPlayers.find((p) => p.isHost)?.name || 'Host');

  const assignedIds = new Set(
    baseSlots.map((s) => s.playerId).filter((id): id is string => Boolean(id))
  );

  // Fill balanced order: Team A0, Team B0, Team A1, Team B1
  const fillOrder: Array<{ team: CricketTeamId; slotIndex: 0 | 1 }> = [
    { team: 'A', slotIndex: 0 },
    { team: 'B', slotIndex: 0 },
    { team: 'A', slotIndex: 1 },
    { team: 'B', slotIndex: 1 },
  ];

  for (const hp of humanPlayers) {
    if (assignedIds.has(hp.id)) continue;
    for (const target of fillOrder) {
      const idx = baseSlots.findIndex(
        (s) => s.team === target.team && s.slotIndex === target.slotIndex
      );
      if (idx >= 0 && baseSlots[idx].playerId === null) {
        baseSlots[idx] = {
          ...baseSlots[idx],
          playerId: hp.id,
          playerName: hp.name,
          isHost: hp.isHost,
        };
        assignedIds.add(hp.id);
        break;
      }
    }
  }

  return baseSlots;
}

export function buildCricketTeamPlayers(params: {
  mode: GameMode;
  slots?: CricketLobbySlot[];
  hostName: string;
  guestName: string;
}): CricketTeamPlayer[] {
  if (params.mode === 'solo') {
      return [
      {
        id: 'host',
        name: params.hostName || 'You',
        team: 'A',
        slotIndex: 0,
        isHost: true,
        isAI: false,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
        bowlingBalls: 0,
        runsConceded: 0,
        wicketsTaken: 0,
      },
      {
        id: 'ai-a2',
        name: 'AI Partner',
        team: 'A',
        slotIndex: 1,
        isHost: false,
        isAI: true,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
        bowlingBalls: 0,
        runsConceded: 0,
        wicketsTaken: 0,
      },
      {
        id: 'ai-b1',
        name: 'AI Bot 1',
        team: 'B',
        slotIndex: 0,
        isHost: false,
        isAI: true,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
        bowlingBalls: 0,
        runsConceded: 0,
        wicketsTaken: 0,
      },
      {
        id: 'ai-b2',
        name: 'AI Bot 2',
        team: 'B',
        slotIndex: 1,
        isHost: false,
        isAI: true,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
        bowlingBalls: 0,
        runsConceded: 0,
        wicketsTaken: 0,
      },
    ];
  }

  const slots =
    params.slots && params.slots.length === 4
      ? params.slots
      : createDefaultCricketSlots(params.hostName);

  return slots.map((slot) => {
    if (slot.playerId && slot.playerName) {
      return {
        id: slot.playerId,
        name: slot.playerName,
        team: slot.team,
        slotIndex: slot.slotIndex,
        isHost: slot.isHost,
        isAI: false,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        outs: 0,
        bowlingBalls: 0,
        runsConceded: 0,
        wicketsTaken: 0,
      };
    }
    const aiLabel =
      slot.team === 'A'
        ? `Team A AI`
        : `Team B AI ${slot.slotIndex + 1}`;
    return {
      id: `ai-${slot.team.toLowerCase()}-${slot.slotIndex + 1}`,
      name: aiLabel,
      team: slot.team,
      slotIndex: slot.slotIndex,
      isHost: false,
      isAI: true,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      outs: 0,
      bowlingBalls: 0,
      runsConceded: 0,
      wicketsTaken: 0,
    };
  });
}

export function assign2v2InningsPlayers(
  teamPlayers: CricketTeamPlayer[],
  battingSide: PlayerSide
): {
  strikerId: string;
  nonStrikerId: string;
  activeBowlerId: string;
} {
  const batTeam: CricketTeamId = battingSide === 'host' ? 'A' : 'B';
  const bowlTeam: CricketTeamId = batTeam === 'A' ? 'B' : 'A';

  const batters = teamPlayers
    .filter((p) => p.team === batTeam)
    .sort((a, b) => a.slotIndex - b.slotIndex);
  const bowlers = teamPlayers
    .filter((p) => p.team === bowlTeam)
    .sort((a, b) => a.slotIndex - b.slotIndex);

  return {
    strikerId: batters[0]?.id ?? 'host',
    nonStrikerId: batters[1]?.id ?? batters[0]?.id ?? 'ai-a2',
    activeBowlerId: bowlers[0]?.id ?? 'ai-b1',
  };
}

export function getCricketSideLabel(
  state: MatchState,
  side: PlayerSide
): string {
  if (state.teamMode !== '2v2') {
    return side === 'host' ? state.hostName : state.guestName;
  }
  return side === 'host' ? 'Team A' : 'Team B';
}

export function getLocalCricketSide(
  state: MatchState,
  localPlayerId: string,
  fallbackSide: PlayerSide
): PlayerSide {
  if (state.teamMode !== '2v2' || !state.teamPlayers) {
    return fallbackSide;
  }
  const found = state.teamPlayers.find((p) => p.id === localPlayerId);
  if (!found) return fallbackSide;
  return found.team === 'A' ? 'host' : 'guest';
}

export function createInitialMatchState(params: {
  mode: GameMode;
  teamMode?: CricketTeamMode;
  cricketSlots?: CricketLobbySlot[];
  format: MatchFormat;
  maxWickets: WicketOption;
  maxOvers: OversOption;
  aiDifficulty: AIDifficulty;
  hostName: string;
  guestName: string;
  phase: MatchState['phase'];
}): MatchState {
  const teamMode: CricketTeamMode = params.teamMode ?? '1v1';
  const teamPlayers =
    teamMode === '2v2'
      ? buildCricketTeamPlayers({
          mode: params.mode,
          slots: params.cricketSlots,
          hostName: params.hostName,
          guestName: params.guestName,
        })
      : undefined;

  const initialRoles =
    teamPlayers !== undefined
      ? assign2v2InningsPlayers(teamPlayers, 'host')
      : undefined;

  return {
    phase: params.phase,
    mode: params.mode,
    teamMode,
    format: params.format,
    maxWickets: params.maxWickets,
    maxOvers: params.maxOvers,
    aiDifficulty: params.aiDifficulty,
    hostName: teamMode === '2v2' ? 'Team A' : params.hostName,
    guestName: teamMode === '2v2' ? 'Team B' : params.guestName,
    teamPlayers,
    strikerId: initialRoles?.strikerId,
    nonStrikerId: initialRoles?.nonStrikerId,
    activeBowlerId: initialRoles?.activeBowlerId,
    batForAITakeover: false,
    bowlForAITakeover: false,
    rematchReadyIds: [],
    toss: {
      stage: 'PICK_SIDE',
      guestCall: null,
      coinResult: null,
      winnerSide: null,
      firstBatterSide: null,
    },
    innings: 1,
    isSuperOver: false,
    battingSide: 'host',
    score: 0,
    wickets: 0,
    ballsInInnings: 0,
    target: null,
    innings1: null,
    innings2: null,
    superOver1: null,
    superOver2: null,
    currentStreakRuns: 0,
    bestStreakRuns: 0,
    ballLog: [],
    hostLocked: false,
    guestLocked: false,
    reveal: null,
    ballSeq: 0,
    finalScorecard: null,
    winnerSide: null,
    winMarginText: '',
    hostRematchReady: false,
    guestRematchReady: false,
  };
}

export function startCricketMatchFromToss(
  state: MatchState,
  firstBatterSide: PlayerSide
): MatchState {
  const roles =
    state.teamMode === '2v2' && state.teamPlayers
      ? assign2v2InningsPlayers(state.teamPlayers, firstBatterSide)
      : undefined;
  return {
    ...state,
    phase: 'PLAYING',
    battingSide: firstBatterSide,
    strikerId: roles?.strikerId ?? state.strikerId,
    nonStrikerId: roles?.nonStrikerId ?? state.nonStrikerId,
    activeBowlerId: roles?.activeBowlerId ?? state.activeBowlerId,
    toss: { ...state.toss, firstBatterSide },
  };
}

export function createRematchState(prev: MatchState): MatchState {
  const resetPlayers = prev.teamPlayers?.map((p) => ({
    ...p,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    outs: 0,
    bowlingBalls: 0,
    runsConceded: 0,
    wicketsTaken: 0,
  }));
  const initialRoles =
    resetPlayers !== undefined
      ? assign2v2InningsPlayers(resetPlayers, 'host')
      : undefined;

  return {
    ...createInitialMatchState({
      mode: prev.mode,
      teamMode: prev.teamMode,
      format: prev.format,
      maxWickets: prev.maxWickets,
      maxOvers: prev.maxOvers,
      aiDifficulty: prev.aiDifficulty,
      hostName: prev.hostName,
      guestName: prev.guestName,
      phase: 'TOSS',
    }),
    teamPlayers: resetPlayers,
    strikerId: initialRoles?.strikerId,
    nonStrikerId: initialRoles?.nonStrikerId,
    activeBowlerId: initialRoles?.activeBowlerId,
  };
}

function summarizeInnings(
  batterSide: PlayerSide,
  runs: number,
  wickets: number,
  balls: number,
  bestStreak: number,
  log: BallLogEntry[],
  inningsNumber: 1 | 2,
  isSuperOver: boolean
): InningsSummary {
  const inningsBalls = log.filter(
    (b) => b.innings === inningsNumber && b.isSuperOver === isSuperOver
  );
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

  // Updated Hand Cricket 0 rule:
  // - Same number (including 0 vs 0): OUT!
  // - Batter picks 0 and Bowler picks 1-6: Batter scores Bowler's number!
  // - Batter picks 1-6 and different from Bowler: Batter scores Batter's number!
  const isWicket = batterPick === bowlerPick;
  const runsScored = isWicket ? 0 : batterPick === 0 ? bowlerPick : batterPick;
  const isDot = false;

  const newScore = state.score + runsScored;
  const newWickets = state.wickets + (isWicket ? 1 : 0);
  const newBalls = state.ballsInInnings + 1;

  const newCurrentStreak = isWicket ? 0 : state.currentStreakRuns + runsScored;
  const newBestStreak = Math.max(state.bestStreakRuns, newCurrentStreak);

  const is2v2 = state.teamMode === '2v2' && state.teamPlayers !== undefined;
  const strikerPlayer = is2v2
    ? state.teamPlayers!.find((p) => p.id === state.strikerId)
    : undefined;
  const bowlerPlayer = is2v2
    ? state.teamPlayers!.find((p) => p.id === state.activeBowlerId)
    : undefined;

  const updatedTeamPlayers = is2v2
    ? state.teamPlayers!.map((p) => {
        if (p.id === state.strikerId) {
          return {
            ...p,
            runs: p.runs + runsScored,
            balls: p.balls + 1,
            fours: p.fours + (!isWicket && runsScored === 4 ? 1 : 0),
            sixes: p.sixes + (!isWicket && runsScored === 6 ? 1 : 0),
            outs: p.outs + (isWicket ? 1 : 0),
          };
        }
        if (p.id === state.activeBowlerId) {
          return {
            ...p,
            bowlingBalls: (p.bowlingBalls ?? 0) + 1,
            runsConceded: (p.runsConceded ?? 0) + runsScored,
            wicketsTaken: (p.wicketsTaken ?? 0) + (isWicket ? 1 : 0),
          };
        }
        return p;
      })
    : undefined;

  const entry: BallLogEntry = {
    id: state.ballLog.length + 1,
    innings: state.innings,
    isSuperOver: state.isSuperOver,
    batterSide,
    batterId: strikerPlayer?.id ?? batterSide,
    bowlerId: bowlerPlayer?.id ?? (batterSide === 'host' ? 'guest' : 'host'),
    batterName: strikerPlayer?.name,
    bowlerName: bowlerPlayer?.name,
    batterPick,
    bowlerPick,
    runs: runsScored,
    isWicket,
  };

  const nextLog = [...state.ballLog, entry];
  const { maxWickets, maxBalls } = getEffectiveLimits(state);

  const allOut = newWickets >= maxWickets;
  const oversCompleted = maxBalls !== null && newBalls >= maxBalls;
  const inningsEndedByLimits = allOut || oversCompleted;
  const targetChased = state.innings === 2 && state.target !== null && newScore >= state.target;

  // 2v2 Strike, Wicket, and 6-Ball Over Rotations
  let nextStrikerId = state.strikerId;
  let nextNonStrikerId = state.nonStrikerId;
  let nextActiveBowlerId = state.activeBowlerId;
  let nextBatForAITakeover = false;
  let nextBowlForAITakeover = state.bowlForAITakeover ?? false;

  if (is2v2 && !inningsEndedByLimits && !targetChased) {
    // 1. Wicket rotation (when wickets remain): Non-Striker moves to Strike, dismissed Striker goes to Non-Striker
    if (isWicket) {
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;
    } else if (runsScored === 1 || runsScored === 3 || runsScored === 5) {
      // 2. Odd-run strike rotation (1, 3, or 5)
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;
    }

    // 3. End of 6-ball over: Swap striker/non-striker AND alternate active bowler
    if (newBalls % 6 === 0) {
      const temp = nextStrikerId;
      nextStrikerId = nextNonStrikerId;
      nextNonStrikerId = temp;

      const bowlTeam: CricketTeamId = batterSide === 'host' ? 'B' : 'A';
      const bowlers = updatedTeamPlayers!
        .filter((p) => p.team === bowlTeam)
        .sort((a, b) => a.slotIndex - b.slotIndex);
      if (bowlers.length === 2) {
        nextActiveBowlerId =
          bowlers[0].id === nextActiveBowlerId ? bowlers[1].id : bowlers[0].id;
      }
      nextBowlForAITakeover = false;
    }
  }

  let nextPhase: MatchState['phase'] = 'PLAYING';
  let innings1 = state.innings1;
  let innings2 = state.innings2;
  let superOver1 = state.superOver1;
  let superOver2 = state.superOver2;
  let winnerSide: MatchState['winnerSide'] = state.winnerSide;
  let winMarginText = state.winMarginText;
  let target = state.target;
  let isSuperOver = state.isSuperOver;
  let nextInnings = state.innings;
  let nextBattingSide = state.battingSide;

  if (!state.isSuperOver) {
    // Regular Match Innings
    if (state.innings === 1 && inningsEndedByLimits) {
      innings1 = summarizeInnings(
        batterSide,
        newScore,
        newWickets,
        newBalls,
        newBestStreak,
        nextLog,
        1,
        false
      );
      target = newScore + 1;
      nextPhase = 'INNINGS_BREAK';
    } else if (state.innings === 2 && (targetChased || inningsEndedByLimits)) {
      innings2 = summarizeInnings(
        batterSide,
        newScore,
        newWickets,
        newBalls,
        newBestStreak,
        nextLog,
        2,
        false
      );
      const inn1Runs = innings1?.runs ?? 0;
      const inn1Batter = innings1?.batterSide ?? (batterSide === 'host' ? 'guest' : 'host');
      const inn1Name = inn1Batter === 'host' ? state.hostName : state.guestName;
      const inn2Name = batterSide === 'host' ? state.hostName : state.guestName;

      if (newScore > inn1Runs) {
        winnerSide = batterSide;
        const wicketsLeft = maxWickets - newWickets;
        winMarginText = `${inn2Name} won by ${wicketsLeft} ${wicketsLeft === 1 ? 'wicket' : 'wickets'}`;
        nextPhase = 'MATCH_OVER';
      } else if (newScore < inn1Runs) {
        winnerSide = inn1Batter;
        const runMargin = inn1Runs - newScore;
        winMarginText = `${inn1Name} won by ${runMargin} ${runMargin === 1 ? 'run' : 'runs'}`;
        nextPhase = 'MATCH_OVER';
      } else if (state.format === 'limited') {
        // Tie in Limited Overs triggers 1-Over, 1-Wicket Super Over!
        isSuperOver = true;
        nextInnings = 1;
        nextBattingSide = batterSide;
        target = null;
        nextPhase = 'INNINGS_BREAK';
      } else {
        winnerSide = 'TIE';
        winMarginText = `Scores level at ${newScore} — Match Tied!`;
        nextPhase = 'MATCH_OVER';
      }
    }
  } else {
    // Super Over Innings (1 Over / 6 Balls, 1 Wicket)
    if (state.innings === 1 && inningsEndedByLimits) {
      superOver1 = summarizeInnings(
        batterSide,
        newScore,
        newWickets,
        newBalls,
        newBestStreak,
        nextLog,
        1,
        true
      );
      target = newScore + 1;
      nextPhase = 'INNINGS_BREAK';
    } else if (state.innings === 2 && (targetChased || inningsEndedByLimits)) {
      superOver2 = summarizeInnings(
        batterSide,
        newScore,
        newWickets,
        newBalls,
        newBestStreak,
        nextLog,
        2,
        true
      );
      const so1Runs = superOver1?.runs ?? 0;
      const so1Batter = superOver1?.batterSide ?? (batterSide === 'host' ? 'guest' : 'host');
      const so1Name = so1Batter === 'host' ? state.hostName : state.guestName;
      const so2Name = batterSide === 'host' ? state.hostName : state.guestName;

      if (newScore > so1Runs) {
        winnerSide = batterSide;
        winMarginText = `${so2Name} won the Super Over!`;
      } else if (newScore < so1Runs) {
        winnerSide = so1Batter;
        const diff = so1Runs - newScore;
        winMarginText = `${so1Name} won the Super Over by ${diff} ${diff === 1 ? 'run' : 'runs'}!`;
      } else {
        winnerSide = 'TIE';
        winMarginText = `Super Over tied at ${newScore} — Match Tied!`;
      }
      nextPhase = 'MATCH_OVER';
    }
  }

  const nextBallSeq = (state.ballSeq ?? state.ballLog.length) + 1;

  const draftState: MatchState = {
    ...state,
    phase: nextPhase,
    innings: nextInnings,
    isSuperOver,
    battingSide: nextBattingSide,
    teamPlayers: updatedTeamPlayers,
    strikerId: nextStrikerId,
    nonStrikerId: nextNonStrikerId,
    activeBowlerId: nextActiveBowlerId,
    batForAITakeover: nextBatForAITakeover,
    bowlForAITakeover: nextBowlForAITakeover,
    score: newScore,
    wickets: newWickets,
    ballsInInnings: newBalls,
    target,
    innings1,
    innings2,
    superOver1,
    superOver2,
    currentStreakRuns: newCurrentStreak,
    bestStreakRuns: newBestStreak,
    ballLog: nextLog,
    hostLocked: false,
    guestLocked: false,
    ballSeq: nextBallSeq,
    reveal: {
      ballNumber: entry.id,
      ballSeq: nextBallSeq,
      hostPick,
      guestPick,
      batterSide,
      strikerName: strikerPlayer?.name,
      bowlerName: bowlerPlayer?.name,
      runsScored,
      isWicket,
      isDot,
      stage: 'REVEALED',
    },
    winnerSide,
    winMarginText,
  };

  const nextState: MatchState =
    nextPhase === 'MATCH_OVER'
      ? {
          ...draftState,
          finalScorecard: buildCricketFinalScorecard(draftState),
        }
      : draftState;

  return {
    nextState,
    runsScored,
    isWicket,
    isDot,
  };
}

export function buildCricketFinalScorecard(state: MatchState): CricketFinalScorecard {
  const is2v2 = state.teamMode === '2v2' && Boolean(state.teamPlayers);
  let players: CricketPlayerMatchStats[] = [];

  if (is2v2 && state.teamPlayers) {
    const sorted = [...state.teamPlayers].sort((a, b) => {
      if (a.team !== b.team) return a.team === 'A' ? -1 : 1;
      return a.slotIndex - b.slotIndex;
    });

    players = sorted.map((p) => ({
      id: p.id,
      name: p.name,
      team: p.team,
      slotLabel: `${p.team}${p.slotIndex + 1}`,
      isAI: p.isAI,
      batting: {
        runs: p.runs,
        balls: p.balls,
        fours: p.fours,
        sixes: p.sixes,
        outs: p.outs,
      },
      bowling: {
        balls: p.bowlingBalls ?? 0,
        runsConceded: p.runsConceded ?? 0,
        wickets: p.wicketsTaken ?? 0,
      },
    }));
  } else {
    const sides: Array<{ side: PlayerSide; team: CricketTeamId; name: string; slotLabel: string; isAI: boolean }> = [
      { side: 'host', team: 'A', name: state.hostName, slotLabel: 'P1', isAI: false },
      { side: 'guest', team: 'B', name: state.guestName, slotLabel: 'P2', isAI: state.mode === 'solo' },
    ];

    players = sides.map((entry) => {
      const batBalls = state.ballLog.filter((b) => b.batterSide === entry.side);
      const bowlBalls = state.ballLog.filter((b) => b.batterSide !== entry.side);
      return {
        id: entry.side,
        name: entry.name,
        team: entry.team,
        slotLabel: entry.slotLabel,
        isAI: entry.isAI,
        batting: {
          runs: batBalls.reduce((sum, b) => sum + b.runs, 0),
          balls: batBalls.length,
          fours: batBalls.filter((b) => !b.isWicket && b.runs === 4).length,
          sixes: batBalls.filter((b) => !b.isWicket && b.runs === 6).length,
          outs: batBalls.filter((b) => b.isWicket).length,
        },
        bowling: {
          balls: bowlBalls.length,
          runsConceded: bowlBalls.reduce((sum, b) => sum + b.runs, 0),
          wickets: bowlBalls.filter((b) => b.isWicket).length,
        },
      };
    });
  }

  return {
    innings1: state.innings1,
    innings2: state.innings2,
    superOver1: state.superOver1,
    superOver2: state.superOver2,
    players,
    winnerSide: state.winnerSide,
    winMarginText: state.winMarginText,
  };
}

export function transitionToNextInnings(state: MatchState): MatchState {
  // If transitioning into Super Over Innings 1 (triggered right after regular Innings 2 tie):
  if (state.isSuperOver && state.innings === 1 && state.superOver1 === null) {
    const roles =
      state.teamMode === '2v2' && state.teamPlayers
        ? assign2v2InningsPlayers(state.teamPlayers, state.battingSide)
        : undefined;
    return {
      ...state,
      phase: 'PLAYING',
      innings: 1,
      strikerId: roles?.strikerId ?? state.strikerId,
      nonStrikerId: roles?.nonStrikerId ?? state.nonStrikerId,
      activeBowlerId: roles?.activeBowlerId ?? state.activeBowlerId,
      batForAITakeover: false,
      bowlForAITakeover: false,
      score: 0,
      wickets: 0,
      ballsInInnings: 0,
      target: null,
      currentStreakRuns: 0,
      bestStreakRuns: 0,
      hostLocked: false,
      guestLocked: false,
      reveal: null,
    };
  }

  // Regular Innings 2 OR Super Over Innings 2
  const nextBatter: PlayerSide = state.battingSide === 'host' ? 'guest' : 'host';
  const roles =
    state.teamMode === '2v2' && state.teamPlayers
      ? assign2v2InningsPlayers(state.teamPlayers, nextBatter)
      : undefined;
  return {
    ...state,
    phase: 'PLAYING',
    innings: 2,
    battingSide: nextBatter,
    strikerId: roles?.strikerId ?? state.strikerId,
    nonStrikerId: roles?.nonStrikerId ?? state.nonStrikerId,
    activeBowlerId: roles?.activeBowlerId ?? state.activeBowlerId,
    batForAITakeover: false,
    bowlForAITakeover: false,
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
