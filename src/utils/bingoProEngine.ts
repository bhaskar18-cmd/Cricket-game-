import {
  BingoAccent,
  BingoCompletedLine,
  BingoGridDim,
  BingoMatchConfig,
  BingoMatchState,
  BingoPlayer,
  BingoPlayerCount,
  BingoPublicMatchState,
  BingoPublicPlayer,
  BingoRevealedPlayer,
} from '../types/bingoPro';

export interface GridPreset {
  rows: BingoGridDim;
  cols: BingoGridDim;
  label: string;
}

export const GRID_PRESETS: GridPreset[] = [
  { rows: 5, cols: 5, label: '5×5' },
  { rows: 5, cols: 6, label: '5×6' },
  { rows: 6, cols: 6, label: '6×6' },
  { rows: 6, cols: 7, label: '6×7' },
];

export const GRID_DIMS: BingoGridDim[] = [4, 5, 6, 7];
export const PLAYER_COUNTS: BingoPlayerCount[] = [2, 3, 4];
export const TURN_TIMER_SECONDS = 15;

const AI_PROFILES: Array<{ name: string; accent: BingoAccent }> = [
  { name: 'Nova AI', accent: 'purple' },
  { name: 'Pulse AI', accent: 'emerald' },
  { name: 'Vortex AI', accent: 'amber' },
];

export function getTargetLines(rows: number, cols: number): number {
  return Math.min(rows, cols);
}

export function getTotalNumbers(rows: number, cols: number): number {
  return rows * cols;
}

export function hasDiagonalLines(rows: number, cols: number): boolean {
  return rows === cols;
}

function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % maxExclusive;
}

export function createShuffledBoard(rows: number, cols: number): number[] {
  const total = rows * cols;
  const nums = Array.from({ length: total }, (_, i) => i + 1);
  for (let i = nums.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    const tmp = nums[i];
    nums[i] = nums[j];
    nums[j] = tmp;
  }
  return nums;
}

export function createEmptyBoard(rows: number, cols: number): (number | null)[] {
  return Array.from({ length: rows * cols }, () => null);
}

export function getNextSequentialNumber(board: (number | null)[]): number | null {
  const used = new Set<number>();
  for (const val of board) {
    if (val !== null) used.add(val);
  }
  for (let n = 1; n <= board.length; n++) {
    if (!used.has(n)) return n;
  }
  return null;
}

export function isBoardComplete(board: (number | null)[]): boolean {
  return board.every((v) => v !== null);
}

export function getAllPossibleLines(rows: number, cols: number): BingoCompletedLine[] {
  const lines: BingoCompletedLine[] = [];

  for (let r = 0; r < rows; r++) {
    const cells: number[] = [];
    for (let c = 0; c < cols; c++) {
      cells.push(r * cols + c);
    }
    lines.push({ id: `r-${r}`, kind: 'row', index: r, cells });
  }

  for (let c = 0; c < cols; c++) {
    const cells: number[] = [];
    for (let r = 0; r < rows; r++) {
      cells.push(r * cols + c);
    }
    lines.push({ id: `c-${c}`, kind: 'col', index: c, cells });
  }

  if (rows === cols) {
    const diagMain: number[] = [];
    const diagAnti: number[] = [];
    for (let i = 0; i < rows; i++) {
      diagMain.push(i * cols + i);
      diagAnti.push(i * cols + (cols - 1 - i));
    }
    lines.push({ id: 'd-main', kind: 'diag-main', index: 0, cells: diagMain });
    lines.push({ id: 'd-anti', kind: 'diag-anti', index: 1, cells: diagAnti });
  }

  return lines;
}

export function evaluateCompletedLines(
  rows: number,
  cols: number,
  marked: boolean[]
): BingoCompletedLine[] {
  const all = getAllPossibleLines(rows, cols);
  return all.filter((line) => line.cells.every((idx) => Boolean(marked[idx])));
}

export function createInitialBingoPlayers(config: BingoMatchConfig): BingoPlayer[] {
  const total = getTotalNumbers(config.rows, config.cols);
  const humanName = config.playerName.trim() || 'You';
  const players: BingoPlayer[] = [
    {
      id: 'human',
      name: humanName,
      isAI: false,
      accent: 'cyan',
      board: createShuffledBoard(config.rows, config.cols),
      marked: Array(total).fill(false),
      completedLines: [],
      lastCalledNumber: null,
      lastCalledSeq: 0,
    },
  ];

  for (let i = 1; i < config.playerCount; i++) {
    const profile = AI_PROFILES[i - 1] ?? {
      name: `AI ${i}`,
      accent: 'purple' as BingoAccent,
    };
    players.push({
      id: `ai-${i}`,
      name: profile.name,
      isAI: true,
      accent: profile.accent,
      board: createShuffledBoard(config.rows, config.cols),
      marked: Array(total).fill(false),
      completedLines: [],
      lastCalledNumber: null,
      lastCalledSeq: 0,
    });
  }

  return players;
}

