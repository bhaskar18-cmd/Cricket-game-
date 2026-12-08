import {
  AIDifficulty,
  GameMode,
  GameTeamMode,
  PlayerSide,
  SoccerBall,
  SoccerMatchState,
  SoccerPuck,
  SoccerTargetGoals,
  TeamPlayerSlot,
} from '../types/game';
import {
  buildTeamRosterPlayers,
  getPlayerAtTurnSlot,
  getTurnSideForSlot,
} from './teamUtils';

export const PITCH_W = 360;
export const PITCH_H = 540;
export const WALL_PAD = 12;
export const GOAL_DEPTH = 28;
export const GOAL_WIDTH = 96; // ~26.7% of total pitch width (360px)
export const GOAL_LEFT = (PITCH_W - GOAL_WIDTH) / 2; // 132
export const GOAL_RIGHT = (PITCH_W + GOAL_WIDTH) / 2; // 228
export const POST_RADIUS = 7;
export const PUCK_RADIUS = 17;
export const BALL_RADIUS = 12;
export const PUCK_MASS = 2.2;
export const BALL_MASS = 1.0;
export const MAX_LAUNCH_SPEED = 17.5;
export const MAX_DRAG_DIST = 92;

export function createKickoffFormation(): { pucks: SoccerPuck[]; ball: SoccerBall } {
  const hostPucks: SoccerPuck[] = [
    { id: 0, side: 'host', jersey: 1, x: 180, y: 490, vx: 0, vy: 0 },
    { id: 1, side: 'host', jersey: 2, x: 112, y: 422, vx: 0, vy: 0 },
    { id: 2, side: 'host', jersey: 3, x: 248, y: 422, vx: 0, vy: 0 },
    { id: 3, side: 'host', jersey: 4, x: 132, y: 332, vx: 0, vy: 0 },
    { id: 4, side: 'host', jersey: 5, x: 228, y: 332, vx: 0, vy: 0 },
  ];

  const guestPucks: SoccerPuck[] = [
    { id: 5, side: 'guest', jersey: 1, x: 180, y: 50, vx: 0, vy: 0 },
    { id: 6, side: 'guest', jersey: 2, x: 112, y: 118, vx: 0, vy: 0 },
    { id: 7, side: 'guest', jersey: 3, x: 248, y: 118, vx: 0, vy: 0 },
    { id: 8, side: 'guest', jersey: 4, x: 132, y: 208, vx: 0, vy: 0 },
    { id: 9, side: 'guest', jersey: 5, x: 228, y: 208, vx: 0, vy: 0 },
  ];

  return {
    pucks: [...hostPucks, ...guestPucks],
    ball: { x: 180, y: 270, vx: 0, vy: 0 },
  };
}

export function createInitialSoccerState(params: {
  mode: GameMode;
  teamMode?: GameTeamMode;
  teamSlots?: TeamPlayerSlot[];
  aiDifficulty: AIDifficulty;
  targetGoals: SoccerTargetGoals;
  hostName: string;
  guestName: string;
  firstTurnSide?: PlayerSide;
}): SoccerMatchState {
  const { pucks, ball } = createKickoffFormation();
  const teamMode: GameTeamMode = params.teamMode ?? '1v1';
  const teamPlayers =
    teamMode === '2v2'
      ? buildTeamRosterPlayers({
          mode: params.mode,
          slots: params.teamSlots,
          hostName: params.hostName,
          guestName: params.guestName,
        })
      : undefined;
  const firstTurn = params.firstTurnSide ?? 'host';
  const turnSlotIndex = firstTurn === 'guest' ? 1 : 0;
  const turnSide = teamMode === '2v2' ? getTurnSideForSlot(turnSlotIndex) : firstTurn;
  const activePlayer =
    teamMode === '2v2' ? getPlayerAtTurnSlot(teamPlayers, turnSlotIndex) : undefined;

  return {
    mode: params.mode,
    teamMode,
    teamPlayers,
    turnSlotIndex,
    activeTurnPlayerId: activePlayer?.id,
    aiTakeoverPlayerId: null,
    rematchReadyIds: [],
    aiDifficulty: params.aiDifficulty,
    targetGoals: params.targetGoals,
    hostName: teamMode === '2v2' ? 'Team A' : params.hostName,
    guestName: teamMode === '2v2' ? 'Team B' : params.guestName,
    hostScore: 0,
    guestScore: 0,
    turnSide,
    phase: 'AIMING',
    shotCount: 0,
    lastGoalBy: null,
    winnerSide: null,
    pucks,
    ball,
    hostRematchReady: false,
    guestRematchReady: false,
  };
}

