import {
  AIDifficulty,
  GameMode,
  LudoColor,
  LudoLastEvent,
  LudoMatchState,
  LudoMode,
  LudoPhase,
  LudoPlayerCount,
  LudoSeat,
  LudoTokensPerPlayer,
  RoomPlayer,
  TeamId,
  TeamPlayerSlot,
} from '../types/game';
import { buildTeamRosterPlayers } from './teamUtils';

export const LUDO_COLORS_ORDER: LudoColor[] = ['red', 'green', 'yellow', 'blue'];

export const LUDO_COLOR_META: Record<
  LudoColor,
  {
    label: string;
    hex: string;
    darkHex: string;
    glow: string;
    textClass: string;
    bgClass: string;
    borderClass: string;
  }
> = {
  red: {
    label: 'Red',
    hex: '#F43F5E',
    darkHex: '#881337',
    glow: 'rgba(244, 63, 94, 0.45)',
    textClass: 'text-rose-300',
    bgClass: 'bg-rose-500/20',
    borderClass: 'border-rose-400/50',
  },
  green: {
    label: 'Green',
    hex: '#10B981',
    darkHex: '#064E3B',
    glow: 'rgba(16, 185, 129, 0.45)',
    textClass: 'text-emerald-300',
    bgClass: 'bg-emerald-500/20',
    borderClass: 'border-emerald-400/50',
  },
  yellow: {
    label: 'Yellow',
    hex: '#F59E0B',
    darkHex: '#78350F',
    glow: 'rgba(245, 158, 11, 0.45)',
    textClass: 'text-amber-300',
    bgClass: 'bg-amber-500/20',
    borderClass: 'border-amber-400/50',
  },
  blue: {
    label: 'Blue',
    hex: '#38BDF8',
    darkHex: '#0C4A6E',
    glow: 'rgba(56, 189, 248, 0.45)',
    textClass: 'text-sky-300',
    bgClass: 'bg-sky-500/20',
    borderClass: 'border-sky-400/50',
  },
};

export function getActiveColorsForCount(count: LudoPlayerCount): LudoColor[] {
  if (count === 2) return ['red', 'yellow']; // Diagonal opposite corners
  if (count === 3) return ['red', 'green', 'yellow'];
  return ['red', 'green', 'yellow', 'blue'];
}

export function buildRoomRoster(
  humanPlayers: { id: string; name: string; isHost: boolean }[],
  requestedCount: LudoPlayerCount
): RoomPlayer[] {
  const effectiveCount = Math.max(
    requestedCount,
    Math.min(4, humanPlayers.length)
  ) as LudoPlayerCount;
  const activeColors = getActiveColorsForCount(effectiveCount);

  return activeColors.map((color, idx) => {
    const human = humanPlayers[idx];
    if (human) {
      return {
        id: human.id,
        name: human.name,
        color,
        isHost: human.isHost,
        isAI: false,
      };
    }
    return {
      id: `ai-${color}`,
      name: `${LUDO_COLOR_META[color].label} Bot`,
      color,
      isHost: false,
      isAI: true,
    };
  });
}

// 52-Tile Clockwise Outer Track in 15x15 grid coordinates (row 0..14, col 0..14)
export const OUTER_TRACK_COORDS: [number, number][] = [
  // 0..4: Red start arm (top row moving right)
  [6, 1],
  [6, 2],
  [6, 3],
  [6, 4],
  [6, 5],
  // 5..10: Top arm left col moving up
  [5, 6],
  [4, 6],
  [3, 6],
  [2, 6],
  [1, 6],
  [0, 6],
  // 11..12: Top edge middle
  [0, 7],
  [0, 8],
  // 13..17: Top arm right col moving down (Green start = 13)
  [1, 8],
  [2, 8],
  [3, 8],
  [4, 8],
  [5, 8],
  // 18..23: Right arm top row moving right
  [6, 9],
  [6, 10],
  [6, 11],
  [6, 12],
  [6, 13],
  [6, 14],
  // 24..25: Right edge middle
  [7, 14],
  [8, 14],
  // 26..30: Right arm bottom row moving left (Yellow start = 26)
  [8, 13],
  [8, 12],
  [8, 11],
  [8, 10],
  [8, 9],
  // 31..36: Bottom arm right col moving down
  [9, 8],
  [10, 8],
  [11, 8],
  [12, 8],
  [13, 8],
  [14, 8],
  // 37..38: Bottom edge middle
  [14, 7],
  [14, 6],
  // 39..43: Bottom arm left col moving up (Blue start = 39)
  [13, 6],
  [12, 6],
  [11, 6],
  [10, 6],
  [9, 6],
  // 44..49: Left arm bottom row moving left
  [8, 5],
  [8, 4],
  [8, 3],
  [8, 2],
  [8, 1],
  [8, 0],
  // 50..51: Left edge middle
  [7, 0],
  [6, 0],
];

