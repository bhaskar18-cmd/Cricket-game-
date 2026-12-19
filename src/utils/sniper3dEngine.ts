import {
  AIDifficulty,
  GameMode,
  GameTeamMode,
  Sniper3DMatchState,
  Sniper3DShotEvent,
  Sniper3DSoldierState,
  Sniper3DUnitId,
  TeamId,
  TeamPlayerSlot,
} from '../types/game';
import { buildTeamRosterPlayers } from './teamUtils';
import {
  BRICK_DEPTH,
  BRICK_GAP,
  BRICK_HEIGHT,
  BRICK_WIDTH,
  COVER_ZONE_HALF_X,
  ENEMY_WALL_Z,
  ENEMY_ZONE_Z_MAX,
  ENEMY_ZONE_Z_MIN,
  PLAYER_WALL_Z,
  PLAYER_ZONE_Z_MAX,
  PLAYER_ZONE_Z_MIN,
  WALL_COLS,
  WALL_ROWS,
  getBrickCenterX,
  getBrickCenterY,
} from './wallSniper3dModels';

export const SNIPER3D_REPOSITION_MS = 5000;
export const SNIPER3D_AI_TAKEOVER_MS = 2000;
export const SNIPER3D_MAX_HP = 2;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function brickIndex(row: 0 | 1, col: number): number {
  return row * WALL_COLS + col;
}

export function brickIdFrom(team: TeamId, row: 0 | 1, col: number): string {
  return `${team}-${row}-${col}`;
}

export function computeColumnCoverFromArray(bricks: boolean[], x: number): boolean {
  if (Math.abs(x) > (WALL_COLS * BRICK_WIDTH) / 2) return false;
  const col = clamp(
    Math.round(x / BRICK_WIDTH + (WALL_COLS - 1) / 2),
    0,
    WALL_COLS - 1
  );
  const bottom = bricks[brickIndex(0, col)] ?? false;
  const top = bricks[brickIndex(1, col)] ?? false;
  return bottom && top;
}

