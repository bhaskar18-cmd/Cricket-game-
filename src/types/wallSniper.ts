export type WallSniperMode = '1v1' | '2v2';
export type WallSize = 8 | 10;
export type HealthMode = 1 | 2;

export type TeamId = 'A' | 'B';
export type UnitId = 'A1' | 'A2' | 'B1' | 'B2';

export type MatchPhase =
  | 'SETUP'
  | 'HIDING'
  | 'COMBAT'
  | 'RELOCATING_PLAYER'
  | 'MATCH_OVER';

export type PanelStatus = 'intact' | 'cleared' | 'eliminated';

export interface CoverPanel {
  slot: number; // 1..8 or 1..10
  status: PanelStatus;
  eliminatedUnitId?: UnitId;
  lastEventTick?: number;
}

export interface SniperUnit {
  id: UnitId;
  label: string;
  shortTag: string;
  team: TeamId;
  isAI: boolean;
  hp: number;
  maxHp: number;
  slot: number | null; // 1..wallSize
  shotsFired: number;
  hits: number;
  eliminations: number;
}

export type ShotOutcome = 'miss' | 'hit' | 'eliminated';

export interface ShotFeedback {
  id: number;
  shooterId: UnitId;
  shooterLabel: string;
  targetTeam: TeamId;
  targetSlot: number;
  outcome: ShotOutcome;
  victimId?: UnitId;
  victimLabel?: string;
  message: string;
}

export interface WallSniperConfig {
  mode: WallSniperMode;
  wallSize: WallSize;
  maxHp: HealthMode;
}
