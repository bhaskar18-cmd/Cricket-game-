import type {
  TestBrickRecord,
  TestMode,
  TestSoldierState,
  TestTeamId,
  TestUnitId,
} from '../types/ws3dTest';

export const WALL_COLS = 12;
export const WALL_ROWS = 2;
export const BRICK_W = 2.0;
export const BRICK_H = 1.35;
export const BRICK_D = 0.62;
export const BRICK_GAP = 0.04;
export const WALL_SPAN_X = WALL_COLS * BRICK_W; // 24m total wall span

export const WALL_Z_A = 10;
export const WALL_Z_B = -10;

export const TEAM_A_Z_MIN = 11.8;
export const TEAM_A_Z_MAX = 16.5;
export const TEAM_B_Z_MIN = -16.5;
export const TEAM_B_Z_MAX = -11.8;
export const LANE_X_LIMIT = 11;

export const SOLDIER_HIT_RADIUS = 0.72;
export const SOLDIER_HIT_HEIGHT = 1.9;
export const REPOSITION_DURATION_MS = 5000;
export const PARTNER_TAKEOVER_WINDOW_MS = 2000;
export const BULLET_SPEED_MPS = 68;
export const MOVE_SPEED_MPS = 6.2;

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getBrickWorldCenter(
  team: TestTeamId,
  row: number,
  col: number
): { x: number; y: number; z: number } {
  const x = -WALL_SPAN_X / 2 + BRICK_W * (col + 0.5);
  const y = BRICK_H * (row + 0.5); // row 0: 0..1.35, row 1: 1.35..2.7
  const z = team === 'A' ? WALL_Z_A : WALL_Z_B;
  return { x, y, z };
}

export function getColumnIndexFromX(x: number): number {
  const raw = Math.floor((x + WALL_SPAN_X / 2) / BRICK_W);
  return clamp(raw, 0, WALL_COLS - 1);
}

export function isPositionCoveredByWall(
  x: number,
  team: TestTeamId,
  bricks: TestBrickRecord[]
): boolean {
  const col = getColumnIndexFromX(x);
  const bottom = bricks.find((b) => b.team === team && b.col === col && b.row === 0);
  const top = bricks.find((b) => b.team === team && b.col === col && b.row === 1);
  // Fully covered behind intact column (both bottom and top bricks standing)
  return Boolean(bottom?.intact && top?.intact);
}

export function createInitialTestBricks(): TestBrickRecord[] {
  const list: TestBrickRecord[] = [];
  (['A', 'B'] as TestTeamId[]).forEach((team) => {
    for (let row = 0; row < WALL_ROWS; row++) {
      for (let col = 0; col < WALL_COLS; col++) {
        list.push({
          id: `${team}_${row}_${col}`,
          team,
          row,
          col,
          intact: true,
        });
      }
    }
  });
  return list;
}

export function createInitialTestUnits(mode: TestMode): TestSoldierState[] {
  if (mode === '1v1') {
    return [
      {
        id: 'A1',
        label: 'You',
        shortTag: 'YOU',
        team: 'A',
        isAI: false,
        hp: 2,
        maxHp: 2,
        x: -2.0,
        z: 12.8,
        targetX: -2.0,
        targetZ: 12.8,
        yaw: Math.PI,
        shotsFired: 0,
        hits: 0,
        bricksDestroyed: 0,
        eliminations: 0,
      },
      {
        id: 'B1',
        label: 'Enemy Sniper',
        shortTag: 'B1',
        team: 'B',
        isAI: true,
        hp: 2,
        maxHp: 2,
        x: 3.0,
        z: -12.8,
        targetX: 3.0,
        targetZ: -12.8,
        yaw: 0,
        shotsFired: 0,
        hits: 0,
        bricksDestroyed: 0,
        eliminations: 0,
      },
    ];
  }

  return [
    {
      id: 'A1',
      label: 'You',
      shortTag: 'YOU',
      team: 'A',
      isAI: false,
      hp: 2,
      maxHp: 2,
      x: -5.0,
      z: 12.8,
      targetX: -5.0,
      targetZ: 12.8,
      yaw: Math.PI,
      shotsFired: 0,
      hits: 0,
      bricksDestroyed: 0,
      eliminations: 0,
    },
    {
      id: 'A2',
      label: 'Wingman AI',
      shortTag: 'A2',
      team: 'A',
      isAI: true,
      hp: 2,
      maxHp: 2,
      x: 5.0,
      z: 13.0,
      targetX: 5.0,
      targetZ: 13.0,
      yaw: Math.PI,
      shotsFired: 0,
      hits: 0,
      bricksDestroyed: 0,
      eliminations: 0,
    },
    {
      id: 'B1',
      label: 'Crimson Lead',
      shortTag: 'B1',
      team: 'B',
      isAI: true,
      hp: 2,
      maxHp: 2,
      x: -4.0,
      z: -12.8,
      targetX: -4.0,
      targetZ: -12.8,
      yaw: 0,
      shotsFired: 0,
      hits: 0,
      bricksDestroyed: 0,
      eliminations: 0,
    },
    {
      id: 'B2',
      label: 'Crimson Scout',
      shortTag: 'B2',
      team: 'B',
      isAI: true,
      hp: 2,
      maxHp: 2,
      x: 5.5,
      z: -13.0,
      targetX: 5.5,
      targetZ: -13.0,
      yaw: 0,
      shotsFired: 0,
      hits: 0,
      bricksDestroyed: 0,
      eliminations: 0,
    },
  ];
}

