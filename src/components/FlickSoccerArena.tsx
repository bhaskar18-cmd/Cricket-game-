import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Home,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ActiveGame,
  ChatMessage,
  ConnectionStatus,
  PlayerSide,
  SOCCER_QUICK_REACTIONS,
  SoccerBall,
  SoccerMatchState,
  SoccerPuck,
} from '../types/game';
import {
  BALL_RADIUS,
  chooseAISoccerShot,
  GOAL_DEPTH,
  GOAL_LEFT,
  GOAL_RIGHT,
  MAX_DRAG_DIST,
  MAX_LAUNCH_SPEED,
  PITCH_H,
  PITCH_W,
  POST_RADIUS,
  PUCK_RADIUS,
  stepSoccerPhysics,
  WALL_PAD,
} from '../utils/soccerPhysics';
import { soundEngine } from '../utils/sound';
import {
  getLocalTeamSide,
  getPlayerAtTurnSlot,
  hasHumanOnTeam,
} from '../utils/teamUtils';
import { GameSwitcherBar } from './GameSwitcherBar';
import { TeamTurnBanner } from './TeamTurnBanner';

export interface IncomingSoccerShot {
  shotId: number;
  shooterSide: PlayerSide;
  puckIndex: number;
  vx: number;
  vy: number;
}

interface FlickSoccerArenaProps {
  match: SoccerMatchState;
  localSide: PlayerSide;
  localPlayerId?: string;
  isRoomHost?: boolean;
  askPending?: boolean;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onReconnect: () => void;
  onExit: () => void;
  onSwitchGame: (game: ActiveGame) => void;
  incomingShot: IncomingSoccerShot | null;
  onClearIncomingShot: () => void;
  onLocalShotFired: (shotId: number, puckIndex: number, vx: number, vy: number) => void;
  onShotResolved: (payload: {
    shotId: number;
    pucks: SoccerPuck[];
    ball: SoccerBall;
    goalScoredBy: PlayerSide | null;
  }) => void;
  onTurnTimeout: () => void;
  onRematch: () => void;
  onAskForTurn?: () => void;
  onPlayAITurn?: () => void;
  // Shared live chat
  messages: ChatMessage[];
  unreadCount: number;
  floatingBubble: ChatMessage | null;
  onSendChat: (text: string, isReaction?: boolean) => void;
  onOpenChatDrawer: () => void;
}

interface DragState {
  puckIndex: number;
  pointerId: number;
  pullX: number;
  pullY: number;
}

const FIXED_DT = 1000 / 60;
const TURN_DURATION_SEC = 15;

