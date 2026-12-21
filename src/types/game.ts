import {
  BingoGridDim,
  BingoPlayerCount,
  BingoPublicMatchState,
} from './bingoPro';

export type ActiveGame = 'cricket' | 'soccer' | 'dots' | 'bricks' | 'ludo' | 'sniper3d' | 'bingo';
export type HandNumber = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type MatchFormat = 'unlimited' | 'limited';
export type WicketOption = 1 | 3 | 5 | 7;
export type OversOption = 2 | 5 | 7;
export type SoccerTargetGoals = 3 | 5;
export type DotsGridSize = 5 | 7 | 8 | 10;
export type WordLength = 4 | 5 | 6 | 7 | 8;
export type WordRuleMode = 'dictionary' | 'freestyle';
export type LudoColor = 'red' | 'green' | 'yellow' | 'blue';
export type LudoPlayerCount = 2 | 3 | 4;
export type LudoTokensPerPlayer = 2 | 4;
export type LudoMode = 'ffa' | '2v2';
export type AIDifficulty = 'casual' | 'pro';
export type GameMode = 'online' | 'solo';
export type PlayerSide = 'host' | 'guest'; // In solo mode: player = 'host', AI = 'guest'
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected';
export type JoinStage = 'idle' | 'signaling' | 'ice' | 'syncing' | 'ready' | 'error';
export type MatchPhase = 'LOBBY' | 'ROOM_WAIT' | 'TOSS' | 'PLAYING' | 'INNINGS_BREAK' | 'MATCH_OVER';
export type CoinSide = 'HEADS' | 'TAILS';
export type TossStage = 'PICK_SIDE' | 'READY_TO_FLIP' | 'FLIPPING' | 'CHOOSE_INNINGS';

export interface RoomPlayer {
  id: string; // 'host' or PeerJS peerId for guests, or 'ai-...' for AI
  name: string;
  color: LudoColor;
  isHost: boolean;
  isAI: boolean;
}

export type GameTeamMode = '1v1' | '2v2';
export type TeamId = 'A' | 'B';
export type CricketTeamMode = GameTeamMode;
export type CricketTeamId = TeamId;

export interface TeamPlayerSlot {
  team: TeamId;
  slotIndex: 0 | 1;
  playerId: string | null; // null = empty slot (fills with AI Bot on match start)
  playerName: string | null;
  isHost: boolean;
}

export type CricketLobbySlot = TeamPlayerSlot;

export interface TeamSwapRequest {
  requestId: string;
  fromPlayerId: string;
  fromPlayerName: string;
  fromTeam: TeamId;
  fromSlot: 0 | 1;
  toPlayerId: string;
  toPlayerName: string;
  toTeam: TeamId;
  toSlot: 0 | 1;
}

export type CricketSwapRequest = TeamSwapRequest;

export interface TeamRosterPlayer {
  id: string;
  name: string;
  team: TeamId;
  slotIndex: 0 | 1;
  isHost: boolean;
  isAI: boolean;
}

export interface TurnHandoverRequest {
  requestId: string;
  game: ActiveGame;
  fromPlayerId: string;
  fromPlayerName: string;
  toPlayerId: string;
  toPlayerName: string;
  team: TeamId;
}

export interface CricketTeamPlayer extends TeamRosterPlayer {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  outs: number;
  bowlingBalls?: number;
  runsConceded?: number;
  wicketsTaken?: number;
}

export interface CricketPlayerMatchStats {
  id: string;
  name: string;
  team: TeamId;
  slotLabel: string;
  isAI: boolean;
  batting: {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    outs: number;
  };
  bowling: {
    balls: number;
    runsConceded: number;
    wickets: number;
  };
}

export interface CricketFinalScorecard {
  innings1: InningsSummary | null;
  innings2: InningsSummary | null;
  superOver1: InningsSummary | null;
  superOver2: InningsSummary | null;
  players: CricketPlayerMatchStats[];
  winnerSide: PlayerSide | 'TIE' | null;
  winMarginText: string;
}

