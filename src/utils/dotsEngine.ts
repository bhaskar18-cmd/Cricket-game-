import {
  AIDifficulty,
  DotsGridSize,
  DotsLineOrientation,
  DotsMatchState,
  GameMode,
  GameTeamMode,
  PlayerSide,
  TeamPlayerSlot,
} from '../types/game';
import {
  buildTeamRosterPlayers,
  getPlayerAtTurnSlot,
  getTurnSideForSlot,
} from './teamUtils';

/**
 * Generates up to 3 uppercase letters from a player's name for box capture stamps.
 */
export function getPlayerStamp(name: string, fallback: string): string {
  const cleaned = name.trim();
  if (!cleaned) return fallback;

  const lower = cleaned.toLowerCase();
  if (lower === 'pro ai' || lower === 'casual ai') return 'AI';

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    // e.g. "Player 1" -> "P1", "John Doe" -> "JD"
    const secondAlphaNum = words[1].replace(/[^A-Za-z0-9]/g, '');
    if (/^\d{1,2}$/.test(secondAlphaNum)) {
      const firstChar = words[0].replace(/[^A-Za-z0-9]/g, '').charAt(0) || 'P';
      return `${firstChar}${secondAlphaNum}`.slice(0, 3).toUpperCase();
    }
    const initials = words
      .map((w) => w.replace(/[^A-Za-z0-9]/g, '').charAt(0))
      .filter(Boolean)
      .join('')
      .slice(0, 3)
      .toUpperCase();
    if (initials.length >= 2) return initials;
  }

  const alpha = cleaned.replace(/[^A-Za-z0-9]/g, '');
  if (!alpha) return fallback;
  return alpha.slice(0, 3).toUpperCase();
}

export function createInitialDotsState(params: {
  mode: GameMode;
  teamMode?: GameTeamMode;
  teamSlots?: TeamPlayerSlot[];
  aiDifficulty: AIDifficulty;
  gridSize: DotsGridSize;
  hostName: string;
  guestName: string;
  firstTurnSide?: PlayerSide;
}): DotsMatchState {
  const n = params.gridSize;
  const teamMode: GameTeamMode = params.teamMode ?? '1v1';
  const teamPlayers =
    teamMode === '2v2'
      ? buildTeamRosterPlayers({
          mode: params.mode,
          slots: params.teamSlots,
          hostName: params.hostName,
          guestName: params.guestName,
        })
      : undefined;

  const hostLabel = teamMode === '2v2' ? 'Team A' : params.hostName;
  const guestLabel = teamMode === '2v2' ? 'Team B' : params.guestName;

  const hostStamp =
    teamMode === '2v2' ? 'A' : getPlayerStamp(params.hostName, 'P1');
  let guestStamp =
    teamMode === '2v2'
      ? 'B'
      : getPlayerStamp(params.guestName, params.mode === 'solo' ? 'AI' : 'P2');
  if (guestStamp === hostStamp) {
    guestStamp = params.mode === 'solo' ? 'AI' : 'P2';
  }

  const firstTurn = params.firstTurnSide ?? 'host';
  const turnSlotIndex = firstTurn === 'guest' ? 1 : 0;
  const turnSide = teamMode === '2v2' ? getTurnSideForSlot(turnSlotIndex) : firstTurn;
  const activePlayer =
    teamMode === '2v2' ? getPlayerAtTurnSlot(teamPlayers, turnSlotIndex) : undefined;

  return {
    mode: params.mode,
    teamMode,
    teamPlayers,
    turnSlotIndex,
    activeTurnPlayerId: activePlayer?.id,
    aiTakeoverPlayerId: null,
    rematchReadyIds: [],
    aiDifficulty: params.aiDifficulty,
    gridSize: n,
    hostName: hostLabel,
    guestName: guestLabel,
    hostStamp,
    guestStamp,
    hostScore: 0,
    guestScore: 0,
    turnSide,
    phase: 'PLAYING',
    winnerSide: null,
    totalMoves: 0,
    hLines: new Array<PlayerSide | null>((n + 1) * n).fill(null),
    vLines: new Array<PlayerSide | null>(n * (n + 1)).fill(null),
    boxes: new Array<PlayerSide | null>(n * n).fill(null),
    lastMove: null,
    bonusTurn: false,
    lastCapturedCount: 0,
    bonusStreak: 0,
    hostRematchReady: false,
    guestRematchReady: false,
  };
}

export function getAdjacentBoxes(
  gridSize: number,
  orientation: DotsLineOrientation,
  index: number
): number[] {
  const adj: number[] = [];
  if (orientation === 'h') {
    const r = Math.floor(index / gridSize);
    const c = index % gridSize;
    if (r > 0) adj.push((r - 1) * gridSize + c);
    if (r < gridSize) adj.push(r * gridSize + c);
  } else {
    const r = Math.floor(index / (gridSize + 1));
    const c = index % (gridSize + 1);
    if (c > 0) adj.push(r * gridSize + (c - 1));
    if (c < gridSize) adj.push(r * gridSize + c);
  }
  return adj;
}