export const START_OFFSET: Record<LudoColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

// 8 Safe Star Squares on the 52-tile outer track (4 start tiles + 4 opposite mid-arm stars)
export const SAFE_TRACK_INDICES = new Set<number>([0, 8, 13, 21, 26, 34, 39, 47]);

// 5-tile colored home-stretch columns (progress 51..55)
export const HOME_STRETCH_COORDS: Record<LudoColor, [number, number][]> = {
  red: [
    [7, 1],
    [7, 2],
    [7, 3],
    [7, 4],
    [7, 5],
  ],
  green: [
    [1, 7],
    [2, 7],
    [3, 7],
    [4, 7],
    [5, 7],
  ],
  yellow: [
    [7, 13],
    [7, 12],
    [7, 11],
    [7, 10],
    [7, 9],
  ],
  blue: [
    [13, 7],
    [12, 7],
    [11, 7],
    [10, 7],
    [9, 7],
  ],
};

// Yard token centers in 0..15 board coordinate units
export const YARD_TOKEN_CENTERS: Record<LudoColor, [number, number][]> = {
  red: [
    [2.1, 2.1],
    [3.9, 2.1],
    [2.1, 3.9],
    [3.9, 3.9],
  ],
  green: [
    [2.1, 11.1],
    [3.9, 11.1],
    [2.1, 12.9],
    [3.9, 12.9],
  ],
  yellow: [
    [11.1, 11.1],
    [12.9, 11.1],
    [11.1, 12.9],
    [12.9, 12.9],
  ],
  blue: [
    [11.1, 2.1],
    [12.9, 2.1],
    [11.1, 3.9],
    [12.9, 3.9],
  ],
};

// Home finish triangle centers in 0..15 board coordinate units
export const HOME_FINISH_CENTERS: Record<LudoColor, [number, number]> = {
  red: [7.5, 6.62],
  green: [6.62, 7.5],
  yellow: [7.5, 8.38],
  blue: [8.38, 7.5],
};

export function getTrackIndex(color: LudoColor, progress: number): number | null {
  if (progress < 0 || progress > 50) return null;
  return (START_OFFSET[color] + progress) % 52;
}

// Returns [rowCenter, colCenter] in 0..15 SVG grid units
export function getTokenBoardCoord(
  color: LudoColor,
  tokenIndex: number,
  progress: number
): [number, number] {
  if (progress < 0) {
    const yard = YARD_TOKEN_CENTERS[color][tokenIndex % 4];
    return [yard[0], yard[1]];
  }
  if (progress <= 50) {
    const trackIdx = (START_OFFSET[color] + progress) % 52;
    const [r, c] = OUTER_TRACK_COORDS[trackIdx];
    return [r + 0.5, c + 0.5];
  }
  if (progress <= 55) {
    const stretchIdx = progress - 51;
    const [r, c] = HOME_STRETCH_COORDS[color][stretchIdx];
    return [r + 0.5, c + 0.5];
  }
  return HOME_FINISH_CENTERS[color];
}

