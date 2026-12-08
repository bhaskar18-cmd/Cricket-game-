import {
  AIDifficulty,
  BrickHitInfo,
  BricksMatchState,
  BricksSecretSetup,
  GameMode,
  GameTeamMode,
  PlayerSide,
  TeamPlayerSlot,
  WordLength,
  WordRuleMode,
} from '../types/game';
import {
  buildTeamRosterPlayers,
  getPlayerAtTurnSlot,
  getTurnSideForSlot,
  hasHumanOnTeam,
} from './teamUtils';
import {
  findMatchingDictionaryWords,
  getRandomDictionaryWord,
} from './wordDictionary';

export const TOTAL_BRICKS = 100;

export function createRandomPlacements(wordLength: WordLength): number[] {
  const pool = Array.from({ length: TOTAL_BRICKS }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, wordLength);
}

export function createAISecretSetup(wordLength: WordLength): BricksSecretSetup {
  return {
    word: getRandomDictionaryWord(wordLength),
    placements: createRandomPlacements(wordLength),
  };
}

export function createInitialBricksState(params: {
  mode: GameMode;
  teamMode?: GameTeamMode;
  teamSlots?: TeamPlayerSlot[];
  aiDifficulty: AIDifficulty;
  wordLength: WordLength;
  wordRule: WordRuleMode;
  hostName: string;
  guestName: string;
  firstTurnSide?: PlayerSide;
}): BricksMatchState {
  const isSolo = params.mode === 'solo';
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

  const hasHumanA =
    teamMode === '2v2' ? hasHumanOnTeam(teamPlayers, 'A') : true;
  const hasHumanB =
    teamMode === '2v2' ? hasHumanOnTeam(teamPlayers, 'B') : !isSolo;

  const teamADefenderId =
    teamMode === '2v2'
      ? teamPlayers?.find((p) => p.team === 'A' && !p.isAI)?.id ?? 'host'
      : 'host';
  const teamBDefenderId =
    teamMode === '2v2'
      ? teamPlayers?.find((p) => p.team === 'B' && !p.isAI)?.id ?? undefined
      : undefined;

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
    teamADefenderId,
    teamBDefenderId,
    rematchReadyIds: [],
    aiDifficulty: params.aiDifficulty,
    wordLength: params.wordLength,
    wordRule: params.wordRule,
    hostName: teamMode === '2v2' ? 'Team A' : params.hostName,
    guestName: teamMode === '2v2' ? 'Team B' : params.guestName,
    phase: 'SETUP',
    turnSide,
    turnCount: 0,
    hostReady: !hasHumanA, // Auto-ready if Team A has no human players
    guestReady: !hasHumanB, // Auto-ready if Team B is AI-only
    hostWallSmashed: new Array<boolean>(TOTAL_BRICKS).fill(false),
    hostWallHits: new Array<BrickHitInfo | null>(TOTAL_BRICKS).fill(null),
    hostRevealedSlots: new Array<string | null>(params.wordLength).fill(null),
    guestWallSmashed: new Array<boolean>(TOTAL_BRICKS).fill(false),
    guestWallHits: new Array<BrickHitInfo | null>(TOTAL_BRICKS).fill(null),
    guestRevealedSlots: new Array<string | null>(params.wordLength).fill(null),
    hostGuessUsed: false,
    guestGuessUsed: false,
    hostLastGuessWrong: null,
    guestLastGuessWrong: null,
    pendingSmash: null,
    pendingGuess: null,
    lastAction: null,
    winnerSide: null,
    winReason: null,
    hostRevealedSecretWord: null,
    guestRevealedSecretWord: null,
    hostRematchReady: false,
    guestRematchReady: false,
  };
}

export function evaluateSmashAgainstSecret(
  secret: BricksSecretSetup,
  brickIndex: number,
  alreadyRevealedSlots: (string | null)[]
): {
  hit: boolean;
  letter?: string;
  letterIndex?: number;
  isVictory: boolean;
} {
  const letterIndex = secret.placements.indexOf(brickIndex);
  if (letterIndex === -1) {
    return { hit: false, isVictory: false };
  }

  const letter = secret.word[letterIndex];
  const updatedSlots = alreadyRevealedSlots.slice();
  updatedSlots[letterIndex] = letter;
  const isVictory = updatedSlots.every((ch) => ch !== null);

  return {
    hit: true,
    letter,
    letterIndex,
    isVictory,
  };
}