const GOALPOSTS = [
  { x: GOAL_LEFT, y: GOAL_DEPTH },
  { x: GOAL_RIGHT, y: GOAL_DEPTH },
  { x: GOAL_LEFT, y: PITCH_H - GOAL_DEPTH },
  { x: GOAL_RIGHT, y: PITCH_H - GOAL_DEPTH },
];

export interface StepResult {
  allStopped: boolean;
  goalScoredBy: PlayerSide | null;
  puckCollision: boolean;
  postCollision: boolean;
}

function resolveCirclePair(
  a: { x: number; y: number; vx: number; vy: number },
  rA: number,
  mA: number,
  b: { x: number; y: number; vx: number; vy: number },
  rB: number,
  mB: number,
  restitution: number
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const minDist = rA + rB;

  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq) || 0.001;
  const nx = dx / dist;
  const ny = dy / dist;

  // Separate overlap proportional to inverse mass
  const invMA = 1 / mA;
  const invMB = 1 / mB;
  const invSum = invMA + invMB;
  const overlap = minDist - dist;

  a.x -= nx * overlap * (invMA / invSum);
  a.y -= ny * overlap * (invMA / invSum);
  b.x += nx * overlap * (invMB / invSum);
  b.y += ny * overlap * (invMB / invSum);

  // Relative velocity along normal
  const rvx = b.vx - a.vx;
  const rvy = b.vy - a.vy;
  const velAlongNormal = rvx * nx + rvy * ny;

  if (velAlongNormal > 0) return true;

  const j = (-(1 + restitution) * velAlongNormal) / invSum;
  const impulseX = j * nx;
  const impulseY = j * ny;

  a.vx -= impulseX * invMA;
  a.vy -= impulseY * invMA;
  b.vx += impulseX * invMB;
  b.vy += impulseY * invMB;

  return true;
}

function bouncePuckOffBounds(p: SoccerPuck): boolean {
  let hitPost = false;
  const minX = WALL_PAD + PUCK_RADIUS;
  const maxX = PITCH_W - WALL_PAD - PUCK_RADIUS;
  const minY = GOAL_DEPTH + PUCK_RADIUS;
  const maxY = PITCH_H - GOAL_DEPTH - PUCK_RADIUS;

  if (p.x < minX) {
    p.x = minX;
    p.vx = Math.abs(p.vx) * 0.82;
  } else if (p.x > maxX) {
    p.x = maxX;
    p.vx = -Math.abs(p.vx) * 0.82;
  }

  if (p.y < minY) {
    p.y = minY;
    p.vy = Math.abs(p.vy) * 0.82;
  } else if (p.y > maxY) {
    p.y = maxY;
    p.vy = -Math.abs(p.vy) * 0.82;
  }

  for (const post of GOALPOSTS) {
    const dx = p.x - post.x;
    const dy = p.y - post.y;
    const minDist = PUCK_RADIUS + POST_RADIUS;
    const dSq = dx * dx + dy * dy;
    if (dSq < minDist * minDist) {
      const dist = Math.sqrt(dSq) || 0.001;
      const nx = dx / dist;
      const ny = dy / dist;
      p.x = post.x + nx * minDist;
      p.y = post.y + ny * minDist;
      const dot = p.vx * nx + p.vy * ny;
      if (dot < 0) {
        p.vx -= 1.82 * dot * nx;
        p.vy -= 1.82 * dot * ny;
        hitPost = true;
      }
    }
  }

  return hitPost;
}

