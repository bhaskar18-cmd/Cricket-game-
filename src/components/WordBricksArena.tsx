import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Brain,
  Check,
  Eraser,
  Eye,
  Flame,
  Home,
  Lock,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Shuffle,
  Sparkles,
  Swords,
  Trophy,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ActiveGame,
  BRICKS_QUICK_REACTIONS,
  BricksMatchState,
  BricksSecretSetup,
  ChatMessage,
  ConnectionStatus,
  PlayerSide,
} from '../types/game';
import {
  chooseAIBrickToSmash,
  chooseAIWordGuess,
  createRandomPlacements,
  TOTAL_BRICKS,
} from '../utils/bricksEngine';
import { getRandomDictionaryWord, isValidDictionaryWord } from '../utils/wordDictionary';
import {
  getLocalTeamSide,
  getPlayerAtTurnSlot,
  hasHumanOnTeam,
} from '../utils/teamUtils';
import { GameSwitcherBar } from './GameSwitcherBar';
import { TeamTurnBanner } from './TeamTurnBanner';

interface WordBricksArenaProps {
  match: BricksMatchState;
  localSide: PlayerSide;
  localPlayerId?: string;
  isRoomHost?: boolean;
  askPending?: boolean;
  localSecret: BricksSecretSetup | null;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onReconnect: () => void;
  onExit: () => void;
  onSwitchGame: (game: ActiveGame) => void;
  onLockSetup: (setup: BricksSecretSetup) => void;
  onSmashBrick: (brickIndex: number, side: PlayerSide) => void;
  onGuessWord: (guess: string, side: PlayerSide) => void;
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

export const WordBricksArena: React.FC<WordBricksArenaProps> = ({
  match,
  localSide,
  localPlayerId,
  isRoomHost,
  askPending = false,
  localSecret,
  connectionStatus,
  muted,
  onToggleMute,
  onReconnect,
  onExit,
  onSwitchGame,
  onLockSetup,
  onSmashBrick,
  onGuessWord,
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
  const [boardPx, setBoardPx] = useState<number>(270);

  // Phase 1 (SETUP) local draft state
  const [wordDraft, setWordDraft] = useState('');
  const [slotPlacements, setSlotPlacements] = useState<(number | null)[]>(() =>
    new Array<number | null>(match.wordLength).fill(null)
  );
  const [setupError, setSetupError] = useState<string | null>(null);

  // Phase 2 (PLAYING) local UI state
  const [wallTab, setWallTab] = useState<'attack' | 'mine'>('attack');
  const [guessModalOpen, setGuessModalOpen] = useState(false);
  const [guessDraft, setGuessDraft] = useState('');
  const [guessError, setGuessError] = useState<string | null>(null);

  const stageWrapperRef = useRef<HTMLDivElement | null>(null);
  const desktopChatEndRef = useRef<HTMLDivElement | null>(null);
  const matchRef = useRef(match);
  matchRef.current = match;

  const isOnline = match.mode === 'online';
  const myId = localPlayerId || (localSide === 'host' ? 'host' : 'guest');
  const isAuthority = match.mode === 'solo' || (isRoomHost ?? localSide === 'host');
  const is2v2 = match.teamMode === '2v2' && Boolean(match.teamPlayers);
  const effectiveSide = getLocalTeamSide(match.teamMode, match.teamPlayers, myId, localSide);
  const localName = effectiveSide === 'host' ? match.hostName : match.guestName;
  const opponentName = effectiveSide === 'host' ? match.guestName : match.hostName;
  const localReady = effectiveSide === 'host' ? match.hostReady : match.guestReady;
  const opponentReady = effectiveSide === 'host' ? match.guestReady : match.hostReady;
  const readyTeamCount = (match.hostReady ? 1 : 0) + (match.guestReady ? 1 : 0);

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

  // Reset local draft whenever a fresh SETUP phase begins (e.g. rematch or length change)
  useEffect(() => {
    if (match.phase === 'SETUP' && !localReady && !localSecret) {
      setWordDraft('');
      setSlotPlacements(new Array<number | null>(match.wordLength).fill(null));
      setSetupError(null);
      setWallTab('attack');
      setGuessModalOpen(false);
      setGuessDraft('');
      setGuessError(null);
    }
  }, [match.phase, match.wordLength, localReady, localSecret]);

  // Measure available square space inside 100dvh container
  useEffect(() => {
    const el = stageWrapperRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const size = Math.floor(Math.max(185, Math.min(rect.width - 8, rect.height - 8)));
      setBoardPx(size);
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [match.phase, wallTab, localReady]);

  useEffect(() => {
    desktopChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Smart AI Turn Driver (Solo 1v1 + Universal 2v2 AI seats on Host/Solo)
  useEffect(() => {
    if (
      match.phase !== 'PLAYING' ||
      match.pendingSmash ||
      match.pendingGuess
    ) {
      return;
    }

    if (is2v2) {
      if (!isAuthority || !activePlayer?.isAI || match.aiTakeoverPlayerId) {
        return;
      }
    } else if (match.mode !== 'solo' || match.turnSide !== 'guest') {
      return;
    }

    const aiSide = is2v2 ? match.turnSide : 'guest';
    const targetSlots =
      aiSide === 'host' ? match.guestRevealedSlots : match.hostRevealedSlots;
    const aiGuessUsed =
      aiSide === 'host' ? match.hostGuessUsed : match.guestGuessUsed;
    const hasPartner =
      is2v2 && activePlayer ? hasHumanOnTeam(match.teamPlayers, activePlayer.team) : false;

    const targetMissingCount = targetSlots.filter((ch) => ch === null).length;
    const canAIGuess =
      match.wordLength >= 6 && !aiGuessUsed && targetMissingCount === 2;

    if (canAIGuess) {
      const aiGuess = chooseAIWordGuess(targetSlots, match.aiDifficulty);
      if (aiGuess) {
        const timer = window.setTimeout(() => {
          const latest = matchRef.current;
          const latestGuessUsed =
            aiSide === 'host' ? latest.hostGuessUsed : latest.guestGuessUsed;
          if (
            latest.phase !== 'PLAYING' ||
            latest.turnSide !== aiSide ||
            latest.pendingSmash ||
            latest.pendingGuess ||
            latest.aiTakeoverPlayerId ||
            latestGuessUsed
          ) {
            return;
          }
          onGuessWord(aiGuess, aiSide);
        }, hasPartner ? 2000 : 650);
        return () => window.clearTimeout(timer);
      }
    }

    const timer = window.setTimeout(() => {
      const latest = matchRef.current;
      if (
        latest.phase !== 'PLAYING' ||
        latest.turnSide !== aiSide ||
        latest.pendingSmash ||
        latest.pendingGuess ||
        latest.aiTakeoverPlayerId
      ) {
        return;
      }
      const wallSmashed =
        aiSide === 'host' ? latest.guestWallSmashed : latest.hostWallSmashed;
      const brickIdx = chooseAIBrickToSmash(wallSmashed);
      onSmashBrick(brickIdx, aiSide);
    }, hasPartner ? 2000 : 580);

    return () => window.clearTimeout(timer);
  }, [
    match.mode,
    match.phase,
    match.turnSide,
    match.turnCount,
    match.turnSlotIndex,
    match.aiTakeoverPlayerId,
    match.teamPlayers,
    match.hostGuessUsed,
    match.guestGuessUsed,
    match.hostRevealedSlots,
    match.guestRevealedSlots,
    match.pendingSmash,
    match.pendingGuess,
    match.wordLength,
    match.aiDifficulty,
    is2v2,
    isAuthority,
    activePlayer,
    onGuessWord,
    onSmashBrick,
  ]);

  // Derived Phase 2 data (attacker smashes opponent wall; defender's own wall shows localSecret + damage)
  const oppWallSmashed =
    effectiveSide === 'host' ? match.guestWallSmashed : match.hostWallSmashed;
  const oppWallHits =
    effectiveSide === 'host' ? match.guestWallHits : match.hostWallHits;
  const oppRevealedSlots =
    effectiveSide === 'host' ? match.guestRevealedSlots : match.hostRevealedSlots;

  const myWallSmashed =
    effectiveSide === 'host' ? match.hostWallSmashed : match.guestWallSmashed;
  const myWallHits =
    effectiveSide === 'host' ? match.hostWallHits : match.guestWallHits;
  const myRevealedSlots =
    effectiveSide === 'host' ? match.hostRevealedSlots : match.guestRevealedSlots;

  const localFoundCount = oppRevealedSlots.filter((ch) => ch !== null).length;
  const oppFoundCount = myRevealedSlots.filter((ch) => ch !== null).length;
  const oppMissingCount = match.wordLength - localFoundCount;

  const localGuessUsed =
    effectiveSide === 'host' ? match.hostGuessUsed : match.guestGuessUsed;
  const localLastGuessWrong =
    effectiveSide === 'host' ? match.hostLastGuessWrong : match.guestLastGuessWrong;

  const canUseWordGuess =
    isMyTurn &&
    match.wordLength >= 6 &&
    !localGuessUsed &&
    oppMissingCount === 2 &&
    !match.pendingSmash &&
    !match.pendingGuess;

  // Map brickIndex -> slot index during SETUP (or from localSecret when locked)
  const setupBrickMap = useMemo(() => {
    const map = new Map<number, number>();
    const activeArr = localSecret ? localSecret.placements : slotPlacements;
    activeArr.forEach((brickIdx, letterIdx) => {
      if (brickIdx !== null && brickIdx >= 0 && brickIdx < TOTAL_BRICKS) {
        map.set(brickIdx, letterIdx);
      }
    });
    return map;
  }, [localSecret, slotPlacements]);

  // Map brickIndex -> slot index for local player's own wall during PLAYING
  const mySecretBrickMap = useMemo(() => {
    const map = new Map<number, number>();
    if (!localSecret) return map;
    localSecret.placements.forEach((brickIdx, letterIdx) => {
      map.set(brickIdx, letterIdx);
    });
    return map;
  }, [localSecret]);

  const placedCount = slotPlacements.filter((p) => p !== null).length;
  const isWordExactLen = wordDraft.length === match.wordLength;
  const recentTwoMessages = messages.slice(-2);

  // Phase 1 Handlers
  const handleWordChange = (val: string) => {
    const cleaned = val
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, match.wordLength);
    setWordDraft(cleaned);
    if (setupError) setSetupError(null);
  };

  const handleRandomWord = () => {
    const word = getRandomDictionaryWord(match.wordLength);
    setWordDraft(word);
    setSetupError(null);
  };

  const handleRandomHide = () => {
    const randomBricks = createRandomPlacements(match.wordLength);
    setSlotPlacements(randomBricks);
    setSetupError(null);
  };

  const handleClearHide = () => {
    setSlotPlacements(new Array<number | null>(match.wordLength).fill(null));
    setSetupError(null);
  };

  const handleSetupBrickTap = (brickIndex: number) => {
    if (localReady) return;
    setSetupError(null);

    setSlotPlacements((prev) => {
      const existingSlot = prev.indexOf(brickIndex);
      if (existingSlot !== -1) {
        const next = prev.slice();
        next[existingSlot] = null;
        return next;
      }
      const firstEmpty = prev.indexOf(null);
      if (firstEmpty === -1) {
        return prev;
      }
      const next = prev.slice();
      next[firstEmpty] = brickIndex;
      return next;
    });
  };

  const handleLockClick = () => {
    if (localReady) return;
    const cleaned = wordDraft.toUpperCase().replace(/[^A-Z]/g, '');

    if (cleaned.length !== match.wordLength) {
      setSetupError(`Enter a ${match.wordLength}-letter word (A–Z).`);
      return;
    }

    if (
      match.wordRule === 'dictionary' &&
      !isValidDictionaryWord(cleaned, match.wordLength)
    ) {
      setSetupError(
        'Not a valid dictionary word! Enter a real word or tap Random Word'
      );
      return;
    }

    if (slotPlacements.some((p) => p === null)) {
      setSetupError(
        `Tap ${match.wordLength} bricks (or tap Random Hide) to hide all letters.`
      );
      return;
    }

    onLockSetup({
      word: cleaned,
      placements: slotPlacements as number[],
    });
  };

  // Phase 2 Handlers
  const handleAttackBrickTap = (brickIndex: number) => {
    if (!isMyTurn || match.pendingSmash || match.pendingGuess) return;
    if (oppWallSmashed[brickIndex]) return;
    onSmashBrick(brickIndex, effectiveSide);
  };

  const handleGuessSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUseWordGuess) return;
    const cleaned = guessDraft.toUpperCase().replace(/[^A-Z]/g, '');
    if (cleaned.length !== match.wordLength) {
      setGuessError(`Enter all ${match.wordLength} letters.`);
      return;
    }
    setGuessError(null);
    setGuessModalOpen(false);
    setGuessDraft('');
    onGuessWord(cleaned, effectiveSide);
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

  const opponentFinalWord =
    effectiveSide === 'host'
      ? match.guestRevealedSecretWord
      : match.hostRevealedSecretWord;
  const localFinalWord =
    localSecret?.word ??
    (effectiveSide === 'host'
      ? match.hostRevealedSecretWord
      : match.guestRevealedSecretWord);

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Lights */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/3 w-72 h-72 rounded-full bg-amber-500/10 blur-[100px]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 rounded-full bg-cyan-500/10 blur-[100px]" />
      </div>

      {/* 1. Compact Header with 4-Game Switcher */}
      <header className="relative z-10 h-12 px-2 sm:px-6 max-w-6xl w-full mx-auto flex items-center justify-between gap-1.5 border-b border-white/8 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[40px] px-1.5 sm:px-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/8 flex items-center gap-1 text-xs sm:text-sm font-medium cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>

        <GameSwitcherBar activeGame="bricks" onSwitchGame={onSwitchGame} compact />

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
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto px-2.5 sm:px-6 py-2 flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 overflow-hidden">
        {/* Left / Board Column */}
        <div className="flex-1 min-h-0 flex flex-col gap-1.5 lg:col-span-8">
          {/* Top HUD Card */}
          <section className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 px-3 py-2 flex flex-col gap-1.5 shrink-0">
            {/* Players & Mode Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs sm:text-sm font-bold text-cyan-200 truncate">
                  {localName} (You)
                </span>
                <span className="font-mono text-xs font-extrabold text-cyan-300 bg-cyan-500/15 border border-cyan-400/35 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                  {localFoundCount}/{match.wordLength}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-mono font-bold text-slate-300 bg-slate-950/80 border border-white/10 px-2 py-0.5 rounded-md">
                  {match.wordLength} Letters
                </span>
                {match.wordRule === 'freestyle' ? (
                  <span className="text-[10px] font-bold uppercase tracking-wide text-amber-200 bg-amber-500/20 border border-amber-400/45 px-2 py-0.5 rounded-md">
                    Freestyle
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 rounded-md hidden sm:inline">
                    Dictionary
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 min-w-0 justify-end">
                <span className="font-mono text-xs font-extrabold text-emerald-300 bg-emerald-500/15 border border-emerald-400/35 px-1.5 py-0.5 rounded-md tabular-nums shrink-0">
                  {oppFoundCount}/{match.wordLength}
                </span>
                <span className="text-xs sm:text-sm font-bold text-slate-200 truncate">
                  {opponentName}
                </span>
              </div>
            </div>

            {/* Phase 1 Setup Controls OR Phase 2 Positional Slots & Turn Banner */}
            {match.phase === 'SETUP' ? (
              localReady ? (
                <div className="pt-1.5 border-t border-white/8 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                    <span className="text-xs font-semibold text-amber-200 truncate">
                      {is2v2
                        ? `${localName} Locked! Waiting for ${opponentName} (${readyTeamCount}/2 Teams Ready)...`
                        : `Bricks Locked! Waiting for ${opponentName} to hide their word...`}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {is2v2 && (
                      <span className="text-[10px] font-mono text-slate-300 bg-slate-950/80 border border-white/10 px-2 py-0.5 rounded-md">
                        Team A {match.hostReady ? '✓' : '…'} · Team B {match.guestReady ? '✓' : '…'}
                      </span>
                    )}
                    {localSecret && (
                      <span className="font-mono text-xs font-bold tracking-widest text-cyan-300 bg-cyan-500/15 border border-cyan-400/35 px-2 py-0.5 rounded-md shrink-0">
                        {localSecret.word}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="pt-1.5 border-t border-white/8 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={wordDraft}
                      onChange={(e) => handleWordChange(e.target.value)}
                      placeholder={`Enter ${match.wordLength}-letter secret word`}
                      maxLength={match.wordLength}
                      autoCapitalize="characters"
                      autoComplete="off"
                      spellCheck={false}
                      className="h-9 flex-1 min-w-0 px-3 rounded-xl bg-slate-950/90 border border-amber-400/40 focus:border-amber-300 font-mono text-sm font-bold tracking-[0.22em] uppercase text-white placeholder:text-slate-500 placeholder:tracking-normal placeholder:font-sans placeholder:text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleRandomWord}
                      className="h-9 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Random Word</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={handleRandomHide}
                        className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/12 text-cyan-200 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>Random Hide</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleClearHide}
                        className="h-8 px-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-slate-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Eraser className="w-3 h-3" />
                        <span>Clear</span>
                      </button>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
                        {placedCount}/{match.wordLength} hidden
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleLockClick}
                      className={`h-8 px-3 rounded-lg font-bold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                        isWordExactLen && placedCount === match.wordLength
                          ? 'bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.3)]'
                          : 'bg-slate-800 border border-white/15 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Lock Bricks</span>
                    </button>
                  </div>

                  {setupError && (
                    <p className="text-[11px] font-semibold text-rose-300 bg-rose-500/15 border border-rose-400/35 rounded-lg px-2.5 py-1 leading-snug">
                      {setupError}
                    </p>
                  )}
                </div>
              )
            ) : (
              /* Phase 2 PLAYING / MATCH_OVER HUD */
              <div className="pt-1.5 border-t border-white/8 flex flex-col gap-1.5">
                {/* Positional Slots + Wall Tab Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {oppRevealedSlots.map((ch, idx) => {
                      const isJustHit =
                        match.lastAction?.type === 'SMASH' &&
                        match.lastAction.by === effectiveSide &&
                        match.lastAction.hit &&
                        match.lastAction.letterIndex === idx;
                      return (
                        <div
                          key={`slot-${idx}`}
                          className={`w-7 h-8 sm:w-8 sm:h-9 rounded-lg border flex flex-col items-center justify-center font-mono font-extrabold text-sm sm:text-base transition-all ${
                            ch
                              ? `bg-gradient-to-b from-amber-400/25 to-orange-500/20 border-amber-400/65 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.25)] ${
                                  isJustHit ? 'animate-hand-reveal' : ''
                                }`
                              : 'bg-slate-950/80 border-white/15 text-slate-600'
                          }`}
                        >
                          <span>{ch ?? '_'}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Wall View Switcher (Attack Opponent Wall vs Inspect My Wall) */}
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/90 border border-white/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => setWallTab('attack')}
                      className={`h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                        wallTab === 'attack'
                          ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      <Swords className="w-3 h-3" />
                      <span>Smash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWallTab('mine')}
                      className={`h-7 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                        wallTab === 'mine'
                          ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>My Wall</span>
                    </button>
                  </div>
                </div>

                {/* Turn Status + 1-Time Word Guess Lifeline */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {match.phase === 'PLAYING' ? (
                      <span
                        className={`font-semibold truncate ${
                          isMyTurn ? 'text-amber-300' : 'text-emerald-300'
                        }`}
                      >
                        {match.pendingSmash || match.pendingGuess
                          ? 'Checking brick...'
                          : isMyTurn
                            ? `Your Turn — Tap 1 brick on ${opponentName}'s wall`
                            : is2v2 && activePlayer
                              ? `${activePlayer.name}'s Turn...`
                              : `${opponentName}'s Turn...`}
                      </span>
                    ) : (
                      <span className="font-bold text-amber-300">Match Complete</span>
                    )}
                  </div>

                  {/* 1-Time Guess Lifeline Status / Trigger (6, 7, 8 letters ONLY) */}
                  {match.wordLength >= 6 && match.phase === 'PLAYING' && (
                    <div className="shrink-0">
                      {localGuessUsed ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800/90 border border-white/10 text-[10px] font-semibold text-slate-400">
                          <Lock className="w-2.5 h-2.5" />
                          <span>
                            Guess Used{localLastGuessWrong ? ` (${localLastGuessWrong})` : ''}
                          </span>
                        </span>
                      ) : canUseWordGuess ? (
                        <button
                          type="button"
                          onClick={() => {
                            setGuessError(null);
                            setGuessDraft('');
                            setGuessModalOpen(true);
                          }}
                          className="h-7 px-2.5 rounded-lg bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 text-[11px] font-extrabold flex items-center gap-1 shadow-[0_0_14px_rgba(34,211,238,0.3)] animate-pulse cursor-pointer whitespace-nowrap"
                        >
                          <Brain className="w-3.5 h-3.5" />
                          <span>Guess Full Word (1 Chance)</span>
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
                          Guess unlocks at {match.wordLength - 2}/{match.wordLength} letters
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {is2v2 && match.phase === 'PLAYING' && activePlayer && (
                  <TeamTurnBanner
                    roleLabel="Smasher"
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

                {/* Last Action Feedback Pill */}
                {match.lastAction && match.phase === 'PLAYING' && (
                  <div className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-950/60 border border-white/8 flex items-center justify-between gap-2">
                    <span className="truncate text-slate-300">
                      {match.lastAction.type === 'GUESS' ? (
                        match.lastAction.correct ? (
                          <span className="text-emerald-300 font-semibold">
                            {match.lastAction.byName || (match.lastAction.by === effectiveSide ? localName : opponentName)} guessed{' '}
                            <span className="font-mono">{match.lastAction.guess}</span>!
                          </span>
                        ) : (
                          <span className="text-rose-300 font-semibold">
                            {match.lastAction.byName || (match.lastAction.by === effectiveSide ? localName : opponentName)}&apos;s guess{' '}
                            <span className="font-mono">{match.lastAction.guess}</span> missed — keep smashing!
                          </span>
                        )
                      ) : match.lastAction.hit ? (
                        <span className="text-amber-300 font-semibold flex items-center gap-1">
                          <Flame className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {match.lastAction.byName || (match.lastAction.by === effectiveSide ? localName : opponentName)} smashed Brick #
                            {(match.lastAction.brickIndex ?? 0) + 1} and found &ldquo;
                            {match.lastAction.letter}&rdquo; (Slot {(match.lastAction.letterIndex ?? 0) + 1})!
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400">
                          {match.lastAction.byName || (match.lastAction.by === effectiveSide ? localName : opponentName)} smashed Brick #
                          {(match.lastAction.brickIndex ?? 0) + 1} — Empty brick!
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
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

          {/* 10x10 Brick Wall Stage */}
          <section
            ref={stageWrapperRef}
            className="relative flex-1 min-h-0 rounded-2xl bg-slate-900/50 backdrop-blur-xl border border-white/10 flex flex-col items-center justify-center overflow-hidden p-1.5"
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

            {/* Banner if player is inspecting My Wall during their attack turn */}
            {match.phase === 'PLAYING' && wallTab === 'mine' && (
              <div className="absolute top-2 left-2 z-20 flex items-center gap-1.5 bg-slate-900/95 border border-cyan-400/40 rounded-xl px-2.5 py-1 shadow-lg">
                <span className="text-[11px] font-semibold text-cyan-200">
                  Your Secret: <span className="font-mono tracking-wider">{localSecret?.word}</span>
                </span>
                {isMyTurn && (
                  <button
                    type="button"
                    onClick={() => setWallTab('attack')}
                    className="px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-bold cursor-pointer"
                  >
                    Smash Opponent
                  </button>
                )}
              </div>
            )}

            {/* 10x10 Brick Grid */}
            <div
              style={{ width: `${boardPx}px`, height: `${boardPx}px` }}
              className="grid grid-cols-10 grid-rows-10 gap-[3px] p-1.5 rounded-xl bg-[#060B15] border border-amber-500/25 shadow-[0_0_28px_rgba(245,158,11,0.1)] select-none"
              role="grid"
              aria-label="10 by 10 Word Bricks Wall"
            >
              {Array.from({ length: TOTAL_BRICKS }, (_, idx) => {
                // PHASE 1: SETUP GRID
                if (match.phase === 'SETUP') {
                  const slotIdx = setupBrickMap.get(idx);
                  const isPlaced = slotIdx !== undefined;
                  const activeWord = localSecret ? localSecret.word : wordDraft;
                  const displayChar = isPlaced ? activeWord[slotIdx] || String(slotIdx + 1) : '';

                  return (
                    <button
                      key={`brick-${idx}`}
                      type="button"
                      disabled={localReady}
                      onClick={() => handleSetupBrickTap(idx)}
                      aria-label={`Brick ${idx + 1}${isPlaced ? ` slot ${slotIdx + 1}` : ''}`}
                      className={`relative rounded-[4px] flex items-center justify-center font-mono font-extrabold transition-all cursor-pointer active:scale-90 ${
                        isPlaced
                          ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 border border-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.45)] animate-hand-reveal'
                          : 'bg-gradient-to-b from-slate-700/80 to-slate-800/95 hover:from-slate-600/80 hover:to-slate-700 border-t border-white/15 border-b border-black/50 text-slate-400/70'
                      } ${localReady && !isPlaced ? 'opacity-65 cursor-default' : ''}`}
                    >
                      {isPlaced ? (
                        <>
                          <span className="text-[11px] sm:text-sm leading-none">{displayChar}</span>
                          <span className="absolute bottom-[1px] right-[2px] text-[7px] font-bold opacity-75 leading-none">
                            {slotIdx + 1}
                          </span>
                        </>
                      ) : (
                        <span className="text-[7px] sm:text-[8px] leading-none tabular-nums">
                          {idx + 1}
                        </span>
                      )}
                    </button>
                  );
                }

                // PHASE 2: MY WALL INSPECTION
                if (wallTab === 'mine') {
                  const smashed = myWallSmashed[idx];
                  const hitInfo = myWallHits[idx];
                  const hiddenSlot = mySecretBrickMap.get(idx);
                  const secretChar =
                    hiddenSlot !== undefined ? localSecret?.word[hiddenSlot] : undefined;

                  return (
                    <div
                      key={`my-brick-${idx}`}
                      className={`relative rounded-[4px] flex items-center justify-center font-mono font-extrabold ${
                        hitInfo
                          ? 'bg-rose-500/25 border border-rose-400/70 text-rose-200'
                          : smashed
                            ? 'bg-slate-950/90 border border-white/5 text-slate-700'
                            : secretChar
                              ? 'bg-gradient-to-br from-cyan-500/35 to-emerald-500/25 border border-cyan-400/60 text-cyan-200'
                              : 'bg-gradient-to-b from-slate-700/75 to-slate-800/90 border-t border-white/10 border-b border-black/45 text-slate-500/60'
                      }`}
                    >
                      {hitInfo ? (
                        <span className="text-[11px] sm:text-sm leading-none">
                          {hitInfo.letter}
                        </span>
                      ) : smashed ? (
                        <span className="text-[9px] text-slate-700" aria-hidden="true">
                          ✕
                        </span>
                      ) : secretChar ? (
                        <span className="text-[11px] sm:text-sm leading-none">{secretChar}</span>
                      ) : (
                        <span className="text-[7px] sm:text-[8px] leading-none tabular-nums">
                          {idx + 1}
                        </span>
                      )}
                    </div>
                  );
                }

                // PHASE 2: ATTACKING OPPONENT WALL
                const smashed = oppWallSmashed[idx];
                const hitInfo = oppWallHits[idx];
                const isLastBrick =
                  match.lastAction?.type === 'SMASH' &&
                  match.lastAction.by === effectiveSide &&
                  match.lastAction.brickIndex === idx;
                const isPendingHere =
                  match.pendingSmash?.attackerSide === effectiveSide &&
                  match.pendingSmash.brickIndex === idx;
                const canClick =
                  isMyTurn && !smashed && !match.pendingSmash && !match.pendingGuess;

                return (
                  <button
                    key={`opp-brick-${idx}`}
                    type="button"
                    disabled={!canClick}
                    onClick={() => handleAttackBrickTap(idx)}
                    aria-label={
                      hitInfo
                        ? `Brick ${idx + 1} letter ${hitInfo.letter}`
                        : smashed
                          ? `Brick ${idx + 1} empty`
                          : `Smash brick ${idx + 1}`
                    }
                    className={`relative rounded-[4px] flex items-center justify-center font-mono font-extrabold transition-all ${
                      hitInfo
                        ? `bg-gradient-to-br from-amber-400/30 to-orange-500/25 border border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.35)] ${
                            isLastBrick ? 'animate-hand-reveal ring-1 ring-amber-300' : ''
                          }`
                        : smashed
                          ? `bg-slate-950/90 border border-white/5 text-slate-700 ${
                              isLastBrick ? 'ring-1 ring-slate-500/60' : ''
                            }`
                          : isPendingHere
                            ? 'bg-amber-500/35 border border-amber-300 animate-pulse'
                            : canClick
                              ? 'bg-gradient-to-b from-amber-700/55 via-orange-900/55 to-slate-800/95 hover:from-amber-600/70 hover:to-orange-900/70 border-t border-amber-300/25 border-b border-black/60 text-amber-200/75 cursor-pointer active:scale-90'
                              : 'bg-gradient-to-b from-slate-700/70 to-slate-800/95 border-t border-white/10 border-b border-black/50 text-slate-500/70 cursor-default'
                    }`}
                  >
                    {hitInfo ? (
                      <>
                        <span className="text-[11px] sm:text-sm leading-none">
                          {hitInfo.letter}
                        </span>
                        <span className="absolute bottom-[1px] right-[2px] text-[7px] font-bold opacity-75 leading-none">
                          {hitInfo.letterIndex + 1}
                        </span>
                      </>
                    ) : smashed ? (
                      <svg
                        viewBox="0 0 24 24"
                        className="w-3.5 h-3.5 text-slate-700/80"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      >
                        <path d="M5 4l5 6-3 5 4 5M18 5l-4 5 4 4-3 5" />
                      </svg>
                    ) : (
                      <span className="text-[7px] sm:text-[8px] leading-none tabular-nums">
                        {idx + 1}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Shared Compact Live Chat Bar (Mobile / Tablet) */}
          {isOnline && (
            <section className="lg:hidden rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {BRICKS_QUICK_REACTIONS.map((chip) => (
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
                    Send a Word Bricks reaction or chat with {opponentName}!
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
                {BRICKS_QUICK_REACTIONS.map((chip) => (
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
                <h3 className="font-display text-lg font-bold text-white">Word Bricks Guide</h3>
                <p className="text-xs text-slate-400 mt-1">
                  {match.aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI'} · {match.wordLength}{' '}
                  Letters · {match.wordRule === 'freestyle' ? 'Freestyle' : 'Valid Dictionary'}
                </p>
              </div>
              <div className="flex flex-col gap-2.5 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-amber-300">1. Hide Your Word:</strong> Enter a{' '}
                  {match.wordLength}-letter word and tap {match.wordLength} bricks on your 10×10 wall
                  to bury each letter secretly.
                </p>
                <p>
                  <strong className="text-cyan-300">2. Smash 1 Brick/Turn:</strong> Take turns
                  smashing 1 brick at a time on your opponent&apos;s wall. Found letters snap right
                  into their exact word slot.
                </p>
                <p>
                  <strong className="text-emerald-300">3. 1-Time Word Guess:</strong> In 6, 7, and
                  8-letter matches, when only 2 letters remain hidden, you unlock one clutch full-word
                  guess!
                </p>
              </div>
            </div>
          )}
        </aside>
      </main>

      {/* 1-Time Word Guess Modal */}
      {guessModalOpen && canUseWordGuess && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Guess Full Word"
        >
          <div className="w-full max-w-sm rounded-3xl bg-slate-900 border border-cyan-400/35 p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-cyan-300" />
                <h3 className="font-display text-lg font-bold text-white">
                  Guess Full Word (1 Chance)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGuessModalOpen(false)}
                aria-label="Close guess modal"
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center gap-1.5">
              {oppRevealedSlots.map((ch, idx) => (
                <div
                  key={`gslot-${idx}`}
                  className={`w-8 h-9 rounded-lg border flex items-center justify-center font-mono font-extrabold text-base ${
                    ch
                      ? 'bg-amber-400/20 border-amber-400/60 text-amber-200'
                      : 'bg-slate-950 border-white/15 text-slate-500'
                  }`}
                >
                  {ch ?? '_'}
                </div>
              ))}
            </div>

            <p className="text-xs text-slate-400 text-center">
              Guess right to win immediately! A wrong guess permanently locks this lifeline and lets
              you smash 1 brick.
            </p>

            <form onSubmit={handleGuessSubmit} className="flex flex-col gap-3">
              <input
                type="text"
                value={guessDraft}
                onChange={(e) => {
                  setGuessDraft(
                    e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z]/g, '')
                      .slice(0, match.wordLength)
                  );
                  if (guessError) setGuessError(null);
                }}
                placeholder={`Type ${match.wordLength}-letter guess`}
                maxLength={match.wordLength}
                autoFocus
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className="h-12 px-4 rounded-xl bg-slate-950 border border-cyan-400/45 focus:border-cyan-300 font-mono text-xl font-bold tracking-[0.25em] text-center uppercase text-white placeholder:text-slate-600 placeholder:text-sm placeholder:tracking-normal focus:outline-none"
              />
              {guessError && (
                <p className="text-xs font-semibold text-rose-300 text-center">{guessError}</p>
              )}
              <button
                type="submit"
                className="min-h-[48px] w-full rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Submit Final Guess</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Post-Match Winner Modal */}
      {match.phase === 'MATCH_OVER' && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Word Bricks Match Summary"
        >
          <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-4">
            <div className="text-center flex flex-col items-center gap-2">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
                  didLocalWin
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.25)]'
                    : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                }`}
              >
                <Trophy className="w-7 h-7" />
              </div>
              <p className="text-xs font-semibold tracking-wide text-slate-400">
                {match.winReason === 'WORD_GUESSED'
                  ? 'Clutch Word Guess!'
                  : `All ${match.wordLength} Letters Uncovered`}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                {didLocalWin ? 'Victory!' : `${opponentName} Wins`}
              </h2>
            </div>

            {/* Revealed Secret Words */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-950/75 border border-cyan-400/25 p-3 text-center">
                <p className="text-[11px] text-slate-400 truncate">Your Secret Word</p>
                <p className="font-mono text-base sm:text-lg font-extrabold tracking-widest text-cyan-300 mt-0.5">
                  {localFinalWord || '—'}
                </p>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-amber-400/25 p-3 text-center">
                <p className="text-[11px] text-slate-400 truncate">{opponentName}&apos;s Word</p>
                <p className="font-mono text-base sm:text-lg font-extrabold tracking-widest text-amber-300 mt-0.5">
                  {opponentFinalWord || '—'}
                </p>
              </div>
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
                className="min-h-[50px] w-full px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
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

              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSwitchGame('cricket')}
                  className="min-h-[44px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-cyan-200 font-semibold text-[11px] cursor-pointer"
                >
                  🏏 Cricket
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchGame('soccer')}
                  className="min-h-[44px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-emerald-200 font-semibold text-[11px] cursor-pointer"
                >
                  ⚽ Soccer
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchGame('dots')}
                  className="min-h-[44px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-sky-200 font-semibold text-[11px] cursor-pointer"
                >
                  🟦 Dots
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  className="min-h-[44px] px-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Home className="w-3 h-3" />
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