export function createBingoState(
  config: BingoMatchConfig,
  phase: BingoMatchState['phase'] = 'SETUP_CONFIG'
): BingoMatchState {
  const rows = config.rows;
  const cols = config.cols;
  return {
    config,
    phase,
    players: createInitialBingoPlayers(config),
    targetLines: getTargetLines(rows, cols),
    totalNumbers: getTotalNumbers(rows, cols),
    currentTurnIndex: 0,
    calledNumbers: [],
    lastCall: null,
    winnerIds: [],
    setupHistory: [],
    swapSourceIndex: null,
    turnStartedAt: Date.now(),
  };
}

export function startBingoMatch(state: BingoMatchState): BingoMatchState {
  const { rows, cols } = state.config;
  const total = getTotalNumbers(rows, cols);
  const readyPlayers: BingoPlayer[] = state.players.map((p) => ({
    ...p,
    board:
      p.isAI || !isBoardComplete(p.board) ? createShuffledBoard(rows, cols) : [...p.board],
    marked: Array(total).fill(false),
    completedLines: [],
    lastCalledNumber: null,
    lastCalledSeq: 0,
  }));

  return {
    ...state,
    phase: 'PLAYING',
    players: readyPlayers,
    targetLines: getTargetLines(rows, cols),
    totalNumbers: total,
    currentTurnIndex: 0,
    calledNumbers: [],
    lastCall: null,
    winnerIds: [],
    setupHistory: [],
    swapSourceIndex: null,
    turnStartedAt: Date.now(),
  };
}

export function applyCalledNumber(
  state: BingoMatchState,
  num: number,
  calledById: string,
  autoTimedOut = false
): {
  nextState: BingoMatchState;
  humanNewLinesCount: number;
  didHumanWin: boolean;
} {
  if (state.phase !== 'PLAYING' || state.calledNumbers.includes(num)) {
    return { nextState: state, humanNewLinesCount: 0, didHumanWin: false };
  }

  const { rows, cols } = state.config;
  const caller = state.players.find((p) => p.id === calledById) ?? state.players[state.currentTurnIndex];
  const prevHumanLines = state.players[0]?.completedLines.length ?? 0;

  const nextSeq = (state.lastCall?.seq ?? 0) + 1;

  const updatedPlayers: BingoPlayer[] = state.players.map((p) => {
    const idx = p.board.indexOf(num);
    const nextMarked = idx >= 0 ? p.marked.map((m, i) => (i === idx ? true : m)) : [...p.marked];
    const completedLines = evaluateCompletedLines(rows, cols, nextMarked);
    const isCaller = p.id === caller.id;
    return {
      ...p,
      marked: nextMarked,
      completedLines,
      lastCalledNumber: isCaller ? num : p.lastCalledNumber,
      lastCalledSeq: isCaller ? nextSeq : p.lastCalledSeq,
    };
  });

  const humanNewLinesCount = Math.max(
    0,
    (updatedPlayers[0]?.completedLines.length ?? 0) - prevHumanLines
  );

  const winners = updatedPlayers.filter((p) => p.completedLines.length >= state.targetLines);
  // Put caller first if they tied on the finishing call
  winners.sort((a, b) => {
    if (a.id === caller.id) return -1;
    if (b.id === caller.id) return 1;
    return b.completedLines.length - a.completedLines.length;
  });

  const calledNumbers = [...state.calledNumbers, num];
  const allCalled = calledNumbers.length >= state.totalNumbers;

  let nextPhase: BingoMatchState['phase'] = 'PLAYING';
  let winnerIds: string[] = [];

  if (winners.length > 0) {
    nextPhase = 'MATCH_OVER';
    winnerIds = winners.map((w) => w.id);
  } else if (allCalled) {
    nextPhase = 'MATCH_OVER';
    const maxLines = Math.max(...updatedPlayers.map((p) => p.completedLines.length));
    winnerIds = updatedPlayers
      .filter((p) => p.completedLines.length === maxLines)
      .map((p) => p.id);
  }

  const nextState: BingoMatchState = {
    ...state,
    phase: nextPhase,
    players: updatedPlayers,
    calledNumbers,
    lastCall: {
      number: num,
      calledById: caller.id,
      calledByName: caller.name,
      seq: nextSeq,
      autoTimedOut,
    },
    winnerIds,
    currentTurnIndex:
      nextPhase === 'PLAYING'
        ? (state.currentTurnIndex + 1) % state.players.length
        : state.currentTurnIndex,
    turnStartedAt: Date.now(),
  };

  return {
    nextState,
    humanNewLinesCount,
    didHumanWin: nextPhase === 'MATCH_OVER' && winnerIds.includes('human'),
  };
}