function bounceBallOffBounds(ball: SoccerBall): { hitPost: boolean; goalBy: PlayerSide | null } {
  let hitPost = false;
  let goalBy: PlayerSide | null = null;

  // Goalpost circular collisions
  for (const post of GOALPOSTS) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const minDist = BALL_RADIUS + POST_RADIUS;
    const dSq = dx * dx + dy * dy;
    if (dSq < minDist * minDist) {
      const dist = Math.sqrt(dSq) || 0.001;
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = post.x + nx * minDist;
      ball.y = post.y + ny * minDist;
      const dot = ball.vx * nx + ball.vy * ny;
      if (dot < 0) {
        ball.vx -= 1.88 * dot * nx;
        ball.vy -= 1.88 * dot * ny;
        hitPost = true;
      }
    }
  }

  // Side walls
  const minX = WALL_PAD + BALL_RADIUS;
  const maxX = PITCH_W - WALL_PAD - BALL_RADIUS;
  if (ball.x < minX) {
    ball.x = minX;
    ball.vx = Math.abs(ball.vx) * 0.86;
  } else if (ball.x > maxX) {
    ball.x = maxX;
    ball.vx = -Math.abs(ball.vx) * 0.86;
  }

  const inGoalMouthX = ball.x > GOAL_LEFT && ball.x < GOAL_RIGHT;

  // Top goal / line
  if (ball.y < GOAL_DEPTH + BALL_RADIUS) {
    if (inGoalMouthX) {
      if (ball.y <= GOAL_DEPTH - BALL_RADIUS * 0.45) {
        goalBy = 'host'; // Host attacks top goal
      }
      // Keep inside net side walls & back net
      if (ball.x < GOAL_LEFT + BALL_RADIUS) {
        ball.x = GOAL_LEFT + BALL_RADIUS;
        ball.vx = Math.abs(ball.vx) * 0.6;
      } else if (ball.x > GOAL_RIGHT - BALL_RADIUS) {
        ball.x = GOAL_RIGHT - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx) * 0.6;
      }
      if (ball.y < 4 + BALL_RADIUS) {
        ball.y = 4 + BALL_RADIUS;
        ball.vy = Math.abs(ball.vy) * 0.45;
      }
    } else {
      ball.y = GOAL_DEPTH + BALL_RADIUS;
      ball.vy = Math.abs(ball.vy) * 0.86;
    }
  }

  // Bottom goal / line
  if (ball.y > PITCH_H - GOAL_DEPTH - BALL_RADIUS) {
    if (inGoalMouthX) {
      if (ball.y >= PITCH_H - GOAL_DEPTH + BALL_RADIUS * 0.45) {
        goalBy = 'guest'; // Guest attacks bottom goal
      }
      if (ball.x < GOAL_LEFT + BALL_RADIUS) {
        ball.x = GOAL_LEFT + BALL_RADIUS;
        ball.vx = Math.abs(ball.vx) * 0.6;
      } else if (ball.x > GOAL_RIGHT - BALL_RADIUS) {
        ball.x = GOAL_RIGHT - BALL_RADIUS;
        ball.vx = -Math.abs(ball.vx) * 0.6;
      }
      if (ball.y > PITCH_H - 4 - BALL_RADIUS) {
        ball.y = PITCH_H - 4 - BALL_RADIUS;
        ball.vy = -Math.abs(ball.vy) * 0.45;
      }
    } else {
      ball.y = PITCH_H - GOAL_DEPTH - BALL_RADIUS;
      ball.vy = -Math.abs(ball.vy) * 0.86;
    }
  }

  return { hitPost, goalBy };
}

/**
 * Advances the simulation by one 60fps frame (sub-stepped 3x for accurate collisions).
 */
export function stepSoccerPhysics(
  pucks: SoccerPuck[],
  ball: SoccerBall
): StepResult {
  const SUB_STEPS = 3;
  const subFrictionPuck = Math.pow(0.984, 1 / SUB_STEPS);
  const subFrictionBall = Math.pow(0.989, 1 / SUB_STEPS);

  let puckCollision = false;
  let postCollision = false;
  let goalScoredBy: PlayerSide | null = null;

  for (let s = 0; s < SUB_STEPS; s++) {
    for (const p of pucks) {
      p.x += p.vx / SUB_STEPS;
      p.y += p.vy / SUB_STEPS;
      p.vx *= subFrictionPuck;
      p.vy *= subFrictionPuck;
    }

    ball.x += ball.vx / SUB_STEPS;
    ball.y += ball.vy / SUB_STEPS;
    ball.vx *= subFrictionBall;
    ball.vy *= subFrictionBall;

    // Puck vs Puck collisions
    for (let i = 0; i < pucks.length; i++) {
      for (let j = i + 1; j < pucks.length; j++) {
        if (
          resolveCirclePair(
            pucks[i],
            PUCK_RADIUS,
            PUCK_MASS,
            pucks[j],
            PUCK_RADIUS,
            PUCK_MASS,
            0.86
          )
        ) {
          if (
            Math.hypot(pucks[i].vx - pucks[j].vx, pucks[i].vy - pucks[j].vy) > 0.6
          ) {
            puckCollision = true;
          }
        }
      }
    }

    // Puck vs Ball collisions
    for (let i = 0; i < pucks.length; i++) {
      if (
        resolveCirclePair(
          pucks[i],
          PUCK_RADIUS,
          PUCK_MASS,
          ball,
          BALL_RADIUS,
          BALL_MASS,
          0.91
        )
      ) {
        if (Math.hypot(pucks[i].vx - ball.vx, pucks[i].vy - ball.vy) > 0.5) {
          puckCollision = true;
        }
      }
    }

    // Wall & Goalpost collisions
    for (const p of pucks) {
      if (bouncePuckOffBounds(p)) postCollision = true;
    }

    const ballBounds = bounceBallOffBounds(ball);
    if (ballBounds.hitPost) postCollision = true;
    if (ballBounds.goalBy && !goalScoredBy) {
      goalScoredBy = ballBounds.goalBy;
    }
  }

  let allStopped = true;
  for (const p of pucks) {
    const speed = Math.hypot(p.vx, p.vy);
    if (speed < 0.08) {
      p.vx = 0;
      p.vy = 0;
    } else {
      allStopped = false;
    }
  }

  const ballSpeed = Math.hypot(ball.vx, ball.vy);
  if (ballSpeed < 0.08) {
    ball.vx = 0;
    ball.vy = 0;
  } else {
    allStopped = false;
  }

  return {
    allStopped,
    goalScoredBy,
    puckCollision,
    postCollision,
  };
}