export function createInitialLudoState(params: {
  mode: GameMode;
  ludoMode?: LudoMode;
  teamSlots?: TeamPlayerSlot[];
  hostName?: string;
  aiDifficulty: AIDifficulty;
  playerCount: LudoPlayerCount;
  tokensPerPlayer: LudoTokensPerPlayer;
  roster: RoomPlayer[];
}): LudoMatchState {
  const ludoMode: LudoMode = params.ludoMode ?? 'ffa';

  if (ludoMode === '2v2') {
    const teamPlayers = buildTeamRosterPlayers({
      mode: params.mode,
      slots: params.teamSlots,
      hostName: params.hostName || 'Host',
    });
    const colorMap: Array<{ color: LudoColor; team: TeamId; slotIndex: 0 | 1 }> = [
      { color: 'red', team: 'A', slotIndex: 0 },
      { color: 'green', team: 'B', slotIndex: 0 },
      { color: 'yellow', team: 'A', slotIndex: 1 },
      { color: 'blue', team: 'B', slotIndex: 1 },
    ];
    const seats: LudoSeat[] = colorMap.map(({ color, team, slotIndex }) => {
      const rp = teamPlayers.find(
        (p) => p.team === team && p.slotIndex === slotIndex
      )!;
      return {
        color,
        team,
        playerId: rp.id,
        name: rp.name,
        isHost: rp.isHost,
        isAI: rp.isAI,
        tokens: new Array<number>(params.tokensPerPlayer).fill(-1),
        finishedRank: null,
      };
    });

    return {
      mode: params.mode,
      ludoMode: '2v2',
      aiDifficulty: params.aiDifficulty,
      playerCount: 4,
      tokensPerPlayer: params.tokensPerPlayer,
      seats,
      currentTurnIndex: 0,
      turnStep: 'ROLL',
      diceValue: null,
      diceSeq: 0,
      consecutiveSixes: 0,
      legalTokenIndices: [],
      finishOrder: [],
      winningTeam: null,
      activeTurnOverridePlayerId: null,
      aiTakeoverPlayerId: null,
      phase: 'PLAYING',
      lastEvent: null,
      rematchReadyIds: [],
    };
  }

  const effectiveRoster =
    params.roster.length >= 2
      ? params.roster
      : buildRoomRoster(
          [{ id: 'host', name: params.hostName || 'Player 1', isHost: true }],
          params.playerCount
        );

  const seats: LudoSeat[] = effectiveRoster.map((rp) => ({
    color: rp.color,
    playerId: rp.id,
    name: rp.name,
    isHost: rp.isHost,
    isAI: rp.isAI,
    tokens: new Array<number>(params.tokensPerPlayer).fill(-1),
    finishedRank: null,
  }));

  return {
    mode: params.mode,
    ludoMode: 'ffa',
    aiDifficulty: params.aiDifficulty,
    playerCount: seats.length as LudoPlayerCount,
    tokensPerPlayer: params.tokensPerPlayer,
    seats,
    currentTurnIndex: 0,
    turnStep: 'ROLL',
    diceValue: null,
    diceSeq: 0,
    consecutiveSixes: 0,
    legalTokenIndices: [],
    finishOrder: [],
    winningTeam: null,
    activeTurnOverridePlayerId: null,
    aiTakeoverPlayerId: null,
    phase: 'PLAYING',
    lastEvent: null,
    rematchReadyIds: [],
  };
}

export function getLegalTokenIndices(seat: LudoSeat, diceValue: number): number[] {
  if (seat.finishedRank !== null) return [];
  const legal: number[] = [];
  seat.tokens.forEach((prog, idx) => {
    if (prog === -1) {
      if (diceValue === 6) legal.push(idx);
    } else if (prog >= 0 && prog < 56) {
      if (prog + diceValue <= 56) legal.push(idx);
    }
  });
  return legal;
}

function getNextUnfinishedTurnIndex(seats: LudoSeat[], fromIndex: number): number {
  const len = seats.length;
  for (let step = 1; step <= len; step++) {
    const idx = (fromIndex + step) % len;
    if (seats[idx].finishedRank === null) return idx;
  }
  return fromIndex;
}

