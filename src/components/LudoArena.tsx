import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Crown,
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
  LUDO_QUICK_REACTIONS,
  LudoColor,
  LudoMatchState,
} from '../types/game';
import {
  chooseAILudoMove,
  getTokenBoardCoord,
  HOME_STRETCH_COORDS,
  LUDO_COLOR_META,
  OUTER_TRACK_COORDS,
  SAFE_TRACK_INDICES,
  START_OFFSET,
} from '../utils/ludoEngine';
import { GameSwitcherBar } from './GameSwitcherBar';
import { TeamTurnBanner } from './TeamTurnBanner';

interface LudoArenaProps {
  match: LudoMatchState;
  localPlayerId: string;
  isAuthority: boolean; // true in solo mode, or true on Host in online mode
  askPending?: boolean;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onReconnect: () => void;
  onExit: () => void;
  onSwitchGame: (game: ActiveGame) => void;
  onRollDice: () => void;
  onMoveToken: (tokenIndex: number) => void;
  onAutoAdvanceTurn: () => void;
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

const BOARD_SVG_SIZE = 450;
const CELL = BOARD_SVG_SIZE / 15; // 30

const DICE_PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

function getStartTileColor(trackIndex: number): LudoColor | null {
  if (trackIndex === START_OFFSET.red) return 'red';
  if (trackIndex === START_OFFSET.green) return 'green';
  if (trackIndex === START_OFFSET.yellow) return 'yellow';
  if (trackIndex === START_OFFSET.blue) return 'blue';
  return null;
}

function getStarPolygonPoints(cx: number, cy: number, outerR: number, innerR: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`);
  }
  return pts.join(' ');
}

export const LudoArena: React.FC<LudoArenaProps> = ({
  match,
  localPlayerId,
  isAuthority,
  askPending = false,
  connectionStatus,
  muted,
  onToggleMute,
  onReconnect,
  onExit,
  onSwitchGame,
  onRollDice,
  onMoveToken,
  onAutoAdvanceTurn,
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
  const [diceRollingAnim, setDiceRollingAnim] = useState<boolean>(false);

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const desktopChatEndRef = useRef<HTMLDivElement | null>(null);
  const matchRef = useRef(match);
  matchRef.current = match;

  const isOnline = match.mode === 'online';
  const is2v2 = match.ludoMode === '2v2';
  const activeSeat = match.seats[match.currentTurnIndex];
  const localSeat = match.seats.find((s) => s.playerId === localPlayerId) ?? match.seats[0];
  const localTeam = localSeat?.team;
  const effectiveActivePlayerId = match.activeTurnOverridePlayerId || activeSeat?.playerId;
  const isTakeoverActive = Boolean(
    is2v2 && activeSeat?.isAI && match.aiTakeoverPlayerId === localPlayerId
  );
  const isMyTurn =
    match.phase === 'PLAYING' &&
    ((effectiveActivePlayerId === localPlayerId && !activeSeat?.isAI) || isTakeoverActive);

  const isPartnerTurn =
    is2v2 &&
    match.phase === 'PLAYING' &&
    Boolean(activeSeat && !activeSeat.isAI && activeSeat.team && activeSeat.team === localTeam) &&
    effectiveActivePlayerId !== localPlayerId &&
    !match.aiTakeoverPlayerId;
  const isAITeammateTurn =
    is2v2 &&
    match.phase === 'PLAYING' &&
    Boolean(activeSeat?.isAI && activeSeat.team && activeSeat.team === localTeam) &&
    !match.aiTakeoverPlayerId;

  const activeColorMeta = LUDO_COLOR_META[activeSeat?.color ?? 'red'];
  const recentTwoMessages = messages.slice(-2);

  // Measure available square viewport inside 100dvh container
  useEffect(() => {
    const el = stageWrapperRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const size = Math.floor(Math.max(190, Math.min(rect.width - 8, rect.height - 8)));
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

  // Trigger 3D dice animation whenever diceSeq increments
  useEffect(() => {
    if (match.diceSeq === 0) return;
    setDiceRollingAnim(true);
    const t = window.setTimeout(() => setDiceRollingAnim(false), 380);
    return () => window.clearTimeout(t);
  }, [match.diceSeq]);

  // Authority Drivers (Host in Online, Local in Solo):
  // 1) Auto-advance after brief pause when NO_MOVE or FORFEIT_SIXES
  useEffect(() => {
    if (!isAuthority || match.phase !== 'PLAYING' || match.turnStep !== 'ANIMATING') {
      return;
    }
    const t = window.setTimeout(() => {
      const latest = matchRef.current;
      if (latest.phase === 'PLAYING' && latest.turnStep === 'ANIMATING') {
        onAutoAdvanceTurn();
      }
    }, 800);
    return () => window.clearTimeout(t);
  }, [isAuthority, match.phase, match.turnStep, match.diceSeq, onAutoAdvanceTurn]);

  // 2) Auto-move smoothly if active human player has strictly 1 legal move
  useEffect(() => {
    if (
      !isAuthority ||
      match.phase !== 'PLAYING' ||
      match.turnStep !== 'MOVE' ||
      !activeSeat ||
      (activeSeat.isAI && !match.aiTakeoverPlayerId) ||
      match.legalTokenIndices.length !== 1
    ) {
      return;
    }
    const onlyToken = match.legalTokenIndices[0];
    const t = window.setTimeout(() => {
      const latest = matchRef.current;
      if (
        latest.phase === 'PLAYING' &&
        latest.turnStep === 'MOVE' &&
        latest.legalTokenIndices.length === 1
      ) {
        onMoveToken(onlyToken);
      }
    }, 480);
    return () => window.clearTimeout(t);
  }, [
    isAuthority,
    match.phase,
    match.turnStep,
    match.diceSeq,
    match.legalTokenIndices,
    match.aiTakeoverPlayerId,
    activeSeat,
    onMoveToken,
  ]);

  // 3) Smart AI Bot Driver (rolls & moves automatically on Host/Solo; waits 2s if human teammate can take over)
  useEffect(() => {
    if (
      !isAuthority ||
      match.phase !== 'PLAYING' ||
      !activeSeat ||
      !activeSeat.isAI ||
      Boolean(match.aiTakeoverPlayerId)
    ) {
      return;
    }

    const hasHumanPartner =
      is2v2 &&
      Boolean(activeSeat.team) &&
      match.seats.some((s) => s.team === activeSeat.team && !s.isAI);

    if (match.turnStep === 'ROLL') {
      const delay = hasHumanPartner ? 2000 : 560;
      const t = window.setTimeout(() => {
        const latest = matchRef.current;
        const currSeat = latest.seats[latest.currentTurnIndex];
        if (
          latest.phase === 'PLAYING' &&
          latest.turnStep === 'ROLL' &&
          currSeat?.isAI &&
          !latest.aiTakeoverPlayerId
        ) {
          onRollDice();
        }
      }, delay);
      return () => window.clearTimeout(t);
    }

    if (match.turnStep === 'MOVE') {
      const delay = hasHumanPartner ? 2000 : 620;
      const t = window.setTimeout(() => {
        const latest = matchRef.current;
        const currSeat = latest.seats[latest.currentTurnIndex];
        if (
          latest.phase === 'PLAYING' &&
          latest.turnStep === 'MOVE' &&
          currSeat?.isAI &&
          !latest.aiTakeoverPlayerId
        ) {
          const chosen = chooseAILudoMove(latest);
          if (chosen !== null) {
            onMoveToken(chosen);
          }
        }
      }, delay);
      return () => window.clearTimeout(t);
    }
  }, [
    isAuthority,
    is2v2,
    match.phase,
    match.turnStep,
    match.currentTurnIndex,
    match.diceSeq,
    match.aiTakeoverPlayerId,
    match.seats,
    activeSeat,
    onRollDice,
    onMoveToken,
  ]);

  // Compute rendered tokens with smart micro-offsets when multiple tokens share a cell
  const renderedTokens = useMemo(() => {
    interface RawTok {
      color: LudoColor;
      playerId: string;
      tokenIndex: number;
      progress: number;
      row: number;
      col: number;
      isMovable: boolean;
    }

    const list: RawTok[] = [];
    match.seats.forEach((seat) => {
      const isActiveSeat = seat.color === activeSeat?.color;
      const canControlSeat =
        (!seat.isAI && (match.activeTurnOverridePlayerId || seat.playerId) === localPlayerId) ||
        (seat.isAI && match.aiTakeoverPlayerId === localPlayerId);
      seat.tokens.forEach((prog, tokenIndex) => {
        const [row, col] = getTokenBoardCoord(seat.color, tokenIndex, prog);
        const isMovable =
          match.phase === 'PLAYING' &&
          match.turnStep === 'MOVE' &&
          isActiveSeat &&
          canControlSeat &&
          match.legalTokenIndices.includes(tokenIndex);
        list.push({
          color: seat.color,
          playerId: seat.playerId,
          tokenIndex,
          progress: prog,
          row,
          col,
          isMovable,
        });
      });
    });

    // Group by rounded board cell key to stack neatly
    const groups = new Map<string, RawTok[]>();
    list.forEach((tok) => {
      const key = `${tok.row.toFixed(2)}_${tok.col.toFixed(2)}`;
      const arr = groups.get(key) ?? [];
      arr.push(tok);
      groups.set(key, arr);
    });

    const positioned: (RawTok & { cx: number; cy: number; scale: number })[] = [];
    groups.forEach((group) => {
      const count = group.length;
      group.forEach((tok, idx) => {
        let dx = 0;
        let dy = 0;
        let scale = 1;
        if (count > 1 && tok.progress >= 0) {
          const angle = (2 * Math.PI * idx) / count - Math.PI / 4;
          const offset = count === 2 ? 5.2 : 6.2;
          dx = Math.cos(angle) * offset;
          dy = Math.sin(angle) * offset;
          scale = count >= 3 ? 0.78 : 0.86;
        }
        positioned.push({
          ...tok,
          cx: tok.col * CELL + dx,
          cy: tok.row * CELL + dy,
          scale,
        });
      });
    });

    // Draw movable tokens last so they sit on top of stacked piles
    positioned.sort((a, b) => Number(a.isMovable) - Number(b.isMovable));
    return positioned;
  }, [match, activeSeat?.color, localPlayerId]);

  const activeColorSet = useMemo(
    () => new Set(match.seats.map((s) => s.color)),
    [match.seats]
  );

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatDraft.trim();
    if (!cleaned) return;
    onSendChat(cleaned, false);
    setChatDraft('');
  };

  const localRematchReady = match.rematchReadyIds.includes(localPlayerId);
  const humanSeats = match.seats.filter((s) => !s.isAI);
  const displayedDice = match.diceValue ?? 6;
  const pips = DICE_PIPS[displayedDice] ?? DICE_PIPS[1];

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Lights */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/3 w-72 h-72 rounded-full bg-rose-500/10 blur-[100px]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 rounded-full bg-amber-500/10 blur-[100px]" />
      </div>

      {/* 1. Compact Header with 5-Game Switcher */}
      <header className="relative z-10 h-12 px-2 sm:px-6 max-w-6xl w-full mx-auto flex items-center justify-between gap-1.5 border-b border-white/8 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[40px] px-1.5 sm:px-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/8 flex items-center gap-1 text-xs sm:text-sm font-medium cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>

        <GameSwitcherBar activeGame="ludo" onSwitchGame={onSwitchGame} compact />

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
            className="min-h-[40px] min-w-[36px] sm:min-w-[40px] rounded-lg hover:bg-white/8 text-slate-200 flex items-center justify-center cursor-pointer"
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
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto px-2 sm:px-6 py-1.5 sm:py-2 flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 overflow-hidden">
        {/* Left / Board Column */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 lg:col-span-8">
          {/* Player Roster Strip (2, 3, or 4 Seats) */}
          <section
            className={`grid gap-1.5 shrink-0 ${
              match.seats.length === 2
                ? 'grid-cols-2'
                : match.seats.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-4'
            }`}
          >
            {match.seats.map((seat) => {
              const meta = LUDO_COLOR_META[seat.color];
              const isTurn =
                match.phase === 'PLAYING' && activeSeat?.color === seat.color;
              const isMe = !seat.isAI && seat.playerId === localPlayerId;
              const homeCount = seat.tokens.filter((p) => p === 56).length;

              return (
                <div
                  key={seat.color}
                  className={`rounded-xl px-2 py-1.5 border transition-all flex items-center justify-between gap-1 min-w-0 ${
                    isTurn
                      ? `${meta.bgClass} ${meta.borderClass} shadow-[0_0_16px_${meta.glow}]`
                      : 'bg-slate-900/75 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: meta.hex,
                        boxShadow: isTurn ? `0 0 8px ${meta.hex}` : undefined,
                      }}
                    />
                    <span className="text-[11px] sm:text-xs font-bold text-white truncate">
                      {seat.name}
                      {isMe ? ' (You)' : ''}
                    </span>
                    {seat.isAI && (
                      <Bot className="w-3 h-3 text-slate-400 shrink-0 hidden sm:inline" />
                    )}
                  </div>