/**
 * Smart AI shot calculator for Solo vs. Smart AI Flick Soccer.
 * Evaluates clear shot lines from AI pucks ('guest', attacking bottom goal y = 514).
 */
export function chooseAISoccerShot(
  pucks: SoccerPuck[],
  ball: SoccerBall,
  difficulty: AIDifficulty,
  side: PlayerSide = 'guest'
): { puckIndex: number; vx: number; vy: number } {
  const aiPucks = pucks
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.side === side);

  // Target opponent goal inside narrower posts (host attacks top goal, guest attacks bottom goal)
  const innerLeft = GOAL_LEFT + POST_RADIUS + BALL_RADIUS + 2;
  const innerRight = GOAL_RIGHT - POST_RADIUS - BALL_RADIUS - 2;
  const targetY =
    side === 'host' ? GOAL_DEPTH - 10 : PITCH_H - GOAL_DEPTH + 10;
  const targetSpots =
    difficulty === 'pro'
      ? [
          { x: PITCH_W / 2, y: targetY },
          { x: innerLeft, y: targetY },
          { x: innerRight, y: targetY },
        ]
      : [{ x: PITCH_W / 2, y: targetY }];

  let bestScore = -Infinity;
  let bestChoice = {
    puckIndex: aiPucks[0]?.idx ?? 0,
    vx: 0,
    vy: side === 'host' ? -8 : 8,
  };

  for (const target of targetSpots) {
    // Direction from ball to goal target
    const bdx = target.x - ball.x;
    const bdy = target.y - ball.y;
    const bDist = Math.hypot(bdx, bdy) || 1;
    const bDirX = bdx / bDist;
    const bDirY = bdy / bDist;

    // Ideal contact point just behind the ball along goal line
    const contactDist = PUCK_RADIUS + BALL_RADIUS - 2;
    const aimPointX = ball.x - bDirX * contactDist;
    const aimPointY = ball.y - bDirY * contactDist;

    for (const { p, idx } of aiPucks) {
      const sdx = aimPointX - p.x;
      const sdy = aimPointY - p.y;
      const sDist = Math.hypot(sdx, sdy) || 1;
      const sDirX = sdx / sDist;
      const sDirY = sdy / sDist;

      // Alignment dot product between shot vector and ball-to-goal vector
      const alignment = sDirX * bDirX + sDirY * bDirY;

      // Check if any other puck blocks the path between p and aimPoint
      let blockedPenalty = 0;
      for (let k = 0; k < pucks.length; k++) {
        if (k === idx) continue;
        const other = pucks[k];
        const odx = other.x - p.x;
        const ody = other.y - p.y;
        const proj = odx * sDirX + ody * sDirY;
        if (proj > 0 && proj < sDist) {
          const perpDist = Math.abs(odx * -sDirY + ody * sDirX);
          if (perpDist < PUCK_RADIUS * 1.9) {
            blockedPenalty += 1.8;
          }
        }
      }

      // Bonus for shooting toward opponent goal and shorter cleaner shots
      let score = alignment * 3.2 - sDist * 0.0045 - blockedPenalty;

      // Defensive urgency: if ball is near AI's own goal, prioritize clearing it away
      if (
        side === 'guest'
          ? ball.y < 145 && p.y < ball.y + 15
          : ball.y > PITCH_H - 145 && p.y > ball.y - 15
      ) {
        score += 1.4;
      }

      if (score > bestScore) {
        bestScore = score;
        const basePower =
          difficulty === 'pro'
            ? Math.min(MAX_LAUNCH_SPEED, Math.max(10.5, sDist * 0.065 + 7.5))
            : Math.min(MAX_LAUNCH_SPEED * 0.9, Math.max(8.5, sDist * 0.055 + 6.5));

        const angle = Math.atan2(sDirY, sDirX);
        const jitter =
          difficulty === 'pro'
            ? (Math.random() - 0.5) * 0.055
            : (Math.random() - 0.5) * 0.22;

        bestChoice = {
          puckIndex: idx,
          vx: Math.cos(angle + jitter) * basePower,
          vy: Math.sin(angle + jitter) * basePower,
        };
      }
    }
  }

  return bestChoice;
}