export function getBoxSideCount(
  gridSize: number,
  hLines: (PlayerSide | null)[],
  vLines: (PlayerSide | null)[],
  boxIndex: number
): number {
  const r = Math.floor(boxIndex / gridSize);
  const c = boxIndex % gridSize;
  let count = 0;
  if (hLines[r * gridSize + c] !== null) count++;
  if (hLines[(r + 1) * gridSize + c] !== null) count++;
  if (vLines[r * (gridSize + 1) + c] !== null) count++;
  if (vLines[r * (gridSize + 1) + (c + 1)] !== null) count++;
  return count;
}

export function applyDotsMove(
  state: DotsMatchState,
  orientation: DotsLineOrientation,
  index: number,
  side: PlayerSide,
  byName?: string
): { nextState: DotsMatchState; capturedCount: number } | null {
  if (state.phase !== 'PLAYING' || state.turnSide !== side) return null;

  const targetArr = orientation === 'h' ? state.hLines : state.vLines;
  if (index < 0 || index >= targetArr.length || targetArr[index] !== null) {
    return null;
  }

  const nextHLines = state.hLines.slice();
  const nextVLines = state.vLines.slice();
  if (orientation === 'h') {
    nextHLines[index] = side;
  } else {
    nextVLines[index] = side;
  }

  const nextBoxes = state.boxes.slice();
  let capturedCount = 0;
  const adj = getAdjacentBoxes(state.gridSize, orientation, index);

  for (const boxIdx of adj) {
    if (
      nextBoxes[boxIdx] === null &&
      getBoxSideCount(state.gridSize, nextHLines, nextVLines, boxIdx) === 4
    ) {
      nextBoxes[boxIdx] = side;
      capturedCount++;
    }
  }

  const nextHostScore =
    state.hostScore + (side === 'host' ? capturedCount : 0);
  const nextGuestScore =
    state.guestScore + (side === 'guest' ? capturedCount : 0);
  const totalBoxes = state.gridSize * state.gridSize;
  const isOver = nextHostScore + nextGuestScore >= totalBoxes;

  const winnerSide: PlayerSide | 'TIE' | null = isOver
    ? nextHostScore > nextGuestScore
      ? 'host'
      : nextGuestScore > nextHostScore
        ? 'guest'
        : 'TIE'
    : null;

  const earnedBonusTurn = capturedCount > 0 && !isOver;
  const is2v2 = state.teamMode === '2v2' && Boolean(state.teamPlayers);
  const nextTurnSlotIndex = is2v2
    ? earnedBonusTurn
      ? state.turnSlotIndex
      : (state.turnSlotIndex + 1) % 4
    : state.turnSlotIndex;
  const nextTurnSide: PlayerSide = earnedBonusTurn
    ? side
    : is2v2
      ? getTurnSideForSlot(nextTurnSlotIndex)
      : side === 'host'
        ? 'guest'
        : 'host';
  const nextActivePlayer = is2v2
    ? earnedBonusTurn
      ? state.teamPlayers!.find((p) => p.id === state.activeTurnPlayerId) ??
        getPlayerAtTurnSlot(state.teamPlayers, nextTurnSlotIndex)
      : getPlayerAtTurnSlot(state.teamPlayers, nextTurnSlotIndex)
    : undefined;

  const currentActorName =
    byName ??
    (is2v2
      ? (state.teamPlayers!.find((p) => p.id === state.activeTurnPlayerId) ??
          getPlayerAtTurnSlot(state.teamPlayers, state.turnSlotIndex))?.name
      : side === 'host'
        ? state.hostName
        : state.guestName);

  const nextStreak = earnedBonusTurn ? state.bonusStreak + capturedCount : 0;

  return {
    capturedCount,
    nextState: {
      ...state,
      hLines: nextHLines,
      vLines: nextVLines,
      boxes: nextBoxes,
      hostScore: nextHostScore,
      guestScore: nextGuestScore,
      turnSlotIndex: nextTurnSlotIndex,
      activeTurnPlayerId: nextActivePlayer?.id,
      aiTakeoverPlayerId: earnedBonusTurn ? state.aiTakeoverPlayerId : null,
      turnSide: nextTurnSide,
      phase: isOver ? 'MATCH_OVER' : 'PLAYING',
      winnerSide,
      totalMoves: state.totalMoves + 1,
      lastMove: {
        orientation,
        index,
        by: side,
        byName: currentActorName,
        moveNumber: state.totalMoves + 1,
      },
      bonusTurn: earnedBonusTurn,
      lastCapturedCount: capturedCount,
      bonusStreak: nextStreak,
    },
  };
}

