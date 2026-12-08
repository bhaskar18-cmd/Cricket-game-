import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  Shield,
  Swords,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ActiveGame,
  ChatMessage,
  ConnectionStatus,
  HandNumber,
  MatchState,
  PlayerSide,
  QUICK_REACTIONS,
} from '../types/game';
import {
  formatOvers,
  getCricketSideLabel,
  getEffectiveLimits,
  getLocalCricketSide,
} from '../utils/gameEngine';
import { GameSwitcherBar } from './GameSwitcherBar';
import { HandIcon } from './HandIcon';
import { TeamTurnBanner } from './TeamTurnBanner';

interface MatchArenaProps {
  match: MatchState;
  localSide: PlayerSide;
  localPlayerId?: string;
  isRoomHost?: boolean;
  localPick: HandNumber | null;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onReconnect: () => void;
  onExit: () => void;
  onSwitchGame: (game: ActiveGame) => void;
  onPickNumber: (num: HandNumber) => void;
  onToggleBatForAI?: (enabled: boolean) => void;
  onToggleBowlForAI?: (enabled: boolean) => void;
  onAskForTurn?: () => void;
  askPending?: boolean;
  onStartNextInnings: () => void;
  // Chat props (online)
  messages: ChatMessage[];
  unreadCount: number;
  floatingBubble: ChatMessage | null;
  onSendChat: (text: string, isReaction?: boolean) => void;
  onOpenChatDrawer: () => void;
}

const PAD_ROW_1: HandNumber[] = [1, 2, 3, 4];
const PAD_ROW_2: HandNumber[] = [5, 6];