export function createInitialSniper3DState(params: {
  mode: GameMode;
  teamMode: GameTeamMode;
  teamSlots?: TeamPlayerSlot[];
  aiDifficulty: AIDifficulty;
  hostName: string;
  guestName: string;
  guestPeerId?: string | null;
}): Sniper3DMatchState {
  const bricksA = new Array<boolean>(WALL_COLS * WALL_ROWS).fill(true);
  const bricksB = new Array<boolean>(WALL_COLS * WALL_ROWS).fill(true);

  let soldiers: Sniper3DSoldierState[];

  if (params.teamMode === '1v1') {
    const isSolo = params.mode === 'solo';
    soldiers = [
      {
        id: 'A1',
        playerId: 'host',
        label: params.hostName || 'Player 1',
        shortTag: 'A1',
        team: 'A',
        slotIndex: 0,
        isAI: false,
        hp: SNIPER3D_MAX_HP,
        maxHp: SNIPER3D_MAX_HP,
        x: -2.2,
        z: 12.8,
        targetX: -2.2,
        targetZ: 12.8,
        yaw: Math.PI,
        shotsFired: 0,
        hits: 0,
        bricksDestroyed: 0,
        eliminations: 0,
      },
      {
        id: 'B1',
        playerId: isSolo ? 'ai-b1' : params.guestPeerId || 'guest',
        label: isSolo ? 'Ghost AI' : params.guestName || 'Opponent',
        shortTag: 'B1',
        team: 'B',
        slotIndex: 0,
        isAI: isSolo,
        hp: SNIPER3D_MAX_HP,
        maxHp: SNIPER3D_MAX_HP,
        x: 2.4,
        z: -12.8,
        targetX: 2.4,
        targetZ: -12.8,
        yaw: 0,
        shotsFired: 0,
        hits: 0,
        bricksDestroyed: 0,
        eliminations: 0,
      },
    ];
  } else {
    const roster = buildTeamRosterPlayers({
      mode: params.mode,
      slots: params.teamSlots,
      hostName: params.hostName,
      guestName: params.guestName,
    });

    const mapSpec: Array<{ id: Sniper3DUnitId; team: TeamId; slotIndex: 0 | 1; x: number; z: number; yaw: number }> = [
      { id: 'A1', team: 'A', slotIndex: 0, x: -3.4, z: 12.8, yaw: Math.PI },
      { id: 'B1', team: 'B', slotIndex: 0, x: 3.4, z: -12.8, yaw: 0 },
      { id: 'A2', team: 'A', slotIndex: 1, x: 3.8, z: 13.0, yaw: Math.PI },
      { id: 'B2', team: 'B', slotIndex: 1, x: -3.8, z: -13.0, yaw: 0 },
    ];

    soldiers = mapSpec.map((spec) => {
      const rp = roster.find(
        (p) => p.team === spec.team && p.slotIndex === spec.slotIndex
      )!;
      return {
        id: spec.id,
        playerId: rp.id,
        label: rp.name,
        shortTag: spec.id,
        team: spec.team,
        slotIndex: spec.slotIndex,
        isAI: rp.isAI,
        hp: SNIPER3D_MAX_HP,
        maxHp: SNIPER3D_MAX_HP,
        x: spec.x,
        z: spec.z,
        targetX: spec.x,
        targetZ: spec.z,
        yaw: spec.yaw,
        shotsFired: 0,
        hits: 0,
        bricksDestroyed: 0,
        eliminations: 0,
      };
    });
  }

  const baseState: Sniper3DMatchState = {
    mode: params.mode,
    teamMode: params.teamMode,
    aiDifficulty: params.aiDifficulty,
    hostName: params.teamMode === '2v2' ? 'Team A' : params.hostName || 'Player 1',
    guestName: params.teamMode === '2v2' ? 'Team B' : params.guestName || 'Opponent',
    phase: 'REPOSITION',
    soldiers,
    turnIndex: 0,
    repositionRemainingMs: SNIPER3D_REPOSITION_MS,
    aiTakeoverDeadlineMs: SNIPER3D_AI_TAKEOVER_MS,
    activeTurnOverridePlayerId: null,
    aiTakeoverPlayerId: null,
    bricksA,
    bricksB,
    radarShotMarks: [],
    lastShotEvent: null,
    bannerText: `Move behind cover! Next shooter: ${soldiers[0].label}`,
    bannerTone: 'cyan',
    winnerTeam: null,
    rematchReadyIds: [],
  };

  return pickSniper3DAiCoverTargets(baseState);
}

export function pickSniper3DAiCoverTargets(
  state: Sniper3DMatchState
): Sniper3DMatchState {
  const nextSoldiers = state.soldiers.map((s) => ({ ...s }));

  (['A', 'B'] as TeamId[]).forEach((team) => {
    const bricks = team === 'A' ? state.bricksA : state.bricksB;
    const zMin = team === 'A' ? PLAYER_ZONE_Z_MIN : ENEMY_ZONE_Z_MIN;
    const zMax = team === 'A' ? PLAYER_ZONE_Z_MAX : ENEMY_ZONE_Z_MAX;

    const colScores = Array.from({ length: WALL_COLS }, (_, col) => {
      const b0 = bricks[brickIndex(0, col)] ? 1 : 0;
      const b1 = bricks[brickIndex(1, col)] ? 1 : 0;
      return { col, score: b0 + b1 };
    });
    const bestScore = Math.max(...colScores.map((c) => c.score));
    const preferred = colScores
      .filter((c) => c.score >= Math.max(1, bestScore))
      .map((c) => c.col);
    const pool =
      preferred.length > 0
        ? preferred
        : Array.from({ length: WALL_COLS }, (_, i) => i);

    const usedXs = nextSoldiers
      .filter((s) => s.team === team && !s.isAI && s.hp > 0)
      .map((s) => s.x);

    nextSoldiers
      .filter((s) => s.team === team && s.isAI && s.hp > 0)
      .forEach((ai) => {
        const candidates = pool.filter((col) => {
          const cx = getBrickCenterX(col);
          return usedXs.every((ux) => Math.abs(ux - cx) > 2.0);
        });
        const pickPool = candidates.length > 0 ? candidates : pool;
        const chosenCol =
          pickPool[Math.floor(Math.random() * pickPool.length)];
        const tx = clamp(
          getBrickCenterX(chosenCol) + (Math.random() - 0.5) * 0.45,
          -COVER_ZONE_HALF_X,
          COVER_ZONE_HALF_X
        );
        const tz = lerp(zMin + 0.35, zMax - 0.5, Math.random());
        ai.targetX = tx;
        ai.targetZ = tz;
        usedXs.push(tx);
      });
  });

  return {
    ...state,
    soldiers: nextSoldiers,
  };
}

