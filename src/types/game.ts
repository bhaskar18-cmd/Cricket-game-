export type HandNumber = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type WicketOption = 1 | 3 | 5;
export type AIDifficulty = 'casual' | 'pro';
export type GameMode = 'online' | 'solo';
export type PlayerSide = 'host' | 'guest'; // In solo mode: player = 'host', AI = 'guest'
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type MatchPhase = 'LOBBY' | 'ROOM_WAIT' | 'TOSS' | 'PLAYING' | 'INNINGS_BREAK' | 'MATCH_OVER';
export type CoinSide = 'HEADS' | 'TAILS';
export type TossStage = 'PICK_SIDE' | 'READY_TO_FLIP' | 'FLIPPING' | 'CHOOSE_INNINGS';

export interface BallLogEntry {
  id: number;
  innings: 1 | 2;
  batterSide: PlayerSide;
  batterPick: HandNumber;
  bowlerPick: HandNumber;
  runs: number;
  isWicket: boolean;
}

export interface ChatMessage {
  id: string;
  senderSide: PlayerSide;
  senderName: string;
  text: string;
  isReaction?: boolean;
  timestamp: number;
}

export interface InningsSummary {
  batterSide: PlayerSide;
  runs: number;
  wickets: number;
  balls: number;
  fours: number;
  sixes: number;
  highestStreak: number; // Highest consecutive scoring/safe balls or partnership runs
}

export interface TossState {
  stage: TossStage;
  guestCall: CoinSide | null;
  coinResult: CoinSide | null;
  winnerSide: PlayerSide | null;
  firstBatterSide: PlayerSide | null;
}

export interface RevealState {
  ballNumber: number;
  hostPick: HandNumber;
  guestPick: HandNumber;
  batterSide: PlayerSide;
  runsScored: number;
  isWicket: boolean;
  isDot: boolean;
  stage: 'SHAKING' | 'REVEALED';
}

export interface MatchState {
  phase: MatchPhase;
  mode: GameMode;
  maxWickets: WicketOption;
  aiDifficulty: AIDifficulty;
  hostName: string;
  guestName: string;
  toss: TossState;
  innings: 1 | 2;
  battingSide: PlayerSide;
  score: number;
  wickets: number;
  ballsInInnings: number;
  target: number | null;
  innings1: InningsSummary | null;
  innings2: InningsSummary | null;
  currentStreakRuns: number;
  bestStreakRuns: number;
  ballLog: BallLogEntry[];
  hostLocked: boolean;
  guestLocked: boolean;
  reveal: RevealState | null;
  winnerSide: PlayerSide | 'TIE' | null;
  winMarginText: string;
  hostRematchReady: boolean;
  guestRematchReady: boolean;
}

export type PeerMessage =
  | { type: 'HELLO'; name: string; version: number }
  | { type: 'PING'; ts: number }
  | { type: 'PONG'; ts: number }
  | { type: 'SETTINGS_UPDATE'; maxWickets: WicketOption }
  | { type: 'START_TOSS' }
  | { type: 'TOSS_CALL'; call: CoinSide }
  | { type: 'TOSS_FLIP_START'; coinResult: CoinSide; winnerSide: PlayerSide }
  | { type: 'TOSS_DECISION'; firstBatterSide: PlayerSide }
  | { type: 'PICK_LOCKED'; ballNumber: number }
  | { type: 'PICK_SUBMIT'; ballNumber: number; value: HandNumber }
  | {
      type: 'BALL_RESOLVED';
      ballNumber: number;
      hostPick: HandNumber;
      guestPick: HandNumber;
      nextState: MatchState;
    }
  | { type: 'START_SECOND_INNINGS' }
  | { type: 'CHAT_MESSAGE'; message: ChatMessage }
  | { type: 'REMATCH_READY'; side: PlayerSide }
  | { type: 'REMATCH_START'; state: MatchState }
  | { type: 'FULL_STATE_SYNC'; state: MatchState };

export const QUICK_REACTIONS = [
  'Out next ball! 🎯',
  'What a 6! 🔥',
  'Nice ball 👏',
  '😂',
  'Close one! 😅',
  'GG!',
] as const;