export const MatchArena: React.FC<MatchArenaProps> = ({
  match,
  localSide,
  localPlayerId,
  isRoomHost,
  localPick,
  connectionStatus,
  muted,
  onToggleMute,
  onReconnect,
  onExit,
  onSwitchGame,
  onPickNumber,
  onToggleBatForAI,
  onToggleBowlForAI,
  onAskForTurn,
  askPending = false,
  onStartNextInnings,
  messages,
  unreadCount,
  floatingBubble,
  onSendChat,
  onOpenChatDrawer,
}) => {
  const [chatDraft, setChatDraft] = useState('');
  const ballStripRef = useRef<HTMLDivElement | null>(null);
  const desktopChatEndRef = useRef<HTMLDivElement | null>(null);

  const isOnline = match.mode === 'online';
  const is2v2 = match.teamMode === '2v2' && Boolean(match.teamPlayers);
  const myId = localPlayerId || (localSide === 'host' ? 'host' : 'guest');
  const effectiveSide = getLocalCricketSide(match, myId, localSide);
  const opponentSide: PlayerSide = effectiveSide === 'host' ? 'guest' : 'host';
  const localName = getCricketSideLabel(match, effectiveSide);
  const opponentName = getCricketSideLabel(match, opponentSide);
  const canManageHostActions = isRoomHost ?? localSide === 'host';

  const isLocalBatting = match.battingSide === effectiveSide;
  const localLocked = effectiveSide === 'host' ? match.hostLocked : match.guestLocked;
  const opponentLocked = opponentSide === 'host' ? match.hostLocked : match.guestLocked;

  const striker = is2v2
    ? match.teamPlayers?.find((p) => p.id === match.strikerId)
    : undefined;
  const nonStriker = is2v2
    ? match.teamPlayers?.find((p) => p.id === match.nonStrikerId)
    : undefined;
  const activeBowler = is2v2
    ? match.teamPlayers?.find((p) => p.id === match.activeBowlerId)
    : undefined;

  const canBatForAI =
    is2v2 &&
    match.phase === 'PLAYING' &&
    isLocalBatting &&
    Boolean(striker?.isAI);

  const canBowlForAI =
    is2v2 &&
    match.phase === 'PLAYING' &&
    !isLocalBatting &&
    Boolean(activeBowler?.isAI);

  const canControlTurn = !is2v2
    ? true
    : isLocalBatting
      ? striker?.id === myId ||
        (Boolean(striker?.isAI) && Boolean(match.batForAITakeover))
      : activeBowler?.id === myId ||
        (Boolean(activeBowler?.isAI) && Boolean(match.bowlForAITakeover));

  const myTeamActivePlayer = is2v2
    ? isLocalBatting
      ? striker
      : activeBowler
    : undefined;
  const isMyTeamAIActive = Boolean(myTeamActivePlayer?.isAI);
  const isTakeoverActive = isLocalBatting
    ? Boolean(striker?.isAI && match.batForAITakeover)
    : Boolean(activeBowler?.isAI && match.bowlForAITakeover);
  const isPartnerTurn =
    is2v2 &&
    match.phase === 'PLAYING' &&
    Boolean(myTeamActivePlayer && !myTeamActivePlayer.isAI && myTeamActivePlayer.id !== myId);

  let roleBadgeText = '';
  let roleBadgeClass = 'bg-slate-800/80 border-white/15 text-slate-300';
  if (is2v2) {
    if (isLocalBatting) {
      if (striker?.id === myId) {
        roleBadgeText = 'YOUR TURN TO BAT 🏏';
        roleBadgeClass = 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200';
      } else if (striker?.isAI && match.batForAITakeover) {
        roleBadgeText = 'BATTING FOR AI 🏏';
        roleBadgeClass = 'bg-amber-500/25 border-amber-400/60 text-amber-100';
      } else if (striker?.isAI) {
        roleBadgeText = 'AI BATTING — PLAY FOR AI';
        roleBadgeClass = 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200';
      } else {
        roleBadgeText = 'NON-STRIKER (WAITING)';
        roleBadgeClass = 'bg-amber-500/15 border-amber-400/40 text-amber-200';
      }
    } else if (activeBowler?.id === myId) {
      roleBadgeText = 'YOUR TURN TO BOWL ⚾';
      roleBadgeClass = 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    } else if (activeBowler?.isAI && match.bowlForAITakeover) {
      roleBadgeText = 'BOWLING FOR AI ⚾';
      roleBadgeClass = 'bg-amber-500/25 border-amber-400/60 text-amber-100';
    } else if (activeBowler?.isAI) {
      roleBadgeText = 'AI BOWLING — PLAY FOR AI';
      roleBadgeClass = 'bg-indigo-500/20 border-indigo-400/45 text-indigo-200';
    } else {
      roleBadgeText = 'FIELDING / WATCHING';
      roleBadgeClass = 'bg-slate-800/80 border-white/15 text-slate-300';
    }
  }

  const currentInningsBalls = match.ballLog.filter(
    (b) => b.innings === match.innings && b.isSuperOver === match.isSuperOver
  );

  useEffect(() => {
    if (ballStripRef.current) {
      ballStripRef.current.scrollLeft = ballStripRef.current.scrollWidth;
    }
  }, [currentInningsBalls.length]);

  useEffect(() => {
    desktopChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const reveal = match.reveal;
  const isShaking = reveal?.stage === 'SHAKING';
  const isRevealed = reveal?.stage === 'REVEALED';

  const localRevealedHand: HandNumber =
    reveal && isRevealed
      ? effectiveSide === 'host'
        ? reveal.hostPick
        : reveal.guestPick
      : (canControlTurn ? localPick : null) ?? 0;

  const opponentRevealedHand: HandNumber =
    reveal && isRevealed
      ? opponentSide === 'host'
        ? reveal.hostPick
        : reveal.guestPick
      : 0;

  const { maxWickets: effectiveMaxWickets, maxBalls } = getEffectiveLimits(match);
  const runsNeeded =
    match.innings === 2 && match.target !== null
      ? Math.max(0, match.target - match.score)
      : null;
  const ballsRemaining =
    maxBalls !== null ? Math.max(0, maxBalls - match.ballsInInnings) : null;

  const padDisabled =
    match.phase !== 'PLAYING' || !canControlTurn || localLocked || isShaking;

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = chatDraft.trim();
    if (!cleaned) return;
    onSendChat(cleaned, false);
    setChatDraft('');
  };

  const recentTwoMessages = messages.slice(-2);

  // Outcome banner text & style
  let outcomeTitle = '';
  let outcomeClass = 'text-slate-300 bg-slate-800/70 border-white/10';
  if (isRevealed && reveal) {
    const batterUsedZeroSteal =
      !reveal.isWicket &&
      (reveal.batterSide === 'host' ? reveal.hostPick === 0 : reveal.guestPick === 0);

    if (reveal.isWicket) {
      outcomeTitle = 'WICKET!';
      outcomeClass =
        'text-rose-200 bg-rose-500/25 border-rose-400/60 shadow-[0_0_24px_rgba(244,63,94,0.3)]';
    } else if (reveal.runsScored === 6) {
      outcomeTitle = batterUsedZeroSteal ? 'SIX! +6 (0 Steal!)' : 'SIX! +6 Runs';
      outcomeClass =
        'text-amber-200 bg-amber-500/25 border-amber-400/60 shadow-[0_0_24px_rgba(245,158,11,0.28)]';
    } else if (reveal.runsScored === 4) {
      outcomeTitle = batterUsedZeroSteal ? 'FOUR! +4 (0 Steal!)' : 'FOUR! +4 Runs';
      outcomeClass =
        'text-cyan-100 bg-cyan-500/25 border-cyan-400/60 shadow-[0_0_24px_rgba(6,182,212,0.28)]';
    } else {
      outcomeTitle = `+${reveal.runsScored} ${reveal.runsScored === 1 ? 'Run' : 'Runs'}${
        batterUsedZeroSteal ? ' (0 Steal!)' : ''
      }`;
      outcomeClass = 'text-emerald-200 bg-emerald-500/20 border-emerald-400/45';
    }
  }

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Subtle Ambient Stadium Lights */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/3 w-72 h-72 rounded-full bg-cyan-500/10 blur-[100px]" />
        <div className="absolute bottom-0 right-1/4 w-72 h-72 rounded-full bg-emerald-500/10 blur-[100px]" />
      </div>

      {/* 1. Compact Top Header Bar with Game Switcher */}
      <header className="relative z-10 h-12 px-2.5 sm:px-6 max-w-6xl w-full mx-auto flex items-center justify-between gap-2 border-b border-white/8 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[40px] px-2 sm:px-2.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/8 flex items-center gap-1 text-xs sm:text-sm font-medium cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Exit</span>
        </button>

        <GameSwitcherBar activeGame="cricket" onSwitchGame={onSwitchGame} compact />

        <div className="flex items-center gap-1.5 shrink-0">
          {isOnline ? (
            <>
              <span
                className={`hidden md:inline-flex items-center gap-1.5 text-xs font-semibold ${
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
              {connectionStatus !== 'connected' && (
                <button
                  type="button"
                  onClick={onReconnect}
                  className="min-h-[34px] px-2 rounded-lg bg-rose-500/20 border border-rose-400/40 text-[11px] font-semibold text-rose-100 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span className="hidden sm:inline">Retry Connection</span>
                </button>
              )}
            </>
          ) : (
            <span className="hidden md:inline text-xs font-medium text-emerald-300">
              Solo · {match.aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI'}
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

      {/* Main Responsive Arena Grid */}
      <main className="relative z-10 flex-1 min-h-0 w-full max-w-6xl mx-auto px-3 sm:px-6 py-2 flex flex-col lg:grid lg:grid-cols-12 lg:gap-5 overflow-hidden">
        {/* Left / Primary Gameplay Column */}
        <div className="flex-1 min-h-0 flex flex-col gap-2 lg:col-span-8">
          {/* 2. Live Scoreboard HUD */}
          <section className="rounded-2xl bg-slate-900/70 backdrop-blur-xl border border-white/10 px-3 py-2 flex flex-col gap-1.5 shrink-0">
            {/* Super Over Banner */}
            {match.isSuperOver && (
              <div className="w-full rounded-lg bg-gradient-to-r from-amber-500/25 via-rose-500/20 to-amber-500/25 border border-amber-400/50 px-2.5 py-1 flex items-center justify-center text-center">
                <span className="font-display text-xs font-extrabold tracking-wider text-amber-200">
                  SUPER OVER! · 1 Over / 1 Wicket Sudden Death
                </span>
              </div>
            )}

            {/* Score Row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                    isLocalBatting
                      ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                      : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  }`}
                >
                  {isLocalBatting ? (
                    <>
                      <Swords className="w-3 h-3" />
                      <span>YOU BAT</span>
                    </>
                  ) : (
                    <>
                      <Shield className="w-3 h-3" />
                      <span>YOU BOWL</span>
                    </>
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                    {isLocalBatting ? localName : opponentName}{' '}
                    <span className="text-slate-400 font-normal">batting</span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {match.isSuperOver
                      ? `Super Over · ${match.innings === 1 ? '1st Inn' : '2nd Inn'}`
                      : match.innings === 1
                        ? '1st Innings'
                        : '2nd Innings'}
                  </p>
                </div>
              </div>

              {/* Big Tabular Score + Overs */}
              <div className="text-right shrink-0">
                <p className="font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums leading-none">
                  {match.score}
                  <span className="text-cyan-400">/{match.wickets}</span>
                </p>
                <p className="text-[11px] font-mono text-slate-300 tabular-nums mt-0.5">
                  {match.format === 'limited' || match.isSuperOver
                    ? `Overs: ${formatOvers(match.ballsInInnings)} / ${
                        match.isSuperOver ? '1.0' : `${match.maxOvers}.0`
                      } · ${effectiveMaxWickets}w`
                    : is2v2
                      ? `Overs: ${formatOvers(match.ballsInInnings)} · Max ${effectiveMaxWickets}w`
                      : `Max ${effectiveMaxWickets} ${
                          effectiveMaxWickets === 1 ? 'wkt' : 'wkts'
                        } · ${match.ballsInInnings}b`}
                </p>
              </div>
            </div>

            {/* 2v2 Crease & Role HUD */}
            {is2v2 && striker && nonStriker && activeBowler && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/8 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                  <span className="font-semibold text-cyan-200 truncate">
                    ★ {striker.name}{' '}
                    <span className="font-mono text-white tabular-nums">
                      {striker.runs}({striker.balls})
                    </span>
                  </span>
                  <span className="text-slate-400 truncate">
                    {nonStriker.name}{' '}
                    <span className="font-mono text-slate-300 tabular-nums">
                      {nonStriker.runs}({nonStriker.balls})
                    </span>
                  </span>
                  <span className="text-emerald-300 font-medium truncate">
                    ⚾ {activeBowler.name}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold tracking-wide shrink-0 ${roleBadgeClass}`}
                >
                  {roleBadgeText}
                </span>
              </div>
            )}

            {/* Full-Width Chase Target Banner (Zero Truncation) */}
            {match.innings === 2 && match.target !== null && runsNeeded !== null && (
              <div className="w-full rounded-lg bg-amber-500/12 border border-amber-400/35 px-2.5 py-1 text-center">
                <p className="font-mono text-xs font-bold text-amber-200 tabular-nums leading-snug">
                  {match.format === 'limited' || match.isSuperOver
                    ? `Target: ${match.target} • Need ${runsNeeded} off ${ballsRemaining ?? 0}b`
                    : `Target: ${match.target} • Need ${runsNeeded} runs`}
                </p>
              </div>
            )}

            {/* Recent Balls Horizontal Strip */}
            <div className="flex items-center gap-2 pt-1 border-t border-white/8">
              <span className="text-[10px] font-semibold text-slate-400 shrink-0">
                Balls
              </span>
              <div
                ref={ballStripRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
              >
                {currentInningsBalls.length === 0 ? (
                  <span className="text-[11px] text-slate-500">First ball coming up</span>
                ) : (
                  currentInningsBalls.map((b) => (
                    <span
                      key={b.id}
                      className={`h-6 min-w-[24px] px-1.5 rounded-md font-mono text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 border ${
                        b.isWicket
                          ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                          : b.runs === 6
                            ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                            : b.runs === 4
                              ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                              : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                      }`}
                    >
                      {b.isWicket ? 'W' : b.runs}
                    </span>
                  ))
                )}
              </div>
            </div>
          </section>

          {/* 3. Hand Reveal Arena (Flexible Center Stage) */}
          <section className="relative flex-1 min-h-0 rounded-2xl bg-slate-900/55 backdrop-blur-xl border border-white/10 p-3 sm:p-4 flex flex-col justify-between overflow-hidden">
            {/* Innings Break / Super Over Transition Overlay */}
            {match.phase === 'INNINGS_BREAK' ? (
              <div className="m-auto w-full max-w-sm text-center flex flex-col items-center gap-3 p-3">
                {match.isSuperOver && match.innings === 1 && match.superOver1 === null ? (
                  <>
                    <span className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/50 text-xs font-extrabold tracking-wider text-amber-200">
                      SUPER OVER!
                    </span>
                    <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      Scores Tied at {match.innings1?.runs}!
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300">
                      1 Over (6 Balls) · 1 Wicket Sudden Death.{' '}
                      <span className="font-semibold text-cyan-200">
                        {match.battingSide === effectiveSide ? localName : opponentName}
                      </span>{' '}
                      bats first!
                    </p>
                    {canManageHostActions ? (
                      <button
                        type="button"
                        onClick={onStartNextInnings}
                        className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-amber-400 to-cyan-400 hover:from-amber-300 hover:to-cyan-300 text-slate-950 font-bold text-sm cursor-pointer active:scale-95 transition-transform"
                      >
                        Start Super Over
                      </button>
                    ) : (
                      <p className="text-xs font-medium text-amber-300">
                        Waiting for Host to start Super Over...
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-cyan-300">
                      {match.isSuperOver ? 'Super Over Break' : 'End of 1st Innings'}
                    </p>
                    <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      Target: {match.target} Runs
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300">
                      {(match.isSuperOver
                        ? match.superOver1?.batterSide === effectiveSide
                        : match.innings1?.batterSide === effectiveSide)
                        ? opponentName
                        : localName}{' '}
                      needs <span className="font-mono font-bold text-emerald-300">{match.target}</span>{' '}
                      runs
                      {match.isSuperOver
                        ? ' in 6 balls (1 wicket).'
                        : match.format === 'limited'
                          ? ` in ${match.maxOvers} overs (${match.maxWickets} ${
                              match.maxWickets === 1 ? 'wicket' : 'wickets'
                            }).`
                          : ` with ${match.maxWickets} ${
                              match.maxWickets === 1 ? 'wicket' : 'wickets'
                            }.`}
                    </p>
                    {canManageHostActions ? (
                      <button
                        type="button"
                        onClick={onStartNextInnings}
                        className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-sm cursor-pointer active:scale-95 transition-transform"
                      >
                        {match.isSuperOver ? 'Start Super Over Chase' : 'Start 2nd Innings'}
                      </button>
                    ) : (
                      <p className="text-xs font-medium text-cyan-300">
                        Waiting for Host to start...
                      </p>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {is2v2 && myTeamActivePlayer && (
                  <TeamTurnBanner
                    roleLabel={isLocalBatting ? 'Batting' : 'Bowling'}
                    activePlayerName={myTeamActivePlayer.name}
                    isMyTurn={canControlTurn && !isTakeoverActive}
                    isPartnerTurn={isPartnerTurn}
                    isAITeammateTurn={isMyTeamAIActive && !isTakeoverActive}
                    isTakeoverActive={isTakeoverActive}
                    onAskForTurn={onAskForTurn}
                    onPlayAITurn={
                      isLocalBatting
                        ? () => onToggleBatForAI?.(true)
                        : () => onToggleBowlForAI?.(true)
                    }
                    askPending={askPending}
                  />
                )}

                {/* Top Status / Outcome Banner */}
                <div className="flex items-center justify-center min-h-[30px] shrink-0">
                  {isShaking ? (
                    <span className="px-3.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-xs font-bold text-cyan-200 tracking-wide">
                      Revealing Hands...
                    </span>
                  ) : isRevealed && outcomeTitle ? (
                    <span
                      className={`px-3.5 py-1 rounded-xl border text-xs sm:text-sm font-extrabold tracking-wide animate-hand-reveal ${outcomeClass}`}
                    >
                      {outcomeTitle}
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-slate-400 text-center">
                      {!canControlTurn && is2v2
                        ? isLocalBatting
                          ? striker?.isAI
                            ? `${striker.name} batting... Tap Play AI's Turn or Bat for AI`
                            : `At the crease: ${striker?.name || 'Teammate'} (${
                                localLocked ? 'Locked!' : 'picking...'
                              })`
                          : activeBowler?.isAI
                            ? `${activeBowler.name} bowling... Tap Play AI's Turn or Bowl for AI`
                            : `${activeBowler?.name || 'Teammate'} bowling (${
                                localLocked ? 'Locked!' : 'picking...'
                              })`
                        : localLocked
                          ? canControlTurn && localPick !== null
                            ? `Locked ${localPick}! Waiting for ${opponentName}...`
                            : `Locked! Waiting for ${opponentName}...`
                          : `Tap 0–6 below to ${isLocalBatting ? 'score runs' : 'bowl a delivery'}`}
                    </span>
                  )}
                </div>

                {/* Dual Hand Cards */}
                <div className="flex-1 min-h-0 grid grid-cols-2 gap-3 items-center py-1">
                  {/* Local Team / Player Hand */}
                  <div className="h-full max-h-[195px] rounded-2xl bg-slate-950/65 border border-cyan-500/25 p-2.5 sm:p-4 flex flex-col items-center justify-between relative">
                    <div className="w-full flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-cyan-200 truncate">
                        {is2v2
                          ? `${isLocalBatting ? striker?.name || localName : activeBowler?.name || localName} (${
                              isLocalBatting ? 'BAT' : 'BOWL'
                            })`
                          : `You (${isLocalBatting ? 'BAT' : 'BOWL'})`}
                      </span>
                      {localLocked && !isShaking && (
                        <Lock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                      )}
                    </div>

                    <div className="flex-1 flex items-center justify-center min-h-0">
                      {isShaking ? (
                        <div className="animate-hand-shake text-cyan-300">
                          <HandIcon value={0} className="w-16 h-16 sm:w-22 sm:h-22" />
                        </div>
                      ) : isRevealed ? (
                        <div className="animate-hand-reveal flex flex-col items-center text-cyan-300">
                          <HandIcon
                            value={localRevealedHand}
                            className="w-16 h-16 sm:w-22 sm:h-22"
                          />
                        </div>
                      ) : localLocked && localPick !== null && canControlTurn ? (
                        <div className="flex flex-col items-center text-cyan-300">
                          <HandIcon value={localPick} className="w-16 h-16 sm:w-22 sm:h-22" />
                        </div>
                      ) : localLocked ? (
                        <div className="flex flex-col items-center gap-1 text-cyan-300">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
                            <Lock className="w-7 h-7" />
                          </div>
                        </div>
                      ) : (
                        <div className="text-slate-600 flex flex-col items-center">
                          <HandIcon value={0} className="w-14 h-14 sm:w-20 sm:h-20 opacity-45" />
                        </div>
                      )}
                    </div>

                    <div className="text-center">
                      <span className="font-mono text-sm sm:text-base font-extrabold tabular-nums text-white">
                        {isShaking
                          ? '...'
                          : isRevealed
                            ? localRevealedHand
                            : localLocked && localPick !== null && canControlTurn
                              ? `Locked: ${localPick}`
                              : localLocked
                                ? 'Locked!'
                                : canControlTurn
                                  ? 'Ready'
                                  : is2v2 && !isLocalBatting && activeBowler?.isAI
                                    ? 'AI Auto...'
                                    : 'Watching'}
                      </span>
                    </div>
                  </div>

                  {/* Opponent Hand */}
                  <div className="h-full max-h-[195px] rounded-2xl bg-slate-950/65 border border-emerald-500/25 p-2.5 sm:p-4 flex flex-col items-center justify-between relative">
                    {/* Floating Reaction Toast near Opponent Avatar */}
                    {floatingBubble && (
                      <div
                        key={floatingBubble.id}
                        className="absolute -top-2 right-2 z-20 max-w-[165px] px-3 py-1.5 rounded-xl bg-slate-800/95 border border-cyan-400/50 text-xs font-semibold text-white shadow-lg truncate animate-float-bubble pointer-events-none"
                      >
                        {floatingBubble.text}
                      </div>
                    )}

                    <div className="w-full flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-emerald-200 truncate">
                        {is2v2
                          ? `${isLocalBatting ? activeBowler?.name || opponentName : striker?.name || opponentName} (${
                              isLocalBatting ? 'BOWL' : 'BAT'
                            })`
                          : `${opponentName} (${isLocalBatting ? 'BOWL' : 'BAT'})`}
                      </span>
                      {opponentLocked && !isShaking && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                    </div>

                    <div className="flex-1 flex items-center justify-center min-h-0">
                      {isShaking ? (
                        <div className="animate-hand-shake text-emerald-300">
                          <HandIcon value={0} mirrored className="w-16 h-16 sm:w-22 sm:h-22" />
                        </div>
                      ) : isRevealed ? (
                        <div className="animate-hand-reveal text-emerald-300">
                          <HandIcon
                            value={opponentRevealedHand}
                            mirrored
                            className="w-16 h-16 sm:w-22 sm:h-22"
                          />
                        </div>
                      ) : opponentLocked ? (
                        <div className="flex flex-col items-center gap-1 text-emerald-300">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center">
                            <Lock className="w-7 h-7" />
                          </div>
                        </div>
                      ) : (
                        <div className="text-slate-600 flex flex-col items-center">
                          <HandIcon
                            value={0}
                            mirrored
                            className="w-14 h-14 sm:w-20 sm:h-20 opacity-45"
                          />
                        </div>
                      )}
                    </div>

                    <div className="text-center">
                      <span className="font-mono text-sm sm:text-base font-extrabold tabular-nums text-white">
                        {isShaking
                          ? '...'
                          : isRevealed
                            ? opponentRevealedHand
                            : opponentLocked
                              ? 'Locked!'
                              : 'Picking...'}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* 4. Mobile Compact Live Chat & Quick Reactions (Hidden on lg:, shown on mobile/tablet) */}
          {isOnline && (
            <section className="lg:hidden rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0">
              {/* 1-Tap Quick Chips + Expand Drawer Button */}
              <div className="flex items-center gap-1.5">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {QUICK_REACTIONS.map((chip) => (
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
                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-bold tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
              </div>

              {/* Latest 2 messages inline feed */}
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

              {/* Compact Free-Text Input */}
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

          {/* 5. Ergonomic 0–6 Number Pad (Thumb Zone) */}
          <section
            aria-label="Select runs 0 to 6"
            className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0"
          >
            {/* Glowing Bat for AI / Bowl for AI Takeover Button when AI Teammate is Active */}
            {canBatForAI && onToggleBatForAI && (
              <button
                type="button"
                disabled={localLocked || isShaking}
                onClick={() => onToggleBatForAI(!match.batForAITakeover)}
                className={`min-h-[38px] w-full px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  match.batForAITakeover
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100 shadow-[0_0_18px_rgba(6,182,212,0.35)]'
                    : 'bg-gradient-to-r from-cyan-500/25 to-amber-500/25 hover:from-cyan-500/35 hover:to-amber-500/35 border-cyan-400/60 text-cyan-100 shadow-[0_0_20px_rgba(6,182,212,0.28)] animate-pulse'
                }`}
              >
                <span>
                  {match.batForAITakeover
                    ? 'Batting for AI Active (0–6 Unlocked) — Tap to Hand Back'
                    : `🏏 Bat for AI (${striker?.name}) — Tap to Unlock 0–6`}
                </span>
              </button>
            )}

            {canBowlForAI && onToggleBowlForAI && (
              <button
                type="button"
                disabled={localLocked || isShaking}
                onClick={() => onToggleBowlForAI(!match.bowlForAITakeover)}
                className={`min-h-[38px] w-full px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  match.bowlForAITakeover
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.35)]'
                    : 'bg-gradient-to-r from-amber-500/25 to-emerald-500/25 hover:from-amber-500/35 hover:to-emerald-500/35 border-amber-400/60 text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.28)] animate-pulse'
                }`}
              >
                <span>
                  {match.bowlForAITakeover
                    ? 'Bowling for AI Active (0–6 Unlocked) — Tap to Hand Back'
                    : `⚾ Bowl for AI (${activeBowler?.name}) — Tap to Unlock 0–6`}
                </span>
              </button>
            )}

            <div className="grid grid-cols-4 gap-1.5">
              {PAD_ROW_1.map((num) => {
                const isSelected = localPick === num && localLocked;
                return (
                  <button
                    key={num}
                    type="button"
                    disabled={padDisabled}
                    onClick={() => onPickNumber(num)}
                    className={`min-h-[50px] sm:min-h-[56px] rounded-xl border flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100 shadow-[0_0_18px_rgba(6,182,212,0.3)]'
                        : 'bg-slate-800/85 hover:bg-slate-800 border-white/10 text-slate-100 disabled:opacity-50'
                    }`}
                  >
                    <HandIcon value={num} className="w-6 h-6 sm:w-7 sm:h-7 text-cyan-300 shrink-0" />
                    <span className="font-mono text-lg sm:text-xl font-extrabold tabular-nums">
                      {num}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {PAD_ROW_2.map((num) => {
                const isSelected = localPick === num && localLocked;
                return (
                  <button
                    key={num}
                    type="button"
                    disabled={padDisabled}
                    onClick={() => onPickNumber(num)}
                    className={`min-h-[50px] sm:min-h-[56px] rounded-xl border flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed ${
                      isSelected
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100 shadow-[0_0_18px_rgba(6,182,212,0.3)]'
                        : 'bg-slate-800/85 hover:bg-slate-800 border-white/10 text-slate-100 disabled:opacity-50'
                    }`}
                  >
                    <HandIcon value={num} className="w-6 h-6 sm:w-7 sm:h-7 text-cyan-300 shrink-0" />
                    <span className="font-mono text-lg sm:text-xl font-extrabold tabular-nums">
                      {num}
                    </span>
                  </button>
                );
              })}

              {/* 0 (Steal Bowler's Number Fist) spanning 2 columns */}
              <button
                type="button"
                disabled={padDisabled}
                onClick={() => onPickNumber(0)}
                className={`col-span-2 min-h-[50px] sm:min-h-[56px] rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 disabled:cursor-not-allowed ${
                  localPick === 0 && localLocked
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100 shadow-[0_0_18px_rgba(16,185,129,0.28)]'
                    : 'bg-slate-800/85 hover:bg-slate-800 border-white/10 text-slate-100 disabled:opacity-50'
                }`}
              >
                <HandIcon value={0} className="w-6 h-6 sm:w-7 sm:h-7 text-emerald-300 shrink-0" />
                <span className="font-mono text-lg sm:text-xl font-extrabold tabular-nums">0</span>
                <span className="text-xs font-medium text-emerald-300/85">Steal</span>
              </button>
            </div>
          </section>
        </div>

        {/* Desktop Side Column (lg:col-span-4) for Live Chat or Solo Match Log */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 overflow-hidden min-h-0">
          {isOnline ? (
            <>
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between shrink-0">
                <div>
                  <h3 className="font-display text-base font-bold text-white">Live Match Chat</h3>
                  <p className="text-xs text-slate-400">
                    {is2v2 ? '2v2 Room Chat' : '1v1 Peer-to-Peer'}
                  </p>
                </div>
                <MessageSquare className="w-4 h-4 text-cyan-400" />
              </div>

              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2.5">
                {messages.length === 0 ? (
                  <p className="my-auto text-center text-xs text-slate-400">
                    Send a quick reaction or message to {is2v2 ? 'your teammates & rivals' : opponentName}!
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
                {QUICK_REACTIONS.map((chip) => (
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
            <>
              <div className="px-4 py-3 border-b border-white/10 shrink-0">
                <h3 className="font-display text-base font-bold text-white">Ball-by-Ball Log</h3>
                <p className="text-xs text-slate-400">
                  {match.aiDifficulty === 'pro' ? 'Pro Pattern-Adaptive AI' : 'Casual AI'}
                </p>
              </div>
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                {match.ballLog.length === 0 ? (
                  <p className="my-auto text-center text-xs text-slate-400">
                    Tap any number 0–6 to bowl or bat the first ball.
                  </p>
                ) : (
                  [...match.ballLog].reverse().map((b) => (
                    <div
                      key={b.id}
                      className="rounded-xl bg-slate-950/60 border border-white/8 px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="text-slate-300">
                        <span className="font-mono text-slate-500 mr-1.5">#{b.id}</span>
                        {b.batterName || (b.batterSide === 'host' ? match.hostName : match.guestName)}{' '}
                        ({b.batterPick}) vs {b.bowlerName ? `${b.bowlerName} ` : ''}
                        ({b.bowlerPick})
                      </span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          b.isWicket
                            ? 'text-rose-400'
                            : b.runs >= 4
                              ? 'text-cyan-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {b.isWicket ? 'OUT' : b.runs === 0 ? 'DOT' : `+${b.runs}`}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </aside>
      </main>
    </div>
  );
};