export interface BallLogEntry {
  id: number;
  innings: 1 | 2;
  isSuperOver: boolean;
  batterSide: PlayerSide;
  batterId?: string;
  bowlerId?: string;
  batterName?: string;
  bowlerName?: string;
  batterPick: HandNumber;
  bowlerPick: HandNumber;
  runs: number;
  isWicket: boolean;
}

export interface ChatMessage {
  id: string;
  senderId?: string;
  senderSide: PlayerSide;
  senderName: string;
  senderColor?: LudoColor;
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
  highestStreak: number;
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
  ballSeq?: number;
  hostPick: HandNumber;
  guestPick: HandNumber;
  batterSide: PlayerSide;
  strikerName?: string;
  bowlerName?: string;
  runsScored: number;
  isWicket: boolean;
  isDot: boolean;
  stage: 'SHAKING' | 'REVEALED';
}

export interface MatchState {
  phase: MatchPhase;
  mode: GameMode;
  teamMode: CricketTeamMode;
  format: MatchFormat;
  maxWickets: WicketOption;
  maxOvers: OversOption;
  aiDifficulty: AIDifficulty;
  hostName: string;
  guestName: string;
  teamPlayers?: CricketTeamPlayer[];
  strikerId?: string;
  nonStrikerId?: string;
  activeBowlerId?: string;
  batForAITakeover?: boolean;
  bowlForAITakeover?: boolean;
  rematchReadyIds?: string[];
  toss: TossState;
  innings: 1 | 2;
  isSuperOver: boolean;
  battingSide: PlayerSide;
  score: number;
  wickets: number;
  ballsInInnings: number;
  target: number | null;
  innings1: InningsSummary | null;
  innings2: InningsSummary | null;
  superOver1: InningsSummary | null;
  superOver2: InningsSummary | null;
  currentStreakRuns: number;
  bestStreakRuns: number;
  ballLog: BallLogEntry[];
  hostLocked: boolean;
  guestLocked: boolean;
  reveal: RevealState | null;
  ballSeq?: number;
  finalScorecard?: CricketFinalScorecard | null;
  winnerSide: PlayerSide | 'TIE' | null;
  winMarginText: string;
  hostRematchReady: boolean;
  guestRematchReady: boolean;
}

