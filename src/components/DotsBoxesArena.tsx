import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Home,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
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
  DOTS_QUICK_REACTIONS,
  DotsLineOrientation,
  DotsMatchState,
  PlayerSide,
} from '../types/game';
import { chooseAIDotsMove } from '../utils/dotsEngine';
import {
  getLocalTeamSide,
  getPlayerAtTurnSlot,
  hasHumanOnTeam,
} from '../utils/teamUtils';
import { GameSwitcherBar } from './GameSwitcherBar';
import { TeamTurnBanner } from './TeamTurnBanner';

interface DotsBoxesArenaProps {
  match: DotsMatchState;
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
  onDrawLine: (orientation: DotsLineOrientation, index: number, side: PlayerSide) => void;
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

interface PreviewMove {
  orientation: DotsLineOrientation;
  index: number;
}

interface GestureState {
  pointerId: number;
  startX: number;
  startY: number;
  maxDist: number;
  startDot: { r: number; c: number } | null;
}

const VIEW_SIZE = 360;
const PAD = 22;

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export const DotsBoxesArena: React.FC<DotsBoxesArenaProps> = ({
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
  onDrawLine,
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
  const [boardPx, setBoardPx] = useState<number>(280);
  const [previewMove, setPreviewMove] = useState<PreviewMove | null>(null);

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const gestureRef = useRef<GestureState | null>(null);
  const previewMoveRef = useRef<PreviewMove | null>(null);
  const desktopChatEndRef = useRef<HTMLDivElement | null>(null);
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
  const localStamp = effectiveSide === 'host' ? match.hostStamp : match.guestStamp;
  const opponentStamp = effectiveSide === 'host' ? match.guestStamp : match.hostStamp;

  const activePlayer = is2v2
    ? match.teamPlayers?.find((p) => p.id === match.activeTurnPlayerId) ??
      getPlayerAtTurnSlot(match.teamPlayers, match.turnSlotIndex)
    : undefined;
  const isMyTeamsTurn = match.phase === 'PLAYING' && match.turnSide === effectiveSide;
  const isTakeoverActive =
    is2v2 &&
    isMyTeamsTurn &&
    Boolean(activePlayer?.isAI) &&
    match.aiTakeoverPlayerId === myId;
  const isMyTurn =
    match.phase === 'PLAYING' &&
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

  const totalBoxes = match.gridSize * match.gridSize;
  const boxesRemaining = totalBoxes - (match.hostScore + match.guestScore);
  const cell = (VIEW_SIZE - PAD * 2) / match.gridSize;
  const dotRadius = Math.max(3.1, Math.min(5.4, cell * 0.125));
  const lineWidth = Math.max(3.6, Math.min(6, cell * 0.12));
  const stampFontSize = Math.max(9.5, Math.min(22, cell * 0.36));

  const recentTwoMessages = messages.slice(-2);

  // Measure available square viewport inside 100dvh container
  useEffect(() => {
    const el = stageWrapperRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const size = Math.floor(Math.max(180, Math.min(rect.width - 10, rect.height - 10)));
      setBoardPx(size);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    desktopChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Clear preview if turn changes
  useEffect(() => {
    if (!isMyTurn) {
      gestureRef.current = null;
      previewMoveRef.current = null;
      setPreviewMove(null);
    }
  }, [isMyTurn]);

  // Smart AI Turn Driver (Solo 1v1 + Universal 2v2 AI seats on Host/Solo)
  useEffect(() => {
    if (match.phase !== 'PLAYING') return;

    if (is2v2) {
      if (!isAuthority || !activePlayer?.isAI || match.aiTakeoverPlayerId) {
        return;
      }
      const hasPartner = hasHumanOnTeam(match.teamPlayers, activePlayer.team);
      const delay = match.bonusTurn ? 420 : hasPartner ? 2000 : 540;

      const timer = window.setTimeout(() => {
        const latest = matchRef.current;
        if (latest.phase !== 'PLAYING' || latest.aiTakeoverPlayerId) return;
        const currActive =
          latest.teamPlayers?.find((p) => p.id === latest.activeTurnPlayerId) ??
          getPlayerAtTurnSlot(latest.teamPlayers, latest.turnSlotIndex);
        if (!currActive?.isAI) return;
        const move = chooseAIDotsMove(latest);
        if (move) {
          onDrawLine(move.orientation, move.index, latest.turnSide);
        }
      }, delay);

      return () => window.clearTimeout(timer);
    }

    if (match.mode !== 'solo' || match.turnSide !== 'guest') {
      return;
    }

    const delay = match.bonusTurn ? 420 : 540;
    const timer = window.setTimeout(() => {
      const latest = matchRef.current;
      if (latest.phase !== 'PLAYING' || latest.turnSide !== 'guest') return;
      const move = chooseAIDotsMove(latest);
      if (move) {
        onDrawLine(move.orientation, move.index, 'guest');
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [
    match.mode,
    match.phase,
    match.turnSide,
    match.totalMoves,
    match.bonusTurn,
    match.turnSlotIndex,
    match.aiTakeoverPlayerId,
    match.teamPlayers,
    is2v2,
    isAuthority,
    activePlayer,
    onDrawLine,
  ]);

  // Convert pointer event to SVG logical coords (0..VIEW_SIZE)
  const clientToSvg = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * VIEW_SIZE,
      y: ((clientY - rect.top) / rect.height) * VIEW_SIZE,
    };
  }, []);

  const findNearestDot = useCallback(
    (bx: number, by: number): { r: number; c: number } | null => {
      const n = match.gridSize;
      let best: { r: number; c: number } | null = null;
      let bestDist = cell * 0.48;

      for (let r = 0; r <= n; r++) {
        for (let c = 0; c <= n; c++) {
          const dx = bx - (PAD + c * cell);
          const dy = by - (PAD + r * cell);
          const d = Math.hypot(dx, dy);
          if (d <= bestDist) {
            bestDist = d;
            best = { r, c };
          }
        }
      }
      return best;
    },
    [cell, match.gridSize]
  );

  const findNearestUndrawnLine = useCallback(
    (bx: number, by: number): PreviewMove | null => {
      const n = match.gridSize;
      const threshold = Math.max(15, cell * 0.48);
      let best: PreviewMove | null = null;
      let bestDist = threshold;

      // Check horizontal lines
      for (let r = 0; r <= n; r++) {
        for (let c = 0; c < n; c++) {
          const idx = r * n + c;
          if (match.hLines[idx] !== null) continue;
          const x1 = PAD + c * cell;
          const y1 = PAD + r * cell;
          const d = pointToSegmentDist(bx, by, x1, y1, x1 + cell, y1);
          if (d < bestDist) {
            bestDist = d;
            best = { orientation: 'h', index: idx };
          }
        }
      }

      // Check vertical lines
      for (let r = 0; r < n; r++) {
        for (let c = 0; c <= n; c++) {
          const idx = r * (n + 1) + c;
          if (match.vLines[idx] !== null) continue;
          const x1 = PAD + c * cell;
          const y1 = PAD + r * cell;
          const d = pointToSegmentDist(bx, by, x1, y1, x1, y1 + cell);
          if (d < bestDist) {
            bestDist = d;
            best = { orientation: 'v', index: idx };
          }
        }
      }

      return best;
    },
    [cell, match.gridSize, match.hLines, match.vLines]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isMyTurn) return;
    const { x, y } = clientToSvg(e.clientX, e.clientY);
    e.currentTarget.setPointerCapture(e.pointerId);

    gestureRef.current = {
      pointerId: e.pointerId,
      startX: x,
      startY: y,
      maxDist: 0,
      startDot: findNearestDot(x, y),
    };
    previewMoveRef.current = null;
    setPreviewMove(null);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || !isMyTurn) return;

    const { x, y } = clientToSvg(e.clientX, e.clientY);
    g.maxDist = Math.max(g.maxDist, Math.hypot(x - g.startX, y - g.startY));

    if (!g.startDot) return;

    const dotX = PAD + g.startDot.c * cell;
    const dotY = PAD + g.startDot.r * cell;
    const dx = x - dotX;
    const dy = y - dotY;
    const dist = Math.hypot(dx, dy);

    if (dist < cell * 0.28) {
      if (previewMoveRef.current !== null) {
        previewMoveRef.current = null;
        setPreviewMove(null);
      }
      return;
    }

    const n = match.gridSize;
    let candidate: PreviewMove | null = null;

    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx > 0 && g.startDot.c < n) {
        const idx = g.startDot.r * n + g.startDot.c;
        if (match.hLines[idx] === null) candidate = { orientation: 'h', index: idx };
      } else if (dx < 0 && g.startDot.c > 0) {
        const idx = g.startDot.r * n + (g.startDot.c - 1);
        if (match.hLines[idx] === null) candidate = { orientation: 'h', index: idx };
      }
    } else {
      if (dy > 0 && g.startDot.r < n) {
        const idx = g.startDot.r * (n + 1) + g.startDot.c;
        if (match.vLines[idx] === null) candidate = { orientation: 'v', index: idx };
      } else if (dy < 0 && g.startDot.r > 0) {
        const idx = (g.startDot.r - 1) * (n + 1) + g.startDot.c;
        if (match.vLines[idx] === null) candidate = { orientation: 'v', index: idx };
      }
    }

    if (
      candidate?.orientation !== previewMoveRef.current?.orientation ||
      candidate?.index !== previewMoveRef.current?.index
    ) {
      previewMoveRef.current = candidate;
      setPreviewMove(candidate);
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    gestureRef.current = null;

    const swiped = previewMoveRef.current;
    previewMoveRef.current = null;
    setPreviewMove(null);

    if (!isMyTurn || e.type === 'pointercancel') return;

    if (swiped) {
      onDrawLine(swiped.orientation, swiped.index, effectiveSide);
      return;
    }

    // Tap fallback (works anywhere near an undrawn slot)
    if (g.maxDist < cell * 0.42) {
      const { x, y } = clientToSvg(e.clientX, e.clientY);
      const tapped = findNearestUndrawnLine(x, y);
      if (tapped) {
        onDrawLine(tapped.orientation, tapped.index, effectiveSide);
      }
    }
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
  const isTie = match.winnerSide === 'TIE';
  const didLocalWin = match.winnerSide === effectiveSide;

  const n = match.gridSize;
  const lastMove = match.lastMove;

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Lights */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/3 w-72 h-72 rounded-full bg-cyan-500/10 blur-[100px]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 rounded-full bg-emerald-500/10 blur-[100px]" />
      </div>

      {/* 1. Compact Header with 3-Game Switcher */}
      <header className="relative z-10 h-12 px-2 sm:px-6 max-w-6xl w-full mx-auto flex items-center justify-between gap-1.5 border-b border-white/8 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[40px] px-2 sm:px-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/8 flex items-center gap-1 text-xs sm:text-sm font-medium cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>

        <GameSwitcherBar activeGame="dots" onSwitchGame={onSwitchGame} compact />

        <div className="flex items-center gap-1 shrink-0">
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

      {/* Main Content */}
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto px-2.5 sm:px-6 py-2 flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 overflow-hidden">
        {/* Left / Board Column */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 lg:col-span-8">
          {/* Scoreboard Strip */}
          <section className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 px-3 py-2 flex flex-col gap-1 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                    effectiveSide === 'host'
                      ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-300'
                      : 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                  }`}
                >
                  {localStamp}
                </span>
                <span className="text-xs sm:text-sm font-bold text-white truncate">
                  {localName} (You)
                </span>
              </div>

              <div className="px-3 py-0.5 rounded-lg bg-slate-950/80 border border-white/10 font-mono text-base sm:text-lg font-extrabold text-white tabular-nums shrink-0">
                <span className={effectiveSide === 'host' ? 'text-cyan-300' : 'text-emerald-300'}>
                  {localScore}
                </span>
                <span className="text-slate-500 mx-1.5">-</span>
                <span className={effectiveSide === 'host' ? 'text-emerald-300' : 'text-cyan-300'}>
                  {opponentScore}
                </span>
              </div>

              <div className="flex items-center gap-2 min-w-0 justify-end">
                <span className="text-xs sm:text-sm font-bold text-slate-200 truncate">
                  {opponentName}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                    effectiveSide === 'host'
                      ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-300'
                      : 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-300'
                  }`}
                >
                  {opponentStamp}
                </span>
              </div>
            </div>

            {/* Turn + Bonus Turn + Grid Status */}
            <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-white/8">
              <span className="text-slate-400 font-mono tabular-nums">
                {n}×{n} Grid · {boxesRemaining} left{is2v2 ? ' · 2v2' : ''}
              </span>

              <div className="flex items-center gap-1.5 min-w-0">
                {match.phase === 'PLAYING' ? (
                  <span
                    className={`font-semibold truncate ${
                      isMyTurn ? 'text-cyan-300' : 'text-emerald-300'
                    }`}
                  >
                    {isMyTurn
                      ? 'Your Turn — Tap or swipe a line'
                      : is2v2 && activePlayer
                        ? `${activePlayer.name}'s Turn...`
                        : `${opponentName}'s Turn...`}
                  </span>
                ) : (
                  <span className="font-bold text-amber-300">Board Complete</span>
                )}

                {match.bonusTurn && match.lastCapturedCount > 0 && match.phase === 'PLAYING' && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-bold shrink-0 animate-hand-reveal">
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>Bonus Turn! +{match.lastCapturedCount}</span>
                  </span>
                )}
              </div>
            </div>

            {is2v2 && match.phase === 'PLAYING' && activePlayer && (
              <TeamTurnBanner
                roleLabel="Turn"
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

          {/* Responsive Square Dots & Boxes Board */}
          <section
            ref={stageWrapperRef}
            className="relative flex-1 min-h-0 rounded-2xl bg-slate-900/50 backdrop-blur-xl border border-white/10 flex items-center justify-center overflow-hidden p-1.5"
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

            <svg
              ref={svgRef}
              viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
              style={{ width: `${boardPx}px`, height: `${boardPx}px` }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUpOrCancel}
              onPointerCancel={handlePointerUpOrCancel}
              role="application"
              aria-label={`${n} by ${n} Dots and Boxes board`}
              className="rounded-xl bg-[#060B15] border border-cyan-400/25 shadow-[0_0_28px_rgba(6,182,212,0.12)] touch-none select-none cursor-pointer"
            >
              {/* 1. Captured Boxes with Player Initials/Name Stamp */}
              {match.boxes.map((owner, idx) => {
                if (!owner) return null;
                const r = Math.floor(idx / n);
                const c = idx % n;
                const x = PAD + c * cell;
                const y = PAD + r * cell;
                const isHostBox = owner === 'host';
                const stamp = isHostBox ? match.hostStamp : match.guestStamp;
                const inset = Math.max(1.5, cell * 0.06);

                return (
                  <g key={`box-${idx}`}>
                    <rect
                      x={x + inset}
                      y={y + inset}
                      width={cell - inset * 2}
                      height={cell - inset * 2}
                      rx={Math.max(3, cell * 0.12)}
                      fill={
                        isHostBox
                          ? 'rgba(6, 182, 212, 0.22)'
                          : 'rgba(16, 185, 129, 0.22)'
                      }
                      stroke={
                        isHostBox
                          ? 'rgba(34, 211, 238, 0.4)'
                          : 'rgba(52, 211, 153, 0.4)'
                      }
                      strokeWidth={1}
                    />
                    <text
                      x={x + cell / 2}
                      y={y + cell / 2 + stampFontSize * 0.06}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill={isHostBox ? '#67E8F9' : '#6EE7B7'}
                      fontSize={stampFontSize}
                      fontWeight="800"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      letterSpacing="0.04em"
                    >
                      {stamp}
                    </text>
                  </g>
                );
              })}

              {/* 2. Horizontal Line Slots & Drawn Lines */}
              {match.hLines.map((owner, idx) => {
                const r = Math.floor(idx / n);
                const c = idx % n;
                const x1 = PAD + c * cell;
                const y1 = PAD + r * cell;
                const x2 = x1 + cell;
                const isPreview =
                  previewMove?.orientation === 'h' && previewMove.index === idx;
                const isLast =
                  lastMove?.orientation === 'h' && lastMove.index === idx;

                if (!owner && !isPreview) {
                  return (
                    <line
                      key={`h-${idx}`}
                      x1={x1 + dotRadius}
                      y1={y1}
                      x2={x2 - dotRadius}
                      y2={y1}
                      stroke="rgba(148, 163, 184, 0.2)"
                      strokeWidth={Math.max(1.4, lineWidth * 0.36)}
                      strokeDasharray="3 4"
                      strokeLinecap="round"
                    />
                  );
                }

                const lineSide = owner ?? effectiveSide;
                const strokeColor = isPreview
                  ? lineSide === 'host'
                    ? 'rgba(34, 211, 238, 0.75)'
                    : 'rgba(52, 211, 153, 0.75)'
                  : lineSide === 'host'
                    ? '#22D3EE'
                    : '#34D399';

                return (
                  <g key={`h-${idx}`}>
                    {isLast && (
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y1}
                        stroke={lineSide === 'host' ? 'rgba(34, 211, 238, 0.45)' : 'rgba(52, 211, 153, 0.45)'}
                        strokeWidth={lineWidth * 2.2}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y1}
                      stroke={strokeColor}
                      strokeWidth={lineWidth}
                      strokeLinecap="round"
                    />
                    {isLast && (
                      <circle
                        cx={(x1 + x2) / 2}
                        cy={y1}
                        r={Math.max(2.6, lineWidth * 0.65)}
                        fill="#FEF08A"
                      />
                    )}
                  </g>
                );
              })}

              {/* 3. Vertical Line Slots & Drawn Lines */}
              {match.vLines.map((owner, idx) => {
                const r = Math.floor(idx / (n + 1));
                const c = idx % (n + 1);
                const x1 = PAD + c * cell;
                const y1 = PAD + r * cell;
                const y2 = y1 + cell;
                const isPreview =
                  previewMove?.orientation === 'v' && previewMove.index === idx;
                const isLast =
                  lastMove?.orientation === 'v' && lastMove.index === idx;

                if (!owner && !isPreview) {
                  return (
                    <line
                      key={`v-${idx}`}
                      x1={x1}
                      y1={y1 + dotRadius}
                      x2={x1}
                      y2={y2 - dotRadius}
                      stroke="rgba(148, 163, 184, 0.2)"
                      strokeWidth={Math.max(1.4, lineWidth * 0.36)}
                      strokeDasharray="3 4"
                      strokeLinecap="round"
                    />
                  );
                }

                const lineSide = owner ?? effectiveSide;
                const strokeColor = isPreview
                  ? lineSide === 'host'
                    ? 'rgba(34, 211, 238, 0.75)'
                    : 'rgba(52, 211, 153, 0.75)'
                  : lineSide === 'host'
                    ? '#22D3EE'
                    : '#34D399';

                return (
                  <g key={`v-${idx}`}>
                    {isLast && (
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x1}
                        y2={y2}
                        stroke={lineSide === 'host' ? 'rgba(34, 211, 238, 0.45)' : 'rgba(52, 211, 153, 0.45)'}
                        strokeWidth={lineWidth * 2.2}
                        strokeLinecap="round"
                      />
                    )}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x1}
                      y2={y2}
                      stroke={strokeColor}
                      strokeWidth={lineWidth}
                      strokeLinecap="round"
                    />
                    {isLast && (
                      <circle
                        cx={x1}
                        cy={(y1 + y2) / 2}
                        r={Math.max(2.6, lineWidth * 0.65)}
                        fill="#FEF08A"
                      />
                    )}
                  </g>
                );
              })}

              {/* 4. Glowing Dots ((N+1) x (N+1)) */}
              {Array.from({ length: n + 1 }).map((_, r) =>
                Array.from({ length: n + 1 }).map((__, c) => (
                  <circle
                    key={`dot-${r}-${c}`}
                    cx={PAD + c * cell}
                    cy={PAD + r * cell}
                    r={dotRadius}
                    fill="#E2E8F0"
                    stroke="rgba(56, 189, 248, 0.45)"
                    strokeWidth={1.2}
                  />
                ))
              )}
            </svg>
          </section>

          {/* Shared Compact Live Chat Bar (Mobile / Tablet) */}
          {isOnline && (
            <section className="lg:hidden rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {DOTS_QUICK_REACTIONS.map((chip) => (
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

        {/* Desktop Side Column (lg:col-span-4) for Shared Live Chat / Guide */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 overflow-hidden min-h-0">
          {isOnline ? (
            <>
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display text-base font-bold text-white">Live Match Chat</h3>
                  <p className="text-xs text-slate-400">Shared across all 5 games</p>
                </div>
                <MessageSquare className="w-4 h-4 text-emerald-400" />
              </div>

              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
                {messages.length === 0 ? (
                  <p className="my-auto text-center text-xs text-slate-400">
                    Send a quick Dots &amp; Boxes reaction or chat with {opponentName}!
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
                {DOTS_QUICK_REACTIONS.map((chip) => (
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
                <h3 className="font-display text-lg font-bold text-white">Dots &amp; Boxes Guide</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {match.aiDifficulty === 'pro' ? 'Pro Chain AI' : 'Casual AI'} · {n}×{n} Boxes (
                  {totalBoxes} squares)
                </p>
              </div>
              <div className="flex flex-col gap-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-cyan-300">1. Tap or Swipe:</strong> Tap directly between two dots or drag from one dot to an adjacent dot to claim a line.
                </p>
                <p>
                  <strong className="text-emerald-300">2. Complete Squares:</strong> Drawing the 4th side of any box stamps your initials inside for +1 point and grants an immediate Bonus Turn.
                </p>
                <p>
                  <strong className="text-amber-300">3. Switch Anytime:</strong> Use the top switcher bar to jump to Hand Cricket or Flick Soccer whenever you like.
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
          aria-label="Dots and Boxes Match Summary"
        >
          <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-5">
            <div className="text-center flex flex-col items-center gap-2">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
                  isTie
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-300'
                    : didLocalWin
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.25)]'
                      : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
                }`}
              >
                <Trophy className="w-7 h-7" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-slate-400">
                Board Complete · {n}×{n} Boxes
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                {isTie ? 'Match Tied!' : didLocalWin ? 'Victory!' : `${opponentName} Wins`}
              </h2>
              <p className="font-mono text-2xl font-extrabold text-cyan-300 tabular-nums">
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
                className="min-h-[50px] w-full px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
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

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onSwitchGame('cricket')}
                  className="min-h-[46px] px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-cyan-200 font-semibold text-xs cursor-pointer"
                >
                  🏏 Cricket
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchGame('soccer')}
                  className="min-h-[46px] px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-emerald-200 font-semibold text-xs cursor-pointer"
                >
                  ⚽ Soccer
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[46px] px-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" />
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
