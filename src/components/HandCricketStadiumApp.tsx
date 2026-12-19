import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  StadiumAnimStage,
  StadiumBallEvent,
  StadiumCoinSide,
  StadiumConfig,
  StadiumDifficulty,
  StadiumHandNum,
  StadiumMatchState,
  StadiumMode,
  StadiumOversOption,
  StadiumSide,
  StadiumWicketOption,
} from '../types/stadiumTest';
import {
  chooseStadiumAIPick,
  createInitialStadiumMatch,
  formatStadiumOvers,
  getEffectiveStadiumLimits,
  resolveStadiumBall,
  startInningsFromToss,
  transitionStadiumNextInnings,
} from '../utils/stadiumEngine';
import { stadiumSound } from '../utils/stadiumSound';
import { HandIcon } from './HandIcon';
import { StadiumCanvas } from './StadiumCanvas';

const DEFAULT_CONFIG: StadiumConfig = {
  mode: '2v2',
  overs: 2,
  wickets: 3,
  difficulty: 'pro',
  playerName: 'You',
};

const PAD_ROW_1: StadiumHandNum[] = [1, 2, 3, 4];
const PAD_ROW_2: StadiumHandNum[] = [5, 6];

const OVERS_OPTIONS: Array<{ value: StadiumOversOption; label: string }> = [
  { value: 'unlimited', label: 'Unlimited' },
  { value: 2, label: '2 Overs' },
  { value: 5, label: '5 Overs' },
  { value: 7, label: '7 Overs' },
];

const WICKET_OPTIONS: StadiumWicketOption[] = [1, 3, 5, 7];

const AI_TAKEOVER_WINDOW_MS = 2000;

function getRandomCoinSide(): StadiumCoinSide {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % 2 === 0 ? 'HEADS' : 'TAILS';
}