export function applyLudoDiceRoll(
  state: LudoMatchState,
  diceValue: number
): LudoMatchState {
  if (state.phase !== 'PLAYING' || state.turnStep !== 'ROLL') return state;
  const activeSeat = state.seats[state.currentTurnIndex];
  if (!activeSeat || activeSeat.finishedRank !== null) return state;

  const nextSeq = (state.lastEvent?.seq ?? 0) + 1;
  const nextDiceSeq = state.diceSeq + 1;

  // Rule: 3 consecutive sixes forfeits turn
  if (diceValue === 6 && state.consecutiveSixes >= 2) {
    const event: LudoLastEvent = {
      seq: nextSeq,
      type: 'FORFEIT_SIXES',
      color: activeSeat.color,
      diceValue: 6,
      message: `${activeSeat.name} rolled three 6s! Turn forfeited.`,
    };
    return {
      ...state,
      turnStep: 'ANIMATING',
      diceValue: 6,
      diceSeq: nextDiceSeq,
      consecutiveSixes: 3,
      legalTokenIndices: [],
      lastEvent: event,
    };
  }

  const legal = getLegalTokenIndices(activeSeat, diceValue);
  if (legal.length === 0) {
    const event: LudoLastEvent = {
      seq: nextSeq,
      type: 'NO_MOVE',
      color: activeSeat.color,
      diceValue,
      message: `${activeSeat.name} rolled ${diceValue} — no legal moves.`,
    };
    return {
      ...state,
      turnStep: 'ANIMATING',
      diceValue,
      diceSeq: nextDiceSeq,
      consecutiveSixes: 0,
      legalTokenIndices: [],
      lastEvent: event,
    };
  }

  const event: LudoLastEvent = {
    seq: nextSeq,
    type: 'DICE',
    color: activeSeat.color,
    diceValue,
    message: `${activeSeat.name} rolled ${diceValue}!`,
  };

  return {
    ...state,
    turnStep: 'MOVE',
    diceValue,
    diceSeq: nextDiceSeq,
    consecutiveSixes: diceValue === 6 ? state.consecutiveSixes + 1 : 0,
    legalTokenIndices: legal,
    lastEvent: event,
  };
}

export function advanceLudoNoMoveTurn(state: LudoMatchState): LudoMatchState {
  if (state.phase !== 'PLAYING' || state.turnStep !== 'ANIMATING') return state;
  const nextTurnIdx = getNextUnfinishedTurnIndex(state.seats, state.currentTurnIndex);
  return {
    ...state,
    currentTurnIndex: nextTurnIdx,
    turnStep: 'ROLL',
    diceValue: null,
    consecutiveSixes: 0,
    legalTokenIndices: [],
    activeTurnOverridePlayerId: null,
    aiTakeoverPlayerId: null,
  };
}

