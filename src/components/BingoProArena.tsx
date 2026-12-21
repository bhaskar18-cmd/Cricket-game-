import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Eraser,
  Grid3x3,
  MessageCircle,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  BingoAccent,
  BingoCompletedLine,
  BingoGridDim,
  BingoPlayerCount,
  BingoPublicMatchState,
  BingoPublicPlayer,
} from '../types/bingoPro';
import { ChatMessage } from '../types/game';
import {
  chooseBingoNumberForBoard,
  computeMarkedFromCalls,
  createEmptyBoard,
  createShuffledBoard,
  evaluateCompletedLines,
  getNextSequentialNumber,
  getTargetLines,
  getTotalNumbers,
  GRID_DIMS,
  GRID_PRESETS,
  hasDiagonalLines,
  isBoardComplete,
  PLAYER_COUNTS,
  TURN_TIMER_SECONDS,
} from '../utils/bingoProEngine';
import { bingoProSound } from '../utils/bingoProSound';
import { LeaveLobbyModal } from './LeaveLobbyModal';

interface BingoProArenaProps {
  match: BingoPublicMatchState;
  localPlayerId: string;
  isRoomHost: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onLeaveToLobby: () => void;
  onSubmitBoardReady: (board: number[]) => void;
  onCallNumber: (num: number, autoTimedOut?: boolean) => void;
  onPlayAgain: () => void;
  onChangeGridAndRestart: (config: {
    rows: BingoGridDim;
    cols: BingoGridDim;
    playerCount: BingoPlayerCount;
    timerEnabled: boolean;
  }) => void;
  unreadCount: number;
  floatingBubble: ChatMessage | null;
  onOpenChatDrawer: () => void;
}

const ACCENT_STYLES: Record<
  BingoAccent,
  {
    ring: string;
    bg: string;
    dot: string;
    lineGlow: string;
    lineCore: string;
  }
> = {
  cyan: {
    ring: 'ring-2 ring-cyan-400 border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.38)]',
    bg: 'bg-cyan-500/18',
    dot: 'bg-cyan-400',
    lineGlow: 'rgba(34, 211, 238, 0.72)',
    lineCore: '#a5f3fc',
  },
  purple: {
    ring: 'ring-2 ring-purple-400 border-purple-400/70 shadow-[0_0_20px_rgba(192,132,252,0.38)]',
    bg: 'bg-purple-500/18',
    dot: 'bg-purple-400',
    lineGlow: 'rgba(192, 132, 252, 0.72)',
    lineCore: '#e9d5ff',
  },
  emerald: {
    ring: 'ring-2 ring-emerald-400 border-emerald-400/70 shadow-[0_0_20px_rgba(52,211,153,0.35)]',
    bg: 'bg-emerald-500/18',
    dot: 'bg-emerald-400',
    lineGlow: 'rgba(52, 211, 153, 0.7)',
    lineCore: '#a7f3d0',
  },
  amber: {
    ring: 'ring-2 ring-amber-400 border-amber-400/70 shadow-[0_0_20px_rgba(251,191,36,0.35)]',
    bg: 'bg-amber-500/18',
    dot: 'bg-amber-400',
    lineGlow: 'rgba(251, 191, 36, 0.7)',
    lineCore: '#fde68a',
  },
};

function getLineCoords(line: BingoCompletedLine, rows: number, cols: number) {
  const first = line.cells[0];
  const last = line.cells[line.cells.length - 1];
  const r1 = Math.floor(first / cols);
  const c1 = first % cols;
  const r2 = Math.floor(last / cols);
  const c2 = last % cols;
  return {
    x1: ((c1 + 0.5) / cols) * 100,
    y1: ((r1 + 0.5) / rows) * 100,
    x2: ((c2 + 0.5) / cols) * 100,
    y2: ((r2 + 0.5) / rows) * 100,
  };
}

function getLineStrokeWidth(rows: number, cols: number, mini: boolean): number {
  const maxDim = Math.max(rows, cols);
  const base = mini ? 3.2 : 2.1;
  return Math.max(1.25, base - (maxDim - 4) * 0.2);
}

const CompletedLinesOverlay: React.FC<{
  lines: BingoCompletedLine[];
  rows: number;
  cols: number;
  accent: BingoAccent;
  mini?: boolean;
}> = ({ lines, rows, cols, accent, mini = false }) => {
  if (lines.length === 0) return null;
  const palette = ACCENT_STYLES[accent];
  const glowWidth = getLineStrokeWidth(rows, cols, mini) * 1.9;
  const coreWidth = getLineStrokeWidth(rows, cols, mini) * 0.7;

  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible"
    >
      {lines.map((line) => {
        const { x1, y1, x2, y2 } = getLineCoords(line, rows, cols);
        return (
          <g key={line.id}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              pathLength={100}
              stroke={palette.lineGlow}
              strokeWidth={glowWidth}
              strokeLinecap="round"
              className={mini ? undefined : 'bingo-line-sweep'}
            />
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              pathLength={100}
              stroke={palette.lineCore}
              strokeWidth={coreWidth}
              strokeLinecap="round"
              className={mini ? undefined : 'bingo-line-sweep'}
            />
          </g>
        );
      })}
    </svg>
  );
};