interface CandidateMove {
  orientation: DotsLineOrientation;
  index: number;
}

function getAllAvailableMoves(
  hLines: (PlayerSide | null)[],
  vLines: (PlayerSide | null)[]
): CandidateMove[] {
  const moves: CandidateMove[] = [];
  for (let i = 0; i < hLines.length; i++) {
    if (hLines[i] === null) moves.push({ orientation: 'h', index: i });
  }
  for (let i = 0; i < vLines.length; i++) {
    if (vLines[i] === null) moves.push({ orientation: 'v', index: i });
  }
  return moves;
}

/**
 * Simulates greedy chain capture length if opponent takes over after `move`.
 * Used on Pro difficulty to sacrifice the shortest possible chain.
 */
function estimateConcededChainLength(
  gridSize: number,
  hLines: (PlayerSide | null)[],
  vLines: (PlayerSide | null)[],
  firstMove: CandidateMove
): number {
  const simH = hLines.slice();
  const simV = vLines.slice();
  if (firstMove.orientation === 'h') simH[firstMove.index] = 'guest';
  else simV[firstMove.index] = 'guest';

  let chainBoxes = 0;
  let found = true;

  while (found) {
    found = false;
    for (let i = 0; i < simH.length; i++) {
      if (simH[i] !== null) continue;
      const adj = getAdjacentBoxes(gridSize, 'h', i);
      let completedNow = 0;
      for (const b of adj) {
        if (getBoxSideCount(gridSize, simH, simV, b) === 3) completedNow++;
      }
      if (completedNow > 0) {
        simH[i] = 'host';
        chainBoxes += completedNow;
        found = true;
        break;
      }
    }
    if (found) continue;

    for (let i = 0; i < simV.length; i++) {
      if (simV[i] !== null) continue;
      const adj = getAdjacentBoxes(gridSize, 'v', i);
      let completedNow = 0;
      for (const b of adj) {
        if (getBoxSideCount(gridSize, simH, simV, b) === 3) completedNow++;
      }
      if (completedNow > 0) {
        simV[i] = 'host';
        chainBoxes += completedNow;
        found = true;
        break;
      }
    }
  }

  return chainBoxes;
}

/**
 * Smart Dots & Boxes AI:
 * 1. Always captures 3-sided boxes (preferring double-box captures).
 * 2. Otherwise chooses a safe move (does not create a 3-sided box).
 * 3. When forced to sacrifice, Pro AI picks the shortest conceded chain.
 */
export function chooseAIDotsMove(state: DotsMatchState): CandidateMove | null {
  const moves = getAllAvailableMoves(state.hLines, state.vLines);
  if (moves.length === 0) return null;

  const n = state.gridSize;
  const capturingMoves: { move: CandidateMove; gain: number }[] = [];
  const safeMoves: CandidateMove[] = [];

  for (const move of moves) {
    const adj = getAdjacentBoxes(n, move.orientation, move.index);
    let completes = 0;
    let createsThirdSide = false;

    for (const boxIdx of adj) {
      const sides = getBoxSideCount(n, state.hLines, state.vLines, boxIdx);
      if (sides === 3) completes++;
      else if (sides === 2) createsThirdSide = true;
    }

    if (completes > 0) {
      capturingMoves.push({ move, gain: completes });
    } else if (!createsThirdSide) {
      safeMoves.push(move);
    }
  }

  // 1. Capture available 3-sided boxes
  if (capturingMoves.length > 0) {
    if (state.aiDifficulty === 'pro') {
      capturingMoves.sort((a, b) => b.gain - a.gain);
      const bestGain = capturingMoves[0].gain;
      const top = capturingMoves.filter((m) => m.gain === bestGain);
      return top[Math.floor(Math.random() * top.length)].move;
    }
    return capturingMoves[Math.floor(Math.random() * capturingMoves.length)].move;
  }

  // 2. Safe moves (won't leave a 3rd side open)
  if (safeMoves.length > 0) {
    return safeMoves[Math.floor(Math.random() * safeMoves.length)];
  }

  // 3. Forced sacrifice
  if (state.aiDifficulty === 'casual') {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  // Pro AI: evaluate shortest conceded chain
  let minChain = Infinity;
  let bestSacrifices: CandidateMove[] = [];

  for (const move of moves) {
    const chain = estimateConcededChainLength(n, state.hLines, state.vLines, move);
    if (chain < minChain) {
      minChain = chain;
      bestSacrifices = [move];
    } else if (chain === minChain) {
      bestSacrifices.push(move);
    }
  }

  return bestSacrifices[Math.floor(Math.random() * bestSacrifices.length)];
}