export function applyLudoTokenMove(
  state: LudoMatchState,
  tokenIndex: number
): LudoMatchState {
  if (
    state.phase !== 'PLAYING' ||
    state.turnStep !== 'MOVE' ||
    state.diceValue === null ||
    !state.legalTokenIndices.includes(tokenIndex)
  ) {
    return state;
  }

  const dice = state.diceValue;
  const activeSeat = state.seats[state.currentTurnIndex];
  const oldProgress = activeSeat.tokens[tokenIndex];
  const newProgress = oldProgress === -1 ? 0 : oldProgress + dice;

  const nextSeats = state.seats.map((seat) => ({
    ...seat,
    tokens: seat.tokens.slice(),
  }));
  const moverSeat = nextSeats[state.currentTurnIndex];
  moverSeat.tokens[tokenIndex] = newProgress;

  // Check capture on outer track (progress 0..50, non-safe square)
  let capturedColor: LudoColor | undefined;
  let landedSafeStar = false;

  if (newProgress >= 0 && newProgress <= 50) {
    const landedTrackIdx = getTrackIndex(moverSeat.color, newProgress);
    if (landedTrackIdx !== null) {
      if (SAFE_TRACK_INDICES.has(landedTrackIdx)) {
        landedSafeStar = true;
      } else {
        for (let sIdx = 0; sIdx < nextSeats.length; sIdx++) {
          if (sIdx === state.currentTurnIndex) continue;
          const opp = nextSeats[sIdx];
          if (opp.finishedRank !== null) continue;
          // In 2v2 Teams mode, teammates safely share squares without capturing each other
          if (state.ludoMode === '2v2' && moverSeat.team && opp.team === moverSeat.team) {
            continue;
          }
          for (let t = 0; t < opp.tokens.length; t++) {
            const oppProg = opp.tokens[t];
            if (oppProg >= 0 && oppProg <= 50) {
              const oppTrackIdx = getTrackIndex(opp.color, oppProg);
              if (oppTrackIdx === landedTrackIdx) {
                opp.tokens[t] = -1; // Send captured token back to yard
                capturedColor = opp.color;
              }
            }
          }
        }
      }
    }
  }

  // Check if mover reached Home (56) and/or completed all tokens
  const reachedHome = newProgress === 56;
  const nextFinishOrder = state.finishOrder.slice();
  let moverJustFinishedAll = false;

  if (reachedHome && moverSeat.tokens.every((p) => p === 56)) {
    moverJustFinishedAll = true;
    nextFinishOrder.push(moverSeat.color);
    moverSeat.finishedRank = nextFinishOrder.length;
  }

  let nextPhase: LudoPhase = state.phase;
  let winningTeam: TeamId | null = state.winningTeam ?? null;

  if (state.ludoMode === '2v2') {
    const teamADone = nextSeats
      .filter((s) => s.team === 'A')
      .every((s) => s.finishedRank !== null);
    const teamBDone = nextSeats
      .filter((s) => s.team === 'B')
      .every((s) => s.finishedRank !== null);
    if (teamADone || teamBDone) {
      winningTeam = teamADone ? 'A' : 'B';
      for (const s of nextSeats) {
        if (s.finishedRank === null) {
          nextFinishOrder.push(s.color);
          s.finishedRank = nextFinishOrder.length;
        }
      }
      nextPhase = 'MATCH_OVER';
    }
  } else if (nextFinishOrder.length >= nextSeats.length - 1) {
    // Auto-rank final unfinished player
    for (const s of nextSeats) {
      if (s.finishedRank === null) {
        nextFinishOrder.push(s.color);
        s.finishedRank = nextFinishOrder.length;
      }
    }
    nextPhase = 'MATCH_OVER';
  }

  const earnedBonusRoll =
    nextPhase === 'PLAYING' &&
    !moverJustFinishedAll &&
    (dice === 6 || capturedColor !== undefined || reachedHome);

  const nextTurnIndex =
    nextPhase === 'MATCH_OVER'
      ? state.currentTurnIndex
      : earnedBonusRoll
        ? state.currentTurnIndex
        : getNextUnfinishedTurnIndex(nextSeats, state.currentTurnIndex);

  const nextSeq = (state.lastEvent?.seq ?? 0) + 1;
  let event: LudoLastEvent;

  if (moverJustFinishedAll) {
    event = {
      seq: nextSeq,
      type: 'HOME',
      color: moverSeat.color,
      diceValue: dice,
      tokenIndex,
      message:
        winningTeam !== null
          ? `Team ${winningTeam} finished all tokens & wins!`
          : `${moverSeat.name} finished in #${moverSeat.finishedRank} place!`,
    };
  } else if (capturedColor) {
    event = {
      seq: nextSeq,
      type: 'CAPTURE',
      color: moverSeat.color,
      diceValue: dice,
      tokenIndex,
      capturedColor,
      message: `${moverSeat.name} captured ${LUDO_COLOR_META[capturedColor].label}! Bonus roll!`,
    };
  } else if (reachedHome) {
    event = {
      seq: nextSeq,
      type: 'HOME',
      color: moverSeat.color,
      diceValue: dice,
      tokenIndex,
      message: `${moverSeat.name} reached Home! Bonus roll!`,
    };
  } else if (landedSafeStar) {
    event = {
      seq: nextSeq,
      type: 'SAFE_STAR',
      color: moverSeat.color,
      diceValue: dice,
      tokenIndex,
      message:
        dice === 6
          ? `${moverSeat.name} landed on a Star safe tile + rolled 6!`
          : `${moverSeat.name} landed on a Star safe tile.`,
    };
  } else {
    event = {
      seq: nextSeq,
      type: 'MOVE',
      color: moverSeat.color,
      diceValue: dice,
      tokenIndex,
      message:
        dice === 6
          ? `${moverSeat.name} rolled 6! Bonus roll!`
          : `${moverSeat.name} moved ${dice} step${dice === 1 ? '' : 's'}.`,
    };
  }

  return {
    ...state,
    seats: nextSeats,
    currentTurnIndex: nextTurnIndex,
    turnStep: 'ROLL',
    diceValue: null,
    consecutiveSixes: earnedBonusRoll && dice === 6 ? state.consecutiveSixes : 0,
    legalTokenIndices: [],
    finishOrder: nextFinishOrder,
    winningTeam,
    activeTurnOverridePlayerId:
      earnedBonusRoll && nextTurnIndex === state.currentTurnIndex
        ? state.activeTurnOverridePlayerId
        : null,
    aiTakeoverPlayerId:
      earnedBonusRoll && nextTurnIndex === state.currentTurnIndex
        ? state.aiTakeoverPlayerId
        : null,
    phase: nextPhase,
    lastEvent: event,
  };
}