/**
 * Fair AI chooser: inspects ONLY the AI's own board and called numbers.
 * Prioritizes cells belonging to nearly-completed lines and intersections.
 */
export function chooseBingoAINumber(
  rows: number,
  cols: number,
  aiPlayer: BingoPlayer,
  calledNumbers: number[]
): number {
  const calledSet = new Set(calledNumbers);
  const allLines = getAllPossibleLines(rows, cols);
  const cellScore = new Map<number, number>();

  for (let i = 0; i < aiPlayer.board.length; i++) {
    const val = aiPlayer.board[i];
    if (val === null || calledSet.has(val) || aiPlayer.marked[i]) continue;
    cellScore.set(i, 0);
  }

  for (const line of allLines) {
    const unmarkedIndices = line.cells.filter((idx) => !aiPlayer.marked[idx]);
    if (unmarkedIndices.length === 0) continue;

    // Higher reward when a line is close to finishing
    let lineWeight = 1;
    if (unmarkedIndices.length === 1) lineWeight = 120;
    else if (unmarkedIndices.length === 2) lineWeight = 22;
    else if (unmarkedIndices.length === 3) lineWeight = 7;
    else lineWeight = 2;

    for (const idx of unmarkedIndices) {
      if (cellScore.has(idx)) {
        cellScore.set(idx, (cellScore.get(idx) ?? 0) + lineWeight);
      }
    }
  }

  // Slight preference for center cell on odd square grids
  const centerR = Math.floor(rows / 2);
  const centerC = Math.floor(cols / 2);
  const centerIdx = centerR * cols + centerC;
  if (cellScore.has(centerIdx)) {
    cellScore.set(centerIdx, (cellScore.get(centerIdx) ?? 0) + 3);
  }

  const ranked = Array.from(cellScore.entries()).sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) {
    for (let n = 1; n <= rows * cols; n++) {
      if (!calledSet.has(n)) return n;
    }
    return 1;
  }

  // Add slight natural variety among near-best options
  const topScore = ranked[0][1];
  const contenders = ranked.filter(([, score]) => score >= topScore - 2).slice(0, 3);
  const pickedIdx = contenders[secureRandomInt(contenders.length)][0];
  return aiPlayer.board[pickedIdx] ?? 1;
}

const SEAT_ACCENTS: BingoAccent[] = ['cyan', 'purple', 'emerald', 'amber'];

export function isValidCompleteBingoBoard(
  board: number[],
  rows: number,
  cols: number
): boolean {
  const total = getTotalNumbers(rows, cols);
  if (!Array.isArray(board) || board.length !== total) return false;
  const seen = new Set<number>();
  for (const val of board) {
    if (!Number.isInteger(val) || val < 1 || val > total || seen.has(val)) {
      return false;
    }
    seen.add(val);
  }
  return seen.size === total;
}

export function computeMarkedFromCalls(
  board: (number | null)[],
  calledNumbers: number[]
): boolean[] {
  const calledSet = new Set(calledNumbers);
  return board.map((v) => v !== null && calledSet.has(v));
}

export function createBingoPublicState(params: {
  mode: 'online' | 'solo';
  rows: BingoGridDim;
  cols: BingoGridDim;
  playerCount: BingoPlayerCount;
  timerEnabled: boolean;
  humans: Array<{ id: string; name: string; isHost: boolean }>;
}): {
  publicState: BingoPublicMatchState;
  initialAIBoards: Record<string, number[]>;
} {
  const total = getTotalNumbers(params.rows, params.cols);
  const targetLines = getTargetLines(params.rows, params.cols);
  const maxSeats = params.playerCount;
  const effectiveHumans = params.humans.slice(0, maxSeats);
  const players: BingoPublicPlayer[] = [];
  const initialAIBoards: Record<string, number[]> = {};

  effectiveHumans.forEach((h, idx) => {
    players.push({
      id: h.id,
      name: h.name.trim() || (h.isHost ? 'Host' : `Player ${idx + 1}`),
      isAI: false,
      isHost: h.isHost,
      accent: SEAT_ACCENTS[idx % SEAT_ACCENTS.length],
      ready: false,
      lastCalledNumber: null,
      lastCalledSeq: 0,
    });
  });

  let aiNum = 1;
  while (players.length < maxSeats) {
    const profile = AI_PROFILES[aiNum - 1] ?? {
      name: `AI ${aiNum}`,
      accent: SEAT_ACCENTS[players.length % SEAT_ACCENTS.length],
    };
    const id = `ai-${aiNum}`;
    players.push({
      id,
      name: profile.name,
      isAI: true,
      isHost: false,
      accent: SEAT_ACCENTS[players.length % SEAT_ACCENTS.length],
      ready: true, // AI seats auto-ready immediately
      lastCalledNumber: null,
      lastCalledSeq: 0,
    });
    initialAIBoards[id] = createShuffledBoard(params.rows, params.cols);
    aiNum += 1;
  }

  const publicState: BingoPublicMatchState = {
    mode: params.mode,
    phase: 'SETUP_BOARD',
    rows: params.rows,
    cols: params.cols,
    playerCount: params.playerCount,
    timerEnabled: params.timerEnabled,
    targetLines,
    totalNumbers: total,
    players,
    currentTurnIndex: 0,
    calledNumbers: [],
    lastCall: null,
    winnerIds: [],
    turnStartedAt: Date.now(),
    rematchReadyIds: [],
  };

  return { publicState, initialAIBoards };
}

