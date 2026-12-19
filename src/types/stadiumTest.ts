export type StadiumHandNum = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type StadiumMode = '1v1' | '2v2';
export type StadiumOversOption = 'unlimited' | 2 | 5 | 7;
export type StadiumWicketOption = 1 | 3 | 5 | 7;
export type StadiumDifficulty = 'casual' | 'pro';
export type StadiumSide = 'A' | 'B'; // Team A = You (+ AI Partner in 2v2), Team B = AI Opponents
export type StadiumCoinSide = 'HEADS' | 'TAILS';

export type StadiumPhase =
  | 'SETUP'
  | 'TOSS'
  | 'PLAYING'
  | 'INNINGS_BREAK'
  | 'MATCH_OVER';

export type StadiumAnimStage = 'IDLE' | 'BOWL_RUNUP' | 'OUTCOME_ANIM';

export interface StadiumConfig {
  mode: StadiumMode;
  overs: StadiumOversOption;
  wickets: StadiumWicketOption;
  difficulty: StadiumDifficulty;
  playerName: string;
}

export interface StadiumPlayer {
  id: string;
  name: string;
  shortLabel: string;
  team: StadiumSide;
  isAI: boolean;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  outs: number;
}

export interface StadiumBallRecord {
  id: number;
  innings: 1 | 2;
  isSuperOver: boolean;
  battingSide: StadiumSide;
  batterName: string;
  bowlerName: string;
  batterPick: StadiumHandNum;
  bowlerPick: StadiumHandNum;
  runs: number;
  isWicket: boolean;
  isZeroSteal: boolean;
}

export interface StadiumInningsSummary {
  battingSide: StadiumSide;
  runs: number;
  wickets: number;
  balls: number;
  fours: number;
  sixes: number;
}

export interface StadiumBallEvent {
  seq: number;
  batterPick: StadiumHandNum;
  bowlerPick: StadiumHandNum;
  runs: number;
  isWicket: boolean;
  isZeroSteal: boolean;
  strikerName: string;
  nonStrikerName: string;
  bowlerName: string;
  shotAngleRad: number;
  runCrossings: number; // 1, 2, 3, 5 for physical pitch crossing visual
  strikerStartsAtBottom: boolean;
  strikerSwapsEnd: boolean;
  overEnded: boolean;
  wicketSwapped: boolean;
  // Pre-outcome visual state so animation moves from exact previous positions
  preStrikerName: string;
  preNonStrikerName: string;
  preBowlerName: string;
}

export interface StadiumTossState {
  stage: 'PICK_COIN' | 'FLIPPING' | 'CHOOSE_ACTION';
  playerCall: StadiumCoinSide | null;
  coinResult: StadiumCoinSide | null;
  winner: StadiumSide | null;
  firstBatter: StadiumSide | null;
}

export interface StadiumMatchState {
  config: StadiumConfig;
  phase: StadiumPhase;
  toss: StadiumTossState;
  innings: 1 | 2;
  isSuperOver: boolean;
  battingSide: StadiumSide;
  players: StadiumPlayer[];
  strikerId: string;
  nonStrikerId: string;
  activeBowlerId: string;
  // Visual crease tracking: true means current striker is at bottom crease
  strikerAtBottom: boolean;
  score: number;
  wickets: number;
  ballsInInnings: number;
  target: number | null;
  innings1: StadiumInningsSummary | null;
  innings2: StadiumInningsSummary | null;
  superOver1: StadiumInningsSummary | null;
  superOver2: StadiumInningsSummary | null;
  ballLog: StadiumBallRecord[];
  lastBallEvent: StadiumBallEvent | null;
  winner: StadiumSide | 'TIE' | null;
  winMarginText: string;
}