                  <span className="font-mono text-[10px] sm:text-[11px] font-bold text-slate-200 tabular-nums shrink-0">
                    {is2v2 && seat.team ? `${seat.team} ` : ''}
                    {seat.finishedRank
                      ? `#${seat.finishedRank}`
                      : `${homeCount}/${match.tokensPerPlayer}`}
                  </span>
                </div>
              );
            })}
          </section>

          {is2v2 && match.phase === 'PLAYING' && activeSeat && (
            <TeamTurnBanner
              roleLabel={`Team ${activeSeat.team ?? 'A'}`}
              activePlayerName={activeSeat.name}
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
            <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/15 border border-rose-400/35 px-2.5 py-1 text-[11px] text-rose-200 shrink-0">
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

          {/* Responsive Square 15x15 Neon Ludo Board */}
          <section
            ref={stageWrapperRef}
            className="relative flex-1 min-h-0 rounded-2xl bg-slate-900/50 backdrop-blur-xl border border-white/10 flex items-center justify-center overflow-hidden p-1"
          >
            {/* Floating Reaction Toast */}
            {floatingBubble && (
              <div
                key={floatingBubble.id}
                className="absolute top-2 right-2 z-20 max-w-[190px] px-3 py-1.5 rounded-xl bg-slate-800/95 border border-cyan-400/50 text-xs font-semibold text-white shadow-lg truncate animate-float-bubble pointer-events-none"
              >
                {floatingBubble.senderName}: {floatingBubble.text}
              </div>
            )}

            <svg
              viewBox={`0 0 ${BOARD_SVG_SIZE} ${BOARD_SVG_SIZE}`}
              style={{ width: `${boardPx}px`, height: `${boardPx}px` }}
              role="application"
              aria-label="Ludo Board"
              className="rounded-xl bg-[#090F1D] border border-white/15 shadow-[0_0_28px_rgba(15,23,42,0.75)] select-none touch-manipulation"
            >
              {/* 1. Outer Track 52 Squares */}
              {OUTER_TRACK_COORDS.map(([r, c], trackIdx) => {
                const startColor = getStartTileColor(trackIdx);
                const isSafe = SAFE_TRACK_INDICES.has(trackIdx);
                const fill = startColor
                  ? LUDO_COLOR_META[startColor].darkHex
                  : 'rgba(15, 23, 42, 0.92)';
                const stroke = startColor
                  ? LUDO_COLOR_META[startColor].hex
                  : 'rgba(148, 163, 184, 0.22)';

                return (
                  <g key={`track-${trackIdx}`}>
                    <rect
                      x={c * CELL}
                      y={r * CELL}
                      width={CELL}
                      height={CELL}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={startColor ? 1.3 : 0.8}
                    />
                    {isSafe && (
                      <polygon
                        points={getStarPolygonPoints(
                          c * CELL + CELL / 2,
                          r * CELL + CELL / 2,
                          CELL * 0.34,
                          CELL * 0.15
                        )}
                        fill={startColor ? '#F8FAFC' : 'rgba(251, 191, 36, 0.85)'}
                        opacity={startColor ? 0.95 : 0.85}
                      />
                    )}
                  </g>
                );
              })}

              {/* 2. Home-Stretch Colored Columns (5 tiles per color) */}
              {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) => {
                const active = activeColorSet.has(color);
                return HOME_STRETCH_COORDS[color].map(([r, c], idx) => (
                  <rect
                    key={`hs-${color}-${idx}`}
                    x={c * CELL}
                    y={r * CELL}
                    width={CELL}
                    height={CELL}
                    fill={LUDO_COLOR_META[color].hex}
                    fillOpacity={active ? 0.34 : 0.12}
                    stroke={LUDO_COLOR_META[color].hex}
                    strokeOpacity={active ? 0.7 : 0.25}
                    strokeWidth={0.9}
                  />
                ));
              })}

              {/* 3. Four 6x6 Corner Home Bases */}
              {(
                [
                  { color: 'red' as LudoColor, x: 0, y: 0 },
                  { color: 'green' as LudoColor, x: 9 * CELL, y: 0 },
                  { color: 'yellow' as LudoColor, x: 9 * CELL, y: 9 * CELL },
                  { color: 'blue' as LudoColor, x: 0, y: 9 * CELL },
                ] as const
              ).map(({ color, x, y }) => {
                const meta = LUDO_COLOR_META[color];
                const isActive = activeColorSet.has(color);
                const isTurn =
                  match.phase === 'PLAYING' && activeSeat?.color === color;
                const pad = CELL * 0.95;

                return (
                  <g key={`base-${color}`} opacity={isActive ? 1 : 0.35}>
                    <rect
                      x={x + 1}
                      y={y + 1}
                      width={6 * CELL - 2}
                      height={6 * CELL - 2}
                      rx={10}
                      fill={meta.darkHex}
                      fillOpacity={0.78}
                      stroke={meta.hex}
                      strokeWidth={isTurn ? 3 : 1.5}
                    />
                    <rect
                      x={x + pad}
                      y={y + pad}
                      width={6 * CELL - pad * 2}
                      height={6 * CELL - pad * 2}
                      rx={10}
                      fill="#0B1222"
                      stroke={meta.hex}
                      strokeOpacity={0.55}
                      strokeWidth={1.2}
                    />
                  </g>
                );
              })}

              {/* Yard Token Pads */}
              {(['red', 'green', 'yellow', 'blue'] as LudoColor[]).map((color) => {
                const isActive = activeColorSet.has(color);
                const meta = LUDO_COLOR_META[color];
                return Array.from({ length: 4 }, (_, idx) => {
                  const [row, col] = getTokenBoardCoord(color, idx, -1);
                  return (
                    <circle
                      key={`pad-${color}-${idx}`}
                      cx={col * CELL}
                      cy={row * CELL}
                      r={CELL * 0.44}
                      fill={meta.hex}
                      fillOpacity={isActive ? 0.16 : 0.06}
                      stroke={meta.hex}
                      strokeOpacity={isActive ? 0.5 : 0.2}
                      strokeWidth={1.2}
                    />
                  );
                });
              })}

              {/* 4. Center 3x3 Home Finish Triangles */}
              <g>
                {/* Left Triangle = Red */}
                <polygon
                  points={`${6 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL} ${6 * CELL},${9 * CELL}`}
                  fill={LUDO_COLOR_META.red.hex}
                  fillOpacity={0.62}
                  stroke="#0F172A"
                  strokeWidth={1.5}
                />
                {/* Top Triangle = Green */}
                <polygon
                  points={`${6 * CELL},${6 * CELL} ${9 * CELL},${6 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
                  fill={LUDO_COLOR_META.green.hex}
                  fillOpacity={0.62}
                  stroke="#0F172A"
                  strokeWidth={1.5}
                />
                {/* Right Triangle = Yellow */}
                <polygon
                  points={`${9 * CELL},${6 * CELL} ${9 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL}`}
                  fill={LUDO_COLOR_META.yellow.hex}
                  fillOpacity={0.62}
                  stroke="#0F172A"
                  strokeWidth={1.5}
                />
                {/* Bottom Triangle = Blue */}
                <polygon
                  points={`${6 * CELL},${9 * CELL} ${7.5 * CELL},${7.5 * CELL} ${9 * CELL},${9 * CELL}`}
                  fill={LUDO_COLOR_META.blue.hex}
                  fillOpacity={0.62}
                  stroke="#0F172A"
                  strokeWidth={1.5}
                />
                <circle
                  cx={7.5 * CELL}
                  cy={7.5 * CELL}
                  r={CELL * 0.44}
                  fill="#0B1222"
                  stroke="#FDE047"
                  strokeWidth={1.5}
                />
                <text
                  x={7.5 * CELL}
                  y={7.5 * CELL + 1}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="12"
                >
                  👑
                </text>
              </g>

              {/* 5. Active Game Tokens */}
              {renderedTokens.map((tok) => {
                const meta = LUDO_COLOR_META[tok.color];
                const radius = CELL * 0.37 * tok.scale;

                return (
                  <g
                    key={`tok-${tok.color}-${tok.tokenIndex}`}
                    onClick={() => {
                      if (tok.isMovable) {
                        onMoveToken(tok.tokenIndex);
                      }
                    }}
                    className={tok.isMovable ? 'cursor-pointer' : undefined}
                    style={{
                      transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  >
                    {/* Invisible enlarged tap target for mobile ergonomics */}
                    {tok.isMovable && (
                      <circle cx={tok.cx} cy={tok.cy} r={CELL * 0.68} fill="transparent" />
                    )}

                    {/* Pulsing halo ring on movable tokens */}
                    {tok.isMovable && (
                      <circle
                        cx={tok.cx}
                        cy={tok.cy}
                        r={radius + 5}
                        fill="none"
                        stroke="#F8FAFC"
                        strokeWidth={2.2}
                        strokeDasharray="4 3"
                      >
                        <animateTransform
                          attributeName="transform"
                          type="rotate"
                          from={`0 ${tok.cx} ${tok.cy}`}
                          to={`360 ${tok.cx} ${tok.cy}`}
                          dur="2.2s"
                          repeatCount="indefinite"
                        />
                      </circle>
                    )}

                    {/* Token Outer Pawn Shadow & Disc */}
                    <circle
                      cx={tok.cx}
                      cy={tok.cy + 1.5}
                      r={radius}
                      fill="rgba(2, 6, 23, 0.72)"
                    />
                    <circle
                      cx={tok.cx}
                      cy={tok.cy}
                      r={radius}
                      fill={meta.hex}
                      stroke="#F8FAFC"
                      strokeWidth={tok.isMovable ? 2.4 : 1.6}
                    />
                    <circle
                      cx={tok.cx}
                      cy={tok.cy}
                      r={radius * 0.48}
                      fill="#0B1222"
                      fillOpacity={0.38}
                      stroke="#F8FAFC"
                      strokeOpacity={0.65}
                      strokeWidth={1}
                    />
                  </g>
                );
              })}
            </svg>
          </section>

          {/* Compact Thumb-Zone Dice & Turn Action Bar */}
          <section className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 px-3 py-2 flex items-center justify-between gap-2.5 shrink-0">
            <div className="min-w-0 flex-1 flex flex-col">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeColorMeta.hex }}
                />
                <span className={`text-xs sm:text-sm font-bold truncate ${activeColorMeta.textClass}`}>
                  {match.phase === 'MATCH_OVER'
                    ? 'Match Finished!'
                    : isMyTurn
                      ? match.turnStep === 'ROLL'
                        ? 'Your Turn — Tap Dice to Roll'
                        : match.legalTokenIndices.length === 1
                          ? 'Moving your only token...'
                          : 'Tap a glowing token to move'
                      : activeSeat?.isAI
                        ? `${activeSeat.name} is thinking...`
                        : `${activeSeat?.name}'s Turn...`}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate mt-0.5">
                {match.lastEvent?.message || 'Roll a 6 to deploy a token from Home Yard.'}
              </p>
            </div>

            {/* Interactive 3D-Style Dice Roll Button */}
            <button
              type="button"
              disabled={!isMyTurn || match.turnStep !== 'ROLL'}
              onClick={onRollDice}
              aria-label={isMyTurn && match.turnStep === 'ROLL' ? 'Roll Dice' : `Dice shows ${displayedDice}`}
              className={`relative w-12 h-12 sm:w-13 sm:h-13 rounded-2xl flex items-center justify-center shrink-0 transition-all ${
                diceRollingAnim ? 'animate-dice-roll' : ''
              } ${
                isMyTurn && match.turnStep === 'ROLL'
                  ? 'bg-gradient-to-br from-white via-slate-100 to-slate-300 text-slate-950 shadow-[0_0_24px_rgba(255,255,255,0.4)] hover:scale-105 active:scale-95 cursor-pointer ring-2 ring-amber-400'
                  : 'bg-slate-800/90 border border-white/15 text-white opacity-90 cursor-default'
              }`}
            >
              <svg viewBox="0 0 100 100" className="w-9 h-9">
                <rect
                  x="6"
                  y="6"
                  width="88"
                  height="88"
                  rx="18"
                  fill={isMyTurn && match.turnStep === 'ROLL' ? '#FFFFFF' : '#1E293B'}
                  stroke={activeColorMeta.hex}
                  strokeWidth="6"
                />
                {pips.map(([px, py], i) => (
                  <circle
                    key={i}
                    cx={px}
                    cy={py}
                    r="9.5"
                    fill={
                      displayedDice === 6
                        ? activeColorMeta.hex
                        : isMyTurn && match.turnStep === 'ROLL'
                          ? '#0F172A'
                          : '#F8FAFC'
                    }
                  />
                ))}
              </svg>
            </button>
          </section>

          {/* Shared Compact Group Chat Bar (Mobile / Tablet) */}
          {isOnline && (
            <section className="lg:hidden rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {LUDO_QUICK_REACTIONS.map((chip) => (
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
                    const msgColor = m.senderColor
                      ? LUDO_COLOR_META[m.senderColor].textClass
                      : m.senderId === localPlayerId
                        ? 'text-cyan-300'
                        : 'text-emerald-300';
                    return (
                      <p key={m.id} className="text-[11px] text-slate-300 truncate leading-tight">
                        <span className={`font-semibold ${msgColor}`}>
                          {m.senderId === localPlayerId ? 'You' : m.senderName}:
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
                  placeholder="Send group chat message..."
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

        {/* Desktop Side Column (lg:col-span-4) for Group Chat / Ludo Guide */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 overflow-hidden min-h-0">
          {isOnline ? (
            <>
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display text-base font-bold text-white">Room Group Chat</h3>
                  <p className="text-xs text-slate-400">
                    Synced across all {humanSeats.length} connected player
                    {humanSeats.length === 1 ? '' : 's'}
                  </p>
                </div>
                <MessageSquare className="w-4 h-4 text-emerald-400" />
              </div>

              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
                {messages.length === 0 ? (
                  <p className="my-auto text-center text-xs text-slate-400">
                    Send a Ludo reaction or chat with everyone in the room!
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderId
                      ? msg.senderId === localPlayerId
                      : msg.senderSide === 'host' && localSeat?.isHost;
                    const time = new Date(msg.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const colorHex = msg.senderColor
                      ? LUDO_COLOR_META[msg.senderColor].hex
                      : undefined;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-0.5">
                          {colorHex && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: colorHex }}
                            />
                          )}
                          <span className="font-medium text-slate-300">
                            {isMine ? 'You' : msg.senderName}
                          </span>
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
                {LUDO_QUICK_REACTIONS.map((chip) => (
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
                  placeholder="Type a group message..."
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
                <h3 className="font-display text-lg font-bold text-white">Ludo Match Guide</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {match.playerCount} Players · {match.tokensPerPlayer} Tokens Each ·{' '}
                  {match.aiDifficulty === 'pro' ? 'Pro AI Bots' : 'Casual AI Bots'}
                </p>
              </div>
              <div className="flex flex-col gap-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-amber-300">1. Roll 6 to Deploy:</strong> Roll a{' '}
                  <span className="font-mono">6</span> to bring a token out of your Home Yard onto
                  your colored Star start tile.
                </p>
                <p>
                  <strong className="text-rose-300">2. Bonus Rolls:</strong> Earn an extra roll
                  whenever you roll a <span className="font-mono">6</span> (max 3 in a row), capture
                  an opponent, or reach the Center Home!
                </p>
                <p>
                  <strong className="text-emerald-300">3. Safe Star Squares:</strong> Tokens on any
                  of the 8 Star squares cannot be captured.
                </p>
              </div>
            </div>
          )}
        </aside>
      </main>

      {/* Multi-Player Podium Modal */}
      {match.phase === 'MATCH_OVER' && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ludo Match Podium"
        >
          <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-4">
            <div className="text-center flex flex-col items-center gap-2">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/45 text-amber-300 flex items-center justify-center shadow-[0_0_28px_rgba(245,158,11,0.25)]">
                <Trophy className="w-7 h-7" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-slate-400">
                {is2v2
                  ? 'Ludo 2v2 Teams · Red & Yellow vs Green & Blue'
                  : `Ludo Podium · ${match.playerCount} Players`}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                {is2v2 && match.winningTeam
                  ? `Team ${match.winningTeam} Wins! (${
                      match.winningTeam === 'A' ? 'Red & Yellow' : 'Green & Blue'
                    })`
                  : `${
                      match.seats.find((s) => s.color === match.finishOrder[0])?.name || 'Winner'
                    } Wins!`}
              </h2>
            </div>

            {/* Podium List (1st, 2nd, 3rd, 4th) */}
            <div className="flex flex-col gap-2">
              {match.finishOrder.map((color, idx) => {
                const seat = match.seats.find((s) => s.color === color);
                if (!seat) return null;
                const meta = LUDO_COLOR_META[color];
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '4th';
                return (
                  <div
                    key={color}
                    className={`rounded-xl px-3.5 py-2.5 border flex items-center justify-between gap-2 ${
                      idx === 0
                        ? `${meta.bgClass} ${meta.borderClass}`
                        : 'bg-slate-950/70 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-base shrink-0">{medal}</span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <span className="text-sm font-bold text-white truncate">
                        {seat.name}
                        {!seat.isAI && seat.playerId === localPlayerId ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-300 shrink-0">
                      {idx === 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Crown className="w-3.5 h-3.5" />
                          <span>Champion</span>
                        </span>
                      ) : (
                        `#${idx + 1} Place`
                      )}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onRematch}
                disabled={isOnline && localRematchReady}
                className="min-h-[50px] w-full px-4 rounded-xl bg-gradient-to-r from-rose-500 via-amber-500 to-emerald-500 hover:brightness-110 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {isOnline && localRematchReady
                    ? `Waiting for Players (${match.rematchReadyIds.length}/${humanSeats.length})`
                    : 'Play Again (Rematch)'}
                </span>
              </button>

              <div className="grid grid-cols-5 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSwitchGame('cricket')}
                  className="min-h-[42px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-cyan-200 font-semibold text-[11px] cursor-pointer"
                >
                  🏏
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchGame('soccer')}
                  className="min-h-[42px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-emerald-200 font-semibold text-[11px] cursor-pointer"
                >
                  ⚽
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchGame('dots')}
                  className="min-h-[42px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-sky-200 font-semibold text-[11px] cursor-pointer"
                >
                  🟦
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchGame('bricks')}
                  className="min-h-[42px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-amber-200 font-semibold text-[11px] cursor-pointer"
                >
                  🧱
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[42px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