// Smart AI Bot Move Selector
export function chooseAILudoMove(state: LudoMatchState): number | null {
  if (
    state.phase !== 'PLAYING' ||
    state.turnStep !== 'MOVE' ||
    state.diceValue === null ||
    state.legalTokenIndices.length === 0
  ) {
    return null;
  }

  const legal = state.legalTokenIndices;
  if (legal.length === 1) return legal[0];

  const dice = state.diceValue;
  const seat = state.seats[state.currentTurnIndex];

  if (state.aiDifficulty === 'casual' && Math.random() < 0.25) {
    return legal[Math.floor(Math.random() * legal.length)];
  }

  let bestToken = legal[0];
  let bestScore = -Infinity;

  for (const idx of legal) {
    const oldProg = seat.tokens[idx];
    const newProg = oldProg === -1 ? 0 : oldProg + dice;
    let score = 0;

    // 1. Entering Center Home (56)
    if (newProg === 56) {
      score += 1000;
    }

    // 2. Deploying from Yard on 6
    if (oldProg === -1 && newProg === 0) {
      score += 460;
    }

    // 3. Entering safe Home Stretch (51..55)
    if (oldProg <= 50 && newProg >= 51 && newProg <= 55) {
      score += 540;
    }

    // 4. Outer track checks: capture, safe star, danger avoidance
    if (newProg >= 0 && newProg <= 50) {
      const targetTrack = getTrackIndex(seat.color, newProg);
      if (targetTrack !== null) {
        if (SAFE_TRACK_INDICES.has(targetTrack)) {
          score += 360;
        } else {
          // Check capture opportunity (skip teammates in 2v2)
          let captures = 0;
          for (let sIdx = 0; sIdx < state.seats.length; sIdx++) {
            if (sIdx === state.currentTurnIndex) continue;
            const opp = state.seats[sIdx];
            if (opp.finishedRank !== null) continue;
            if (state.ludoMode === '2v2' && seat.team && opp.team === seat.team) {
              continue;
            }
            for (const oppProg of opp.tokens) {
              if (oppProg >= 0 && oppProg <= 50) {
                if (getTrackIndex(opp.color, oppProg) === targetTrack) {
                  captures += 1;
                }
              }
            }
          }
          if (captures > 0) {
            score += 880 * captures;
          }
        }
      }
    }

    // 5. Check if moving out of current danger or leaving a safe star
    if (oldProg >= 0 && oldProg <= 50) {
      const oldTrack = getTrackIndex(seat.color, oldProg);
      if (oldTrack !== null) {
        if (SAFE_TRACK_INDICES.has(oldTrack)) {
          score -= 90; // Slight reluctance to leave a Star safe tile unless capturing/entering home
        } else {
          // Is an opponent 1..6 steps behind our current tile?
          let inDanger = false;
          for (let sIdx = 0; sIdx < state.seats.length; sIdx++) {
            if (sIdx === state.currentTurnIndex) continue;
            const opp = state.seats[sIdx];
            if (opp.finishedRank !== null) continue;
            if (state.ludoMode === '2v2' && seat.team && opp.team === seat.team) {
              continue;
            }
            for (const oppProg of opp.tokens) {
              if (oppProg >= 0 && oppProg <= 50) {
                const oppTrack = getTrackIndex(opp.color, oppProg);
                if (oppTrack !== null) {
                  const dist = (oldTrack - oppTrack + 52) % 52;
                  if (dist >= 1 && dist <= 6) {
                    inDanger = true;
                  }
                }
              }
            }
          }
          if (inDanger) score += 230;
        }
      }
    }

    // 6. Prefer advancing furthest active token safely
    score += Math.max(0, newProg) * 2.5 + Math.random() * 4;

    if (score > bestScore) {
      bestScore = score;
      bestToken = idx;
    }
  }

  return bestToken;
}
