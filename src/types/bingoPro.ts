export type BingoGridDim = 4 | 5 | 6 | 7;
export type BingoPlayerCount = 2 | 3 | 4;
export type BingoPhase = 'SETUP_CONFIG' | 'SETUP_BOARD' | 'PLAYING' | 'MATCH_OVER';
export type BingoAccent = 'cyan' | 'purple' | 'emerald' | 'amber';
export type BingoLineKind = 'row' | 'col' | 'diag-main' | 'diag-anti';

export interface BingoCompletedLine {
  id: string;
  kind: BingoLineKind;
  index: number;
  cells: number[];
}

export interface BingoMatchConfig {
  rows: BingoGridDim;
  cols: BingoGridDim;
  playerCount: BingoPlayerCount;
  playerName: string;
  timerEnabled: boolean;
}

export interface BingoPlayer {
  id: string;
  name: string;
  isAI: boolean;
  accent: BingoAccent;
  board: (number | null)[];
  marked: boolean[];
  completedLines: BingoCompletedLine[];
  lastCalledNumber: number | null;
  lastCalledSeq: number;
}

export interface BingoLastCall {
  number: number;
  calledById: string;
  calledByName: string;
  seq: number;
  autoTimedOut?: boolean;
}

export interface BingoMatchState {
  config: BingoMatchConfig;
  phase: BingoPhase;
  players: BingoPlayer[];
  targetLines: number;
  totalNumbers: number;
  currentTurnIndex: number;
  calledNumbers: number[];
  lastCall: BingoLastCall | null;
  winnerIds: string[];
  setupHistory: number[]; // indices placed manually for Undo
  swapSourceIndex: number | null;
  turnStartedAt: number;
}

export interface BingoPublicPlayer {
  id: string;
  name: string;
  isAI: boolean;
  isHost: boolean;
  accent: BingoAccent;
  ready: boolean;
  lastCalledNumber: number | null;
  lastCalledSeq: number;
}

export interface BingoRevealedPlayer {
  id: string;
  board: number[];
  marked: boolean[];
  completedLines: BingoCompletedLine[];
}

export type BingoPublicPhase = 'SETUP_BOARD' | 'PLAYING' | 'MATCH_OVER';

export interface BingoPublicMatchState {
  mode: 'online' | 'solo';
  phase: BingoPublicPhase;
  rows: BingoGridDim;
  cols: BingoGridDim;
  playerCount: BingoPlayerCount;
  timerEnabled: boolean;
  targetLines: number;
  totalNumbers: number;
  players: BingoPublicPlayer[];
  currentTurnIndex: number;
  calledNumbers: number[];
  lastCall: BingoLastCall | null;
  winnerIds: string[];
  turnStartedAt: number;
  rematchReadyIds: string[];
  /** Strictly undefined during SETUP_BOARD and PLAYING; populated ONLY when phase === 'MATCH_OVER'. */
  revealedBoards?: BingoRevealedPlayer[];
}