export function stepSniper3DAiReposition(
  state: Sniper3DMatchState,
  dtSec: number
): Sniper3DMatchState {
  if (state.phase !== 'REPOSITION') return state;

  const speed = 4.4;
  const nextSoldiers = state.soldiers.map((s) => {
    if (!s.isAI || s.hp <= 0) return s;
    const dx = s.targetX - s.x;
    const dz = s.targetZ - s.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.08) return s;
    const step = Math.min(dist, speed * dtSec);
    return {
      ...s,
      x: s.x + (dx / dist) * step,
      z: s.z + (dz / dist) * step,
    };
  });

  const nextRemaining = Math.max(0, state.repositionRemainingMs - dtSec * 1000);
  if (nextRemaining <= 0) {
    return enterSniper3DAimPhase({
      ...state,
      soldiers: nextSoldiers,
      repositionRemainingMs: 0,
    });
  }

  return {
    ...state,
    soldiers: nextSoldiers,
    repositionRemainingMs: nextRemaining,
  };
}

export function enterSniper3DAimPhase(
  state: Sniper3DMatchState
): Sniper3DMatchState {
  const active = state.soldiers[state.turnIndex] ?? state.soldiers[0];
  const isTeamA = active.team === 'A';
  return {
    ...state,
    phase: 'AIM_SHOOT',
    repositionRemainingMs: 0,
    aiTakeoverDeadlineMs: SNIPER3D_AI_TAKEOVER_MS,
    activeTurnOverridePlayerId: null,
    aiTakeoverPlayerId: null,
    bannerText: active.isAI
      ? `${active.label} scanning cover wall...`
      : `${active.label} aiming — drag to aim & tap FIRE`,
    bannerTone: isTeamA ? 'cyan' : 'purple',
  };
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function intersectRayAABB(
  origin: Vec3,
  dir: Vec3,
  min: Vec3,
  max: Vec3
): { t: number; point: Vec3 } | null {
  let tmin = -Infinity;
  let tmax = Infinity;

  const axes: Array<'x' | 'y' | 'z'> = ['x', 'y', 'z'];
  for (const axis of axes) {
    const o = origin[axis];
    const d = dir[axis];
    const bmin = min[axis];
    const bmax = max[axis];

    if (Math.abs(d) < 1e-7) {
      if (o < bmin || o > bmax) return null;
    } else {
      let t1 = (bmin - o) / d;
      let t2 = (bmax - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }

  if (tmax < 0) return null;
  const hitT = tmin >= 0 ? tmin : tmax;
  if (hitT <= 0.05) return null;

  return {
    t: hitT,
    point: {
      x: origin.x + dir.x * hitT,
      y: origin.y + dir.y * hitT,
      z: origin.z + dir.z * hitT,
    },
  };
}

export function chooseSniper3DAiAimPoint(
  state: Sniper3DMatchState,
  shooterId: Sniper3DUnitId
): Vec3 {
  const shooter = state.soldiers.find((s) => s.id === shooterId);
  if (!shooter) return { x: 0, y: 1.0, z: ENEMY_WALL_Z };

  const targetTeam: TeamId = shooter.team === 'A' ? 'B' : 'A';
  const targetBricks = targetTeam === 'B' ? state.bricksB : state.bricksA;
  const targetWallZ = targetTeam === 'B' ? ENEMY_WALL_Z : PLAYER_WALL_Z;
  const livingEnemies = state.soldiers.filter(
    (s) => s.team === targetTeam && s.hp > 0
  );

  // Check if any living enemy stands behind a column with top brick missing (exposed)
  const exposedEnemy = livingEnemies.find((enemy) => {
    const col = clamp(
      Math.round(enemy.x / BRICK_WIDTH + (WALL_COLS - 1) / 2),
      0,
      WALL_COLS - 1
    );
    return !targetBricks[brickIndex(1, col)];
  });

  const exposedHitChance = state.aiDifficulty === 'pro' ? 0.78 : 0.56;
  if (exposedEnemy && Math.random() < exposedHitChance) {
    return {
      x: exposedEnemy.x + (Math.random() - 0.5) * 0.28,
      y: 1.02,
      z: exposedEnemy.z,
    };
  }

  // Pro AI prefers columns near living enemies to breach cover directly in front of them
  const intactSlots: Array<{ row: 0 | 1; col: number }> = [];
  for (let row = 0 as 0 | 1; row < WALL_ROWS; row = (row + 1) as 0 | 1) {
    for (let col = 0; col < WALL_COLS; col++) {
      if (targetBricks[brickIndex(row, col)]) {
        intactSlots.push({ row, col });
      }
    }
  }

  if (intactSlots.length > 0) {
    if (
      state.aiDifficulty === 'pro' &&
      livingEnemies.length > 0 &&
      Math.random() < 0.72
    ) {
      const targetEnemy =
        livingEnemies[Math.floor(Math.random() * livingEnemies.length)];
      const nearCol = clamp(
        Math.round(targetEnemy.x / BRICK_WIDTH + (WALL_COLS - 1) / 2),
        0,
        WALL_COLS - 1
      );
      const nearIntact = intactSlots.filter(
        (slot) => Math.abs(slot.col - nearCol) <= 1
      );
      if (nearIntact.length > 0) {
        const chosen =
          nearIntact[Math.floor(Math.random() * nearIntact.length)];
        return {
          x: getBrickCenterX(chosen.col) + (Math.random() - 0.5) * 0.24,
          y: getBrickCenterY(chosen.row) + (Math.random() - 0.5) * 0.14,
          z: targetWallZ,
        };
      }
    }

    const chosen = intactSlots[Math.floor(Math.random() * intactSlots.length)];
    return {
      x: getBrickCenterX(chosen.col) + (Math.random() - 0.5) * 0.24,
      y: getBrickCenterY(chosen.row) + (Math.random() - 0.5) * 0.14,
      z: targetWallZ,
    };
  }

  if (livingEnemies.length > 0) {
    const target =
      livingEnemies[Math.floor(Math.random() * livingEnemies.length)];
    return { x: target.x, y: 1.0, z: target.z };
  }

  return { x: 0, y: 1.0, z: targetWallZ };
}

export function computeAuthoritativeSniperShot(
  state: Sniper3DMatchState,
  shooterId: Sniper3DUnitId,
  targetPoint: Vec3
): Sniper3DMatchState {
  if (state.phase !== 'AIM_SHOOT') return state;
  const shooter = state.soldiers.find((s) => s.id === shooterId);
  if (!shooter || shooter.hp <= 0) return state;

  const startPos: Vec3 = {
    x: shooter.x + (shooter.team === 'A' ? 0.16 : -0.16),
    y: 1.9,
    z: shooter.z + (shooter.team === 'A' ? -0.65 : 0.65),
  };

  const dx = targetPoint.x - startPos.x;
  const dy = targetPoint.y - startPos.y;
  const dz = targetPoint.z - startPos.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const dir: Vec3 = { x: dx / len, y: dy / len, z: dz / len };

  const targetTeam: TeamId = shooter.team === 'A' ? 'B' : 'A';
  const targetWallZ = targetTeam === 'B' ? ENEMY_WALL_Z : PLAYER_WALL_Z;
  const targetBricks =
    targetTeam === 'B' ? state.bricksB.slice() : state.bricksA.slice();
  const livingEnemies = state.soldiers.filter(
    (s) => s.team === targetTeam && s.hp > 0
  );

  // 1. Intersect intact bricks on target wall
  const brickHx = (BRICK_WIDTH - BRICK_GAP) / 2;
  const brickHy = (BRICK_HEIGHT - BRICK_GAP) / 2;
  const brickHz = BRICK_DEPTH / 2;

  let closestBrickHit: {
    t: number;
    point: Vec3;
    row: 0 | 1;
    col: number;
  } | null = null;

  for (let row = 0 as 0 | 1; row < WALL_ROWS; row = (row + 1) as 0 | 1) {
    for (let col = 0; col < WALL_COLS; col++) {
      if (!targetBricks[brickIndex(row, col)]) continue;
      const cx = getBrickCenterX(col);
      const cy = getBrickCenterY(row);
      const hit = intersectRayAABB(
        startPos,
        dir,
        { x: cx - brickHx, y: cy - brickHy, z: targetWallZ - brickHz },
        { x: cx + brickHx, y: cy + brickHy, z: targetWallZ + brickHz }
      );
      if (hit && (!closestBrickHit || hit.t < closestBrickHit.t)) {
        closestBrickHit = { t: hit.t, point: hit.point, row, col };
      }
    }
  }

  // 2. Intersect living enemy soldier hitboxes
  let closestSoldierHit: {
    t: number;
    point: Vec3;
    soldier: Sniper3DSoldierState;
  } | null = null;

  for (const enemy of livingEnemies) {
    const hit = intersectRayAABB(
      startPos,
      dir,
      { x: enemy.x - 0.72, y: 0.05, z: enemy.z - 0.68 },
      { x: enemy.x + 0.72, y: 1.9, z: enemy.z + 0.68 }
    );
    if (hit && (!closestSoldierHit || hit.t < closestSoldierHit.t)) {
      closestSoldierHit = { t: hit.t, point: hit.point, soldier: enemy };
    }
  }

  let hitBrickId: string | null = null;
  let hitBrickCol: number | null = null;
  let hitSoldier: Sniper3DSoldierState | null = null;
  let endPos: Vec3 = {
    x: startPos.x + dir.x * 34,
    y: Math.max(0.05, startPos.y + dir.y * 34),
    z: startPos.z + dir.z * 34,
  };

  if (closestBrickHit) {
    hitBrickId = brickIdFrom(targetTeam, closestBrickHit.row, closestBrickHit.col);
    hitBrickCol = closestBrickHit.col;
    targetBricks[brickIndex(closestBrickHit.row, closestBrickHit.col)] = false;
    endPos = closestBrickHit.point;

    // Brick-piercing check: shatter brick AND hit enemy behind it within +-1.1 X tolerance
    const colX = getBrickCenterX(closestBrickHit.col);
    let bestEnemy: Sniper3DSoldierState | null = closestSoldierHit?.soldier ?? null;
    if (!bestEnemy) {
      let bestDx = Infinity;
      for (const enemy of livingEnemies) {
        const tEnemy = Math.abs(dir.z) > 0.001 ? (enemy.z - startPos.z) / dir.z : -1;
        const rayX = tEnemy > 0 ? startPos.x + dir.x * tEnemy : closestBrickHit.point.x;
        const minDx = Math.min(
          Math.abs(enemy.x - colX),
          Math.abs(enemy.x - closestBrickHit.point.x),
          Math.abs(enemy.x - rayX)
        );
        if (minDx <= 1.1 && minDx < bestDx) {
          bestDx = minDx;
          bestEnemy = enemy;
        }
      }
    }
    hitSoldier = bestEnemy;
  } else if (closestSoldierHit) {
    hitSoldier = closestSoldierHit.soldier;
    endPos = closestSoldierHit.point;
  }

  const dist = Math.hypot(
    endPos.x - startPos.x,
    endPos.y - startPos.y,
    endPos.z - startPos.z
  );
  const duration = clamp(dist / 78, 0.14, 0.34);

  let hitSoldierNewHp: number | null = null;
  let eliminated = false;

  const nextSoldiers = state.soldiers.map((s) => {
    const copy = { ...s };
    if (copy.id === shooterId) {
      copy.shotsFired += 1;
      if (hitBrickId) copy.bricksDestroyed += 1;
      if (hitSoldier) {
        copy.hits += 1;
        if (hitSoldier.hp - 1 <= 0) {
          copy.eliminations += 1;
        }
      }
    }
    if (hitSoldier && copy.id === hitSoldier.id && copy.hp > 0) {
      copy.hp = Math.max(0, copy.hp - 1);
      hitSoldierNewHp = copy.hp;
      eliminated = copy.hp === 0;
    }
    return copy;
  });

  const markCol =
    hitBrickCol !== null
      ? hitBrickCol
      : clamp(
          Math.round(endPos.x / BRICK_WIDTH + (WALL_COLS - 1) / 2),
          0,
          WALL_COLS - 1
        );

  const nextShotSeq = (state.lastShotEvent?.seq ?? 0) + 1;
  const shotEvent: Sniper3DShotEvent = {
    seq: nextShotSeq,
    shooterId,
    targetTeam,
    startPos,
    endPos,
    duration,
    hitBrickId,
    hitBrickCol: markCol,
    hitSoldierId: hitSoldier ? hitSoldier.id : null,
    hitSoldierNewHp,
    eliminated,
  };

  let bannerText = `${shooter.label} shot missed through gap`;
  let bannerTone: Sniper3DMatchState['bannerTone'] =
    shooter.team === 'A' ? 'cyan' : 'purple';

  if (hitSoldier) {
    if (eliminated) {
      bannerText = `☠️ ${hitSoldier.label} ELIMINATED!`;
      bannerTone = 'rose';
    } else {
      bannerText = `💥 DIRECT HIT on ${hitSoldier.label}! (-1 HP)`;
      bannerTone = 'orange';
    }
  } else if (hitBrickId) {
    bannerText = `🧱 WALL BREACHED by ${shooter.label}`;
  }

  return {
    ...state,
    phase: 'BULLET_FLIGHT',
    soldiers: nextSoldiers,
    bricksA: targetTeam === 'A' ? targetBricks : state.bricksA,
    bricksB: targetTeam === 'B' ? targetBricks : state.bricksB,
    radarShotMarks: [
      ...state.radarShotMarks.slice(-11),
      { col: markCol, team: targetTeam, hit: Boolean(hitSoldier) },
    ],
    lastShotEvent: shotEvent,
    bannerText,
    bannerTone,
    activeTurnOverridePlayerId: null,
    aiTakeoverPlayerId: null,
  };
}

export function advanceSniper3DTurnOrFinish(
  state: Sniper3DMatchState
): Sniper3DMatchState {
  if (state.phase !== 'BULLET_FLIGHT') return state;

  const aliveA = state.soldiers.some((s) => s.team === 'A' && s.hp > 0);
  const aliveB = state.soldiers.some((s) => s.team === 'B' && s.hp > 0);

  if (!aliveB && aliveA) {
    return {
      ...state,
      phase: 'MATCH_OVER',
      winnerTeam: 'A',
      bannerText: 'Victory! Team A eliminated all targets.',
      bannerTone: 'cyan',
    };
  }
  if (!aliveA && aliveB) {
    return {
      ...state,
      phase: 'MATCH_OVER',
      winnerTeam: 'B',
      bannerText: 'Victory! Team B eliminated all targets.',
      bannerTone: 'rose',
    };
  }

  let nextTurnIndex = state.turnIndex;
  for (let offset = 1; offset <= state.soldiers.length; offset++) {
    const candidate = (state.turnIndex + offset) % state.soldiers.length;
    if (state.soldiers[candidate].hp > 0) {
      nextTurnIndex = candidate;
      break;
    }
  }

  const nextActive = state.soldiers[nextTurnIndex];
  const withReposition: Sniper3DMatchState = {
    ...state,
    phase: 'REPOSITION',
    turnIndex: nextTurnIndex,
    repositionRemainingMs: SNIPER3D_REPOSITION_MS,
    aiTakeoverDeadlineMs: SNIPER3D_AI_TAKEOVER_MS,
    activeTurnOverridePlayerId: null,
    aiTakeoverPlayerId: null,
    bannerText: `Move behind cover! Next shooter: ${nextActive?.label ?? ''}`,
    bannerTone: 'cyan',
  };

  return pickSniper3DAiCoverTargets(withReposition);
}
