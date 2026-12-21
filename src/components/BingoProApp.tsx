import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Eraser,
  Grid3x3,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Trophy,
  Undo2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BingoAccent,
  BingoCompletedLine,
  BingoGridDim,
  BingoMatchConfig,
  BingoMatchState,
  BingoPlayer,
  BingoPlayerCount,
} from '../types/bingoPro';
import {
  applyCalledNumber,
  chooseBingoAINumber,
  createBingoState,
  createEmptyBoard,
  createShuffledBoard,
  getNextSequentialNumber,
  getTargetLines,
  getTotalNumbers,
  GRID_DIMS,
  GRID_PRESETS,
  hasDiagonalLines,
  isBoardComplete,
  PLAYER_COUNTS,
  startBingoMatch,
  TURN_TIMER_SECONDS,
} from '../utils/bingoProEngine';
import { bingoProSound } from '../utils/bingoProSound';

interface BingoProAppProps {
  onOpenArcadeHub?: () => void;
}

const DEFAULT_CONFIG: BingoMatchConfig = {
  rows: 5,
  cols: 5,
  playerCount: 2,
  playerName: 'You',
  timerEnabled: true,
};

const ACCENT_STYLES: Record<
  BingoAccent,
  {
    ring: string;
    bg: string;
    text: string;
    dot: string;
    lineGlow: string;
    lineCore: string;
  }
