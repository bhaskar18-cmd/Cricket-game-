export type TestMode = '1v1' | '2v2';
export type TestTeamId = 'A' | 'B';
export type TestUnitId = 'A1' | 'A2' | 'B1' | 'B2';

export type TestPhase =
  | 'SETUP'
  | 'REPOSITION'
  | 'AIM_SHOOT'
  | 'BULLET_FLIGHT'
  | 'MATCH_OVER';

export interface TestSoldierState {
  id: TestUnitId;
  label: string;
  shortTag: string;
  team: TestTeamId;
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

export interface TestBrickRecord {
  id: string;
  team: TestTeamId;
  row: number; // 0 (bottom) or 1 (top)
  col: number; // 0..11
  intact: boolean;
}

export interface TestProjectedHitMarker {
  id: number;
  screenX: number;
  screenY: number;
  text: string;
  subtext?: string;
  tone: 'hit' | 'eliminated' | 'breach';
}

export interface TestRadarShotMark {
  col: number;
  team: TestTeamId;
  hit: boolean;
}

export interface TestRadarState {
  wallACols: number[];
  wallBCols: number[];
  teamAPositions: { id: TestUnitId; nx: number; nz: number; hp: number }[];
  shotMarks: TestRadarShotMark[];
  revealedEnemies: { id: TestUnitId; nx: number; nz: number; hp: number }[];
}

export interface TestHudSnapshot {
  phase: TestPhase;
  roundNumber: number;
  repositionRemainingMs: number;
  activeShooterId: TestUnitId;
  partnerCountdownMs: number;
  partnerTakeoverActive: boolean;
  partnerPlayerControlled: boolean;
  units: TestSoldierState[];
  shotsFiredTeamA: number;
  hitsTeamA: number;
  bricksBreachedTeamA: number;
  totalBricksRemainingA: number;
  totalBricksRemainingB: number;
  bannerText: string;
  bannerTone: 'cyan' | 'crimson' | 'amber';
  winner: TestTeamId | null;
  hasAimTarget: boolean;
  aimingAtEnemyWall: boolean;
  playerCovered: boolean;
  radar: TestRadarState;
}