export const HandCricketStadiumApp: React.FC = () => {
  const [config, setConfig] = useState<StadiumConfig>(DEFAULT_CONFIG);
  const [match, setMatch] = useState<StadiumMatchState>(() =>
    createInitialStadiumMatch(DEFAULT_CONFIG, 'SETUP')
  );
  const [muted, setMuted] = useState<boolean>(() => stadiumSound.isMuted());

  // Ball delivery animation state
  const [animStage, setAnimStage] = useState<StadiumAnimStage>('IDLE');
  const [impactRevealed, setImpactRevealed] = useState<boolean>(false);
  const [preImpactSnapshot, setPreImpactSnapshot] = useState<{
    score: number;
    wickets: number;
    ballsInInnings: number;
    strikerName: string;
    nonStrikerName: string;
    bowlerName: string;
  } | null>(null);

  // 2v2 AI Partner 2-second manual takeover window
  const [aiTurnTakeover, setAiTurnTakeover] = useState<boolean>(false);
  const [aiCountdownMs, setAiCountdownMs] = useState<number>(AI_TAKEOVER_WINDOW_MS);

  const matchRef = useRef(match);
  matchRef.current = match;

  const ballStripRef = useRef<HTMLDivElement | null>(null);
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
    stadiumSound.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (ballStripRef.current) {
      ballStripRef.current.scrollLeft = ballStripRef.current.scrollWidth;
    }
  }, [match.ballLog.length, impactRevealed]);

  // Identify active Team A player (striker when Team A bats, active bowler when Team A bowls)
  const activeTeamAPlayer = useMemo(() => {
    const id =
      match.battingSide === 'A' ? match.strikerId : match.activeBowlerId;
    return match.players.find((p) => p.id === id) ?? match.players[0];
  }, [match.activeBowlerId, match.battingSide, match.players, match.strikerId]);

  const isAITeammateTurn =
    match.phase === 'PLAYING' &&
    animStage === 'IDLE' &&
    match.config.mode === '2v2' &&
    activeTeamAPlayer.isAI;

  const canUserPick =
    match.phase === 'PLAYING' &&
    animStage === 'IDLE' &&
    (!isAITeammateTurn || aiTurnTakeover);

  // Execute one complete delivery (Team A pick vs Team B AI pick)
  const deliverBall = useCallback(
    (teamAPick: StadiumHandNum) => {
      const curr = matchRef.current;
      if (curr.phase !== 'PLAYING' || animStage !== 'IDLE') return;

      const { maxWickets } = getEffectiveStadiumLimits(curr);
      const teamBRole: 'BAT' | 'BOWL' = curr.battingSide === 'A' ? 'BOWL' : 'BAT';
      const teamBPick = chooseStadiumAIPick({
        difficulty: curr.config.difficulty,
        role: teamBRole,
        ballLog: curr.ballLog,
        score: curr.score,
        target: curr.target,
        wicketsLeft: Math.max(1, maxWickets - curr.wickets),
      });

      const curStriker =
        curr.players.find((p) => p.id === curr.strikerId)?.shortLabel ?? 'Striker';
      const curNonStriker =
        curr.players.find((p) => p.id === curr.nonStrikerId)?.shortLabel ??
        'Non-Striker';
      const curBowler =
        curr.players.find((p) => p.id === curr.activeBowlerId)?.shortLabel ??
        'Bowler';

      setPreImpactSnapshot({
        score: curr.score,
        wickets: curr.wickets,
        ballsInInnings: curr.ballsInInnings,
        strikerName: curStriker,
        nonStrikerName: curNonStriker,
        bowlerName: curBowler,
      });
      setImpactRevealed(false);
      setAiTurnTakeover(false);

      const next = resolveStadiumBall(curr, teamAPick, teamBPick);
      setMatch(next);
      setAnimStage('BOWL_RUNUP');
    },
    [animStage]
  );

  // 2v2 AI Partner (A2) 2-second "Play AI's Turn" countdown
  useEffect(() => {
    if (!isAITeammateTurn || aiTurnTakeover) {
      setAiCountdownMs(AI_TAKEOVER_WINDOW_MS);
      return;
    }

    const start = performance.now();
    setAiCountdownMs(AI_TAKEOVER_WINDOW_MS);

    const interval = window.setInterval(() => {
      const remaining = Math.max(0, AI_TAKEOVER_WINDOW_MS - (performance.now() - start));
      setAiCountdownMs(remaining);
      if (remaining <= 0) {
        window.clearInterval(interval);
        const curr = matchRef.current;
        if (curr.phase !== 'PLAYING') return;
        const { maxWickets } = getEffectiveStadiumLimits(curr);
        const role: 'BAT' | 'BOWL' = curr.battingSide === 'A' ? 'BAT' : 'BOWL';
        const aiPick = chooseStadiumAIPick({
          difficulty: curr.config.difficulty,
          role,
          ballLog: curr.ballLog,
          score: curr.score,
          target: curr.target,
          wicketsLeft: Math.max(1, maxWickets - curr.wickets),
        });
        deliverBall(aiPick);
      }
    }, 45);

    return () => window.clearInterval(interval);
  }, [aiTurnTakeover, deliverBall, isAITeammateTurn]);

  // Handle Toss AI decision if Team B wins toss
  useEffect(() => {
    if (
      match.phase === 'TOSS' &&
      match.toss.stage === 'CHOOSE_ACTION' &&
      match.toss.winner === 'B'
    ) {
      const t = registerTimeout(() => {
        const curr = matchRef.current;
        if (curr.phase !== 'TOSS' || curr.toss.winner !== 'B') return;
        const aiFirst: StadiumSide = Math.random() < 0.52 ? 'B' : 'A';
        stadiumSound.playTap();
        setMatch(startInningsFromToss(curr, aiFirst));
      }, 850);
      return () => window.clearTimeout(t);
    }
  }, [match.phase, match.toss.stage, match.toss.winner, registerTimeout]);

  const handleBowlImpact = useCallback((_ev: StadiumBallEvent) => {
    setAnimStage('OUTCOME_ANIM');
    setImpactRevealed(true);
  }, []);

  const handleAnimationComplete = useCallback((_seq: number) => {
    setAnimStage('IDLE');
    setImpactRevealed(true);
    setPreImpactSnapshot(null);
    const curr = matchRef.current;
    if (curr.phase === 'MATCH_OVER') {
      if (curr.winner === 'A') stadiumSound.playVictory();
      else if (curr.winner === 'B') stadiumSound.playDefeat();
    }
  }, []);

  const handleStartMatch = () => {
    clearTimers();
    stadiumSound.playTap();
    setAnimStage('IDLE');
    setImpactRevealed(false);
    setPreImpactSnapshot(null);
    setAiTurnTakeover(false);
    setMatch(createInitialStadiumMatch(config, 'TOSS'));
  };

  const handleBackToSetup = () => {
    clearTimers();
    stadiumSound.playTap();
    setAnimStage('IDLE');
    setImpactRevealed(false);
    setPreImpactSnapshot(null);
    setAiTurnTakeover(false);
    setMatch(createInitialStadiumMatch(config, 'SETUP'));
  };

  const handlePickCoin = (call: StadiumCoinSide) => {
    if (match.phase !== 'TOSS' || match.toss.stage !== 'PICK_COIN') return;
    stadiumSound.playCoinFlip();
    const coinResult: StadiumCoinSide = getRandomCoinSide();
    const winner: StadiumSide = call === coinResult ? 'A' : 'B';

    setMatch((prev) => ({
      ...prev,
      toss: {
        ...prev.toss,
        stage: 'FLIPPING',
        playerCall: call,
        coinResult,
        winner,
      },
    }));

    registerTimeout(() => {
      setMatch((prev) => {
        if (prev.phase !== 'TOSS') return prev;
        return {
          ...prev,
          toss: { ...prev.toss, stage: 'CHOOSE_ACTION' },
        };
      });
    }, 1100);
  };

  const handleChooseFirstBatter = (firstBatter: StadiumSide) => {
    stadiumSound.playTap();
    setMatch((prev) => startInningsFromToss(prev, firstBatter));
  };

  const handleNextInnings = () => {
    stadiumSound.playTap();
    setAnimStage('IDLE');
    setImpactRevealed(false);
    setPreImpactSnapshot(null);
    setAiTurnTakeover(false);
    setMatch((prev) => transitionStadiumNextInnings(prev));
  };

  const handleUserPick = (num: StadiumHandNum) => {
    if (!canUserPick) return;
    stadiumSound.playLock();
    deliverBall(num);
  };

  const handlePlayAITurnNow = () => {
    if (!isAITeammateTurn || aiTurnTakeover) return;
    stadiumSound.playTap();
    setAiTurnTakeover(true);
  };

  const currentInningsBalls = useMemo(() => {
    const all = match.ballLog.filter(
      (b) => b.innings === match.innings && b.isSuperOver === match.isSuperOver
    );
    if (animStage !== 'IDLE' && !impactRevealed && all.length > 0) {
      return all.slice(0, -1);
    }
    return all;
  }, [animStage, impactRevealed, match.ballLog, match.innings, match.isSuperOver]);

  const { maxWickets, maxBalls } = getEffectiveStadiumLimits(match);
  const shownScore =
    animStage !== 'IDLE' && !impactRevealed && preImpactSnapshot
      ? preImpactSnapshot.score
      : match.score;
  const shownWickets =
    animStage !== 'IDLE' && !impactRevealed && preImpactSnapshot
      ? preImpactSnapshot.wickets
      : match.wickets;
  const shownBalls =
    animStage !== 'IDLE' && !impactRevealed && preImpactSnapshot
      ? preImpactSnapshot.ballsInInnings
      : match.ballsInInnings;

  const runsNeeded =
    match.innings === 2 && match.target !== null
      ? Math.max(0, match.target - shownScore)
      : null;
  const ballsRemaining =
    maxBalls !== null ? Math.max(0, maxBalls - shownBalls) : null;

  const strikerPlayer = match.players.find((p) => p.id === match.strikerId);
  const nonStrikerPlayer = match.players.find((p) => p.id === match.nonStrikerId);
  const activeBowlerPlayer = match.players.find(
    (p) => p.id === match.activeBowlerId
  );

  const isTeamABatting = match.battingSide === 'A';
  const lastEv = match.lastBallEvent;
  const showRevealedHands = Boolean(
    lastEv && (animStage === 'IDLE' || (animStage === 'OUTCOME_ANIM' && impactRevealed))
  );

  const teamAPickShown: StadiumHandNum =
    showRevealedHands && lastEv
      ? isTeamABatting
        ? lastEv.batterPick
        : lastEv.bowlerPick
      : 0;
  const teamBPickShown: StadiumHandNum =
    showRevealedHands && lastEv
      ? isTeamABatting
        ? lastEv.bowlerPick
        : lastEv.batterPick
      : 0;

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Cyberpunk Neon Ambient Lights */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-28 left-1/4 w-80 h-80 rounded-full bg-cyan-500/12 blur-[110px]" />
        <div className="absolute -bottom-24 right-1/4 w-80 h-80 rounded-full bg-purple-600/14 blur-[110px]" />
      </div>

      {/* Top Header Bar (Clean, Single Row) */}
      <header className="relative z-10 h-12 w-full max-w-4xl mx-auto px-3 sm:px-5 flex items-center justify-between gap-4 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white whitespace-nowrap">
            Hand Cricket <span className="text-cyan-400">Pro</span>
          </span>
          <span className="hidden sm:inline text-xs text-slate-400 whitespace-nowrap">
            · Animated Stadium Test
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {match.phase !== 'SETUP' && (
            <button
              type="button"
              onClick={handleBackToSetup}
              className="min-h-[36px] px-3 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
              <span>Setup</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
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
      {/* PHASE 1: PRE-MATCH SETUP                                            */}
      {/* =================================================================== */}
      {match.phase === 'SETUP' && (
        <main className="relative z-10 flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 flex items-center justify-center">
          <div className="w-full max-w-xl rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-cyan-500/25 p-5 sm:p-6 shadow-[0_24px_64px_-20px_rgba(34,211,238,0.22)] flex flex-col gap-5">
            <div>
              <h1
                className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Animated Stadium Test
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Secretly pick 0–6 against the AI and watch every delivery play out live across a 60 FPS neon stadium.
              </p>
            </div>

            {/* Player Name */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="stadium-player-name"
                className="text-xs font-semibold text-slate-300"
              >
                Player Name
              </label>
              <input
                id="stadium-player-name"
                type="text"
                maxLength={14}
                value={config.playerName}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, playerName: e.target.value }))
                }
                placeholder="You"
                className="h-11 px-3.5 rounded-xl bg-slate-950/80 border border-white/15 focus:border-cyan-400 text-sm font-medium text-white focus:outline-none"
              />
            </div>

            {/* Game Mode: 1v1 vs 2v2 */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-cyan-400" />
                  Match Mode
                </span>
                <span className="text-slate-400">
                  {config.mode === '2v2' ? 'Odd Runs & 6-Ball Rotations' : 'Solo Duel'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(['1v1', '2v2'] as StadiumMode[]).map((mode) => {
                  const active = config.mode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        stadiumSound.playTap();
                        setConfig((c) => ({ ...c, mode }));
                      }}
                      className={`min-h-[54px] rounded-xl border px-3.5 py-2 text-left flex flex-col justify-center transition-all cursor-pointer ${
                        active
                          ? mode === '2v2'
                            ? 'bg-purple-500/20 border-purple-400 text-white shadow-[0_0_22px_-6px_rgba(168,85,247,0.5)]'
                            : 'bg-cyan-500/20 border-cyan-400 text-white shadow-[0_0_22px_-6px_rgba(6,182,212,0.45)]'
                          : 'bg-slate-950/55 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <span className="text-sm font-bold">
                        {mode === '1v1' ? '1v1 vs. AI' : '2v2 Team Mode'}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {mode === '1v1'
                          ? 'You vs. Rival AI'
                          : 'Team A (You + AI Partner) vs. Team B'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Overs & Wickets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-slate-300">Overs</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {OVERS_OPTIONS.map((opt) => {
                    const active = config.overs === opt.value;
                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        onClick={() => {
                          stadiumSound.playTap();
                          setConfig((c) => ({ ...c, overs: opt.value }));
                        }}
                        className={`min-h-[42px] rounded-xl border px-2.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                            : 'bg-slate-950/55 border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold text-slate-300">Wickets</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {WICKET_OPTIONS.map((w) => {
                    const active = config.wickets === w;
                    return (
                      <button
                        key={w}
                        type="button"
                        onClick={() => {
                          stadiumSound.playTap();
                          setConfig((c) => ({ ...c, wickets: w }));
                        }}
                        className={`min-h-[42px] rounded-xl border text-xs font-mono font-bold tabular-nums transition-all cursor-pointer ${
                          active
                            ? 'bg-purple-500/20 border-purple-400 text-purple-100'
                            : 'bg-slate-950/55 border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {w}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* AI Difficulty */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold text-slate-300">
                AI Difficulty
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['casual', 'pro'] as StadiumDifficulty[]).map((diff) => {
                  const active = config.difficulty === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      onClick={() => {
                        stadiumSound.playTap();
                        setConfig((c) => ({ ...c, difficulty: diff }));
                      }}
                      className={`min-h-[42px] rounded-xl border px-3 text-xs font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-slate-950/55 border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {diff === 'casual' ? 'Casual AI' : 'Pro Pattern AI'}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick Rules Summary */}
            <div className="rounded-xl bg-slate-950/65 border border-white/10 px-3.5 py-2.5 text-[11px] text-slate-300 leading-relaxed">
              <span className="font-semibold text-cyan-300">0–6 Rules:</span>{' '}
              Same number = <span className="text-rose-300 font-semibold">OUT!</span>{' '}
              Pick <span className="text-emerald-300 font-semibold">0</span> against
              non-zero to steal the bowler&apos;s number. Ties trigger a{' '}
              <span className="text-amber-300 font-semibold">1-Over Super Over</span>.
            </div>

            <button
              type="button"
              onClick={handleStartMatch}
              className="min-h-[50px] w-full rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 hover:from-cyan-400 hover:to-purple-400 text-slate-950 font-display font-extrabold text-sm sm:text-base tracking-wide shadow-[0_0_28px_rgba(34,211,238,0.35)] active:scale-[0.98] transition-all cursor-pointer"
            >
              Start Match &amp; Toss
            </button>
          </div>
        </main>
      )}

      {/* =================================================================== */}
      {/* PHASE 2: COIN TOSS                                                  */}
      {/* =================================================================== */}
      {match.phase === 'TOSS' && (
        <main className="relative z-10 flex-1 min-h-0 px-3 sm:px-5 py-4 flex items-center justify-center">
          <div className="w-full max-w-md rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-cyan-500/25 p-6 text-center flex flex-col items-center gap-5 shadow-[0_24px_64px_-20px_rgba(168,85,247,0.28)]">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-cyan-300">Pre-Match Toss</p>
              <h2 className="font-display text-2xl font-extrabold text-white">
                {match.toss.stage === 'PICK_COIN'
                  ? 'Call Heads or Tails'
                  : match.toss.stage === 'FLIPPING'
                    ? 'Flipping Coin...'
                    : match.toss.winner === 'A'
                      ? 'You Won the Toss!'
                      : 'AI Won the Toss'}
              </h2>
            </div>

            <div
              className={`w-24 h-24 rounded-full border-2 flex flex-col items-center justify-center shadow-[0_0_32px_rgba(34,211,238,0.28)] ${
                match.toss.stage === 'FLIPPING'
                  ? 'animate-coin-spin border-amber-400 bg-amber-500/20 text-amber-200'
                  : match.toss.coinResult === 'HEADS'
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                    : match.toss.coinResult === 'TAILS'
                      ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                      : 'border-white/20 bg-slate-950/75 text-slate-200'
              }`}
            >
              <Coins className="w-8 h-8 mb-1" />
              <span className="font-mono text-xs font-extrabold">
                {match.toss.stage === 'FLIPPING'
                  ? '...'
                  : match.toss.coinResult ?? 'TOSS'}
              </span>
            </div>

            {match.toss.stage === 'PICK_COIN' && (
              <div className="w-full grid grid-cols-2 gap-3">
                {(['HEADS', 'TAILS'] as StadiumCoinSide[]).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => handlePickCoin(side)}
                    className="min-h-[48px] rounded-xl bg-slate-800/90 hover:bg-cyan-500/20 border border-white/15 hover:border-cyan-400 text-sm font-bold text-white cursor-pointer active:scale-95 transition-all"
                  >
                    {side === 'HEADS' ? 'Heads' : 'Tails'}
                  </button>
                ))}
              </div>
            )}

            {match.toss.stage === 'CHOOSE_ACTION' && match.toss.winner === 'A' && (
              <div className="w-full grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleChooseFirstBatter('A')}
                  className="min-h-[48px] rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 border border-cyan-400 text-sm font-bold text-cyan-100 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
                >
                  <Swords className="w-4 h-4" />
                  <span>Bat First</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleChooseFirstBatter('B')}
                  className="min-h-[48px] rounded-xl bg-purple-500/25 hover:bg-purple-500/35 border border-purple-400 text-sm font-bold text-purple-100 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
                >
                  <Shield className="w-4 h-4" />
                  <span>Bowl First</span>
                </button>
              </div>
            )}

            {match.toss.stage === 'CHOOSE_ACTION' && match.toss.winner === 'B' && (
              <p className="text-xs font-medium text-purple-300">
                AI is deciding whether to bat or bowl...
              </p>
            )}
          </div>
        </main>
      )}

      {/* =================================================================== */}
      {/* PHASE 3: LIVE ANIMATED STADIUM ARENA                                */}
      {/* =================================================================== */}
      {(match.phase === 'PLAYING' ||
        match.phase === 'INNINGS_BREAK' ||
        match.phase === 'MATCH_OVER') && (
        <main className="relative z-10 flex-1 min-h-0 w-full max-w-4xl mx-auto px-2.5 sm:px-5 py-2 flex flex-col gap-2 overflow-hidden">
          {/* 1. Compact Glass Scoreboard HUD */}
          <section className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 px-3 py-2 flex flex-col gap-1.5 shrink-0">
            {match.isSuperOver && (
              <div className="w-full rounded-lg bg-gradient-to-r from-amber-500/25 via-purple-500/25 to-cyan-500/25 border border-amber-400/50 px-2.5 py-0.5 text-center">
                <span className="font-display text-[11px] font-extrabold tracking-wider text-amber-200">
                  SUPER OVER! · 1 Over / 1 Wicket Sudden Death
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 ${
                    isTeamABatting
                      ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-100'
                      : 'bg-purple-500/20 border-purple-400/55 text-purple-100'
                  }`}
                >
                  {isTeamABatting ? (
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
                </span>

                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-white truncate">
                    {match.config.mode === '2v2'
                      ? isTeamABatting
                        ? 'Team A'
                        : 'Team B'
                      : isTeamABatting
                        ? match.config.playerName || 'You'
                        : match.players[2].name}{' '}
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

              <div className="text-right shrink-0">
                <p className="font-mono text-2xl sm:text-3xl font-extrabold text-white tabular-nums leading-none">
                  {shownScore}
                  <span className="text-cyan-400">/{shownWickets}</span>
                </p>
                <p className="text-[11px] font-mono text-slate-300 tabular-nums mt-0.5">
                  {match.config.overs !== 'unlimited' || match.isSuperOver
                    ? `Overs ${formatStadiumOvers(shownBalls)}/${
                        match.isSuperOver ? '1.0' : `${match.config.overs}.0`
                      } · ${maxWickets}w`
                    : `Overs ${formatStadiumOvers(shownBalls)} · Max ${maxWickets}w`}
                </p>
              </div>
            </div>

            {/* 2v2 Crease & Bowler Status Line */}
            {match.config.mode === '2v2' &&
              strikerPlayer &&
              nonStrikerPlayer &&
              activeBowlerPlayer && (
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/8 text-[11px]">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
                    <span className="font-semibold text-cyan-200 truncate">
                      ★ {strikerPlayer.name}{' '}
                      <span className="font-mono text-white tabular-nums">
                        {strikerPlayer.runs}({strikerPlayer.balls})
                      </span>
                    </span>
                    <span className="text-slate-400 truncate">
                      {nonStrikerPlayer.name}{' '}
                      <span className="font-mono text-slate-300 tabular-nums">
                        {nonStrikerPlayer.runs}({nonStrikerPlayer.balls})
                      </span>
                    </span>
                    <span className="text-purple-300 font-medium truncate">
                      ⚾ {activeBowlerPlayer.name}
                    </span>
                  </div>
                  <span className="font-mono text-[10px] font-bold text-slate-300">
                    6-Ball Over &amp; Wicket Rotation
                  </span>
                </div>
              )}

            {/* Full-Width 2nd Innings Chase Target Banner */}
            {match.innings === 2 && match.target !== null && runsNeeded !== null && (
              <div className="w-full rounded-lg bg-gradient-to-r from-amber-500/18 via-purple-500/15 to-cyan-500/18 border border-amber-400/45 px-2.5 py-1 text-center">
                <p className="font-mono text-xs font-bold text-amber-200 tabular-nums">
                  {match.config.overs !== 'unlimited' || match.isSuperOver
                    ? `CHASE TARGET: ${match.target} · Need ${runsNeeded} off ${
                        ballsRemaining ?? 0
                      } balls`
                    : `CHASE TARGET: ${match.target} · Need ${runsNeeded} runs`}
                </p>
              </div>
            )}

            {/* Recent Balls Strip + Mini Hand Reveal Summary */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/8">
              <div
                ref={ballStripRef}
                className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
              >
                {currentInningsBalls.length === 0 ? (
                  <span className="text-[11px] text-slate-500">
                    First ball ready
                  </span>
                ) : (
                  currentInningsBalls.map((b) => (
                    <span
                      key={b.id}
                      className={`h-6 min-w-[24px] px-1.5 rounded-md font-mono text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 border ${
                        b.isWicket
                          ? 'bg-rose-500/25 border-rose-400/55 text-rose-200'
                          : b.runs === 6
                            ? 'bg-purple-500/25 border-purple-400/55 text-purple-100'
                            : b.runs === 4
                              ? 'bg-cyan-500/25 border-cyan-400/55 text-cyan-100'
                              : 'bg-slate-800/80 border-white/15 text-slate-200'
                      }`}
                    >
                      {b.isWicket ? 'W' : b.runs}
                    </span>
                  ))
                )}
              </div>

              {/* Compact Last Reveal Pick Badges */}
              <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-white/10">
                <div className="flex items-center gap-1 rounded-lg bg-cyan-500/12 border border-cyan-400/30 px-1.5 py-0.5">
                  <HandIcon
                    value={teamAPickShown}
                    className="w-4 h-4 text-cyan-300"
                  />
                  <span className="font-mono text-[11px] font-bold tabular-nums text-cyan-100">
                    {showRevealedHands && lastEv ? teamAPickShown : '-'}
                  </span>
                </div>
                <span className="text-[10px] text-slate-500 font-bold">vs</span>
                <div className="flex items-center gap-1 rounded-lg bg-purple-500/12 border border-purple-400/30 px-1.5 py-0.5">
                  <HandIcon
                    value={teamBPickShown}
                    mirrored
                    className="w-4 h-4 text-purple-300"
                  />
                  <span className="font-mono text-[11px] font-bold tabular-nums text-purple-100">
                    {showRevealedHands && lastEv ? teamBPickShown : '-'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* 2. Live 2D Top-Down Animated Cricket Stadium (Right Above 0-6 Keypad) */}
          <section className="relative flex-1 min-h-0 flex flex-col">
            <StadiumCanvas
              match={match}
              animStage={animStage}
              onBowlImpact={handleBowlImpact}
              onAnimationComplete={handleAnimationComplete}
            />

            {/* Innings Break Overlay */}
            {match.phase === 'INNINGS_BREAK' && animStage === 'IDLE' && (
              <div className="absolute inset-0 z-20 rounded-2xl bg-slate-950/85 backdrop-blur-md border border-cyan-400/30 flex items-center justify-center p-4">
                <div className="max-w-sm w-full text-center flex flex-col items-center gap-3">
                  {match.isSuperOver && match.superOver1 === null ? (
                    <>
                      <span className="px-3 py-1 rounded-xl bg-amber-500/20 border border-amber-400/50 text-xs font-extrabold text-amber-200">
                        TIED MATCH · SUPER OVER!
                      </span>
                      <h3 className="font-display text-2xl font-extrabold text-white">
                        Scores Level at {match.innings1?.runs}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-300">
                        1-Over (6 Balls) · 1 Wicket Sudden Death!
                      </p>
                      <button
                        type="button"
                        onClick={handleNextInnings}
                        className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-amber-400 to-cyan-400 text-slate-950 font-bold text-sm cursor-pointer active:scale-95 transition-transform"
                      >
                        Start Super Over
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-semibold text-cyan-300">
                        {match.isSuperOver ? 'Super Over Break' : 'Innings Complete'}
                      </p>
                      <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                        Target: {match.target} Runs
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-300">
                        {match.battingSide === 'A'
                          ? match.config.mode === '2v2'
                            ? 'Team B'
                            : 'AI'
                          : match.config.mode === '2v2'
                            ? 'Team A'
                            : match.config.playerName || 'You'}{' '}
                        needs{' '}
                        <span className="font-mono font-bold text-cyan-300">
                          {match.target}
                        </span>{' '}
                        runs
                        {match.isSuperOver
                          ? ' in 1 over (1 wicket).'
                          : match.config.overs !== 'unlimited'
                            ? ` in ${match.config.overs} overs.`
                            : ` with ${match.config.wickets} wickets.`}
                      </p>
                      <button
                        type="button"
                        onClick={handleNextInnings}
                        className="min-h-[46px] px-6 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 hover:from-cyan-400 hover:to-purple-400 text-slate-950 font-bold text-sm cursor-pointer active:scale-95 transition-transform"
                      >
                        {match.isSuperOver
                          ? 'Start Super Over Chase'
                          : 'Start 2nd Innings'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* 3. Glowing 2v2 "Play AI's Turn" Button + 0-6 Keypad */}
          <section
            aria-label="0 to 6 Hand Cricket Keypad"
            className="rounded-2xl bg-slate-900/75 backdrop-blur-xl border border-white/10 p-2 flex flex-col gap-1.5 shrink-0"
          >
            {/* Glowing Play AI's Turn Button (2-Second Takeover Window for A2) */}
            {isAITeammateTurn && (
              <button
                type="button"
                onClick={handlePlayAITurnNow}
                disabled={aiTurnTakeover}
                className={`relative overflow-hidden min-h-[42px] w-full rounded-xl border px-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  aiTurnTakeover
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100 shadow-[0_0_20px_rgba(6,182,212,0.35)]'
                    : 'bg-gradient-to-r from-cyan-500/25 via-purple-500/25 to-cyan-500/25 border-cyan-400/75 text-white shadow-[0_0_24px_rgba(34,211,238,0.35)]'
                }`}
              >
                {!aiTurnTakeover && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 bg-cyan-400/20 transition-[width] duration-75"
                    style={{
                      width: `${Math.round(
                        (aiCountdownMs / AI_TAKEOVER_WINDOW_MS) * 100
                      )}%`,
                    }}
                  />
                )}
                <Zap className="w-4 h-4 text-cyan-300 relative z-10 shrink-0" />
                <span className="relative z-10">
                  {aiTurnTakeover
                    ? `Controlling ${activeTeamAPlayer.name} — Pick 0–6 below!`
                    : `🎮 Play AI's Turn (${activeTeamAPlayer.shortLabel}) · ${(
                        aiCountdownMs / 1000
                      ).toFixed(1)}s`}
                </span>
              </button>
            )}

            <div className="grid grid-cols-4 gap-1.5">
              {PAD_ROW_1.map((num) => (
                <button
                  key={num}
                  type="button"
                  disabled={!canUserPick}
                  onClick={() => handleUserPick(num)}
                  className="min-h-[50px] sm:min-h-[56px] rounded-xl border border-white/12 bg-slate-800/85 hover:bg-cyan-500/20 hover:border-cyan-400/70 text-slate-100 flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <HandIcon
                    value={num}
                    className="w-6 h-6 sm:w-7 sm:h-7 text-cyan-300 shrink-0"
                  />
                  <span className="font-mono text-lg sm:text-xl font-extrabold tabular-nums">
                    {num}
                  </span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {PAD_ROW_2.map((num) => (
                <button
                  key={num}
                  type="button"
                  disabled={!canUserPick}
                  onClick={() => handleUserPick(num)}
                  className="min-h-[50px] sm:min-h-[56px] rounded-xl border border-white/12 bg-slate-800/85 hover:bg-cyan-500/20 hover:border-cyan-400/70 text-slate-100 flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <HandIcon
                    value={num}
                    className="w-6 h-6 sm:w-7 sm:h-7 text-cyan-300 shrink-0"
                  />
                  <span className="font-mono text-lg sm:text-xl font-extrabold tabular-nums">
                    {num}
                  </span>
                </button>
              ))}

              <button
                type="button"
                disabled={!canUserPick}
                onClick={() => handleUserPick(0)}
                className="col-span-2 min-h-[50px] sm:min-h-[56px] rounded-xl border border-purple-400/35 bg-purple-500/15 hover:bg-purple-500/28 hover:border-purple-400 text-purple-100 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <HandIcon
                  value={0}
                  className="w-6 h-6 sm:w-7 sm:h-7 text-purple-300 shrink-0"
                />
                <span className="font-mono text-lg sm:text-xl font-extrabold tabular-nums">
                  0
                </span>
                <span className="text-xs font-semibold text-purple-200/90">
                  Steal
                </span>
              </button>
            </div>
          </section>
        </main>
      )}

      {/* =================================================================== */}
      {/* PHASE 4: MATCH OVER MODAL                                           */}
      {/* =================================================================== */}
      {match.phase === 'MATCH_OVER' && animStage === 'IDLE' && (
        <div className="fixed inset-0 z-30 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900/95 border border-cyan-400/35 p-5 sm:p-6 shadow-[0_24px_64px_-12px_rgba(34,211,238,0.3)] flex flex-col gap-4">
            <div className="text-center flex flex-col items-center gap-2">
              <div
                className={`w-14 h-14 rounded-2xl border flex items-center justify-center ${
                  match.winner === 'A'
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-300'
                    : match.winner === 'B'
                      ? 'bg-purple-500/20 border-purple-400/60 text-purple-300'
                      : 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                }`}
              >
                <Trophy className="w-7 h-7" />
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">
                {match.winner === 'A'
                  ? 'Victory!'
                  : match.winner === 'B'
                    ? 'Defeat'
                    : 'Match Tied'}
              </h2>
              <p className="text-sm font-medium text-cyan-200">
                {match.winMarginText}
              </p>
            </div>

            {/* Innings Comparison */}
            <div className="grid grid-cols-2 gap-2.5">
              {match.innings1 && (
                <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <p className="text-[11px] text-slate-400">1st Innings</p>
                  <p className="font-mono text-xl font-extrabold text-white tabular-nums">
                    {match.innings1.runs}/{match.innings1.wickets}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {formatStadiumOvers(match.innings1.balls)} ov ·{' '}
                    {match.innings1.fours}×4 · {match.innings1.sixes}×6
                  </p>
                </div>
              )}
              {match.innings2 && (
                <div className="rounded-xl bg-slate-950/70 border border-white/10 p-3 text-center">
                  <p className="text-[11px] text-slate-400">2nd Innings</p>
                  <p className="font-mono text-xl font-extrabold text-white tabular-nums">
                    {match.innings2.runs}/{match.innings2.wickets}
                  </p>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {formatStadiumOvers(match.innings2.balls)} ov ·{' '}
                    {match.innings2.fours}×4 · {match.innings2.sixes}×6
                  </p>
                </div>
              )}
            </div>

            {/* 2v2 Individual Batter Breakdown */}
            {match.config.mode === '2v2' && (
              <div className="rounded-xl bg-slate-950/65 border border-white/10 p-3 flex flex-col gap-1.5">
                <p className="text-xs font-semibold text-slate-300">
                  Player Batting Stats
                </p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {match.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-1 text-slate-300"
                    >
                      <span
                        className={`truncate ${
                          p.team === 'A' ? 'text-cyan-300' : 'text-purple-300'
                        }`}
                      >
                        {p.shortLabel}
                      </span>
                      <span className="font-mono tabular-nums text-white font-semibold">
                        {p.runs}({p.balls})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleStartMatch}
                className="min-h-[46px] rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 hover:from-cyan-400 hover:to-purple-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={handleBackToSetup}
                className="min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 font-bold text-sm cursor-pointer active:scale-95 transition-transform"
              >
                Change Rules
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