export const FlickSoccerArena: React.FC<FlickSoccerArenaProps> = ({
  match,
  localSide,
  localPlayerId,
  isRoomHost,
  askPending = false,
  connectionStatus,
  muted,
  onToggleMute,
  onReconnect,
  onExit,
  onSwitchGame,
  incomingShot,
  onClearIncomingShot,
  onLocalShotFired,
  onShotResolved,
  onTurnTimeout,
  onRematch,
  onAskForTurn,
  onPlayAITurn,
  messages,
  unreadCount,
  floatingBubble,
  onSendChat,
  onOpenChatDrawer,
}) => {
  const [chatDraft, setChatDraft] = useState('');
  const [turnSeconds, setTurnSeconds] = useState<number>(TURN_DURATION_SEC);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 280, h: 420 });

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const desktopChatEndRef = useRef<HTMLDivElement | null>(null);

  // Mutable 60fps simulation refs
  const simPucksRef = useRef<SoccerPuck[]>(match.pucks.map((p) => ({ ...p })));
  const simBallRef = useRef<SoccerBall>({ ...match.ball });
  const dragRef = useRef<DragState | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeShotRef = useRef<{
    shotId: number;
    shooterSide: PlayerSide;
    isLocalAuthority: boolean;
    goalScoredBy: PlayerSide | null;
    goalTimeMs: number | null;
  } | null>(null);

  const matchRef = useRef(match);
  matchRef.current = match;

  const isOnline = match.mode === 'online';
  const myId = localPlayerId || (localSide === 'host' ? 'host' : 'guest');
  const isAuthority = match.mode === 'solo' || (isRoomHost ?? localSide === 'host');
  const is2v2 = match.teamMode === '2v2' && Boolean(match.teamPlayers);
  const effectiveSide = getLocalTeamSide(match.teamMode, match.teamPlayers, myId, localSide);
  const opponentName = effectiveSide === 'host' ? match.guestName : match.hostName;
  const localName = effectiveSide === 'host' ? match.hostName : match.guestName;
  const localScore = effectiveSide === 'host' ? match.hostScore : match.guestScore;
  const opponentScore = effectiveSide === 'host' ? match.guestScore : match.hostScore;

  const activePlayer = is2v2
    ? match.teamPlayers?.find((p) => p.id === match.activeTurnPlayerId) ??
      getPlayerAtTurnSlot(match.teamPlayers, match.turnSlotIndex)
    : undefined;
  const isMyTeamsTurn = match.phase === 'AIMING' && match.turnSide === effectiveSide;
  const isTakeoverActive =
    is2v2 &&
    isMyTeamsTurn &&
    Boolean(activePlayer?.isAI) &&
    match.aiTakeoverPlayerId === myId;
  const isMyTurn =
    match.phase === 'AIMING' &&
    (is2v2
      ? (match.activeTurnPlayerId === myId && !activePlayer?.isAI) || isTakeoverActive
      : match.turnSide === effectiveSide);
  const isPartnerTurn =
    is2v2 &&
    isMyTeamsTurn &&
    Boolean(activePlayer && !activePlayer.isAI && activePlayer.id !== myId) &&
    !match.aiTakeoverPlayerId;
  const isAITeammateTurn =
    is2v2 &&
    isMyTeamsTurn &&
    Boolean(activePlayer?.isAI) &&
    !match.aiTakeoverPlayerId;

  const recentTwoMessages = messages.slice(-2);

  // Sync authoritative state from props when not actively simulating
  useEffect(() => {
    if (match.phase !== 'SIMULATING') {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      activeShotRef.current = null;
      simPucksRef.current = match.pucks.map((p) => ({ ...p }));
      simBallRef.current = { ...match.ball };
    }
  }, [match.pucks, match.ball, match.phase]);

  // Responsive 2:3 pitch sizing inside 100dvh container
  useEffect(() => {
    const el = stageWrapperRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(180, rect.width - 8);
      const availH = Math.max(240, rect.height - 8);
      let w = availW;
      let h = w * 1.5;
      if (h > availH) {
        h = availH;
        w = h * (2 / 3);
      }
      setCanvasSize({ w: Math.floor(w), h: Math.floor(h) });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    desktopChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // 15-second Turn Countdown Timer
  useEffect(() => {
    if (match.phase !== 'AIMING') {
      setTurnSeconds(TURN_DURATION_SEC);
      return;
    }

    setTurnSeconds(TURN_DURATION_SEC);
    const interval = window.setInterval(() => {
      setTurnSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          const curr = matchRef.current;
          if (curr.phase === 'AIMING') {
            const curr2v2 = curr.teamMode === '2v2' && Boolean(curr.teamPlayers);
            const currActive = curr2v2
              ? curr.teamPlayers?.find((p) => p.id === curr.activeTurnPlayerId) ??
                getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex)
              : undefined;
            const shouldTriggerTimeout = curr2v2
              ? curr.aiTakeoverPlayerId
                ? curr.aiTakeoverPlayerId === myId
                : currActive?.isAI
                  ? isAuthority
                  : curr.activeTurnPlayerId === myId
              : curr.turnSide === effectiveSide;
            if (shouldTriggerTimeout) {
              dragRef.current = null;
              onTurnTimeout();
            }
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [
    match.phase,
    match.turnSide,
    match.shotCount,
    match.turnSlotIndex,
    effectiveSide,
    myId,
    isAuthority,
    onTurnTimeout,
  ]);

  // Physics Animation Runner
  const startSimulation = useCallback(
    (
      shotId: number,
      shooterSide: PlayerSide,
      puckIndex: number,
      vx: number,
      vy: number,
      isLocalAuthority: boolean
    ) => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }

      const pucks = simPucksRef.current;
      const ball = simBallRef.current;
      if (pucks[puckIndex]) {
        pucks[puckIndex].vx = vx;
        pucks[puckIndex].vy = vy;
      }

      soundEngine.playSoccerKick();

      activeShotRef.current = {
        shotId,
        shooterSide,
        isLocalAuthority,
        goalScoredBy: null,
        goalTimeMs: null,
      };

      let lastTime = performance.now();
      let accumulator = 0;

      const tick = (now: number) => {
        const dt = Math.min(50, now - lastTime);
        lastTime = now;
        accumulator += dt;

        let allStopped = false;
        const shotState = activeShotRef.current;
        if (!shotState) return;

        while (accumulator >= FIXED_DT) {
          const res = stepSoccerPhysics(pucks, ball);
          accumulator -= FIXED_DT;

          if (res.puckCollision) soundEngine.playPuckClack();
          if (res.postCollision) soundEngine.playGoalpost();
          if (res.goalScoredBy && !shotState.goalScoredBy) {
            shotState.goalScoredBy = res.goalScoredBy;
            shotState.goalTimeMs = now;
            soundEngine.playGoalCheer();
          }
          if (res.allStopped) {
            allStopped = true;
            break;
          }
        }

        const goalSettled =
          shotState.goalScoredBy !== null &&
          shotState.goalTimeMs !== null &&
          now - shotState.goalTimeMs >= 420;

        if (allStopped || goalSettled) {
          rafRef.current = null;
          const finalGoal = shotState.goalScoredBy;
          const shouldEmit = shotState.isLocalAuthority;
          activeShotRef.current = null;

          if (shouldEmit) {
            onShotResolved({
              shotId: shotState.shotId,
              pucks: pucks.map((p) => ({ ...p })),
              ball: { ...ball },
              goalScoredBy: finalGoal,
            });
          }
          return;
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [onShotResolved]
  );

  // Trigger incoming peer shot
  useEffect(() => {
    if (!incomingShot) return;
    startSimulation(
      incomingShot.shotId,
      incomingShot.shooterSide,
      incomingShot.puckIndex,
      incomingShot.vx,
      incomingShot.vy,
      false
    );
    onClearIncomingShot();
  }, [incomingShot, onClearIncomingShot, startSimulation]);

  // Smart AI Shot Trigger (Solo 1v1 + Universal 2v2 AI seats on Host/Solo)
  useEffect(() => {
    if (match.phase !== 'AIMING') return;

    if (is2v2) {
      if (!isAuthority || !activePlayer?.isAI || match.aiTakeoverPlayerId) {
        return;
      }
      const hasPartner = hasHumanOnTeam(match.teamPlayers, activePlayer.team);
      const delay = hasPartner ? 2000 : 650;

      const timer = window.setTimeout(() => {
        const current = matchRef.current;
        if (current.phase !== 'AIMING' || current.aiTakeoverPlayerId) return;
        const currActive =
          current.teamPlayers?.find((p) => p.id === current.activeTurnPlayerId) ??
          getPlayerAtTurnSlot(current.teamPlayers, current.turnSlotIndex);
        if (!currActive?.isAI) return;
        const aiSide = current.turnSide;
        const aiShot = chooseAISoccerShot(
          simPucksRef.current,
          simBallRef.current,
          current.aiDifficulty,
          aiSide
        );
        const nextShotId = current.shotCount + 1;
        onLocalShotFired(nextShotId, aiShot.puckIndex, aiShot.vx, aiShot.vy);
        startSimulation(
          nextShotId,
          aiSide,
          aiShot.puckIndex,
          aiShot.vx,
          aiShot.vy,
          true
        );
      }, delay);

      return () => window.clearTimeout(timer);
    }

    if (match.mode !== 'solo' || match.turnSide !== 'guest') {
      return;
    }

    const timer = window.setTimeout(() => {
      const current = matchRef.current;
      if (current.phase !== 'AIMING' || current.turnSide !== 'guest') return;
      const aiShot = chooseAISoccerShot(
        simPucksRef.current,
        simBallRef.current,
        current.aiDifficulty,
        'guest'
      );
      const nextShotId = current.shotCount + 1;
      onLocalShotFired(nextShotId, aiShot.puckIndex, aiShot.vx, aiShot.vy);
      startSimulation(
        nextShotId,
        'guest',
        aiShot.puckIndex,
        aiShot.vx,
        aiShot.vy,
        true
      );
    }, 700);

    return () => window.clearTimeout(timer);
  }, [
    match.mode,
    match.phase,
    match.turnSide,
    match.shotCount,
    match.turnSlotIndex,
    match.aiTakeoverPlayerId,
    match.teamPlayers,
    is2v2,
    isAuthority,
    activePlayer,
    onLocalShotFired,
    startSimulation,
  ]);

  // Cleanup rAF on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  // Canvas 60fps Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let renderRaf = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.round(canvasSize.w * dpr);
      const targetH = Math.round(canvasSize.h * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale((canvasSize.w / PITCH_W) * dpr, (canvasSize.h / PITCH_H) * dpr);

      const flipped = effectiveSide === 'guest';
      if (flipped) {
        ctx.translate(PITCH_W, PITCH_H);
        ctx.rotate(Math.PI);
      }

      // 1. Stadium Turf Background + Mown Stripes
      ctx.fillStyle = '#071320';
      ctx.fillRect(0, 0, PITCH_W, PITCH_H);

      const fieldTop = GOAL_DEPTH;
      const fieldBottom = PITCH_H - GOAL_DEPTH;
      const fieldH = fieldBottom - fieldTop;
      const stripeCount = 8;
      const stripeH = fieldH / stripeCount;

      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#091B2C' : '#071422';
        ctx.fillRect(WALL_PAD, fieldTop + i * stripeH, PITCH_W - WALL_PAD * 2, stripeH);
      }

      // 2. Recessed Goal Nets (Top & Bottom)
      const drawGoalNet = (yStart: number, height: number, accent: string) => {
        ctx.save();
        ctx.fillStyle = '#050C16';
        ctx.fillRect(GOAL_LEFT, yStart, GOAL_RIGHT - GOAL_LEFT, height);

        // Net mesh pattern
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let x = GOAL_LEFT + 8; x < GOAL_RIGHT; x += 12) {
          ctx.moveTo(x, yStart);
          ctx.lineTo(x, yStart + height);
        }
        for (let y = yStart + 6; y < yStart + height; y += 8) {
          ctx.moveTo(GOAL_LEFT, y);
          ctx.lineTo(GOAL_RIGHT, y);
        }
        ctx.stroke();

        ctx.strokeStyle = accent;
        ctx.lineWidth = 2;
        ctx.strokeRect(GOAL_LEFT, yStart, GOAL_RIGHT - GOAL_LEFT, height);
        ctx.restore();
      };

      drawGoalNet(4, GOAL_DEPTH - 4, 'rgba(245, 158, 11, 0.65)'); // Guest goal (top)
      drawGoalNet(fieldBottom, GOAL_DEPTH - 4, 'rgba(6, 182, 212, 0.65)'); // Host goal (bottom)

      // 3. Glowing Pitch Markings
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(WALL_PAD, fieldTop, PITCH_W - WALL_PAD * 2, fieldH);

      // Halfway line & center circle
      ctx.beginPath();
      ctx.moveTo(WALL_PAD, PITCH_H / 2);
      ctx.lineTo(PITCH_W - WALL_PAD, PITCH_H / 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(PITCH_W / 2, PITCH_H / 2, 48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(56, 189, 248, 0.6)';
      ctx.beginPath();
      ctx.arc(PITCH_W / 2, PITCH_H / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();

      // Penalty boxes
      const penW = 164;
      const penH = 62;
      const penX = (PITCH_W - penW) / 2;
      ctx.strokeRect(penX, fieldTop, penW, penH);
      ctx.strokeRect(penX, fieldBottom - penH, penW, penH);

      // Goalposts
      const posts = [
        { x: GOAL_LEFT, y: fieldTop, color: '#F59E0B' },
        { x: GOAL_RIGHT, y: fieldTop, color: '#F59E0B' },
        { x: GOAL_LEFT, y: fieldBottom, color: '#06B6D4' },
        { x: GOAL_RIGHT, y: fieldBottom, color: '#06B6D4' },
      ];
      for (const post of posts) {
        ctx.beginPath();
        ctx.arc(post.x, post.y, POST_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = '#E2E8F0';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = post.color;
        ctx.stroke();
      }

      // 4. Slingshot Aiming Trajectory & Power Ring
      const drag = dragRef.current;
      const currentMatch = matchRef.current;
      if (drag && currentMatch.phase === 'AIMING' && currentMatch.turnSide === effectiveSide) {
        const puck = simPucksRef.current[drag.puckIndex];
        if (puck) {
          const pullMag = Math.hypot(drag.pullX, drag.pullY);
          const ratio = Math.min(1, pullMag / MAX_DRAG_DIST);
          if (pullMag >= 8) {
            const dirX = -drag.pullX / pullMag;
            const dirY = -drag.pullY / pullMag;
            const arrowLen = 28 + ratio * 95;
            const endX = puck.x + dirX * arrowLen;
            const endY = puck.y + dirY * arrowLen;

            const powerColor =
              ratio > 0.8 ? '#F43F5E' : ratio > 0.48 ? '#F59E0B' : '#22D3EE';

            // Power ring around puck
            ctx.beginPath();
            ctx.arc(puck.x, puck.y, PUCK_RADIUS + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
            ctx.strokeStyle = powerColor;
            ctx.lineWidth = 3.2;
            ctx.lineCap = 'round';
            ctx.stroke();

            // Trajectory guide line
            ctx.save();
            ctx.setLineDash([6, 5]);
            ctx.beginPath();
            ctx.moveTo(puck.x, puck.y);
            ctx.lineTo(endX, endY);
            ctx.strokeStyle = powerColor;
            ctx.lineWidth = 2.6;
            ctx.stroke();
            ctx.restore();

            // Arrowhead
            const angle = Math.atan2(dirY, dirX);
            ctx.fillStyle = powerColor;
            ctx.beginPath();
            ctx.moveTo(endX + Math.cos(angle) * 6, endY + Math.sin(angle) * 6);
            ctx.lineTo(endX + Math.cos(angle + 2.45) * 9, endY + Math.sin(angle + 2.45) * 9);
            ctx.lineTo(endX + Math.cos(angle - 2.45) * 9, endY + Math.sin(angle - 2.45) * 9);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // 5. Player Pucks (5 per team)
      for (const p of simPucksRef.current) {
        const isHostPuck = p.side === 'host';
        const isTurnPuck =
          currentMatch.phase === 'AIMING' && currentMatch.turnSide === p.side;

        ctx.save();
        if (isTurnPuck) {
          ctx.shadowColor = isHostPuck ? 'rgba(6, 182, 212, 0.55)' : 'rgba(245, 158, 11, 0.55)';
          ctx.shadowBlur = 12;
        }

        // Outer neon rim
        ctx.beginPath();
        ctx.arc(p.x, p.y, PUCK_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = isHostPuck ? '#082F49' : '#3B2308';
        ctx.fill();
        ctx.lineWidth = isTurnPuck ? 3 : 2.2;
        ctx.strokeStyle = isHostPuck ? '#22D3EE' : '#FBBF24';
        ctx.stroke();
        ctx.restore();

        // Inner bevel ring
        ctx.beginPath();
        ctx.arc(p.x, p.y, PUCK_RADIUS - 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = isHostPuck ? 'rgba(103, 232, 249, 0.35)' : 'rgba(252, 211, 77, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Upright jersey number
        ctx.save();
        ctx.translate(p.x, p.y);
        if (flipped) ctx.rotate(Math.PI);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = '700 11px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(p.jersey), 0, 0.5);
        ctx.restore();
      }

      // 6. Match Ball Puck
      const ball = simBallRef.current;
      ctx.save();
      ctx.shadowColor = 'rgba(255, 255, 255, 0.5)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, BALL_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#10B981';
      ctx.stroke();
      ctx.restore();

      // Subtle pentagon core on ball
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
      renderRaf = requestAnimationFrame(draw);
    };

    renderRaf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(renderRaf);
  }, [canvasSize, effectiveSide]);

  // Pointer Coordinate Helper (automatically accounts for Guest 180° flip)
  const clientToLogical = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      let lx = ((clientX - rect.left) / rect.width) * PITCH_W;
      let ly = ((clientY - rect.top) / rect.height) * PITCH_H;
      if (effectiveSide === 'guest') {
        lx = PITCH_W - lx;
        ly = PITCH_H - ly;
      }
      return { x: lx, y: ly };
    },
    [effectiveSide]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isMyTurn) return;
    const { x, y } = clientToLogical(e.clientX, e.clientY);

    let bestIdx = -1;
    let bestDist = PUCK_RADIUS + 18; // Generous mobile thumb hitbox

    simPucksRef.current.forEach((p, idx) => {
      if (p.side !== effectiveSide) return;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });

    if (bestIdx !== -1) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const puck = simPucksRef.current[bestIdx];
      dragRef.current = {
        puckIndex: bestIdx,
        pointerId: e.pointerId,
        pullX: x - puck.x,
        pullY: y - puck.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const { x, y } = clientToLogical(e.clientX, e.clientY);
    const puck = simPucksRef.current[drag.puckIndex];
    if (!puck) return;
    drag.pullX = x - puck.x;
    drag.pullY = y - puck.y;
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (!isMyTurn) return;

    const pullMag = Math.hypot(drag.pullX, drag.pullY);
    if (pullMag < 8) return; // Cancel micro-tap safely

    const clampedRatio = Math.min(1, pullMag / MAX_DRAG_DIST);
    const speed = clampedRatio * MAX_LAUNCH_SPEED;
    const vx = (-drag.pullX / pullMag) * speed;
    const vy = (-drag.pullY / pullMag) * speed;

    const nextShotId = match.shotCount + 1;
    onLocalShotFired(nextShotId, drag.puckIndex, vx, vy);
    startSimulation(nextShotId, effectiveSide, drag.puckIndex, vx, vy, true);
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatDraft.trim();
    if (!cleaned) return;
    onSendChat(cleaned, false);
    setChatDraft('');
  };

  const humanPlayersCount = is2v2
    ? (match.teamPlayers?.filter((p) => !p.isAI).length ?? 1)
    : 2;
  const readyCount = is2v2
    ? (match.rematchReadyIds?.length ?? 0)
    : (match.hostRematchReady ? 1 : 0) + (match.guestRematchReady ? 1 : 0);
  const localRematchReady = is2v2
    ? Boolean(match.rematchReadyIds?.includes(myId))
    : effectiveSide === 'host'
      ? match.hostRematchReady
      : match.guestRematchReady;
  const opponentRematchReady = is2v2
    ? readyCount > 0 && !localRematchReady
    : effectiveSide === 'host'
      ? match.guestRematchReady
      : match.hostRematchReady;
  const didLocalWin = match.winnerSide === effectiveSide;

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Lights */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/3 w-72 h-72 rounded-full bg-emerald-500/10 blur-[100px]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 rounded-full bg-cyan-500/10 blur-[100px]" />
      </div>

      {/* 1. Compact Top Header Bar with Always-Accessible Game Switcher */}
      <header className="relative z-10 h-12 px-2.5 sm:px-6 max-w-6xl w-full mx-auto flex items-center justify-between gap-2 border-b border-white/8 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[40px] px-2 sm:px-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/8 flex items-center gap-1 text-xs sm:text-sm font-medium cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>

        <GameSwitcherBar activeGame="soccer" onSwitchGame={onSwitchGame} compact />

        <div className="flex items-center gap-1.5 shrink-0">
          {isOnline && (
            <span
              title={connectionStatus}
              className={`hidden md:inline-flex items-center gap-1 text-xs font-semibold ${
                connectionStatus === 'connected'
                  ? 'text-emerald-400'
                  : connectionStatus === 'disconnected'
                    ? 'text-rose-400'
                    : 'text-amber-300'
              }`}
            >
              {connectionStatus === 'connected' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span>
                {connectionStatus === 'connected'
                  ? 'Connected'
                  : connectionStatus === 'reconnecting'
                    ? 'Reconnecting...'
                    : 'Disconnected'}
              </span>
            </span>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[40px] min-w-[40px] rounded-lg hover:bg-white/8 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            )}
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto px-2.5 sm:px-6 py-2 flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 overflow-hidden">
        {/* Left / Primary Pitch Column */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 lg:col-span-8">
          {/* Scoreboard + Turn Timer Strip */}
          <section className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 px-3 py-2 flex flex-col gap-1 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    effectiveSide === 'host' ? 'bg-cyan-400' : 'bg-amber-400'
                  }`}
                />
                <span className="text-xs sm:text-sm font-bold text-white truncate">
                  {localName} (You)
                </span>
              </div>

              <div className="px-3 py-0.5 rounded-lg bg-slate-950/80 border border-white/10 font-mono text-base sm:text-lg font-extrabold text-white tabular-nums shrink-0">
                <span className={effectiveSide === 'host' ? 'text-cyan-300' : 'text-amber-300'}>
                  {localScore}
                </span>
                <span className="text-slate-500 mx-1.5">-</span>
                <span className={effectiveSide === 'host' ? 'text-amber-300' : 'text-cyan-300'}>
                  {opponentScore}
                </span>
              </div>

              <div className="flex items-center gap-2 min-w-0 justify-end">
                <span className="text-xs sm:text-sm font-bold text-slate-200 truncate">
                  {opponentName}
                </span>
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    effectiveSide === 'host' ? 'bg-amber-400' : 'bg-cyan-400'
                  }`}
                />
              </div>
            </div>

            {/* Turn Indicator + Target + 15s Clock */}
            <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-white/8">
              <span className="text-slate-400">
                First to <span className="font-mono font-bold text-white">{match.targetGoals}</span>
                {is2v2 ? ' · 2v2' : ''}
              </span>

              {match.phase === 'AIMING' ? (
                <span
                  className={`font-semibold ${
                    isMyTurn ? 'text-cyan-300' : 'text-amber-300'
                  }`}
                >
                  {isMyTurn
                    ? 'Your Turn — Drag a puck to shoot!'
                    : is2v2 && activePlayer
                      ? `${activePlayer.name}'s Turn...`
                      : `${opponentName}'s Turn...`}
                </span>
              ) : match.phase === 'SIMULATING' ? (
                <span className="font-semibold text-emerald-300">Shot in motion...</span>
              ) : match.phase === 'GOAL_CELEBRATION' ? (
                <span className="font-bold text-amber-300">GOAL! Resetting kickoff...</span>
              ) : (
                <span className="font-bold text-emerald-300">Full Time</span>
              )}

              <span
                className={`font-mono font-bold tabular-nums ${
                  match.phase === 'AIMING' && turnSeconds <= 5
                    ? 'text-rose-400'
                    : 'text-slate-300'
                }`}
              >
                {match.phase === 'AIMING' ? `${turnSeconds}s` : '--'}
              </span>
            </div>

            {is2v2 && match.phase === 'AIMING' && activePlayer && (
              <TeamTurnBanner
                roleLabel="Shooter"
                activePlayerName={activePlayer.name}
                isMyTurn={isMyTurn && !isTakeoverActive}
                isPartnerTurn={isPartnerTurn}
                isAITeammateTurn={isAITeammateTurn}
                isTakeoverActive={isTakeoverActive}
                onAskForTurn={onAskForTurn}
                onPlayAITurn={onPlayAITurn}
                askPending={askPending}
              />
            )}

            {isOnline && connectionStatus !== 'connected' && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-rose-500/15 border border-rose-400/35 px-2.5 py-1 text-[11px] text-rose-200">
                <span>
                  {connectionStatus === 'reconnecting' ? 'Reconnecting...' : 'Connection dropped'}
                </span>
                <button
                  type="button"
                  onClick={onReconnect}
                  className="px-2 py-0.5 rounded bg-rose-500/30 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry Connection</span>
                </button>
              </div>
            )}
          </section>

          {/* 2:3 Stadium Pitch Canvas Stage */}
          <section
            ref={stageWrapperRef}
            className="relative flex-1 min-h-0 rounded-2xl bg-slate-900/45 backdrop-blur-xl border border-white/10 flex items-center justify-center overflow-hidden p-1"
          >
            {/* Floating Reaction Toast */}
            {floatingBubble && (
              <div
                key={floatingBubble.id}
                className="absolute top-2 right-2 z-20 max-w-[180px] px-3 py-1.5 rounded-xl bg-slate-800/95 border border-cyan-400/50 text-xs font-semibold text-white shadow-lg truncate animate-float-bubble pointer-events-none"
              >
                {floatingBubble.senderName}: {floatingBubble.text}
              </div>
            )}

            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUpOrCancel}
              onPointerCancel={handlePointerUpOrCancel}
              style={{ width: `${canvasSize.w}px`, height: `${canvasSize.h}px` }}
              className="rounded-xl border border-cyan-400/30 shadow-[0_0_28px_rgba(6,182,212,0.14)] touch-none select-none cursor-crosshair"
            />

            {/* Animated GOAL! Banner */}
            {match.phase === 'GOAL_CELEBRATION' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                <div className="px-6 py-4 rounded-2xl bg-slate-900/95 border-2 border-emerald-400/70 shadow-[0_0_40px_rgba(16,185,129,0.45)] text-center animate-hand-reveal">
                  <p className="font-display text-3xl sm:text-4xl font-extrabold text-emerald-300 tracking-wide">
                    GOAL! ⚽
                  </p>
                  <p className="text-sm font-semibold text-white mt-1">
                    {match.lastGoalBy === effectiveSide ? `${localName}` : opponentName} scored!
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Shared Compact Live Chat Bar (Mobile / Tablet) */}
          {isOnline && (
            <section className="lg:hidden rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {SOCCER_QUICK_REACTIONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onSendChat(chip, true)}
                      className="h-8 px-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-[11px] font-medium text-slate-200 whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onOpenChatDrawer}
                  aria-label="Open full chat drawer"
                  className="relative h-8 px-2.5 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[11px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Chat</span>
                  {unreadCount > 0 && (
                    <span className="ml-0.5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
              </div>

              {recentTwoMessages.length > 0 && (
                <div className="px-1 flex flex-col gap-0.5 max-h-[34px] overflow-hidden">
                  {recentTwoMessages.map((m) => {
                    const isMine =
                      m.senderId && myId ? m.senderId === myId : m.senderSide === localSide;
                    return (
                      <p key={m.id} className="text-[11px] text-slate-300 truncate leading-tight">
                        <span
                          className={`font-semibold ${
                            isMine ? 'text-cyan-300' : 'text-emerald-300'
                          }`}
                        >
                          {isMine ? 'You' : m.senderName}:
                        </span>{' '}
                        {m.text}
                      </p>
                    );
                  })}
                </div>
              )}

              <form onSubmit={handleChatSubmit} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Send message to opponent..."
                  maxLength={140}
                  className="h-9 flex-1 px-3 rounded-xl bg-slate-950/80 border border-white/12 focus:border-cyan-400 text-xs text-white placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatDraft.trim()}
                  aria-label="Send chat message"
                  className="h-9 min-w-[44px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 flex items-center justify-center cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </section>
          )}
        </div>

        {/* Desktop Side Column (lg:col-span-4) for Shared Live Chat / Controls */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 overflow-hidden min-h-0">
          {isOnline ? (
            <>
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display text-base font-bold text-white">Live Match Chat</h3>
                  <p className="text-xs text-slate-400">Shared across Cricket &amp; Soccer</p>
                </div>
                <MessageSquare className="w-4 h-4 text-emerald-400" />
              </div>

              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
                {messages.length === 0 ? (
                  <p className="my-auto text-center text-xs text-slate-400">
                    Send a quick football reaction or chat with {opponentName}!
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isMine =
                      msg.senderId && myId ? msg.senderId === myId : msg.senderSide === localSide;
                    const time = new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-0.5">
                          <span>{isMine ? 'You' : msg.senderName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{time}</span>
                        </div>
                        <div
                          className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words ${
                            isMine
                              ? 'bg-cyan-500/20 border border-cyan-400/35 text-cyan-50'
                              : 'bg-slate-800/90 border border-white/10 text-slate-100'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={desktopChatEndRef} />
              </div>

              <div className="px-3 py-2 border-t border-white/8 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
                {SOCCER_QUICK_REACTIONS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onSendChat(chip, true)}
                    className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <form
                onSubmit={handleChatSubmit}
                className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0 bg-slate-950/60"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Type a message..."
                  maxLength={140}
                  className="h-10 flex-1 px-3 rounded-xl bg-slate-900 border border-white/15 focus:border-cyan-400 text-sm text-white placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!chatDraft.trim()}
                  aria-label="Send message"
                  className="h-10 min-w-[44px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 flex items-center justify-center cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="p-5 flex flex-col gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">Flick Soccer Guide</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {match.aiDifficulty === 'pro' ? 'Pro Smart AI' : 'Casual AI'} · First to{' '}
                  {match.targetGoals} goals
                </p>
              </div>
              <div className="flex flex-col gap-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-cyan-300">1. Slingshot Aim:</strong> Touch and drag backward on any of your 5 pucks to aim and set shot power.
                </p>
                <p>
                  <strong className="text-emerald-300">2. Release to Shoot:</strong> Strike the match ball into the top goal net. After each goal, the conceding team takes kickoff.
                </p>
                <p>
                  <strong className="text-amber-300">3. Switch Anytime:</strong> Use the top switcher bar to jump back to Hand Cricket whenever you like.
                </p>
              </div>
            </div>
          )}
        </aside>
      </main>

      {/* Post-Match Winner Modal */}
      {match.phase === 'MATCH_OVER' && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Flick Soccer Match Summary"
        >
          <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-5">
            <div className="text-center flex flex-col items-center gap-2">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
                  didLocalWin
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.25)]'
                    : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
                }`}
              >
                <Trophy className="w-7 h-7" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-slate-400">
                Full Time · Flick Soccer
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                {didLocalWin ? 'Victory!' : `${opponentName} Wins`}
              </h2>
              <p className="font-mono text-2xl font-extrabold text-emerald-300 tabular-nums">
                {localScore} – {opponentScore}
              </p>
            </div>

            {isOnline && opponentRematchReady && !localRematchReady && (
              <p className="text-xs text-center font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 rounded-xl py-2 px-3">
                {opponentName} wants a rematch! Tap Play Again.
              </p>
            )}

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onRematch}
                disabled={isOnline && localRematchReady}
                className="min-h-[50px] w-full px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {isOnline && localRematchReady
                    ? is2v2
                      ? `Waiting for Players (${readyCount}/${humanPlayersCount})`
                      : 'Waiting for Opponent...'
                    : 'Play Again (Rematch)'}
                </span>
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onSwitchGame('cricket')}
                  className="min-h-[48px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-cyan-200 font-semibold text-xs sm:text-sm cursor-pointer"
                >
                  🏏 Play Hand Cricket
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[48px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Home className="w-4 h-4" />
                  <span>Lobby</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