export function markBingoPlayerReady(
  state: BingoPublicMatchState,
  playerId: string
): BingoPublicMatchState {
  if (state.phase !== 'SETUP_BOARD') return state;
  const nextPlayers = state.players.map((p) =>
    p.id === playerId ? { ...p, ready: true } : p
  );
  const allReady = nextPlayers.length > 0 && nextPlayers.every((p) => p.ready);
  return {
    ...state,
    players: nextPlayers,
    phase: allReady ? 'PLAYING' : 'SETUP_BOARD',
    currentTurnIndex: 0,
    turnStartedAt: Date.now(),
  };
}

export function resolveBingoHostCall(
  state: BingoPublicMatchState,
  privateBoards: Record<string, number[]>,
  callerId: string,
  num: number,
  autoTimedOut = false
): BingoPublicMatchState {
  if (state.phase !== 'PLAYING') return state;
  const total = getTotalNumbers(state.rows, state.cols);
  if (!Number.isInteger(num) || num < 1 || num > total) return state;
  if (state.calledNumbers.includes(num)) return state;

  const activePlayer = state.players[state.currentTurnIndex];
  if (!activePlayer || activePlayer.id !== callerId) return state;

  const nextSeq = (state.lastCall?.seq ?? 0) + 1;
  const nextCalled = [...state.calledNumbers, num];

  const nextPlayers = state.players.map((p) =>
    p.id === callerId
      ? { ...p, lastCalledNumber: num, lastCalledSeq: nextSeq }
      : p
  );

  // Evaluate EVERY player's completed lines privately on Host
  const evaluations = nextPlayers.map((p) => {
    const board =
      privateBoards[p.id] ?? createShuffledBoard(state.rows, state.cols);
    const marked = computeMarkedFromCalls(board, nextCalled);
    const completedLines = evaluateCompletedLines(state.rows, state.cols, marked);
    return { id: p.id, board, marked, completedLines };
  });

  const winners = evaluations.filter(
    (e) => e.completedLines.length >= state.targetLines
  );
  winners.sort((a, b) => {
    if (a.id === callerId) return -1;
    if (b.id === callerId) return 1;
    return b.completedLines.length - a.completedLines.length;
  });

  let nextPhase: BingoPublicMatchState['phase'] = 'PLAYING';
  let winnerIds: string[] = [];
  let revealedBoards: BingoRevealedPlayer[] | undefined = undefined;

  if (winners.length > 0) {
    nextPhase = 'MATCH_OVER';
    winnerIds = winners.map((w) => w.id);
    revealedBoards = evaluations;
  } else if (nextCalled.length >= state.totalNumbers) {
    nextPhase = 'MATCH_OVER';
    const maxLines = Math.max(...evaluations.map((e) => e.completedLines.length));
    winnerIds = evaluations
      .filter((e) => e.completedLines.length === maxLines)
      .map((e) => e.id);
    revealedBoards = evaluations;
  }

  return {
    ...state,
    phase: nextPhase,
    players: nextPlayers,
    calledNumbers: nextCalled,
    lastCall: {
      number: num,
      calledById: activePlayer.id,
      calledByName: activePlayer.name,
      seq: nextSeq,
      autoTimedOut,
    },
    winnerIds,
    currentTurnIndex:
      nextPhase === 'PLAYING'
        ? (state.currentTurnIndex + 1) % nextPlayers.length
        : state.currentTurnIndex,
    turnStartedAt: Date.now(),
    revealedBoards,
  };
}

export function chooseBingoNumberForBoard(
  rows: number,
  cols: number,
  board: number[],
  calledNumbers: number[]
): number {
  const marked = computeMarkedFromCalls(board, calledNumbers);
  const dummyPlayer: BingoPlayer = {
    id: 'ai',
    name: 'AI',
    isAI: true,
    accent: 'purple',
    board,
    marked,
    completedLines: [],
    lastCalledNumber: null,
    lastCalledSeq: 0,
  };
  return chooseBingoAINumber(rows, cols, dummyPlayer, calledNumbers);
}