export function getNextTurnUnitId(
  currentId: TestUnitId,
  mode: TestMode,
  units: TestSoldierState[]
): TestUnitId {
  const order: TestUnitId[] =
    mode === '1v1' ? ['A1', 'B1'] : ['A1', 'B1', 'A2', 'B2'];
  const startIdx = Math.max(0, order.indexOf(currentId));
  for (let offset = 1; offset <= order.length; offset++) {
    const candidate = order[(startIdx + offset) % order.length];
    const unit = units.find((u) => u.id === candidate);
    if (unit && unit.hp > 0) {
      return candidate;
    }
  }
  return currentId;
}

export function computeEnemyVisibility(
  enemy: TestSoldierState,
  bricks: TestBrickRecord[],
  phaseOver: boolean
): boolean {
  if (enemy.hp <= 0) return false;
  if (phaseOver) return true;
  // Fog of war: hidden while both bricks in enemy's column are intact; exposed if any breach exists in that column
  return !isPositionCoveredByWall(enemy.x, enemy.team, bricks);
}

export function chooseAiRepositionTarget(
  unit: TestSoldierState,
  allUnits: TestSoldierState[],
  bricks: TestBrickRecord[]
): { x: number; z: number } {
  const intactCols: number[] = [];
  for (let col = 0; col < WALL_COLS; col++) {
    const b0 = bricks.find((b) => b.team === unit.team && b.col === col && b.row === 0);
    const b1 = bricks.find((b) => b.team === unit.team && b.col === col && b.row === 1);
    if (b0?.intact && b1?.intact) {
      intactCols.push(col);
    }
  }

  const allies = allUnits.filter(
    (u) => u.team === unit.team && u.id !== unit.id && u.hp > 0
  );

  // Pick an intact column that isn't right on top of a teammate
  const pool =
    intactCols.length > 0
      ? intactCols
      : Array.from({ length: WALL_COLS }, (_, idx) => idx);

  let bestCol = pool[Math.floor(Math.random() * pool.length)];
  let bestScore = -999;

  for (let attempt = 0; attempt < 6; attempt++) {
    const candidateCol = pool[Math.floor(Math.random() * pool.length)];
    const cx = -WALL_SPAN_X / 2 + BRICK_W * (candidateCol + 0.5);
    const distFromSelf = Math.abs(cx - unit.x);
    const minAllyDist =
      allies.length > 0
        ? Math.min(...allies.map((a) => Math.abs(cx - a.x)))
        : 8;
    const score =
      (minAllyDist > 2.4 ? 10 : -8) +
      (distFromSelf > 1.8 && distFromSelf < 7.5 ? 5 : 1) +
      Math.random() * 3;
    if (score > bestScore) {
      bestScore = score;
      bestCol = candidateCol;
    }
  }

  const targetX = clamp(
    -WALL_SPAN_X / 2 + BRICK_W * (bestCol + 0.5) + (Math.random() - 0.5) * 0.45,
    -LANE_X_LIMIT,
    LANE_X_LIMIT
  );
  const zRange =
    unit.team === 'A'
      ? [TEAM_A_Z_MIN + 0.45, TEAM_A_Z_MIN + 2.2]
      : [TEAM_B_Z_MAX - 2.2, TEAM_B_Z_MAX - 0.45];
  const targetZ = zRange[0] + Math.random() * (zRange[1] - zRange[0]);

  return { x: targetX, z: targetZ };
}

export function chooseAiAimTarget(
  shooter: TestSoldierState,
  allUnits: TestSoldierState[],
  bricks: TestBrickRecord[]
): { x: number; y: number; z: number } {
  const enemyTeam: TestTeamId = shooter.team === 'A' ? 'B' : 'A';
  const liveEnemies = allUnits.filter(
    (u) => u.team === enemyTeam && u.hp > 0
  );
  if (liveEnemies.length === 0) {
    return { x: 0, y: 1.35, z: enemyTeam === 'B' ? WALL_Z_B : WALL_Z_A };
  }

  // Prefer an enemy visible through an existing breach
  const exposedEnemy = liveEnemies.find(
    (e) => !isPositionCoveredByWall(e.x, enemyTeam, bricks)
  );
  const targetEnemy =
    exposedEnemy ?? liveEnemies[Math.floor(Math.random() * liveEnemies.length)];

  // If exposed, AI fires accurately through the gap; if hidden, AI shoots toward enemy's general cover zone (with tactical uncertainty)
  if (exposedEnemy) {
    return {
      x: targetEnemy.x + (Math.random() - 0.5) * 0.65,
      y: 1.05 + Math.random() * 0.4,
      z: targetEnemy.z,
    };
  }

  const spread = shooter.team === 'A' ? 2.2 : 2.8;
  const wallZ = enemyTeam === 'B' ? WALL_Z_B : WALL_Z_A;
  const targetRow = Math.random() < 0.65 ? 1 : 0;
  return {
    x: clamp(targetEnemy.x + (Math.random() - 0.5) * spread, -LANE_X_LIMIT, LANE_X_LIMIT),
    y: BRICK_H * (targetRow + 0.5),
    z: wallZ,
  };
}
