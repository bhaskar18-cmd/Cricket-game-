import {
  AIDifficulty,
  BrickHitInfo,
  BricksMatchState,
  BricksSecretSetup,
  GameMode,
  PlayerSide,
  WordLength,
  WordRuleMode,
} from '../types/game';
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
  aiDifficulty: AIDifficulty;
  wordLength: WordLength;
  wordRule: WordRuleMode;
  hostName: string;
  guestName: string;
  firstTurnSide?: PlayerSide;
}): BricksMatchState {
  const isSolo = params.mode === 'solo';
  return {
    mode: params.mode,
    aiDifficulty: params.aiDifficulty,
    wordLength: params.wordLength,
    wordRule: params.wordRule,
    hostName: params.hostName,
    guestName: params.guestName,
    phase: 'SETUP',
    turnSide: params.firstTurnSide ?? 'host',
    turnCount: 0,
    hostReady: false,
    guestReady: isSolo, // AI auto-hides immediately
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

  const nextState: BricksMatchState = {
    ...state,
    pendingSmash: null,
    turnCount: state.turnCount + 1,
    turnSide: isVictory ? state.turnSide : defenderSide,
    phase: isVictory ? 'MATCH_OVER' : 'PLAYING',
    winnerSide: isVictory ? attackerSide : null,
    winReason: isVictory ? 'ALL_BRICKS' : null,
    lastAction: {
      type: 'SMASH',
      by: attackerSide,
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
    guess: string;
    correct: boolean;
    defenderSecretWord?: string;
    defenderPlacements?: number[];
    seq: number;
  }
): BricksMatchState {
  if (state.phase !== 'PLAYING') return state;
  const { attackerSide, guess, correct, seq } = payload;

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