export const BingoProArena: React.FC<BingoProArenaProps> = ({
  match,
  localPlayerId,
  isRoomHost,
  muted,
  onToggleMute,
  onLeaveToLobby,
  onSubmitBoardReady,
  onCallNumber,
  onPlayAgain,
  onChangeGridAndRestart,
  unreadCount,
  floatingBubble,
  onOpenChatDrawer,
}) => {
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showGridModal, setShowGridModal] = useState(false);
  const [draftRows, setDraftRows] = useState<BingoGridDim>(match.rows);
  const [draftCols, setDraftCols] = useState<BingoGridDim>(match.cols);
  const [draftPlayers, setDraftPlayers] = useState<BingoPlayerCount>(match.playerCount);
  const [draftTimer, setDraftTimer] = useState<boolean>(match.timerEnabled);

  // Strictly local private board state (never shared with opponents during SETUP_BOARD / PLAYING)
  const [localBoard, setLocalBoard] = useState<(number | null)[]>(() =>
    createShuffledBoard(match.rows, match.cols)
  );
  const [setupHistory, setSetupHistory] = useState<number[]>([]);
  const [swapSourceIndex, setSwapSourceIndex] = useState<number | null>(null);
  const [boardResetKey, setBoardResetKey] = useState<number>(0);

  const [secondsLeft, setSecondsLeft] = useState<number>(TURN_TIMER_SECONDS);
  const [lineToast, setLineToast] = useState<{ text: string; key: number } | null>(null);

  const lastTickSecRef = useRef<number>(TURN_TIMER_SECONDS);
  const lastSoundSeqRef = useRef<number>(0);
  const prevLinesCountRef = useRef<number>(0);
  const prevPhaseRef = useRef<BingoPublicMatchState['phase']>(match.phase);
  const prevDimsRef = useRef<string>(`${match.rows}x${match.cols}`);
  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const registerTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  // Keep Bingo Pro Web Audio SFX synced with hub mute toggle
  useEffect(() => {
    bingoProSound.setMuted(muted);
  }, [muted]);

  // Reset local private board cleanly whenever a brand-new round starts or grid dimensions change
  useEffect(() => {
    const dimsKey = `${match.rows}x${match.cols}`;
    const enteredFreshSetup =
      match.phase === 'SETUP_BOARD' &&
      (prevPhaseRef.current !== 'SETUP_BOARD' || prevDimsRef.current !== dimsKey);

    if (enteredFreshSetup) {
      setLocalBoard(createShuffledBoard(match.rows, match.cols));
      setSetupHistory([]);
      setSwapSourceIndex(null);
      setBoardResetKey((k) => k + 1);
      setLineToast(null);
      setShowGridModal(false);
      prevLinesCountRef.current = 0;
      lastSoundSeqRef.current = 0;
      clearTimers();
    }

    prevPhaseRef.current = match.phase;
    prevDimsRef.current = dimsKey;
  }, [match.phase, match.rows, match.cols, clearTimers]);

  const localPlayer = useMemo(
    () => match.players.find((p) => p.id === localPlayerId) ?? match.players[0],
    [match.players, localPlayerId]
  );

  const localMarked = useMemo(
    () => computeMarkedFromCalls(localBoard, match.calledNumbers),
    [localBoard, match.calledNumbers]
  );

  const localCompletedLines = useMemo(() => {
    if (!isBoardComplete(localBoard)) return [];
    return evaluateCompletedLines(match.rows, match.cols, localMarked);
  }, [localBoard, localMarked, match.rows, match.cols]);

  const localCompletedCells = useMemo(() => {
    const s = new Set<number>();
    localCompletedLines.forEach((l) => l.cells.forEach((idx) => s.add(idx)));
    return s;
  }, [localCompletedLines]);

  const currentTurnPlayer = match.players[match.currentTurnIndex];
  const isLocalTurn =
    match.phase === 'PLAYING' && currentTurnPlayer?.id === localPlayerId;
  const isLocalReady = Boolean(localPlayer?.ready);
  const canControlHostSettings = match.mode === 'solo' || isRoomHost;

  // Audio + inline line-completion toast on every new resolved call
  useEffect(() => {
    if (!match.lastCall || match.lastCall.seq <= lastSoundSeqRef.current) {
      return;
    }
    lastSoundSeqRef.current = match.lastCall.seq;

    if (match.phase === 'MATCH_OVER') {
      if (match.winnerIds.includes(localPlayerId)) bingoProSound.playVictory();
      else bingoProSound.playDefeat();
      return;
    }

    const curCount = localCompletedLines.length;
    const prevCount = prevLinesCountRef.current;
    prevLinesCountRef.current = curCount;

    if (curCount > prevCount) {
      const gained = curCount - prevCount;
      bingoProSound.playLineComplete(curCount);
      const key = Date.now();
      setLineToast({
        text:
          gained > 1
            ? `${gained} Lines Completed · ${curCount}/${match.targetLines}`
            : `Line Completed · ${curCount}/${match.targetLines}`,
        key,
      });
      registerTimeout(() => {
        setLineToast((prev) => (prev?.key === key ? null : prev));
      }, 1700);
    } else {
      bingoProSound.playCross(match.lastCall.calledById === localPlayerId);
    }
  }, [
    match.lastCall,
    match.phase,
    match.winnerIds,
    match.targetLines,
    localCompletedLines.length,
    localPlayerId,
    registerTimeout,
  ]);

  // Optional 15-second turn countdown timer (auto-picks safely on local player's board)
  useEffect(() => {
    if (match.phase !== 'PLAYING' || !match.timerEnabled || !isLocalTurn) {
      setSecondsLeft(TURN_TIMER_SECONDS);
      lastTickSecRef.current = TURN_TIMER_SECONDS;
      return;
    }

    const startedAt = match.turnStartedAt;
    const interval = window.setInterval(() => {
      const elapsedSec = (Date.now() - startedAt) / 1000;
      const remaining = Math.max(0, Math.ceil(TURN_TIMER_SECONDS - elapsedSec));
      setSecondsLeft(remaining);

      if (remaining > 0 && remaining <= 3 && remaining < lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        bingoProSound.playTimerTick();
      }

      if (remaining <= 0) {
        window.clearInterval(interval);
        const numericBoard = localBoard.every((v) => v !== null)
          ? (localBoard as number[])
          : createShuffledBoard(match.rows, match.cols);
        const pick = chooseBingoNumberForBoard(
          match.rows,
          match.cols,
          numericBoard,
          match.calledNumbers
        );
        onCallNumber(pick, true);
      }
    }, 150);

    return () => window.clearInterval(interval);
  }, [
    match.phase,
    match.timerEnabled,
    match.turnStartedAt,
    match.rows,
    match.cols,
    match.calledNumbers,
    isLocalTurn,
    localBoard,
    onCallNumber,
  ]);

  // Setup Board Actions
  const handleAutoShuffle = () => {
    if (isLocalReady) return;
    bingoProSound.playSwap();
    setLocalBoard(createShuffledBoard(match.rows, match.cols));
    setSetupHistory([]);
    setSwapSourceIndex(null);
    setBoardResetKey((k) => k + 1);
  };

  const handleClear = () => {
    if (isLocalReady) return;
    bingoProSound.playTap();
    setLocalBoard(createEmptyBoard(match.rows, match.cols));
    setSetupHistory([]);
    setSwapSourceIndex(null);
  };

  const handleUndo = () => {
    if (isLocalReady || setupHistory.length === 0) return;
    bingoProSound.playTap();
    const lastIdx = setupHistory[setupHistory.length - 1];
    setLocalBoard((prev) => prev.map((v, i) => (i === lastIdx ? null : v)));
    setSetupHistory((prev) => prev.slice(0, -1));
    setSwapSourceIndex(null);
  };

  const handleSetupCellTap = (index: number) => {
    if (isLocalReady) return;
    const val = localBoard[index];

    if (val === null) {
      const nextNum = getNextSequentialNumber(localBoard);
      if (nextNum === null) return;
      bingoProSound.playPlace(nextNum);
      setLocalBoard((prev) => prev.map((v, i) => (i === index ? nextNum : v)));
      setSetupHistory((prev) => [...prev, index]);
      setSwapSourceIndex(null);
      return;
    }

    if (swapSourceIndex === null) {
      bingoProSound.playTap();
      setSwapSourceIndex(index);
      return;
    }

    if (swapSourceIndex === index) {
      bingoProSound.playTap();
      setSwapSourceIndex(null);
      return;
    }

    bingoProSound.playSwap();
    setLocalBoard((prev) => {
      const next = [...prev];
      const tmp = next[swapSourceIndex];
      next[swapSourceIndex] = next[index];
      next[index] = tmp;
      return next;
    });
    setSwapSourceIndex(null);
  };

  const handleReady = () => {
    if (!isBoardComplete(localBoard) || isLocalReady) return;
    bingoProSound.playLineComplete(1);
    onSubmitBoardReady(localBoard as number[]);
  };

  const handleOpenGridModal = () => {
    bingoProSound.playTap();
    setDraftRows(match.rows);
    setDraftCols(match.cols);
    setDraftPlayers(match.playerCount);
    setDraftTimer(match.timerEnabled);
    setShowGridModal(true);
  };

  const boardComplete = isBoardComplete(localBoard);
  const nextManualNum = getNextSequentialNumber(localBoard);
  const localLinesCount = localCompletedLines.length;
  const progressPct = Math.min(
    100,
    Math.round((localLinesCount / match.targetLines) * 100)
  );
  const waitingCount = match.players.filter((p) => !p.ready).length;
  const winners = match.players.filter((p) => match.winnerIds.includes(p.id));
  const isTieWin = winners.length > 1;
  const didLocalWin = match.winnerIds.includes(localPlayerId);
  const hasRematchVoted = match.rematchReadyIds.includes(localPlayerId);

  const boardMaxWidth =
    match.cols >= 7
      ? 'max-w-[460px]'
      : match.cols === 6
        ? 'max-w-[440px]'
        : 'max-w-[420px]';

  const getCellFontClass = (cols: number, rows: number, mini: boolean) => {
    const d = Math.max(cols, rows);
    if (mini) {
      if (d >= 7) return 'text-[9px]';
      if (d >= 6) return 'text-[10px]';
      return 'text-[11px]';
    }
    if (d >= 7) return 'text-xs sm:text-sm';
    if (d >= 6) return 'text-sm sm:text-base';
    return 'text-base sm:text-lg';
  };

  const renderRevealCard = (p: BingoPublicPlayer) => {
    const revealed = match.revealedBoards?.find((r) => r.id === p.id);
    if (!revealed) return null;
    const isWinner = match.winnerIds.includes(p.id);
    const palette = ACCENT_STYLES[p.accent];
    const completedSet = new Set<number>();
    revealed.completedLines.forEach((l) => l.cells.forEach((idx) => completedSet.add(idx)));
    const lastNum = match.lastCall?.number ?? null;

    return (
      <div
        key={p.id}
        className={`rounded-2xl p-3 border backdrop-blur-xl flex flex-col gap-2 ${
          isWinner
            ? 'bg-slate-900/80 border-cyan-400/55 shadow-[0_0_24px_-6px_rgba(34,211,238,0.45)]'
            : 'bg-slate-950/65 border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${palette.dot}`} />
            <span className="text-xs font-bold text-white truncate">
              {p.name}
              {p.id === localPlayerId ? ' (You)' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isWinner && (
              <span className="text-[10px] font-bold text-cyan-200 whitespace-nowrap">
                Winner
              </span>
            )}
            <span className="font-mono text-[11px] font-bold tabular-nums text-slate-300">
              {revealed.completedLines.length}/{match.targetLines}
            </span>
          </div>
        </div>

        <div className="relative w-full mx-auto">
          <div
            className="grid w-full"
            style={{ gridTemplateColumns: `repeat(${match.cols}, minmax(0, 1fr))` }}
          >
            {revealed.board.map((val, idx) => {
              const isMarked = revealed.marked[idx];
              const isInLine = completedSet.has(idx);
              const isLast = val === lastNum;
              return (
                <div key={idx} className="p-[1.5px] aspect-square">
                  <div
                    className={`w-full h-full rounded-md flex items-center justify-center font-mono font-bold tabular-nums border ${getCellFontClass(
                      match.cols,
                      match.rows,
                      true
                    )} ${
                      isLast
                        ? 'bg-amber-500/30 border-amber-400 text-amber-100 ring-1 ring-amber-300'
                        : isInLine
                          ? `${palette.bg} border-white/25 text-white`
                          : isMarked
                            ? 'bg-slate-800/70 border-white/10 text-slate-400 line-through decoration-cyan-400/70'
                            : 'bg-slate-900/60 border-white/6 text-slate-300'
                    }`}
                  >
                    {val}
                  </div>
                </div>
              );
            })}
          </div>
          <CompletedLinesOverlay
            lines={revealed.completedLines}
            rows={match.rows}
            cols={match.cols}
            accent={p.accent}
            mini
          />
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] h-[100dvh] w-full bg-[#050814] text-slate-100 flex flex-col overflow-hidden relative pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Obsidian Glass Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-28 left-1/4 w-[26rem] h-[26rem] rounded-full bg-cyan-500/14 blur-[120px]" />
        <div className="absolute -bottom-28 right-1/4 w-[26rem] h-[26rem] rounded-full bg-purple-600/16 blur-[125px]" />
      </div>

      {/* Header: Leave to Lobby + Title + Chat + Mute (NO mid-match Game Switcher bar) */}
      <header className="relative z-30 h-13 w-full max-w-4xl mx-auto px-3 sm:px-6 flex items-center justify-between gap-2 border-b border-white/10 shrink-0 bg-[#050814]/80 backdrop-blur-xl">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setShowLeaveModal(true)}
            className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/12 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">Leave to Lobby</span>
            <span className="sm:hidden">Lobby</span>
          </button>
          <span className="font-display text-sm sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap truncate">
            Bingo <span className="text-cyan-400">Pro</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span className="hidden sm:inline-flex font-mono text-[11px] font-semibold text-slate-300 px-2 py-1 rounded-lg bg-white/5 border border-white/10 tabular-nums">
            {match.rows}×{match.cols} · Win {match.targetLines}
          </span>
          <button
            type="button"
            onClick={onOpenChatDrawer}
            aria-label="Open match chat"
            className="relative min-h-[36px] min-w-[36px] px-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            <MessageCircle className="w-4 h-4 text-cyan-300" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-cyan-400 text-slate-950 font-mono text-[10px] font-extrabold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content: Strict Vertical Flex Flow (Zero overlap on any screen height) */}
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-2xl mx-auto px-3 sm:px-6 py-3 flex flex-col items-center gap-3 overflow-y-auto overflow-x-hidden">
        {/* 1. TOP BAR: Player Cards Row (names + turn highlight ring + picked number pill under name) */}
        <section
          aria-label="Players"
          className={`relative z-20 w-full shrink-0 grid gap-2 sm:gap-2.5 ${
            match.players.length === 2
              ? 'grid-cols-2'
              : match.players.length === 3
                ? 'grid-cols-3'
                : 'grid-cols-2 sm:grid-cols-4'
          }`}
        >
          {match.players.map((p, idx) => {
            const isActive = match.phase === 'PLAYING' && idx === match.currentTurnIndex;
            const palette = ACCENT_STYLES[p.accent];
            const hasPicked = p.lastCalledNumber !== null;
            const isMostRecentCaller = match.lastCall?.calledById === p.id;
            return (
              <div
                key={p.id}
                className={`rounded-2xl px-2.5 py-2 backdrop-blur-xl border flex flex-col items-center justify-center gap-1.5 min-w-0 transition-all ${
                  isActive
                    ? `${palette.bg} ${palette.ring} text-white`
                    : 'bg-slate-900/55 border-white/10 text-slate-300'
                }`}
              >
                <div className="flex items-center justify-center gap-1.5 w-full min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${palette.dot}`} />
                  <span className="text-xs font-bold truncate">
                    {p.id === localPlayerId ? `${p.name} (You)` : p.name}
                  </span>
                </div>

                {match.phase === 'SETUP_BOARD' ? (
                  <div
                    className={`px-2 py-0.5 rounded-lg border font-mono text-[10px] font-semibold whitespace-nowrap ${
                      p.ready
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-slate-950/60 border-white/10 text-slate-400'
                    }`}
                  >
                    {p.ready ? 'Ready' : 'Arranging...'}
                  </div>
                ) : (
                  <div
                    key={`${p.id}-${p.lastCalledSeq}`}
                    className={`px-2 py-0.5 rounded-lg border backdrop-blur-md font-mono text-[10px] sm:text-[11px] font-bold tabular-nums whitespace-nowrap transition-colors ${
                      hasPicked
                        ? `${
                            isMostRecentCaller
                              ? 'bg-gradient-to-r from-cyan-500/28 to-purple-500/28 border-cyan-300/65 text-cyan-100'
                              : 'bg-slate-950/70 border-purple-400/35 text-purple-100'
                          } ${p.lastCalledSeq > 0 ? 'bingo-pick-pulse' : ''}`
                        : 'bg-slate-950/55 border-white/10 text-slate-400 font-medium'
                    }`}
                  >
                    {hasPicked ? `Picked: ${p.lastCalledNumber}` : '—'}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {/* PHASE: SETUP_BOARD */}
        {match.phase === 'SETUP_BOARD' && (
          <>
            {/* Middle Status / Controls Strip */}
            <section className="relative z-20 w-full shrink-0 rounded-2xl bg-slate-900/55 backdrop-blur-xl border border-white/10 px-3.5 py-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="font-display text-sm sm:text-base font-bold text-white">
                    {isLocalReady
                      ? `Waiting for ${waitingCount} ${waitingCount === 1 ? 'player' : 'players'}...`
                      : 'Arrange Your Private Board'}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {isLocalReady
                      ? 'Your board stays hidden from opponents until the match ends.'
                      : boardComplete
                        ? swapSourceIndex !== null
                          ? `Tap another cell to swap with ${localBoard[swapSourceIndex]}`
                          : 'Tap any two numbers to swap, or tap Ready'
                        : `Tap an empty cell to place ${nextManualNum ?? ''}`}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-xs sm:text-sm font-bold text-cyan-300 tabular-nums">
                    {match.rows}×{match.cols}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400 tabular-nums">
                    Win: {match.targetLines} lines
                  </p>
                </div>
              </div>

              {!isLocalReady && (
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={handleAutoShuffle}
                    className="min-h-[40px] px-2 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/45 text-cyan-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                  >
                    <Shuffle className="w-3.5 h-3.5 shrink-0" />
                    <span>Auto-Shuffle</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={setupHistory.length === 0}
                    className="min-h-[40px] px-2 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed active:scale-95 transition-all whitespace-nowrap"
                  >
                    <Undo2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="min-h-[40px] px-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
                  >
                    <Eraser className="w-3.5 h-3.5 shrink-0" />
                    <span>Clear</span>
                  </button>
                </div>
              )}
            </section>

            {/* Main Grid Area */}
            <section className={`relative z-10 w-full ${boardMaxWidth} shrink-0 my-auto`}>
              <div className="rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/12 p-2.5 sm:p-3.5 shadow-[0_24px_64px_-20px_rgba(0,0,0,0.8)]">
                <div
                  key={boardResetKey}
                  className="grid w-full"
                  style={{ gridTemplateColumns: `repeat(${match.cols}, minmax(0, 1fr))` }}
                >
                  {localBoard.map((val, idx) => {
                    const isSwapSelected = swapSourceIndex === idx;
                    return (
                      <div key={idx} className="p-[2.5px] sm:p-[3px] aspect-square">
                        <button
                          type="button"
                          disabled={isLocalReady}
                          onClick={() => handleSetupCellTap(idx)}
                          className={`w-full h-full rounded-xl flex items-center justify-center font-mono font-bold tabular-nums border transition-all active:scale-95 ${getCellFontClass(
                            match.cols,
                            match.rows,
                            false
                          )} ${
                            isLocalReady
                              ? 'bg-slate-900/75 border-emerald-400/30 text-emerald-100 cursor-default'
                              : isSwapSelected
                                ? 'bg-purple-500/30 border-purple-400 text-white ring-2 ring-purple-400/70 shadow-[0_0_20px_rgba(168,85,247,0.45)] bingo-cell-pop cursor-pointer'
                                : val !== null
                                  ? 'bg-slate-800/75 hover:bg-slate-700/80 border-cyan-400/25 text-white bingo-cell-pop cursor-pointer'
                                  : 'bg-slate-950/60 hover:bg-cyan-500/12 border-dashed border-white/15 hover:border-cyan-400/45 text-slate-600 cursor-pointer'
                          }`}
                        >
                          {val !== null ? val : '+'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Ready CTA */}
            <div className="relative z-10 w-full max-w-md shrink-0 pb-1">
              <button
                type="button"
                disabled={!boardComplete || isLocalReady}
                onClick={handleReady}
                className="min-h-[50px] w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-purple-500 hover:from-cyan-300 hover:to-purple-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-400 text-slate-950 font-display font-extrabold text-sm sm:text-base tracking-wide shadow-[0_12px_32px_-10px_rgba(34,211,238,0.5)] disabled:shadow-none flex items-center justify-center gap-2 transition-all active:scale-[0.985] cursor-pointer disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                <span>
                  {isLocalReady
                    ? 'Ready · Waiting for others...'
                    : boardComplete
                      ? 'Ready to Play'
                      : `Fill All Cells (${localBoard.filter((v) => v !== null).length}/${match.totalNumbers})`}
                </span>
              </button>
            </div>
          </>
        )}

        {/* PHASE: PLAYING */}
        {match.phase === 'PLAYING' && (
          <>
            {/* 2. MIDDLE STATUS STRIP: Active Turn Pill + Optional 15s Timer + Self-Only Progress Bar */}
            <section className="relative z-20 w-full shrink-0 rounded-2xl bg-slate-900/55 backdrop-blur-xl border border-white/10 px-3 py-2.5 flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className={`min-h-[36px] px-3 rounded-xl border backdrop-blur-xl flex items-center gap-2 text-xs font-bold min-w-0 ${
                    isLocalTurn
                      ? 'bg-cyan-500/18 border-cyan-400/55 text-cyan-100'
                      : 'bg-purple-500/15 border-purple-400/40 text-purple-100'
                  }`}
                >
                  <span className="truncate">
                    {isLocalTurn
                      ? 'Your Turn — Pick a number'
                      : `Waiting for ${currentTurnPlayer?.name ?? 'player'}...`}
                  </span>
                  {isLocalTurn && match.timerEnabled && (
                    <span
                      className={`font-mono text-xs tabular-nums px-1.5 py-0.5 rounded-md border shrink-0 ${
                        secondsLeft <= 3
                          ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                          : secondsLeft <= 5
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                            : 'bg-slate-950/60 border-white/15 text-cyan-200'
                      }`}
                    >
                      {secondsLeft}s
                    </span>
                  )}
                </div>

                {match.lastCall ? (
                  <div
                    key={match.lastCall.seq}
                    className="min-h-[36px] px-3 rounded-xl bg-slate-950/75 border border-cyan-400/45 shadow-[0_0_20px_-6px_rgba(34,211,238,0.5)] flex items-center gap-1.5 shrink-0 bingo-call-flash"
                  >
                    <span className="text-[11px] font-medium text-slate-300 whitespace-nowrap">
                      Last Called:
                    </span>
                    <span className="font-mono text-sm font-extrabold text-cyan-300 tabular-nums">
                      {match.lastCall.number}
                    </span>
                  </div>
                ) : (
                  <div className="min-h-[36px] px-3 rounded-xl bg-slate-950/55 border border-white/10 text-[11px] font-medium text-slate-400 flex items-center shrink-0">
                    Tap any number to call
                  </div>
                )}
              </div>

              {lineToast && (
                <div
                  key={lineToast.key}
                  className="w-full px-3 py-1.5 rounded-xl bg-cyan-500/18 border border-cyan-400/60 text-cyan-100 text-xs font-bold text-center shadow-[0_0_20px_-4px_rgba(34,211,238,0.45)] bingo-call-flash"
                >
                  {lineToast.text}
                </div>
              )}

              {/* Your Self-Only Progress Bar (No B-I-N-G-O letters) */}
              <div className="flex flex-col gap-1.5 pt-1 border-t border-white/8">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-white tabular-nums">
                    Lines: <span className="text-cyan-300">{localLinesCount}</span> /{' '}
                    {match.targetLines}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {hasDiagonalLines(match.rows, match.cols)
                      ? 'Rows · Cols · Diags'
                      : 'Rows · Cols'}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-950/80 border border-white/10 overflow-hidden p-[1px]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-purple-500 transition-all duration-500 ease-out shadow-[0_0_16px_rgba(34,211,238,0.65)]"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </section>

            {/* 3. MAIN GRID AREA: Completely Unobstructed Self-View Only Board */}
            <section className={`relative z-10 w-full ${boardMaxWidth} shrink-0 my-auto`}>
              <div className="w-full rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/12 p-2.5 sm:p-3.5 shadow-[0_28px_72px_-24px_rgba(0,0,0,0.9)]">
                <div className="relative w-full">
                  <div
                    className="grid w-full"
                    style={{ gridTemplateColumns: `repeat(${match.cols}, minmax(0, 1fr))` }}
                  >
                    {localBoard.map((val, idx) => {
                      const isMarked = localMarked[idx];
                      const isInLine = localCompletedCells.has(idx);
                      const isLastCall = val !== null && match.lastCall?.number === val;
                      const canTap = isLocalTurn && !isMarked && val !== null;

                      return (
                        <div key={idx} className="p-[2.5px] sm:p-[3px] aspect-square">
                          <button
                            type="button"
                            disabled={!canTap}
                            onClick={() => {
                              if (val !== null) onCallNumber(val, false);
                            }}
                            className={`relative w-full h-full rounded-xl flex items-center justify-center font-mono font-bold tabular-nums border overflow-hidden transition-all duration-150 ${getCellFontClass(
                              match.cols,
                              match.rows,
                              false
                            )} ${
                              isMarked
                                ? isLastCall
                                  ? 'bg-cyan-500/28 border-cyan-300 text-cyan-100 ring-2 ring-cyan-300/70 bingo-cell-pop'
                                  : isInLine
                                    ? 'bg-cyan-500/20 border-cyan-400/45 text-white'
                                    : 'bg-slate-950/65 border-white/8 text-slate-500'
                                : isLocalTurn
                                  ? 'bg-slate-800/75 hover:bg-cyan-500/20 hover:border-cyan-400/65 border-white/14 text-slate-100 active:scale-92 cursor-pointer'
                                  : 'bg-slate-900/65 border-white/10 text-slate-300 cursor-not-allowed'
                            }`}
                          >
                            <span className="relative z-10">{val}</span>

                            {isMarked && (
                              <svg
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-1.5 w-[calc(100%-0.75rem)] h-[calc(100%-0.75rem)] opacity-70"
                              >
                                <line
                                  x1="4"
                                  y1="4"
                                  x2="20"
                                  y2="20"
                                  stroke={isInLine ? 'rgba(165,243,252,0.75)' : 'rgba(192,132,252,0.65)'}
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                />
                                <line
                                  x1="20"
                                  y1="4"
                                  x2="4"
                                  y2="20"
                                  stroke={isInLine ? 'rgba(165,243,252,0.75)' : 'rgba(192,132,252,0.65)'}
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                />
                              </svg>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <CompletedLinesOverlay
                    lines={localCompletedLines}
                    rows={match.rows}
                    cols={match.cols}
                    accent="cyan"
                  />
                </div>
              </div>
            </section>

            {/* 4. Compact Called Numbers Strip */}
            <section className="relative z-10 w-full shrink-0 rounded-2xl bg-slate-900/45 backdrop-blur-xl border border-white/8 px-3 py-2 flex items-center gap-2">
              <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap shrink-0">
                Called ({match.calledNumbers.length}/{match.totalNumbers})
              </span>
              <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {match.calledNumbers.length === 0 ? (
                  <span className="text-[11px] text-slate-500">None yet</span>
                ) : (
                  [...match.calledNumbers].reverse().map((n, i) => (
                    <span
                      key={n}
                      className={`h-6 min-w-[26px] px-1.5 rounded-lg font-mono text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 border ${
                        i === 0
                          ? 'bg-cyan-500/22 border-cyan-400/55 text-cyan-200'
                          : 'bg-slate-950/60 border-white/10 text-slate-400'
                      }`}
                    >
                      {n}
                    </span>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Subtle Floating Chat Bubble */}
      {floatingBubble && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[90vw] px-3.5 py-2 rounded-2xl bg-slate-900/92 backdrop-blur-xl border border-cyan-400/40 shadow-2xl text-xs text-slate-100 animate-float-bubble">
          <span className="font-bold text-cyan-300 mr-1.5">{floatingBubble.senderName}:</span>
          <span>{floatingBubble.text}</span>
        </div>
      )}

      {/* POST-MATCH VICTORY SUMMARY & SIDE-BY-SIDE BOARD REVEAL */}
      {match.phase === 'MATCH_OVER' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/82 backdrop-blur-xl flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Victory Summary"
        >
          <div className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900/88 backdrop-blur-2xl border border-white/15 p-5 sm:p-6 shadow-[0_32px_96px_-24px_rgba(34,211,238,0.3)] flex flex-col gap-5">
            <div className="text-center flex flex-col items-center gap-1.5">
              <div
                className={`w-12 h-12 rounded-2xl border flex items-center justify-center ${
                  didLocalWin
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300 shadow-[0_0_28px_rgba(34,211,238,0.35)]'
                    : 'bg-purple-500/20 border-purple-400/60 text-purple-300 shadow-[0_0_28px_rgba(168,85,247,0.3)]'
                }`}
              >
                <Trophy className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-slate-400">
                {match.rows}×{match.cols} · Target {match.targetLines} lines ·{' '}
                {match.calledNumbers.length} numbers called
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                {isTieWin
                  ? `Tie · ${winners.map((w) => w.name).join(' & ')}`
                  : didLocalWin
                    ? 'You Win!'
                    : `${winners[0]?.name ?? 'Winner'} Wins!`}
              </h2>
              {match.lastCall && (
                <p className="text-xs text-amber-300 font-mono tabular-nums">
                  Final Number Called: {match.lastCall.number} (by {match.lastCall.calledByName})
                </p>
              )}
            </div>

            <div
              className={`grid gap-3 ${
                match.players.length === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : match.players.length === 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {match.players.map((p) => renderRevealCard(p))}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 max-w-lg w-full mx-auto">
              <button
                type="button"
                onClick={onPlayAgain}
                disabled={match.mode === 'online' && hasRematchVoted}
                className="min-h-[48px] flex-1 px-4 rounded-2xl bg-gradient-to-r from-cyan-400 to-purple-500 hover:from-cyan-300 hover:to-purple-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>
                  {match.mode === 'online' && hasRematchVoted
                    ? 'Rematch Requested...'
                    : 'Play Again'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (canControlHostSettings) {
                    handleOpenGridModal();
                  } else {
                    setShowLeaveModal(true);
                  }
                }}
                className="min-h-[48px] flex-1 px-4 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/15 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>
                  {canControlHostSettings ? 'Change Grid Size' : 'Leave to Lobby'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Host/Solo Inline Change Grid Size Modal */}
      {showGridModal && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/88 backdrop-blur-xl flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Change Grid Size"
        >
          <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-cyan-400/35 p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-white flex items-center gap-2">
                <Grid3x3 className="w-4 h-4 text-cyan-400" />
                <span>Change Grid Size</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowGridModal(false)}
                aria-label="Close grid picker"
                className="min-h-[34px] min-w-[34px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {GRID_PRESETS.map((preset) => {
                const active = draftRows === preset.rows && draftCols === preset.cols;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDraftRows(preset.rows);
                      setDraftCols(preset.cols);
                    }}
                    className={`min-h-[48px] rounded-xl border font-mono text-xs font-bold flex flex-col items-center justify-center cursor-pointer ${
                      active
                        ? 'bg-cyan-500/20 border-cyan-400 text-white'
                        : 'bg-slate-950/60 border-white/10 text-slate-300'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span className="text-[10px] text-slate-400 font-normal">
                      1–{getTotalNumbers(preset.rows, preset.cols)}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-slate-400 mb-1">Rows (4–7)</p>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                  {GRID_DIMS.map((d) => (
                    <button
                      key={`mr-${d}`}
                      type="button"
                      onClick={() => setDraftRows(d)}
                      className={`min-h-[34px] rounded-lg font-mono text-xs font-bold cursor-pointer ${
                        draftRows === d
                          ? 'bg-cyan-500/25 border border-cyan-400/70 text-cyan-100'
                          : 'text-slate-400 border border-transparent'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-1">Cols (4–7)</p>
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                  {GRID_DIMS.map((d) => (
                    <button
                      key={`mc-${d}`}
                      type="button"
                      onClick={() => setDraftCols(d)}
                      className={`min-h-[34px] rounded-lg font-mono text-xs font-bold cursor-pointer ${
                        draftCols === d
                          ? 'bg-purple-500/25 border border-purple-400/70 text-purple-100'
                          : 'text-slate-400 border border-transparent'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-purple-400" />
                Players
              </span>
              <span className="font-mono text-cyan-300">
                Win target: {getTargetLines(draftRows, draftCols)} lines
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PLAYER_COUNTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setDraftPlayers(cnt)}
                  className={`min-h-[40px] rounded-xl border font-mono text-xs font-bold cursor-pointer ${
                    draftPlayers === cnt
                      ? 'bg-purple-500/22 border-purple-400 text-white'
                      : 'bg-slate-950/60 border-white/10 text-slate-300'
                  }`}
                >
                  {cnt}P
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setDraftTimer((t) => !t)}
              className={`min-h-[42px] px-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold cursor-pointer ${
                draftTimer
                  ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                  : 'bg-slate-950/60 border-white/10 text-slate-400'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Clock className="w-4 h-4" />
                15s Turn Timer
              </span>
              <span className="font-mono">{draftTimer ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowGridModal(false);
                onChangeGridAndRestart({
                  rows: draftRows,
                  cols: draftCols,
                  playerCount: draftPlayers,
                  timerEnabled: draftTimer,
                });
              }}
              className="min-h-[46px] rounded-2xl bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start {draftRows}×{draftCols} Match</span>
            </button>
          </div>
        </div>
      )}

      {/* Leave to Lobby Confirmation Modal */}
      <LeaveLobbyModal
        open={showLeaveModal}
        gameTitle="Bingo Pro"
        onCancel={() => setShowLeaveModal(false)}
        onConfirmLeave={() => {
          setShowLeaveModal(false);
          clearTimers();
          onLeaveToLobby();
        }}
      />
    </div>
  );
};

export default BingoProArena;