function revealAllSecretPlacementsOnWall(
  wallHits: (BrickHitInfo | null)[],
  word: string,
  placements: number[]
): (BrickHitInfo | null)[] {
  const next = wallHits.slice();
  placements.forEach((brickIdx, letterIndex) => {
    if (brickIdx >= 0 && brickIdx < TOTAL_BRICKS && word[letterIndex]) {
      next[brickIdx] = { letterIndex, letter: word[letterIndex] };
    }
  });
  return next;
}

export function applyBricksSmashResult(
  state: BricksMatchState,
  payload: {
    attackerSide: PlayerSide;
    attackerName?: string;
    brickIndex: number;
    hit: boolean;
    letter?: string;
    letterIndex?: number;
    isVictory: boolean;
    defenderSecretWord?: string;
    defenderPlacements?: number[];
    seq: number;
  }
): BricksMatchState {
  if (state.phase !== 'PLAYING') return state;
  const { attackerSide, brickIndex, hit, letter, letterIndex, isVictory, seq } =
    payload;
  const defenderSide: PlayerSide = attackerSide === 'host' ? 'guest' : 'host';

  // Attacker 'host' smashes guestWall; Attacker 'guest' smashes hostWall
  const smashedArr =
    attackerSide === 'host'
      ? state.guestWallSmashed.slice()
      : state.hostWallSmashed.slice();
  let hitsArr =
    attackerSide === 'host'
      ? state.guestWallHits.slice()
      : state.hostWallHits.slice();
  let slotsArr =
    attackerSide === 'host'
      ? state.guestRevealedSlots.slice()
      : state.hostRevealedSlots.slice();

  smashedArr[brickIndex] = true;

  if (hit && letter !== undefined && letterIndex !== undefined) {
    hitsArr[brickIndex] = { letterIndex, letter };
    slotsArr[letterIndex] = letter;
  }

  if (
    isVictory &&
    payload.defenderSecretWord &&
    payload.defenderPlacements
  ) {
    hitsArr = revealAllSecretPlacementsOnWall(
      hitsArr,
      payload.defenderSecretWord,
      payload.defenderPlacements
    );
    slotsArr = payload.defenderSecretWord.split('');
  }

  const is2v2 = state.teamMode === '2v2' && Boolean(state.teamPlayers);
  const nextTurnSlotIndex =
    is2v2 && !isVictory ? (state.turnSlotIndex + 1) % 4 : state.turnSlotIndex;
  const nextTurnSide: PlayerSide = isVictory
    ? state.turnSide
    : is2v2
      ? getTurnSideForSlot(nextTurnSlotIndex)
      : defenderSide;
  const nextActivePlayer =
    is2v2 && !isVictory
      ? getPlayerAtTurnSlot(state.teamPlayers, nextTurnSlotIndex)
      : state.teamPlayers?.find((p) => p.id === state.activeTurnPlayerId);

  const actorName =
    payload.attackerName ??
    (is2v2
      ? (state.teamPlayers!.find((p) => p.id === state.activeTurnPlayerId) ??
          getPlayerAtTurnSlot(state.teamPlayers, state.turnSlotIndex))?.name
      : attackerSide === 'host'
        ? state.hostName
        : state.guestName);

  const nextState: BricksMatchState = {
    ...state,
    pendingSmash: null,
    turnCount: state.turnCount + 1,
    turnSlotIndex: nextTurnSlotIndex,
    activeTurnPlayerId: nextActivePlayer?.id,
    aiTakeoverPlayerId: null,
    turnSide: nextTurnSide,
    phase: isVictory ? 'MATCH_OVER' : 'PLAYING',
    winnerSide: isVictory ? attackerSide : null,
    winReason: isVictory ? 'ALL_BRICKS' : null,
    lastAction: {
      type: 'SMASH',
      by: attackerSide,
      byName: actorName,
      brickIndex,
      hit,
      letter,
      letterIndex,
      seq,
    },
  };

  if (attackerSide === 'host') {
    nextState.guestWallSmashed = smashedArr;
    nextState.guestWallHits = hitsArr;
    nextState.guestRevealedSlots = slotsArr;
    if (isVictory && payload.defenderSecretWord) {
      nextState.guestRevealedSecretWord = payload.defenderSecretWord;
    }
  } else {
    nextState.hostWallSmashed = smashedArr;
    nextState.hostWallHits = hitsArr;
    nextState.hostRevealedSlots = slotsArr;
    if (isVictory && payload.defenderSecretWord) {
      nextState.hostRevealedSecretWord = payload.defenderSecretWord;
    }
  }

  return nextState;
}