> = {
  cyan: {
    ring: 'ring-2 ring-cyan-400 border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.38)]',
    bg: 'bg-cyan-500/18',
    text: 'text-cyan-200',
    dot: 'bg-cyan-400',
    lineGlow: 'rgba(34, 211, 238, 0.72)',
    lineCore: '#a5f3fc',
  },
  purple: {
    ring: 'ring-2 ring-purple-400 border-purple-400/70 shadow-[0_0_20px_rgba(192,132,252,0.38)]',
    bg: 'bg-purple-500/18',
    text: 'text-purple-200',
    dot: 'bg-purple-400',
    lineGlow: 'rgba(192, 132, 252, 0.72)',
    lineCore: '#e9d5ff',
  },
  emerald: {
    ring: 'ring-2 ring-emerald-400 border-emerald-400/70 shadow-[0_0_20px_rgba(52,211,153,0.35)]',
    bg: 'bg-emerald-500/18',
    text: 'text-emerald-200',
    dot: 'bg-emerald-400',
    lineGlow: 'rgba(52, 211, 153, 0.7)',
    lineCore: '#a7f3d0',
  },
  amber: {
    ring: 'ring-2 ring-amber-400 border-amber-400/70 shadow-[0_0_20px_rgba(251,191,36,0.35)]',
    bg: 'bg-amber-500/18',
    text: 'text-amber-200',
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

interface CompletedLinesOverlayProps {
  lines: BingoCompletedLine[];
  rows: number;
  cols: number;
  accent: BingoAccent;
  mini?: boolean;
}

const CompletedLinesOverlay: React.FC<CompletedLinesOverlayProps> = ({
  lines,
  rows,
  cols,
  accent,
  mini = false,
}) => {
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

export const BingoProApp: React.FC<BingoProAppProps> = ({ onOpenArcadeHub }) => {
  const [config, setConfig] = useState<BingoMatchConfig>(DEFAULT_CONFIG);
  const [match, setMatch] = useState<BingoMatchState>(() =>
    createBingoState(DEFAULT_CONFIG, 'SETUP_CONFIG')
  );
  const [muted, setMuted] = useState<boolean>(() => bingoProSound.isMuted());
  const [secondsLeft, setSecondsLeft] = useState<number>(TURN_TIMER_SECONDS);
  const [lineToast, setLineToast] = useState<{ text: string; key: number } | null>(null);
  const [boardResetKey, setBoardResetKey] = useState<number>(0);

  const matchRef = useRef(match);
  matchRef.current = match;
  const lastTickSecRef = useRef<number>(TURN_TIMER_SECONDS);
  const timersRef = useRef<number[]>([]);

  const registerTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  useEffect(() => {
    bingoProSound.setMuted(muted);
  }, [muted]);

  const humanPlayer = match.players[0];
  const currentTurnPlayer = match.players[match.currentTurnIndex];
  const isHumanTurn =
    match.phase === 'PLAYING' && currentTurnPlayer && !currentTurnPlayer.isAI;

  const triggerCallNumber = useCallback(
    (num: number, callerId: string, autoTimedOut = false) => {
      const curr = matchRef.current;
      if (curr.phase !== 'PLAYING' || curr.calledNumbers.includes(num)) return;

      const { nextState, humanNewLinesCount, didHumanWin } = applyCalledNumber(
        curr,
        num,
        callerId,
        autoTimedOut
      );

      setMatch(nextState);
      setSecondsLeft(TURN_TIMER_SECONDS);
      lastTickSecRef.current = TURN_TIMER_SECONDS;

      if (nextState.phase === 'MATCH_OVER') {
        if (didHumanWin) bingoProSound.playVictory();
        else bingoProSound.playDefeat();
        return;
      }

      if (humanNewLinesCount > 0) {
        const total = nextState.players[0]?.completedLines.length ?? 0;
        bingoProSound.playLineComplete(total);
        const toastKey = Date.now();
        setLineToast({
          text:
            humanNewLinesCount > 1
              ? `${humanNewLinesCount} Lines Completed · ${total}/${nextState.targetLines}`
              : `Line Completed · ${total}/${nextState.targetLines}`,
          key: toastKey,
        });
        registerTimeout(() => {
          setLineToast((prev) => (prev?.key === toastKey ? null : prev));
        }, 1600);
      } else {
        bingoProSound.playCross(callerId === 'human');
      }
    },
    [registerTimeout]
  );

  // Smart AI turn execution
  useEffect(() => {
    if (match.phase !== 'PLAYING') return;
    const active = match.players[match.currentTurnIndex];
    if (!active || !active.isAI) return;

    const delayMs = 700 + Math.floor(Math.random() * 450);
    const id = registerTimeout(() => {
      const curr = matchRef.current;
      if (curr.phase !== 'PLAYING') return;
      const ai = curr.players[curr.currentTurnIndex];
      if (!ai || !ai.isAI) return;
      const pick = chooseBingoAINumber(
        curr.config.rows,
        curr.config.cols,
        ai,
        curr.calledNumbers
      );
      triggerCallNumber(pick, ai.id, false);
    }, delayMs);

    return () => {
      window.clearTimeout(id);
      timersRef.current = timersRef.current.filter((t) => t !== id);
    };
  }, [match.phase, match.currentTurnIndex, match.lastCall?.seq, registerTimeout, triggerCallNumber]);

  // Optional 15-second turn timer during human turn
  useEffect(() => {
    if (match.phase !== 'PLAYING' || !match.config.timerEnabled || !isHumanTurn) {
      setSecondsLeft(TURN_TIMER_SECONDS);
      lastTickSecRef.current = TURN_TIMER_SECONDS;
      return;
    }

    const startAt = match.turnStartedAt;
    const interval = window.setInterval(() => {
      const elapsedSec = (Date.now() - startAt) / 1000;
      const remaining = Math.max(0, Math.ceil(TURN_TIMER_SECONDS - elapsedSec));
      setSecondsLeft(remaining);

      if (remaining > 0 && remaining <= 3 && remaining < lastTickSecRef.current) {
        lastTickSecRef.current = remaining;
        bingoProSound.playTimerTick();
      }

      if (remaining <= 0) {
        window.clearInterval(interval);
        const curr = matchRef.current;
        if (curr.phase !== 'PLAYING') return;
        const active = curr.players[curr.currentTurnIndex];
        if (!active || active.isAI) return;
        const autoPick = chooseBingoAINumber(
          curr.config.rows,
          curr.config.cols,
          active,
          curr.calledNumbers
        );
        triggerCallNumber(autoPick, active.id, true);
      }
    }, 150);

    return () => window.clearInterval(interval);
  }, [
    match.phase,
    match.config.timerEnabled,
    match.turnStartedAt,
    isHumanTurn,
    triggerCallNumber,
  ]);

  // Computed helpers for config preview
  const configTotal = getTotalNumbers(config.rows, config.cols);
  const configTarget = getTargetLines(config.rows, config.cols);
  const configDiags = hasDiagonalLines(config.rows, config.cols);

  // Setup phase actions
  const handleProceedToBoardSetup = () => {
    bingoProSound.playTap();
    clearTimers();
    const fresh = createBingoState(config, 'SETUP_BOARD');
    // Start with an empty board if user prefers manual, or shuffled? Let's start shuffled so
    // Auto-Shuffle or Clear -> Manual Arrange both work effortlessly!
    setMatch(fresh);
    setBoardResetKey((k) => k + 1);
  };

  const handleBackToConfig = () => {
    bingoProSound.playTap();
    clearTimers();
    setLineToast(null);
    setMatch((prev) => ({
      ...prev,
      phase: 'SETUP_CONFIG',
      swapSourceIndex: null,
    }));
  };

  const handleAutoShuffleBoard = () => {
    bingoProSound.playSwap();
    setMatch((prev) => {
      const shuffled = createShuffledBoard(prev.config.rows, prev.config.cols);
      return {
        ...prev,
        players: prev.players.map((p, idx) => (idx === 0 ? { ...p, board: shuffled } : p)),
        setupHistory: [],
        swapSourceIndex: null,
      };
    });
    setBoardResetKey((k) => k + 1);
  };

  const handleClearBoard = () => {
    bingoProSound.playTap();
    setMatch((prev) => ({
      ...prev,
      players: prev.players.map((p, idx) =>
        idx === 0 ? { ...p, board: createEmptyBoard(prev.config.rows, prev.config.cols) } : p
      ),
      setupHistory: [],
      swapSourceIndex: null,
    }));
  };

  const handleUndoSetup = () => {
    bingoProSound.playTap();
    setMatch((prev) => {
      if (prev.setupHistory.length === 0) return prev;
      const lastIdx = prev.setupHistory[prev.setupHistory.length - 1];
      const nextBoard = [...prev.players[0].board];
      nextBoard[lastIdx] = null;
      return {
        ...prev,
        players: prev.players.map((p, idx) => (idx === 0 ? { ...p, board: nextBoard } : p)),
        setupHistory: prev.setupHistory.slice(0, -1),
        swapSourceIndex: null,
      };
    });
  };

  const handleSetupCellTap = (index: number) => {
    setMatch((prev) => {
      const human = prev.players[0];
      const board = [...human.board];
      const val = board[index];

      // Case 1: Empty cell -> place next sequential number (1..rows*cols)
      if (val === null) {
        const nextNum = getNextSequentialNumber(board);
        if (nextNum === null) return prev;
        board[index] = nextNum;
        bingoProSound.playPlace(nextNum);
        return {
          ...prev,
          players: prev.players.map((p, idx) => (idx === 0 ? { ...p, board } : p)),
          setupHistory: [...prev.setupHistory, index],
          swapSourceIndex: null,
        };
      }

      // Case 2: Filled cell -> select for swap or complete swap
      if (prev.swapSourceIndex === null) {
        bingoProSound.playTap();
        return { ...prev, swapSourceIndex: index };
      }

      if (prev.swapSourceIndex === index) {
        bingoProSound.playTap();
        return { ...prev, swapSourceIndex: null };
      }

      const src = prev.swapSourceIndex;
      const tmp = board[src];
      board[src] = board[index];
      board[index] = tmp;
      bingoProSound.playSwap();

      return {
        ...prev,
        players: prev.players.map((p, idx) => (idx === 0 ? { ...p, board } : p)),
        swapSourceIndex: null,
      };
    });
  };

  const handleStartMatch = () => {
    if (!isBoardComplete(humanPlayer.board)) return;
    bingoProSound.playLineComplete(1);
    setLineToast(null);
    setSecondsLeft(TURN_TIMER_SECONDS);
    lastTickSecRef.current = TURN_TIMER_SECONDS;
    setMatch((prev) => startBingoMatch(prev));
  };

  const handlePlayAgain = () => {
    bingoProSound.playTap();
    clearTimers();
    setLineToast(null);
    setMatch(createBingoState(match.config, 'SETUP_BOARD'));
    setBoardResetKey((k) => k + 1);
  };

  const handleChangeGridSize = () => {
    bingoProSound.playTap();
    clearTimers();
    setLineToast(null);
    setMatch(createBingoState(match.config, 'SETUP_CONFIG'));
  };

  const humanReady = isBoardComplete(humanPlayer.board);
  const nextManualNum = getNextSequentialNumber(humanPlayer.board);
  const humanCompletedCells = useMemo(() => {
    const s = new Set<number>();
    humanPlayer.completedLines.forEach((line) => line.cells.forEach((c) => s.add(c)));
    return s;
  }, [humanPlayer.completedLines]);

  const humanLinesCount = humanPlayer.completedLines.length;
  const progressPct = Math.min(100, Math.round((humanLinesCount / match.targetLines) * 100));

  const winners = match.players.filter((p) => match.winnerIds.includes(p.id));
  const isTieWin = winners.length > 1;
  const didHumanWin = match.winnerIds.includes('human');

  // Responsive max width for game board so cells stay comfortable up to 7×7
  const boardMaxWidth =
    match.config.cols >= 7
      ? 'max-w-[460px]'
      : match.config.cols === 6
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

  const renderFinalBoardReveal = (player: BingoPlayer) => {
    const isWinner = match.winnerIds.includes(player.id);
    const palette = ACCENT_STYLES[player.accent];
    const completedSet = new Set<number>();
    player.completedLines.forEach((l) => l.cells.forEach((idx) => completedSet.add(idx)));
    const { rows, cols } = match.config;
    const lastNum = match.lastCall?.number ?? null;

    return (
      <div
        key={player.id}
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
              {player.name}
              {player.id === 'human' ? ' (You)' : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isWinner && (
              <span className="text-[10px] font-bold text-cyan-200 whitespace-nowrap">
                Winner
              </span>
            )}
            <span className="font-mono text-[11px] font-bold tabular-nums text-slate-300">
              {player.completedLines.length}/{match.targetLines}
            </span>
          </div>
        </div>

        <div className="relative w-full mx-auto">
          <div
            className="grid w-full"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {player.board.map((val, idx) => {
              const isMarked = player.marked[idx];
              const isInLine = completedSet.has(idx);
              const isLast = val !== null && val === lastNum;
              return (
                <div key={idx} className="p-[1.5px] aspect-square">
                  <div
                    className={`w-full h-full rounded-md flex items-center justify-center font-mono font-bold tabular-nums relative overflow-hidden border transition-colors ${getCellFontClass(
                      cols,
                      rows,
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
            lines={player.completedLines}
            rows={rows}
            cols={cols}
            accent={player.accent}
            mini
          />
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] h-[100dvh] w-full bg-[#050814] text-slate-100 flex flex-col overflow-hidden relative pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Obsidian Glass Backdrop Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-28 left-1/4 w-[26rem] h-[26rem] rounded-full bg-cyan-500/14 blur-[120px]" />
        <div className="absolute -bottom-28 right-1/4 w-[26rem] h-[26rem] rounded-full bg-purple-600/16 blur-[125px]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[34rem] h-[20rem] rounded-full bg-slate-800/20 blur-[100px]" />
      </div>

      {/* Top Glass Header */}
      <header className="relative z-20 h-13 w-full max-w-5xl mx-auto px-3 sm:px-6 flex items-center justify-between gap-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {match.phase === 'SETUP_BOARD' && (
            <button
              type="button"
              onClick={handleBackToConfig}
              aria-label="Back to setup"
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
            Bingo <span className="text-cyan-400">Pro</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {match.phase === 'PLAYING' && (
            <button
              type="button"
              onClick={handleChangeGridSize}
              className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Setup</span>
            </button>
          )}
          {onOpenArcadeHub && match.phase === 'SETUP_CONFIG' && (
            <button
              type="button"
              onClick={() => {
                bingoProSound.playTap();
                onOpenArcadeHub();
              }}
              className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-slate-200 whitespace-nowrap cursor-pointer transition-colors"
            >
              Arcade Hub
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer transition-colors"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>
        </div>
      </header>

      {/* =================================================================== */}
      {/* PHASE 1: CUSTOM GRID & MATCH SETUP                                  */}
      {/* =================================================================== */}
      {match.phase === 'SETUP_CONFIG' && (
        <main className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 flex items-start sm:items-center justify-center">
          <div className="w-full max-w-2xl rounded-3xl bg-slate-900/55 backdrop-blur-2xl border border-white/12 p-5 sm:p-7 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.85)] flex flex-col gap-5">
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
              <div>
                <h1
                  className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Custom Grid Edition
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Pick any grid from 4×4 to 7×7 and race smart AI opponents to complete{' '}
                  <span className="text-cyan-300 font-semibold font-mono tabular-nums">
                    {configTarget}
                  </span>{' '}
                  lines first.
                </p>
              </div>
              <div className="text-xs font-mono text-slate-300 tabular-nums shrink-0">
                {config.rows}×{config.cols} · {configTotal} nums
              </div>
            </div>

            {/* Presets + Live Geometry Preview */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              <div className="md:col-span-8 flex flex-col gap-4">
                {/* Grid Presets */}
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Grid3x3 className="w-3.5 h-3.5 text-cyan-400" />
                    Grid Presets
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {GRID_PRESETS.map((preset) => {
                      const active =
                        config.rows === preset.rows && config.cols === preset.cols;
                      const total = getTotalNumbers(preset.rows, preset.cols);
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            bingoProSound.playTap();
                            setConfig((c) => ({
                              ...c,
                              rows: preset.rows,
                              cols: preset.cols,
                            }));
                          }}
                          className={`min-h-[54px] rounded-2xl border px-2 py-2 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-[0.97] ${
                            active
                              ? 'bg-cyan-500/20 border-cyan-400/80 text-white shadow-[0_0_22px_-6px_rgba(34,211,238,0.5)]'
                              : 'bg-slate-950/55 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span className="font-mono text-sm font-bold tabular-nums">
                            {preset.label}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                            1–{total}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Rows & Columns */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-slate-300">
                      Rows <span className="text-slate-500 font-normal">(4–7)</span>
                    </span>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/65 border border-white/10">
                      {GRID_DIMS.map((d: BingoGridDim) => (
                        <button
                          key={`r-${d}`}
                          type="button"
                          onClick={() => {
                            bingoProSound.playTap();
                            setConfig((c) => ({ ...c, rows: d }));
                          }}
                          className={`min-h-[38px] rounded-lg font-mono text-xs font-bold tabular-nums transition-all cursor-pointer ${
                            config.rows === d
                              ? 'bg-cyan-500/25 border border-cyan-400/70 text-cyan-100'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-slate-300">
                      Columns <span className="text-slate-500 font-normal">(4–7)</span>
                    </span>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/65 border border-white/10">
                      {GRID_DIMS.map((d: BingoGridDim) => (
                        <button
                          key={`c-${d}`}
                          type="button"
                          onClick={() => {
                            bingoProSound.playTap();
                            setConfig((c) => ({ ...c, cols: d }));
                          }}
                          className={`min-h-[38px] rounded-lg font-mono text-xs font-bold tabular-nums transition-all cursor-pointer ${
                            config.cols === d
                              ? 'bg-purple-500/25 border border-purple-400/70 text-purple-100'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Subtle Live Grid Preview Card */}
              <div className="md:col-span-4 rounded-2xl bg-slate-950/60 border border-white/10 p-3.5 flex flex-col items-center justify-between gap-2.5">
                <div className="w-full flex items-center justify-between text-[11px] text-slate-400">
                  <span>Preview</span>
                  <span className="font-mono text-cyan-300 font-bold tabular-nums">
                    Target {configTarget}
                  </span>
                </div>
                <div
                  className="grid w-full max-w-[138px] gap-[3px] my-auto"
                  style={{
                    gridTemplateColumns: `repeat(${config.cols}, minmax(0, 1fr))`,
                  }}
                >
                  {Array.from({ length: configTotal }).map((_, i) => (
                    <div
                      key={i}
                      className="aspect-square rounded-[4px] bg-gradient-to-br from-cyan-400/18 to-purple-500/14 border border-white/12"
                    />
                  ))}
                </div>
                <p className="text-[10px] text-center text-slate-400 leading-tight">
                  {configDiags
                    ? 'Rows, columns & diagonals'
                    : 'Rows & columns only'}
                </p>
              </div>
            </div>

            {/* Player Mode (2P / 3P / 4P) */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-purple-400" />
                  Players
                </span>
                <span className="text-slate-400 font-normal">
                  AI fills open seats
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {PLAYER_COUNTS.map((count: BingoPlayerCount) => {
                  const active = config.playerCount === count;
                  const label =
                    count === 2 ? '1v1' : count === 3 ? '1v1v1' : 'Free-for-All';
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => {
                        bingoProSound.playTap();
                        setConfig((c) => ({ ...c, playerCount: count }));
                      }}
                      className={`min-h-[50px] rounded-2xl border px-2 py-2 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-[0.97] ${
                        active
                          ? 'bg-purple-500/20 border-purple-400/75 text-white shadow-[0_0_22px_-6px_rgba(168,85,247,0.5)]'
                          : 'bg-slate-950/55 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="font-mono text-sm font-bold tabular-nums">
                        {count}P
                      </span>
                      <span className="text-[10px] text-slate-400">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Name + Optional 15s Timer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="bingo-player-name"
                  className="text-xs font-semibold text-slate-300"
                >
                  Your Name
                </label>
                <input
                  id="bingo-player-name"
                  type="text"
                  maxLength={14}
                  value={config.playerName}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, playerName: e.target.value }))
                  }
                  placeholder="You"
                  className="h-11 px-3.5 rounded-xl bg-slate-950/70 border border-white/12 focus:border-cyan-400 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none transition-colors"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  bingoProSound.playTap();
                  setConfig((c) => ({ ...c, timerEnabled: !c.timerEnabled }));
                }}
                className={`h-11 px-3.5 rounded-xl border flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  config.timerEnabled
                    ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-100'
                    : 'bg-slate-950/60 border-white/12 text-slate-400 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>15s Turn Timer</span>
                </span>
                <span className="font-mono text-xs">
                  {config.timerEnabled ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>

            {/* Primary CTA */}
            <button
              type="button"
              onClick={handleProceedToBoardSetup}
              className="min-h-[52px] w-full rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-purple-500 hover:from-cyan-300 hover:to-purple-400 text-slate-950 font-display font-extrabold text-sm sm:text-base tracking-wide shadow-[0_12px_36px_-10px_rgba(34,211,238,0.55)] flex items-center justify-center gap-2 active:scale-[0.985] transition-all cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Arrange Your Board</span>
            </button>
          </div>
        </main>
      )}

      {/* =================================================================== */}
      {/* PHASE 2: BOARD SETUP (AUTO-SHUFFLE OR MANUAL ARRANGE)               */}
      {/* =================================================================== */}
      {match.phase === 'SETUP_BOARD' && (
        <main className="relative z-10 flex-1 min-h-0 w-full max-w-2xl mx-auto px-3 sm:px-6 py-3 flex flex-col items-center justify-between gap-3 overflow-y-auto">
          {/* Setup Status Card */}
          <section className="w-full rounded-2xl bg-slate-900/55 backdrop-blur-xl border border-white/10 px-4 py-3 flex flex-col gap-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-bold text-white">
                  Arrange Your Board
                </h2>
                <p className="text-xs text-slate-400">
                  {humanReady
                    ? match.swapSourceIndex !== null
                      ? `Tap another cell to swap with ${humanPlayer.board[match.swapSourceIndex]}`
                      : 'Board ready — tap any two numbers to swap'
                    : `Tap an empty cell to place ${nextManualNum ?? ''}`}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
                  {match.config.rows}×{match.config.cols}
                </p>
                <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Win: {match.targetLines} lines
                </p>
              </div>
            </div>

            {/* Action Toolbar */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                onClick={handleAutoShuffleBoard}
                className="min-h-[42px] px-2.5 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/45 text-cyan-100 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" />
                <span>Auto-Shuffle</span>
              </button>
              <button
                type="button"
                onClick={handleUndoSetup}
                disabled={match.setupHistory.length === 0}
                className="min-h-[42px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 disabled:opacity-35 border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed active:scale-95 transition-all whitespace-nowrap"
              >
                <Undo2 className="w-3.5 h-3.5 shrink-0" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={handleClearBoard}
                className="min-h-[42px] px-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all whitespace-nowrap"
              >
                <Eraser className="w-3.5 h-3.5 shrink-0" />
                <span>Clear</span>
              </button>
            </div>
          </section>

          {/* Interactive Board Grid */}
          <section className={`relative z-10 w-full ${boardMaxWidth} shrink-0 my-auto`}>
            <div className="rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/12 p-2.5 sm:p-3.5 shadow-[0_24px_64px_-20px_rgba(0,0,0,0.8)]">
              <div
                key={boardResetKey}
                className="grid w-full"
                style={{
                  gridTemplateColumns: `repeat(${match.config.cols}, minmax(0, 1fr))`,
                }}
              >
                {humanPlayer.board.map((val, idx) => {
                  const isSwapSelected = match.swapSourceIndex === idx;
                  return (
                    <div key={idx} className="p-[2.5px] sm:p-[3px] aspect-square">
                      <button
                        type="button"
                        onClick={() => handleSetupCellTap(idx)}
                        className={`w-full h-full rounded-xl flex items-center justify-center font-mono font-bold tabular-nums border transition-all cursor-pointer active:scale-95 ${getCellFontClass(
                          match.config.cols,
                          match.config.rows,
                          false
                        )} ${
                          isSwapSelected
                            ? 'bg-purple-500/30 border-purple-400 text-white ring-2 ring-purple-400/70 shadow-[0_0_20px_rgba(168,85,247,0.45)] bingo-cell-pop'
                            : val !== null
                              ? 'bg-slate-800/75 hover:bg-slate-700/80 border-cyan-400/25 text-white bingo-cell-pop'
                              : 'bg-slate-950/60 hover:bg-cyan-500/12 border-dashed border-white/15 hover:border-cyan-400/45 text-slate-600'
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

          {/* Ready / Start Button */}
          <div className="w-full max-w-md shrink-0 pb-1">
            <button
              type="button"
              disabled={!humanReady}
              onClick={handleStartMatch}
              className="min-h-[52px] w-full rounded-2xl bg-gradient-to-r from-cyan-400 to-purple-500 hover:from-cyan-300 hover:to-purple-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-display font-extrabold text-sm sm:text-base tracking-wide shadow-[0_12px_32px_-10px_rgba(34,211,238,0.5)] disabled:shadow-none flex items-center justify-center gap-2 transition-all active:scale-[0.985] cursor-pointer disabled:cursor-not-allowed"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>
                {humanReady
                  ? 'Ready · Start Match'
                  : `Fill All Cells (${humanPlayer.board.filter((v) => v !== null).length}/${match.totalNumbers})`}
              </span>
            </button>
          </div>
        </main>
      )}

      {/* =================================================================== */}
      {/* PHASE 3: ACTIVE TURN-BASED GAMEPLAY (STRICT SELF-VIEW PRIVACY)      */}
      {/* =================================================================== */}
      {match.phase === 'PLAYING' && (
        <main className="relative z-10 flex-1 min-h-0 w-full max-w-2xl mx-auto px-3 sm:px-6 py-3 flex flex-col items-center gap-3 overflow-y-auto overflow-x-hidden">
          {/* 1. Top Bar: Privacy-Strict Player Cards Row (names + turn ring + last picked number pill) */}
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
              const isActive = idx === match.currentTurnIndex;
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
                      {p.id === 'human' ? `${p.name} (You)` : p.name}
                    </span>
                  </div>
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
                    {hasPicked ? `Picked: ${p.lastCalledNumber}` : 'Waiting'}
                  </div>
                </div>
              );
            })}
          </section>

          {/* 2. Middle Status Strip: Active Turn Pill + Optional Timer + Line Counter */}
          <section className="relative z-20 w-full shrink-0 rounded-2xl bg-slate-900/55 backdrop-blur-xl border border-white/10 px-3 py-2.5 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`min-h-[36px] px-3 rounded-xl border backdrop-blur-xl flex items-center gap-2 text-xs font-bold min-w-0 ${
                  isHumanTurn
                    ? 'bg-cyan-500/18 border-cyan-400/55 text-cyan-100'
                    : 'bg-purple-500/15 border-purple-400/40 text-purple-100'
                }`}
              >
                <span className="truncate">
                  {isHumanTurn
                    ? 'Your Turn — Pick a number'
                    : `Waiting for ${currentTurnPlayer?.name ?? 'AI'}...`}
                </span>
                {isHumanTurn && match.config.timerEnabled && (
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
                  Tap any cell to start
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

            {/* Your Self-Only Frosted Glass Line Progress Counter */}
            <div className="flex flex-col gap-1.5 pt-1 border-t border-white/8">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-bold text-white tabular-nums">
                  Lines: <span className="text-cyan-300">{humanLinesCount}</span> /{' '}
                  {match.targetLines}
                </span>
                <span className="text-[11px] text-slate-400">
                  {hasDiagonalLines(match.config.rows, match.config.cols)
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

          {/* 3. Main Grid Area: Unobstructed Self-View Only Glass Board */}
          <section className={`relative z-10 w-full ${boardMaxWidth} shrink-0 my-auto`}>
            <div className="w-full rounded-3xl bg-slate-900/60 backdrop-blur-2xl border border-white/12 p-2.5 sm:p-3.5 shadow-[0_28px_72px_-24px_rgba(0,0,0,0.9)]">
              <div className="relative w-full">
                <div
                  className="grid w-full"
                  style={{
                    gridTemplateColumns: `repeat(${match.config.cols}, minmax(0, 1fr))`,
                  }}
                >
                  {humanPlayer.board.map((val, idx) => {
                    const isMarked = humanPlayer.marked[idx];
                    const isInLine = humanCompletedCells.has(idx);
                    const isLastCall = val !== null && match.lastCall?.number === val;
                    const canTap = isHumanTurn && !isMarked && val !== null;

                    return (
                      <div key={idx} className="p-[2.5px] sm:p-[3px] aspect-square">
                        <button
                          type="button"
                          disabled={!canTap}
                          onClick={() => {
                            if (val !== null) triggerCallNumber(val, 'human', false);
                          }}
                          className={`relative w-full h-full rounded-xl flex items-center justify-center font-mono font-bold tabular-nums border overflow-hidden transition-all duration-150 ${getCellFontClass(
                            match.config.cols,
                            match.config.rows,
                            false
                          )} ${
                            isMarked
                              ? isLastCall
                                ? 'bg-cyan-500/28 border-cyan-300 text-cyan-100 ring-2 ring-cyan-300/70 bingo-cell-pop'
                                : isInLine
                                  ? 'bg-cyan-500/20 border-cyan-400/45 text-white'
                                  : 'bg-slate-950/65 border-white/8 text-slate-500'
                              : isHumanTurn
                                ? 'bg-slate-800/75 hover:bg-cyan-500/20 hover:border-cyan-400/65 border-white/14 text-slate-100 active:scale-92 cursor-pointer'
                                : 'bg-slate-900/65 border-white/10 text-slate-300 cursor-not-allowed'
                          }`}
                        >
                          <span className="relative z-10">{val}</span>

                          {/* Smooth translucent X / cross stroke on called numbers */}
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

                {/* Glowing SVG Sweep Lines on Completed Rows, Cols & Diagonals */}
                <CompletedLinesOverlay
                  lines={humanPlayer.completedLines}
                  rows={match.config.rows}
                  cols={match.config.cols}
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
        </main>
      )}

      {/* =================================================================== */}
      {/* PHASE 4: GLASSMORPHISM VICTORY SUMMARY & ALL-BOARD REVEAL           */}
      {/* =================================================================== */}
      {match.phase === 'MATCH_OVER' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Victory Summary"
        >
          <div className="w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900/85 backdrop-blur-2xl border border-white/15 p-5 sm:p-6 shadow-[0_32px_96px_-24px_rgba(34,211,238,0.3)] flex flex-col gap-5">
            {/* Winner Banner */}
            <div className="text-center flex flex-col items-center gap-1.5">
              <div
                className={`w-13 h-13 rounded-2xl border flex items-center justify-center ${
                  didHumanWin
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300 shadow-[0_0_28px_rgba(34,211,238,0.35)]'
                    : 'bg-purple-500/20 border-purple-400/60 text-purple-300 shadow-[0_0_28px_rgba(168,85,247,0.3)]'
                }`}
              >
                <Trophy className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-slate-400">
                {match.config.rows}×{match.config.cols} · Target {match.targetLines} lines ·{' '}
                {match.calledNumbers.length} numbers called
              </p>
              <h2
                className="font-display text-2xl sm:text-3xl font-extrabold text-white"
                style={{ textWrap: 'balance' }}
              >
                {isTieWin
                  ? `Tie · ${winners.map((w) => w.name).join(' & ')}`
                  : didHumanWin
                    ? 'You Win!'
                    : `${winners[0]?.name ?? 'AI'} Wins!`}
              </h2>
              {match.lastCall && (
                <p className="text-xs text-amber-300 font-mono tabular-nums">
                  Final Number Called: {match.lastCall.number} (by {match.lastCall.calledByName})
                </p>
              )}
            </div>

            {/* Side-by-Side Reveal of All Players' Final Boards */}
            <div
              className={`grid gap-3 ${
                match.players.length === 2
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : match.players.length === 3
                    ? 'grid-cols-1 sm:grid-cols-3'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {match.players.map((p) => renderFinalBoardReveal(p))}
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-2.5 max-w-md w-full mx-auto">
              <button
                type="button"
                onClick={handlePlayAgain}
                className="min-h-[48px] flex-1 px-4 rounded-2xl bg-gradient-to-r from-cyan-400 to-purple-500 hover:from-cyan-300 hover:to-purple-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={handleChangeGridSize}
                className="min-h-[48px] flex-1 px-4 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/15 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0" />
                <span>Change Grid Size</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BingoProApp;
