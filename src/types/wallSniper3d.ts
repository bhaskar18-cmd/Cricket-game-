export type GameMode3D = '1v1' | '2v2';
export type TeamId3D = 'A' | 'B';
export type UnitId3D = 'A1' | 'A2' | 'B1' | 'B2';

export type GamePhase3D =
  | 'SETUP'
  | 'REPOSITION'
  | 'AIM_SHOOT'
  | 'BULLET_FLIGHT'
  | 'MATCH_OVER';

export interface SoldierState3D {
  id: UnitId3D;
  label: string;
  shortTag: string;
  team: TeamId3D;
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

export interface BrickRecord3D {
  id: string;
  team: TeamId3D;
  row: number; // 0 (bottom) or 1 (top)
  col: number; // 0..11
  intact: boolean;
}

export interface ProjectedHitMarker {
  id: number;
  screenX: number;
  screenY: number;
  text: string;
  subtext?: string;
  tone: 'hit' | 'eliminated' | 'breach';
}

export interface RadarShotMark {
  col: number; // 0..11
  team: TeamId3D; // wall that was hit ('A' or 'B')
  hit: boolean;
}

export interface RadarState3D {
  wallACols: number[]; // length 12, values 0|1|2 intact bricks
  wallBCols: number[]; // length 12, values 0|1|2 intact bricks
  teamAPositions: { id: UnitId3D; nx: number; nz: number; hp: number }[];
  shotMarks: RadarShotMark[];
  revealedEnemies: { id: UnitId3D; nx: number; nz: number; hp: number }[];
}

export interface HudSnapshot3D {
  phase: GamePhase3D;
  repositionRemainingMs: number;
  activeShooterId: UnitId3D;
  partnerCountdownMs: number;
  partnerTakeoverActive: boolean;
  units: SoldierState3D[];
  totalBricksDestroyedByA: number;
  totalBricksRemainingB: number;
  totalBricksRemainingA: number;
  bannerText: string;
  bannerTone: 'cyan' | 'purple' | 'orange' | 'rose';
  winner: TeamId3D | null;
  hasAimTarget: boolean;
  aimingAtEnemyWall: boolean;
  playerCovered: boolean;
  radar: RadarState3D;
}

export interface WallSniper3DConfig {
  mode: GameMode3D;
}