export function applyBricksGuessResult(
  state: BricksMatchState,
  payload: {
    attackerSide: PlayerSide;
    attackerName?: string;
    guess: string;
    correct: boolean;
    defenderSecretWord?: string;
    defenderPlacements?: number[];
    seq: number;
  }
): BricksMatchState {
  if (state.phase !== 'PLAYING') return state;
  const { attackerSide, guess, correct, seq } = payload;
  const is2v2 = state.teamMode === '2v2' && Boolean(state.teamPlayers);
  const actorName =
    payload.attackerName ??
    (is2v2
      ? (state.teamPlayers!.find((p) => p.id === state.activeTurnPlayerId) ??
          getPlayerAtTurnSlot(state.teamPlayers, state.turnSlotIndex))?.name
      : attackerSide === 'host'
        ? state.hostName
        : state.guestName);

  if (correct && payload.defenderSecretWord && payload.defenderPlacements) {
    const revealedSlots = payload.defenderSecretWord.split('');
    if (attackerSide === 'host') {
      return {
        ...state,
        pendingGuess: null,
        hostGuessUsed: true,
        guestWallHits: revealAllSecretPlacementsOnWall(
          state.guestWallHits,
          payload.defenderSecretWord,
          payload.defenderPlacements
        ),
        guestRevealedSlots: revealedSlots,
        guestRevealedSecretWord: payload.defenderSecretWord,
        phase: 'MATCH_OVER',
        winnerSide: 'host',
        winReason: 'WORD_GUESSED',
        lastAction: {
          type: 'GUESS',
          by: 'host',
          byName: actorName,
          guess,
          correct: true,
          seq,
        },
      };
    }

    return {
      ...state,
      pendingGuess: null,
      guestGuessUsed: true,
      hostWallHits: revealAllSecretPlacementsOnWall(
        state.hostWallHits,
        payload.defenderSecretWord,
        payload.defenderPlacements
      ),
      hostRevealedSlots: revealedSlots,
      hostRevealedSecretWord: payload.defenderSecretWord,
      phase: 'MATCH_OVER',
      winnerSide: 'guest',
      winReason: 'WORD_GUESSED',
      lastAction: {
        type: 'GUESS',
        by: 'guest',
        byName: actorName,
        guess,
        correct: true,
        seq,
      },
    };
  }

  // Wrong 1-time guess: permanently lock guess button for attacker; attacker continues smashing
  return {
    ...state,
    pendingGuess: null,
    hostGuessUsed: attackerSide === 'host' ? true : state.hostGuessUsed,
    guestGuessUsed: attackerSide === 'guest' ? true : state.guestGuessUsed,
    hostLastGuessWrong: attackerSide === 'host' ? guess : state.hostLastGuessWrong,
    guestLastGuessWrong: attackerSide === 'guest' ? guess : state.guestLastGuessWrong,
    lastAction: {
      type: 'GUESS',
      by: attackerSide,
      byName: actorName,
      guess,
      correct: false,
      seq,
    },
  };
}

export function chooseAIBrickToSmash(hostWallSmashed: boolean[]): number {
  const candidates: number[] = [];
  for (let i = 0; i < TOTAL_BRICKS; i++) {
    if (!hostWallSmashed[i]) candidates.push(i);
  }
  if (candidates.length === 0) return 0;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function chooseAIWordGuess(
  hostRevealedSlots: (string | null)[],
  difficulty: AIDifficulty
): string | null {
  const missingCount = hostRevealedSlots.filter((ch) => ch === null).length;
  if (hostRevealedSlots.length < 6 || missingCount !== 2) return null;

  const matches = findMatchingDictionaryWords(hostRevealedSlots);
  if (matches.length === 0) return null;

  if (difficulty === 'pro') {
    // Pro AI uses its 1-time lifeline when confident (<= 8 matches) or 75% chance
    if (matches.length <= 8 || Math.random() < 0.75) {
      return matches[Math.floor(Math.random() * matches.length)];
    }
    return null;
  }

  // Casual AI attempts a guess 50% of the time when 2 letters remain
  if (Math.random() < 0.5) {
    return matches[Math.floor(Math.random() * matches.length)];
  }
  return null;
}