// Flick Soccer (Tabletop Finger Football) Types
export interface SoccerPuck {
  id: number; // 0-4 host, 5-9 guest
  side: PlayerSide;
  jersey: number; // 1-5
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface SoccerBall {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export type SoccerPhase = 'AIMING' | 'SIMULATING' | 'GOAL_CELEBRATION' | 'MATCH_OVER';

export interface SoccerMatchState {
  mode: GameMode;
  teamMode: GameTeamMode;
  teamPlayers?: TeamRosterPlayer[];
  turnSlotIndex: number; // 0..3 -> A1, B1, A2, B2
  activeTurnPlayerId?: string;
  aiTakeoverPlayerId?: string | null;
  rematchReadyIds?: string[];
  aiDifficulty: AIDifficulty;
  targetGoals: SoccerTargetGoals;
  hostName: string;
  guestName: string;
  hostScore: number;
  guestScore: number;
  turnSide: PlayerSide;
  phase: SoccerPhase;
  shotCount: number;
  lastGoalBy: PlayerSide | null;
  winnerSide: PlayerSide | null;
  pucks: SoccerPuck[];
  ball: SoccerBall;
  hostRematchReady: boolean;
  guestRematchReady: boolean;
}

// Dots & Boxes Types
export type DotsLineOrientation = 'h' | 'v';
export type DotsPhase = 'PLAYING' | 'MATCH_OVER';

export interface DotsMoveRecord {
  orientation: DotsLineOrientation;
  index: number;
  by: PlayerSide;
  byName?: string;
  moveNumber: number;
}

export interface DotsMatchState {
  mode: GameMode;
  teamMode: GameTeamMode;
  teamPlayers?: TeamRosterPlayer[];
  turnSlotIndex: number; // 0..3 -> A1, B1, A2, B2
  activeTurnPlayerId?: string;
  aiTakeoverPlayerId?: string | null;
  rematchReadyIds?: string[];
  aiDifficulty: AIDifficulty;
  gridSize: DotsGridSize; // Boxes per side (5, 7, 8, or 10)
  hostName: string;
  guestName: string;
  hostStamp: string;
  guestStamp: string;
  hostScore: number;
  guestScore: number;
  turnSide: PlayerSide;
  phase: DotsPhase;
  winnerSide: PlayerSide | 'TIE' | null;
  totalMoves: number;
  hLines: (PlayerSide | null)[]; // (gridSize + 1) * gridSize
  vLines: (PlayerSide | null)[]; // gridSize * (gridSize + 1)
  boxes: (PlayerSide | null)[]; // gridSize * gridSize
  lastMove: DotsMoveRecord | null;
  bonusTurn: boolean;
  lastCapturedCount: number;
  bonusStreak: number;
  hostRematchReady: boolean;
  guestRematchReady: boolean;
}

// Word Bricks Types
export type BricksPhase = 'SETUP' | 'PLAYING' | 'MATCH_OVER';

export interface BrickHitInfo {
  letterIndex: number;
  letter: string;
}

export interface BricksLastAction {
  type: 'SMASH' | 'GUESS';
  by: PlayerSide;
  byName?: string;
  brickIndex?: number;
  hit?: boolean;
  letter?: string;
  letterIndex?: number;
  guess?: string;
  correct?: boolean;
  seq: number;
}

export interface BricksSecretSetup {
  word: string;
  placements: number[]; // length N; placements[letterIndex] = brickIndex (0..99)
}

export interface BricksMatchState {
  mode: GameMode;
  teamMode: GameTeamMode;
  teamPlayers?: TeamRosterPlayer[];
  turnSlotIndex: number; // 0..3 -> A1, B1, A2, B2
  activeTurnPlayerId?: string;
  aiTakeoverPlayerId?: string | null;
  teamADefenderId?: string;
  teamBDefenderId?: string;
  rematchReadyIds?: string[];
  aiDifficulty: AIDifficulty;
  wordLength: WordLength;
  wordRule: WordRuleMode;
  hostName: string;
  guestName: string;
  phase: BricksPhase;
  turnSide: PlayerSide;
  turnCount: number;
  hostReady: boolean; // Team A Locked
  guestReady: boolean; // Team B Locked
  hostWallSmashed: boolean[]; // 100 bricks (defended by Team A, smashed by Team B)
  hostWallHits: (BrickHitInfo | null)[]; // 100 bricks
  hostRevealedSlots: (string | null)[]; // length wordLength (Team A's word uncovered by Team B)
  guestWallSmashed: boolean[]; // 100 bricks (defended by Team B, smashed by Team A)
  guestWallHits: (BrickHitInfo | null)[]; // 100 bricks
  guestRevealedSlots: (string | null)[]; // length wordLength (Team B's word uncovered by Team A)
  hostGuessUsed: boolean;
  guestGuessUsed: boolean;
  hostLastGuessWrong: string | null;
  guestLastGuessWrong: string | null;
  pendingSmash: { attackerSide: PlayerSide; brickIndex: number } | null;
  pendingGuess: { attackerSide: PlayerSide; guess: string } | null;
  lastAction: BricksLastAction | null;
  winnerSide: PlayerSide | null;
  winReason: 'ALL_BRICKS' | 'WORD_GUESSED' | null;
  hostRevealedSecretWord: string | null;
  guestRevealedSecretWord: string | null;
  hostRematchReady: boolean;
  guestRematchReady: boolean;
}

// Ludo Types (Free-For-All 2/3/4P OR 2v2 Teams: Red+Yellow vs Green+Blue)
export type LudoPhase = 'PLAYING' | 'MATCH_OVER';
export type LudoTurnStep = 'ROLL' | 'MOVE' | 'ANIMATING';

export interface LudoSeat {
  color: LudoColor;
  team?: TeamId;
  playerId: string; // 'host', peerId, or 'ai-green' etc.
  name: string;
  isHost: boolean;
  isAI: boolean;
  tokens: number[]; // length 2 or 4: -1 = yard, 0..50 = outer track steps, 51..55 = home stretch, 56 = home finished
  finishedRank: number | null; // 1, 2, 3, 4
}

export interface LudoLastEvent {
  seq: number;
  type: 'DICE' | 'MOVE' | 'CAPTURE' | 'SAFE_STAR' | 'HOME' | 'NO_MOVE' | 'FORFEIT_SIXES';
  color: LudoColor;
  diceValue?: number;
  tokenIndex?: number;
  capturedColor?: LudoColor;
  message: string;
}

export interface LudoMatchState {
  mode: GameMode;
  ludoMode: LudoMode;
  aiDifficulty: AIDifficulty;
  playerCount: LudoPlayerCount;
  tokensPerPlayer: LudoTokensPerPlayer;
  seats: LudoSeat[]; // active seats in clockwise turn order
  currentTurnIndex: number; // index into seats
  turnStep: LudoTurnStep;
  diceValue: number | null;
  diceSeq: number;
  consecutiveSixes: number;
  legalTokenIndices: number[];
  finishOrder: LudoColor[];
  winningTeam?: TeamId | null;
  activeTurnOverridePlayerId?: string | null;
  aiTakeoverPlayerId?: string | null;
  phase: LudoPhase;
  lastEvent: LudoLastEvent | null;
  rematchReadyIds: string[];
}

// Wall Sniper 3D Types (1v1 & 2v2 Host-Authoritative 3D Arena)
export type Sniper3DUnitId = 'A1' | 'B1' | 'A2' | 'B2';
export type Sniper3DPhase = 'REPOSITION' | 'AIM_SHOOT' | 'BULLET_FLIGHT' | 'MATCH_OVER';

export interface Sniper3DSoldierState {
  id: Sniper3DUnitId;
  playerId: string;
  label: string;
  shortTag: string;
  team: TeamId;
  slotIndex: 0 | 1;
  isAI: boolean;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
  yaw: number;
  shotsFired: number;
  hits: number;
  bricksDestroyed: number;
  eliminations: number;
}

export interface Sniper3DShotEvent {
  seq: number;
  shooterId: Sniper3DUnitId;
  targetTeam: TeamId;
  startPos: { x: number; y: number; z: number };
  endPos: { x: number; y: number; z: number };
  duration: number;
  hitBrickId: string | null;
  hitBrickCol: number | null;
  hitSoldierId: Sniper3DUnitId | null;
  hitSoldierNewHp: number | null;
  eliminated: boolean;
}

export interface Sniper3DRadarMark {
  col: number;
  team: TeamId;
  hit: boolean;
}

export interface Sniper3DMatchState {
  mode: GameMode;
  teamMode: GameTeamMode;
  aiDifficulty: AIDifficulty;
  hostName: string;
  guestName: string;
  phase: Sniper3DPhase;
  soldiers: Sniper3DSoldierState[];
  turnIndex: number;
  repositionRemainingMs: number;
  aiTakeoverDeadlineMs: number;
  activeTurnOverridePlayerId: string | null;
  aiTakeoverPlayerId: string | null;
  bricksA: boolean[]; // length 24: index = row * 12 + col
  bricksB: boolean[]; // length 24: index = row * 12 + col
  radarShotMarks: Sniper3DRadarMark[];
  lastShotEvent: Sniper3DShotEvent | null;
  bannerText: string;
  bannerTone: 'cyan' | 'purple' | 'orange' | 'rose';
  winnerTeam: TeamId | null;
  rematchReadyIds: string[];
}

export interface PeerPingResult {
  peerId: string;
  label: string;
  rttMs: number | null;
  status: 'ok' | 'timeout';
}

export type PeerMessage =
  | { type: 'HELLO'; name: string; version: number; peerId?: string }
  | { type: 'PING'; ts: number }
  | { type: 'PONG'; ts: number }
  | { type: 'PING_TEST'; pingId: string; ts: number }
  | { type: 'PONG_TEST'; pingId: string; ts: number }
  | { type: 'ROOM_FULL' }
  | { type: 'ROSTER_UPDATE'; players: RoomPlayer[] }
  | {
      type: 'SETTINGS_UPDATE';
      activeGame: ActiveGame;
      cricketTeamMode: CricketTeamMode;
      soccerTeamMode?: GameTeamMode;
      dotsTeamMode?: GameTeamMode;
      bricksTeamMode?: GameTeamMode;
      ludoMode?: LudoMode;
      sniper3dTeamMode?: GameTeamMode;
      bingoRows?: BingoGridDim;
      bingoCols?: BingoGridDim;
      bingoPlayerCount?: BingoPlayerCount;
      bingoTimerEnabled?: boolean;
      cricketSlots?: CricketLobbySlot[];
      format: MatchFormat;
      maxWickets: WicketOption;
      maxOvers: OversOption;
      soccerTargetGoals: SoccerTargetGoals;
      dotsGridSize: DotsGridSize;
      bricksWordLength: WordLength;
      bricksWordRule: WordRuleMode;
      ludoPlayerCount: LudoPlayerCount;
      ludoTokensPerPlayer: LudoTokensPerPlayer;
    }
  | { type: 'CRICKET_SLOTS_UPDATE'; slots: CricketLobbySlot[] }
  | { type: 'CRICKET_MOVE_SLOT'; playerId: string; toTeam: CricketTeamId; toSlot: 0 | 1 }
  | { type: 'CRICKET_SWAP_REQUEST'; request: CricketSwapRequest }
  | { type: 'CRICKET_SWAP_RESPONSE'; requestId: string; accepted: boolean }
  | { type: 'CRICKET_BAT_FOR_AI'; playerId: string; enabled: boolean }
  | { type: 'CRICKET_BOWL_FOR_AI'; playerId: string; enabled: boolean }
  | { type: 'CRICKET_STATE_SYNC'; state: MatchState }
  | { type: 'TURN_HANDOVER_REQUEST'; request: TurnHandoverRequest }
  | { type: 'TURN_HANDOVER_RESPONSE'; requestId: string; accepted: boolean }
  | { type: 'PLAY_AI_TURN'; game: ActiveGame; playerId: string }
  | {
      type: 'SWITCH_GAME';
      game: ActiveGame;
      cricketState?: MatchState | null;
      soccerState?: SoccerMatchState | null;
      dotsState?: DotsMatchState | null;
      bricksState?: BricksMatchState | null;
      ludoState?: LudoMatchState | null;
      sniper3dState?: Sniper3DMatchState | null;
      bingoState?: BingoPublicMatchState | null;
    }
  | { type: 'START_TOSS' }
  | { type: 'TOSS_CALL'; call: CoinSide; playerId?: string }
  | { type: 'TOSS_FLIP_START'; coinResult: CoinSide; winnerSide: PlayerSide }
  | { type: 'TOSS_DECISION'; firstBatterSide: PlayerSide; playerId?: string }
  | { type: 'PICK_LOCKED'; ballNumber: number; lockedSide?: PlayerSide }
  | { type: 'PICK_SUBMIT'; ballNumber: number; value: HandNumber; playerId?: string }
  | {
      type: 'BALL_RESOLVED';
      ballNumber: number;
      hostPick: HandNumber;
      guestPick: HandNumber;
      nextState: MatchState;
    }
  | { type: 'START_NEXT_INNINGS' }
  | { type: 'CHAT_MESSAGE'; message: ChatMessage }
  | { type: 'REMATCH_READY'; side: PlayerSide; playerId?: string }
  | { type: 'REMATCH_START'; state: MatchState }
  | {
      type: 'FULL_STATE_SYNC';
      activeGame: ActiveGame;
      players?: RoomPlayer[];
      cricketTeamMode?: CricketTeamMode;
      soccerTeamMode?: GameTeamMode;
      dotsTeamMode?: GameTeamMode;
      bricksTeamMode?: GameTeamMode;
      ludoMode?: LudoMode;
      sniper3dTeamMode?: GameTeamMode;
      bingoRows?: BingoGridDim;
      bingoCols?: BingoGridDim;
      bingoPlayerCount?: BingoPlayerCount;
      bingoTimerEnabled?: boolean;
      cricketSlots?: CricketLobbySlot[];
      cricketState: MatchState | null;
      soccerState: SoccerMatchState | null;
      dotsState: DotsMatchState | null;
      bricksState: BricksMatchState | null;
      ludoState: LudoMatchState | null;
      sniper3dState?: Sniper3DMatchState | null;
      bingoState?: BingoPublicMatchState | null;
    }
  // Flick Soccer P2P messages
  | {
      type: 'SOCCER_SHOT';
      shotId: number;
      shooterSide: PlayerSide;
      shooterId?: string;
      puckIndex: number;
      vx: number;
      vy: number;
    }
  | {
      type: 'SOCCER_SNAPSHOT';
      shotId: number;
      pucks: SoccerPuck[];
      ball: SoccerBall;
      hostScore: number;
      guestScore: number;
      turnSide: PlayerSide;
      turnSlotIndex?: number;
      activeTurnPlayerId?: string;
      phase: SoccerPhase;
      lastGoalBy: PlayerSide | null;
      winnerSide: PlayerSide | null;
    }
  | {
      type: 'SOCCER_TURN_TIMEOUT';
      nextTurnSide: PlayerSide;
      nextTurnSlotIndex?: number;
      nextActiveTurnPlayerId?: string;
    }
  | {
      type: 'SOCCER_KICKOFF_RESET';
      kickOffSide: PlayerSide;
      turnSlotIndex?: number;
      activeTurnPlayerId?: string;
      pucks: SoccerPuck[];
      ball: SoccerBall;
    }
  | { type: 'SOCCER_STATE_SYNC'; state: SoccerMatchState }
  | { type: 'SOCCER_REMATCH_READY'; side: PlayerSide; playerId?: string }
  | { type: 'SOCCER_REMATCH_START'; state: SoccerMatchState }
  // Dots & Boxes P2P messages
  | {
      type: 'DOTS_MOVE';
      orientation: DotsLineOrientation;
      index: number;
      side: PlayerSide;
      playerId?: string;
      moveNumber: number;
    }
  | { type: 'DOTS_STATE_SYNC'; state: DotsMatchState }
  | { type: 'DOTS_REMATCH_READY'; side: PlayerSide; playerId?: string }
  | { type: 'DOTS_REMATCH_START'; state: DotsMatchState }
  // Word Bricks P2P messages
  | { type: 'BRICKS_LOCKED'; side: PlayerSide; playerId?: string }
  | { type: 'BRICKS_TEAM_SECRET_SYNC'; team: TeamId; secret: BricksSecretSetup }
  | {
      type: 'BRICKS_SMASH_REQUEST';
      attackerSide: PlayerSide;
      attackerId?: string;
      brickIndex: number;
      seq: number;
    }
  | {
      type: 'BRICKS_SMASH_RESULT';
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
  | {
      type: 'BRICKS_GUESS_REQUEST';
      attackerSide: PlayerSide;
      attackerId?: string;
      guess: string;
      seq: number;
    }
  | {
      type: 'BRICKS_GUESS_RESULT';
      attackerSide: PlayerSide;
      attackerName?: string;
      guess: string;
      correct: boolean;
      defenderSecretWord?: string;
      defenderPlacements?: number[];
      seq: number;
    }
  | { type: 'BRICKS_REVEAL_WORD'; side: PlayerSide; word: string; placements: number[] }
  | { type: 'BRICKS_STATE_SYNC'; state: BricksMatchState }
  | { type: 'BRICKS_REMATCH_READY'; side: PlayerSide; playerId?: string }
  | { type: 'BRICKS_REMATCH_START'; state: BricksMatchState }
  // Ludo P2P messages (Host-Authoritative Star Topology)
  | { type: 'LUDO_ROLL_REQUEST'; playerId: string }
  | { type: 'LUDO_MOVE_REQUEST'; playerId: string; tokenIndex: number }
  | { type: 'LUDO_STATE_SYNC'; state: LudoMatchState }
  | { type: 'LUDO_REMATCH_READY'; playerId: string }
  // Wall Sniper 3D P2P messages (Host-Authoritative Star Topology + 15Hz Pos Sync)
  | {
      type: 'SNIPER3D_MOVE';
      unitId: Sniper3DUnitId;
      x: number;
      z: number;
      yaw: number;
      playerId: string;
    }
  | {
      type: 'SNIPER3D_POSITIONS';
      positions: Array<{ id: Sniper3DUnitId; x: number; z: number; yaw: number }>;
      remainingMs: number;
    }
  | {
      type: 'SNIPER3D_SHOT_REQUEST';
      unitId: Sniper3DUnitId;
      targetPoint: { x: number; y: number; z: number };
      playerId: string;
    }
  | {
      type: 'SNIPER3D_SHOT_FIRED';
      shotEvent: Sniper3DShotEvent;
      nextState: Sniper3DMatchState;
    }
  | { type: 'SNIPER3D_STATE_SYNC'; state: Sniper3DMatchState }
  | { type: 'SNIPER3D_SKIP_REPOSITION'; playerId: string }
  | { type: 'SNIPER3D_REMATCH_READY'; playerId: string }
  // Bingo Pro (Custom Grid Edition) P2P messages (Host-Authoritative, strict privacy)
  | { type: 'BINGO_STATE_SYNC'; state: BingoPublicMatchState }
  | { type: 'BINGO_BOARD_READY'; playerId: string; board: number[] }
  | {
      type: 'BINGO_CALL_REQUEST';
      playerId: string;
      number: number;
      autoTimedOut?: boolean;
    }
  | {
      type: 'BINGO_REMATCH_REQUEST';
      playerId: string;
      action: 'play_again' | 'change_grid';
      rows?: BingoGridDim;
      cols?: BingoGridDim;
      playerCount?: BingoPlayerCount;
      timerEnabled?: boolean;
    };

export const CRICKET_QUICK_REACTIONS = [
  'Out next ball! 🎯',
  'What a 6! 🔥',
  'Nice ball 👏',
  '😂',
  'Close one! 😅',
  'GG!',
] as const;

export const SOCCER_QUICK_REACTIONS = [
  'What a goal! ⚽🔥',
  'Close post! 😱',
  'Great save! 🧤',
  '😂',
  'GG!',
] as const;

export const DOTS_QUICK_REACTIONS = [
  'Nice chain! 🔥',
  'Trapped you! 😈',
  'My box! 🟦',
  '😂',
  'GG!',
] as const;

export const BRICKS_QUICK_REACTIONS = [
  'Found a letter! 🧱🔥',
  'So close! 😱',
  'Empty brick! 😂',
  'Guessing it! 🧠',
  'GG!',
] as const;

export const LUDO_QUICK_REACTIONS = [
  'Six!! 🎲🔥',
  'Captured! 😂',
  'Safe star! ⭐',
  'Nooo! 😱',
  'GG!',
] as const;

export const SNIPER3D_QUICK_REACTIONS = [
  'Direct hit! 💥🎯',
  'Wall breached! 🧱',
  'I see you! 👀',
  'Close dodge! 🏃',
  'GG!',
] as const;

export const BINGO_QUICK_REACTIONS = [
  'Completed a line! ✨',
  'Picked that just in time! 🎯',
  'So close! 😱',
  'Nice call! 👏',
  'GG!',
] as const;

export const QUICK_REACTIONS = CRICKET_QUICK_REACTIONS;
