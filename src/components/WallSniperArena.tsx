import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Lock, RotateCcw, Settings2, Skull, Target } from 'lucide-react';
import {
  CoverPanel,
  MatchPhase,
  ShotFeedback,
  ShotOutcome,
  SniperUnit,
  TeamId,
  UnitId,
  WallSniperConfig,
} from '../types/wallSniper';
import {
  chooseAIShotTarget,
  createInitialWall,
  createUnits,
  getEligibleRelocationSlots,
  getNextLivingTurnIndex,
  getWinningTeam,
  pickRandomIntactSlot,
  resolveSniperShot,
} from '../utils/wallSniperEngine';
import { wallSniperAudio } from '../utils/wallSniperAudio';
import {
  BunkerCracksOverlay,
  HeartMeter,
  SniperSilhouetteIcon,
} from './WallSniperIcons';

interface WallSniperArenaProps {
  config: WallSniperConfig;
  onReturnToSetup: () => void;
}

interface LaserVisual {
  id: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  team: TeamId;
  outcome: ShotOutcome;
}

interface ActiveImpactVisual {
  id: number;
  team: TeamId;
  slot: number;
  outcome: ShotOutcome;
}

const PARTNER_TAKEOVER_MS = 2000;
const PLAYER_RELOCATE_MS = 3000;

export const WallSniperArena: React.FC<WallSniperArenaProps> = ({
  config,
  onReturnToSetup,
}) => {
  const [phase, setPhase] = useState<MatchPhase>('HIDING');
  const [selectedHideSlot, setSelectedHideSlot] = useState<number | null>(null);
  const [units, setUnits] = useState<SniperUnit[]>(() =>
    createUnits(config.mode, config.maxHp)
  );
  const [enemyWall, setEnemyWall] = useState<CoverPanel[]>(() =>
    createInitialWall(config.wallSize)
  );
  const [playerWall, setPlayerWall] = useState<CoverPanel[]>(() =>
    createInitialWall(config.wallSize)
  );
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [shotFeedback, setShotFeedback] = useState<ShotFeedback | null>(null);
  const [laserVisual, setLaserVisual] = useState<LaserVisual | null>(null);
  const [activeImpact, setActiveImpact] = useState<ActiveImpactVisual | null>(null);
  const [shakingWall, setShakingWall] = useState<TeamId | null>(null);

  // 2v2 AI Partner 2-second takeover window
  const [partnerTakeoverActive, setPartnerTakeoverActive] = useState<boolean>(false);
  const [partnerCountdownMs, setPartnerCountdownMs] = useState<number>(PARTNER_TAKEOVER_MS);

  // 2 HP player relocation 3-second prompt
  const [relocateCountdownMs, setRelocateCountdownMs] = useState<number>(PLAYER_RELOCATE_MS);
  const [hitFromSlot, setHitFromSlot] = useState<number | null>(null);

  // Recently vacated slots by team so AI doesn't trivially shoot the exact vacated spot right away
  const recentVacatedRef = useRef<{ A: number[]; B: number[] }>({ A: [], B: [] });
  const shotInProgressRef = useRef<boolean>(false);
  const matchGenerationRef = useRef<number>(0);
  const tickCounterRef = useRef<number>(1);
  const pendingTimeoutsRef = useRef<number[]>([]);

  // DOM refs for laser beam targeting
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const enemyEmitterRef = useRef<HTMLDivElement | null>(null);
  const enemyPanelRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const playerPanelRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  // Keep latest state in refs for async timers
  const unitsRef = useRef(units);
  const enemyWallRef = useRef(enemyWall);
  const playerWallRef = useRef(playerWall);
  const turnIndexRef = useRef(turnIndex);

  useEffect(() => {
    unitsRef.current = units;
  }, [units]);

  useEffect(() => {
    enemyWallRef.current = enemyWall;
  }, [enemyWall]);

  useEffect(() => {
    playerWallRef.current = playerWall;
  }, [playerWall]);

  useEffect(() => {
    turnIndexRef.current = turnIndex;
  }, [turnIndex]);

  const clearScheduledTimeouts = useCallback(() => {
    pendingTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
    pendingTimeoutsRef.current = [];
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    pendingTimeoutsRef.current.push(id);
    return id;
  }, []);

  // Reset match cleanly whenever config changes or Play Again is clicked
  const resetMatch = useCallback(() => {
    matchGenerationRef.current += 1;
    clearScheduledTimeouts();
    shotInProgressRef.current = false;
    recentVacatedRef.current = { A: [], B: [] };
    tickCounterRef.current = 1;

    setPhase('HIDING');
    setSelectedHideSlot(null);
    setUnits(createUnits(config.mode, config.maxHp));
    setEnemyWall(createInitialWall(config.wallSize));
    setPlayerWall(createInitialWall(config.wallSize));
    setTurnIndex(0);
    setShotFeedback(null);
    setLaserVisual(null);
    setActiveImpact(null);
    setShakingWall(null);
    setPartnerTakeoverActive(false);
    setPartnerCountdownMs(PARTNER_TAKEOVER_MS);
    setRelocateCountdownMs(PLAYER_RELOCATE_MS);
    setHitFromSlot(null);
  }, [clearScheduledTimeouts, config.maxHp, config.mode, config.wallSize]);

  useEffect(() => {
    resetMatch();
    return () => {
      clearScheduledTimeouts();
    };
  }, [resetMatch, clearScheduledTimeouts]);

  const activeUnit = units[turnIndex] ?? units[0];
  const playerUnit = units.find((u) => u.id === 'A1')!;
  const partnerUnit = units.find((u) => u.id === 'A2') ?? null;
  const enemyUnits = useMemo(() => units.filter((u) => u.team === 'B'), [units]);
  const friendlyUnits = useMemo(() => units.filter((u) => u.team === 'A'), [units]);
  const winningTeam = useMemo(() => getWinningTeam(units), [units]);

  const eligibleRelocateSlots = useMemo(() => {
    if (phase !== 'RELOCATING_PLAYER') return [];
    return getEligibleRelocationSlots(playerWall, units, playerUnit);
  }, [phase, playerWall, units, playerUnit]);

  const gridColsClass = config.wallSize === 8 ? 'grid-cols-4' : 'grid-cols-5';

  // Phase 1: Lock hiding spot
  const handleLockHidingSpot = () => {
    if (phase !== 'HIDING' || selectedHideSlot === null) return;
    wallSniperAudio.playLock();

    const nextUnits = createUnits(config.mode, config.maxHp).map((u) => ({ ...u }));
    const a1 = nextUnits.find((u) => u.id === 'A1')!;
    a1.slot = selectedHideSlot;

    const a2 = nextUnits.find((u) => u.id === 'A2');
    if (a2) {
      a2.slot = pickRandomIntactSlot(playerWall, [selectedHideSlot]);
    }

    const b1 = nextUnits.find((u) => u.id === 'B1')!;
    const b1Slot = pickRandomIntactSlot(enemyWall, []);
    b1.slot = b1Slot;

    const b2 = nextUnits.find((u) => u.id === 'B2');
    if (b2) {
      b2.slot = pickRandomIntactSlot(enemyWall, b1Slot !== null ? [b1Slot] : []);
    }

    setUnits(nextUnits);
    setTurnIndex(0);
    setPhase('COMBAT');
    setShotFeedback({
      id: ++tickCounterRef.current,
      shooterId: 'A1',
      shooterLabel: 'System',
      targetTeam: 'B',
      targetSlot: 0,
      outcome: 'miss',
      message:
        config.mode === '2v2'
          ? 'Positions locked. Your turn first (A1) — tap an enemy cover panel to fire.'
          : 'Position locked. Tap any panel on the enemy wall to fire your opening shot.',
    });
  };

  // Compute SVG laser endpoints inside the arena container
  const triggerLaserVisual = useCallback(
    (shooter: SniperUnit, targetTeam: TeamId, targetSlot: number, outcome: ShotOutcome) => {
      const arenaEl = arenaRef.current;
      const targetEl =
        targetTeam === 'B'
          ? enemyPanelRefs.current[targetSlot]
          : playerPanelRefs.current[targetSlot];

      if (!arenaEl || !targetEl) return;

      const arenaRect = arenaEl.getBoundingClientRect();
      const targetRect = targetEl.getBoundingClientRect();
      const x2 = targetRect.left - arenaRect.left + targetRect.width / 2;
      const y2 = targetRect.top - arenaRect.top + targetRect.height / 2;

      let x1 = arenaRect.width / 2;
      let y1 = targetTeam === 'B' ? arenaRect.height * 0.72 : 24;

      if (shooter.team === 'A' && shooter.slot !== null) {
        const originEl = playerPanelRefs.current[shooter.slot];
        if (originEl) {
          const originRect = originEl.getBoundingClientRect();
          x1 = originRect.left - arenaRect.left + originRect.width / 2;
          y1 = originRect.top - arenaRect.top + originRect.height / 2;
        }
      } else if (shooter.team === 'B' && enemyEmitterRef.current) {
        // Always originate enemy laser from neutral top sniper emitter so enemy cover remains secret
        const emitterRect = enemyEmitterRef.current.getBoundingClientRect();
        x1 = emitterRect.left - arenaRect.left + emitterRect.width / 2;
        y1 = emitterRect.top - arenaRect.top + emitterRect.height / 2;
      }

      setLaserVisual({
        id: Date.now() + Math.random(),
        x1,
        y1,
        x2,
        y2,
        team: shooter.team,
        outcome,
      });
    },
    []
  );

  // Core shot execution
  const executeShot = useCallback(
    (shooterId: UnitId, targetSlot: number) => {
      if (shotInProgressRef.current) return;
      const currentUnits = unitsRef.current;
      const shooter = currentUnits.find((u) => u.id === shooterId);
      if (!shooter || shooter.hp <= 0) return;

      const targetTeam: TeamId = shooter.team === 'A' ? 'B' : 'A';
      const targetWall = targetTeam === 'B' ? enemyWallRef.current : playerWallRef.current;
      const targetPanel = targetWall.find((p) => p.slot === targetSlot);
      if (!targetPanel || targetPanel.status !== 'intact') return;

      shotInProgressRef.current = true;
      const gen = matchGenerationRef.current;
      const tick = ++tickCounterRef.current;

      const resolution = resolveSniperShot(
        currentUnits,
        shooterId,
        targetTeam,
        targetSlot,
        targetWall,
        tick
      );

      // Update vacated slot tracking
      if (resolution.vacatedSlot !== null) {
        recentVacatedRef.current[targetTeam] = [resolution.vacatedSlot];
      } else {
        recentVacatedRef.current[targetTeam] = [];
      }

      // Immediate audio + laser + impact shake
      wallSniperAudio.playSniperShot();
      triggerLaserVisual(shooter, targetTeam, targetSlot, resolution.outcome);
      setShakingWall(targetTeam);
      setActiveImpact({
        id: tick,
        team: targetTeam,
        slot: targetSlot,
        outcome: resolution.outcome,
      });

      if (resolution.outcome === 'miss') {
        wallSniperAudio.playMissShatter();
      } else if (resolution.outcome === 'hit') {
        wallSniperAudio.playDirectHit();
      } else {
        wallSniperAudio.playElimination();
      }

      setUnits(resolution.updatedUnits);
      if (targetTeam === 'B') {
        setEnemyWall(resolution.updatedTargetWall);
      } else {
        setPlayerWall(resolution.updatedTargetWall);
      }

      const outcomeMessage =
        resolution.outcome === 'miss'
          ? `${shooter.label} fired at #${targetSlot} — ❌ CLEARED`
          : resolution.outcome === 'hit'
            ? `💥 DIRECT HIT! ${resolution.victim?.label ?? 'Target'} (-1 HP)${
                resolution.needsPlayerRelocate
                  ? ' — Choose new cover!'
                  : ' — Relocated to new cover!'
              }`
            : `☠️ ${resolution.victim?.label ?? 'Target'} ELIMINATED behind #${targetSlot}!`;

      setShotFeedback({
        id: tick,
        shooterId,
        shooterLabel: shooter.label,
        targetTeam,
        targetSlot,
        outcome: resolution.outcome,
        victimId: resolution.victim?.id,
        victimLabel: resolution.victim?.label,
        message: outcomeMessage,
      });

      scheduleTimeout(() => {
        if (matchGenerationRef.current !== gen) return;
        setLaserVisual(null);
        setShakingWall(null);
      }, 420);

      scheduleTimeout(() => {
        if (matchGenerationRef.current !== gen) return;
        setActiveImpact(null);

        const winner = getWinningTeam(resolution.updatedUnits);
        if (winner !== null) {
          setPhase('MATCH_OVER');
          setPartnerTakeoverActive(false);
          shotInProgressRef.current = false;
          if (winner === 'A') {
            wallSniperAudio.playVictory();
          } else {
            wallSniperAudio.playDefeat();
          }
          return;
        }

        if (resolution.needsPlayerRelocate) {
          setHitFromSlot(targetSlot);
          setRelocateCountdownMs(PLAYER_RELOCATE_MS);
          setPhase('RELOCATING_PLAYER');
          setPartnerTakeoverActive(false);
          shotInProgressRef.current = false;
          return;
        }

        const nextIdx = getNextLivingTurnIndex(
          resolution.updatedUnits,
          turnIndexRef.current
        );
        setTurnIndex(nextIdx);
        setPartnerTakeoverActive(false);
        setPartnerCountdownMs(PARTNER_TAKEOVER_MS);
        shotInProgressRef.current = false;
      }, 780);
    },
    [scheduleTimeout, triggerLaserVisual]
  );

  // Complete player (A1) relocation in 2 HP mode
  const completePlayerRelocation = useCallback(
    (chosenSlot?: number) => {
      if (phase !== 'RELOCATING_PLAYER') return;
      const currentUnits = unitsRef.current;
      const currentA1 = currentUnits.find((u) => u.id === 'A1')!;
      const eligible = getEligibleRelocationSlots(
        playerWallRef.current,
        currentUnits,
        currentA1
      );

      const nextSlot =
        chosenSlot !== undefined && eligible.includes(chosenSlot)
          ? chosenSlot
          : eligible[Math.floor(Math.random() * eligible.length)] ?? currentA1.slot;

      wallSniperAudio.playRelocate();

      const updated = currentUnits.map((u) =>
        u.id === 'A1' ? { ...u, slot: nextSlot } : u
      );
      setUnits(updated);
      setHitFromSlot(null);
      setPhase('COMBAT');

      const nextIdx = getNextLivingTurnIndex(updated, turnIndexRef.current);
      setTurnIndex(nextIdx);
      setPartnerTakeoverActive(false);
      setPartnerCountdownMs(PARTNER_TAKEOVER_MS);
      setShotFeedback({
        id: ++tickCounterRef.current,
        shooterId: 'A1',
        shooterLabel: 'You',
        targetTeam: 'A',
        targetSlot: nextSlot ?? 0,
        outcome: 'hit',
        message: `You relocated to Cover #${nextSlot}.`,
      });
    },
    [phase]
  );

  // Handle 3-second countdown during RELOCATING_PLAYER
  useEffect(() => {
    if (phase !== 'RELOCATING_PLAYER') return;
    const gen = matchGenerationRef.current;
    const startedAt = Date.now();

    const interval = window.setInterval(() => {
      if (matchGenerationRef.current !== gen) return;
      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, PLAYER_RELOCATE_MS - elapsed);
      setRelocateCountdownMs(remaining);
      if (remaining <= 0) {
        window.clearInterval(interval);
        completePlayerRelocation();
      }
    }, 60);

    return () => {
      window.clearInterval(interval);
    };
  }, [phase, completePlayerRelocation]);

  // Handle AI turns (B1, B2) and A2's 2-second takeover window in COMBAT
  useEffect(() => {
    if (phase !== 'COMBAT' || shotInProgressRef.current) return;
    if (!activeUnit || activeUnit.hp <= 0) return;

    // Human turn (A1) or human-controlled partner shot (A2) waits for player tap
    if (!activeUnit.isAI || (activeUnit.id === 'A2' && partnerTakeoverActive)) {
      return;
    }

    const gen = matchGenerationRef.current;

    // Enemy AI turn (B1 / B2)
    if (activeUnit.team === 'B') {
      const timer = window.setTimeout(() => {
        if (matchGenerationRef.current !== gen || shotInProgressRef.current) return;
        const targetSlot = chooseAIShotTarget(
          playerWallRef.current,
          recentVacatedRef.current.A
        );
        if (targetSlot !== null) {
          executeShot(activeUnit.id, targetSlot);
        }
      }, 760);

      return () => {
        window.clearTimeout(timer);
      };
    }

    // 2v2 AI Partner turn (A2): 2.0s window to tap "Play AI Partner's Shot"
    if (activeUnit.id === 'A2' && !partnerTakeoverActive) {
      const startedAt = Date.now();
      setPartnerCountdownMs(PARTNER_TAKEOVER_MS);

      const interval = window.setInterval(() => {
        if (matchGenerationRef.current !== gen) return;
        const elapsed = Date.now() - startedAt;
        const remaining = Math.max(0, PARTNER_TAKEOVER_MS - elapsed);
        setPartnerCountdownMs(remaining);
        if (remaining <= 0) {
          window.clearInterval(interval);
          if (!shotInProgressRef.current) {
            const targetSlot = chooseAIShotTarget(
              enemyWallRef.current,
              recentVacatedRef.current.B
            );
            if (targetSlot !== null) {
              executeShot('A2', targetSlot);
            }
          }
        }
      }, 50);

      return () => {
        window.clearInterval(interval);
      };
    }
  }, [phase, activeUnit, partnerTakeoverActive, executeShot]);

  const canPlayerShootEnemyWall =
    phase === 'COMBAT' &&
    !shotInProgressRef.current &&
    activeUnit?.team === 'A' &&
    (activeUnit.id === 'A1' || (activeUnit.id === 'A2' && partnerTakeoverActive));

  const handleEnemyPanelClick = (panel: CoverPanel) => {
    if (!canPlayerShootEnemyWall) return;
    if (panel.status !== 'intact') return;
    executeShot(activeUnit.id, panel.slot);
  };

  const handlePlayerPanelClick = (panel: CoverPanel) => {
    if (phase === 'HIDING') {
      wallSniperAudio.playSelect();
      setSelectedHideSlot(panel.slot);
      return;
    }

    if (phase === 'RELOCATING_PLAYER') {
      if (eligibleRelocateSlots.includes(panel.slot)) {
        completePlayerRelocation(panel.slot);
      }
    }
  };

  const handleTakeoverPartnerShot = () => {
    if (phase !== 'COMBAT' || activeUnit?.id !== 'A2' || partnerTakeoverActive) return;
    wallSniperAudio.playPartnerReady();
    setPartnerTakeoverActive(true);
  };

  // Match summary metrics
  const teamATotalShots = friendlyUnits.reduce((acc, u) => acc + u.shotsFired, 0);
  const teamATotalHits = friendlyUnits.reduce((acc, u) => acc + u.hits, 0);
  const teamAAccuracy =
    teamATotalShots > 0 ? Math.round((teamATotalHits / teamATotalShots) * 100) : 0;

  return (
    <div
      ref={arenaRef}
      className="relative mx-auto flex w-full max-w-3xl flex-1 flex-col justify-between gap-3 px-3 py-3 sm:px-5 sm:py-4"
    >
      {/* Laser Sight SVG Overlay */}
      {laserVisual && (
        <svg
          className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <filter id="ws-laser-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <line
            x1={laserVisual.x1}
            y1={laserVisual.y1}
            x2={laserVisual.x2}
            y2={laserVisual.y2}
            stroke={laserVisual.team === 'A' ? '#22D3EE' : '#E879F9'}
            strokeWidth="3.5"
            strokeLinecap="round"
            filter="url(#ws-laser-glow)"
            className="ws-laser-flash"
          />
          <line
            x1={laserVisual.x1}
            y1={laserVisual.y1}
            x2={laserVisual.x2}
            y2={laserVisual.y2}
            stroke="#FFFFFF"
            strokeWidth="1.2"
            strokeLinecap="round"
            className="ws-laser-flash"
          />
          <circle
            cx={laserVisual.x2}
            cy={laserVisual.y2}
            r="12"
            fill="none"
            stroke={laserVisual.outcome === 'miss' ? '#94A3B8' : '#FB923C'}
            strokeWidth="2.5"
            className="ws-explosion-ring"
          />
        </svg>
      )}

      {/* UPPER ARENA — ENEMY BUNKER WALL */}
      <section
        className={`relative rounded-2xl border border-purple-500/30 bg-slate-900/75 p-3 backdrop-blur-md sm:p-4 ${
          shakingWall === 'B' ? 'ws-impact-shake' : ''
        }`}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div
              ref={enemyEmitterRef}
              className="flex h-6 w-6 items-center justify-center rounded-md border border-purple-400/40 bg-purple-500/15 text-purple-300"
            >
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
            </div>
            <h2 className="font-display text-sm font-bold tracking-wide text-purple-200 sm:text-base">
              Enemy Bunker Wall
            </h2>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {enemyUnits.map((enemy, idx) => (
              <React.Fragment key={enemy.id}>
                {idx > 0 && (
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                )}
                <div
                  className={`flex items-center gap-1.5 ${
                    enemy.hp <= 0 ? 'opacity-50' : ''
                  }`}
                >
                  <span className="font-mono font-semibold text-purple-200">
                    {enemy.shortTag}
                  </span>
                  {enemy.hp > 0 ? (
                    <HeartMeter hp={enemy.hp} maxHp={enemy.maxHp} team="B" />
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-400">
                      <Skull className="h-3 w-3" aria-hidden="true" />
                      OUT
                    </span>
                  )}
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className={`grid ${gridColsClass} gap-2 sm:gap-2.5`}>
          {enemyWall.map((panel) => {
            const isImpacting =
              activeImpact?.team === 'B' && activeImpact.slot === panel.slot;
            const eliminatedUnit =
              panel.status === 'eliminated' && panel.eliminatedUnitId
                ? units.find((u) => u.id === panel.eliminatedUnitId) ?? null
                : null;
            const isTargetable =
              canPlayerShootEnemyWall && panel.status === 'intact';

            return (
              <button
                key={panel.slot}
                ref={(el) => {
                  enemyPanelRefs.current[panel.slot] = el;
                }}
                type="button"
                disabled={!isTargetable}
                onClick={() => handleEnemyPanelClick(panel)}
                aria-label={`Enemy cover panel ${panel.slot} — ${panel.status}`}
                className={`group relative flex min-h-[66px] flex-col items-center justify-center overflow-hidden rounded-xl border transition-all duration-150 sm:min-h-[76px] ${
                  panel.status === 'intact'
                    ? isTargetable
                      ? 'cursor-crosshair border-purple-400/45 bg-slate-950/80 text-slate-100 hover:border-cyan-400 hover:bg-cyan-950/35 hover:shadow-[0_0_20px_-4px_rgba(34,211,238,0.55)] active:scale-[0.97]'
                      : 'cursor-default border-purple-500/25 bg-slate-950/65 text-slate-300'
                    : panel.status === 'cleared'
                      ? 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-500'
                      : 'cursor-not-allowed border-rose-500/65 bg-rose-950/35 text-rose-200'
                }`}
              >
                {/* Brick bevel lines */}
                {panel.status === 'intact' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-1.5 top-1 h-px bg-gradient-to-r from-transparent via-purple-400/35 to-transparent"
                  />
                )}

                {panel.status === 'intact' && (
                  <>
                    <span className="font-mono text-base font-bold tabular-nums sm:text-lg">
                      {panel.slot}
                    </span>
                    {isTargetable ? (
                      <Crosshair
                        className="mt-0.5 h-3.5 w-3.5 text-cyan-400/75 opacity-70 transition-transform duration-150 group-hover:scale-110 group-hover:opacity-100"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="mt-0.5 text-[10px] font-medium text-purple-300/60">
                        COVER
                      </span>
                    )}
                  </>
                )}

                {panel.status === 'cleared' && (
                  <div className="ws-crack-pop relative flex h-full w-full flex-col items-center justify-center px-1">
                    <BunkerCracksOverlay variant="cleared" />
                    <span className="relative z-10 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      #{panel.slot}
                    </span>
                    <span className="relative z-10 mt-0.5 text-[10px] font-bold tracking-tight text-slate-400">
                      ❌ CLEARED
                    </span>
                  </div>
                )}

                {panel.status === 'eliminated' && (
                  <div className="ws-crack-pop relative flex h-full w-full flex-col items-center justify-center px-1">
                    <BunkerCracksOverlay variant="eliminated" />
                    <SniperSilhouetteIcon
                      team="B"
                      eliminated
                      className="relative z-10 h-7 w-7 sm:h-8 sm:w-8"
                    />
                    <span className="relative z-10 mt-0.5 rounded bg-rose-500/90 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-white">
                      {eliminatedUnit?.shortTag ?? ''} ELIMINATED
                    </span>
                  </div>
                )}

                {/* Direct Hit Explosion Burst */}
                {isImpacting && activeImpact?.outcome === 'hit' && (
                  <div className="ws-crack-pop pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-orange-500/25 backdrop-blur-[1px]">
                    <BunkerCracksOverlay variant="hit" />
                    <span className="relative z-10 rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow-md">
                      💥 HIT! -1 HP
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* CENTER TACTICAL STRIP — TURN ROTATION, FEEDBACK, 2s PARTNER TAKEOVER, 3s RELOCATE */}
      <section className="rounded-2xl border border-slate-700/70 bg-slate-900/85 px-3.5 py-3 shadow-lg backdrop-blur-xl sm:px-4">
        {phase === 'HIDING' && (
          <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
            <div className="text-center sm:text-left">
              <p className="text-xs font-semibold text-cyan-300">
                Phase 1 · Secret Hiding
              </p>
              <p className="mt-0.5 text-sm text-slate-200">
                {config.mode === '2v2'
                  ? 'Tap a panel on your bunker wall below. Partner A2 takes an unshared slot.'
                  : `Tap any cover panel (1–${config.wallSize}) below, then lock your hiding spot.`}
              </p>
            </div>
            <button
              type="button"
              disabled={selectedHideSlot === null}
              onClick={handleLockHidingSpot}
              className={`flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                selectedHideSlot !== null
                  ? 'bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 shadow-[0_0_24px_-4px_rgba(34,211,238,0.6)] hover:brightness-110 active:scale-[0.98]'
                  : 'cursor-not-allowed border border-slate-700 bg-slate-800/80 text-slate-500'
              }`}
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              <span>Lock Hiding Spot</span>
            </button>
          </div>
        )}

        {(phase === 'COMBAT' || phase === 'MATCH_OVER') && (
          <div className="flex flex-col gap-2.5">
            {/* Turn Order Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400">Rotation:</span>
                {units.map((u, idx) => {
                  const isCurrent = idx === turnIndex && phase === 'COMBAT';
                  const isDead = u.hp <= 0;
                  return (
                    <React.Fragment key={u.id}>
                      {idx > 0 && (
                        <span className="text-slate-600" aria-hidden="true">
                          →
                        </span>
                      )}
                      <span
                        className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold transition-colors ${
                          isDead
                            ? 'text-slate-600 line-through'
                            : isCurrent
                              ? u.team === 'A'
                                ? 'bg-cyan-400/20 text-cyan-300 ring-1 ring-cyan-400/70'
                                : 'bg-purple-500/25 text-purple-200 ring-1 ring-purple-400/70'
                              : 'text-slate-400'
                        }`}
                      >
                        {u.shortTag}
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>

              {phase === 'COMBAT' && activeUnit && (
                <span
                  className={`text-xs font-semibold ${
                    activeUnit.team === 'A' ? 'text-cyan-300' : 'text-purple-300'
                  }`}
                >
                  {activeUnit.id === 'A1'
                    ? 'Your Turn — Fire at Enemy Wall'
                    : activeUnit.id === 'A2'
                      ? partnerTakeoverActive
                        ? 'Controlling Partner (A2) — Tap Enemy Wall'
                        : 'Partner (A2) Lining Up Shot...'
                      : `${activeUnit.label} Aiming...`}
                </span>
              )}
            </div>

            {/* 2v2 Partner Takeover Banner (2s Window) */}
            {phase === 'COMBAT' &&
              config.mode === '2v2' &&
              activeUnit?.id === 'A2' &&
              !partnerTakeoverActive && (
                <div className="flex flex-col gap-2 rounded-xl border border-cyan-400/45 bg-cyan-500/10 p-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-cyan-200">
                      <span>Partner A2 fires automatically in</span>
                      <span className="font-mono tabular-nums text-cyan-300">
                        {(partnerCountdownMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-400 to-purple-400 transition-[width] duration-75"
                        style={{
                          width: `${Math.max(
                            0,
                            (partnerCountdownMs / PARTNER_TAKEOVER_MS) * 100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleTakeoverPartnerShot}
                    className="flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 px-4 py-2 text-xs font-extrabold text-slate-950 shadow-[0_0_22px_-3px_rgba(34,211,238,0.75)] transition-transform duration-150 hover:brightness-110 active:scale-[0.98] sm:text-sm"
                  >
                    <span>🎮 Play AI Partner&apos;s Shot</span>
                  </button>
                </div>
              )}

            {/* Latest Shot Callout */}
            {shotFeedback && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-medium sm:text-sm ${
                  shotFeedback.outcome === 'hit'
                    ? 'border-orange-400/40 bg-orange-500/10 text-orange-200'
                    : shotFeedback.outcome === 'eliminated'
                      ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                      : 'border-slate-700/80 bg-slate-950/60 text-slate-300'
                }`}
              >
                {shotFeedback.message}
              </div>
            )}
          </div>
        )}

        {phase === 'RELOCATING_PLAYER' && (
          <div className="flex flex-col gap-2 rounded-xl border border-orange-400/60 bg-orange-500/15 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-orange-200 sm:text-sm">
                💥 DIRECT HIT! -1 HP — Tap a new intact cover panel below to relocate!
              </p>
              <span className="font-mono text-sm font-extrabold tabular-nums text-cyan-300">
                {(relocateCountdownMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className="h-full bg-gradient-to-r from-orange-400 to-cyan-400 transition-[width] duration-75"
                style={{
                  width: `${Math.max(0, (relocateCountdownMs / PLAYER_RELOCATE_MS) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* LOWER ARENA — YOUR TEAM'S BUNKER WALL */}
      <section
        className={`relative rounded-2xl border border-cyan-500/30 bg-slate-900/75 p-3 backdrop-blur-md sm:p-4 ${
          shakingWall === 'A' ? 'ws-impact-shake' : ''
        }`}
      >
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-cyan-400" aria-hidden="true" />
            <h2 className="font-display text-sm font-bold tracking-wide text-cyan-200 sm:text-base">
              {config.mode === '2v2' ? "Your Team's Bunker Wall" : 'Your Bunker Wall'}
            </h2>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {friendlyUnits.map((ally, idx) => (
              <React.Fragment key={ally.id}>
                {idx > 0 && (
                  <span className="text-slate-600" aria-hidden="true">
                    ·
                  </span>
                )}
                <div
                  className={`flex items-center gap-1.5 ${
                    ally.hp <= 0 ? 'opacity-50' : ''
                  }`}
                >
                  <span className="font-mono font-semibold text-cyan-200">
                    {ally.shortTag}
                  </span>
                  {ally.hp > 0 ? (
                    <HeartMeter hp={ally.hp} maxHp={ally.maxHp} team="A" />
                  ) : (
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-rose-400">
                      <Skull className="h-3 w-3" aria-hidden="true" />
                      OUT
                    </span>
                  )}
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>

        <div className={`grid ${gridColsClass} gap-2 sm:gap-2.5`}>
          {playerWall.map((panel) => {
            const isImpacting =
              activeImpact?.team === 'A' && activeImpact.slot === panel.slot;

            const occupant =
              phase === 'HIDING'
                ? selectedHideSlot === panel.slot
                  ? playerUnit
                  : null
                : units.find(
                    (u) => u.team === 'A' && u.hp > 0 && u.slot === panel.slot
                  ) ?? null;

            const eliminatedUnit =
              panel.status === 'eliminated' && panel.eliminatedUnitId
                ? units.find((u) => u.id === panel.eliminatedUnitId) ?? null
                : null;

            const isRelocateTarget =
              phase === 'RELOCATING_PLAYER' &&
              eligibleRelocateSlots.includes(panel.slot);

            const isJustHitSlot =
              phase === 'RELOCATING_PLAYER' && hitFromSlot === panel.slot;

            const isInteractive = phase === 'HIDING' || isRelocateTarget;

            return (
              <button
                key={panel.slot}
                ref={(el) => {
                  playerPanelRefs.current[panel.slot] = el;
                }}
                type="button"
                disabled={!isInteractive}
                onClick={() => handlePlayerPanelClick(panel)}
                aria-label={`Your cover panel ${panel.slot}`}
                className={`relative flex min-h-[70px] flex-col items-center justify-center overflow-hidden rounded-xl border transition-all duration-150 sm:min-h-[82px] ${
                  isRelocateTarget
                    ? 'cursor-pointer border-cyan-400 bg-cyan-500/20 text-white shadow-[0_0_20px_-4px_rgba(34,211,238,0.65)] hover:bg-cyan-500/30 active:scale-[0.97]'
                    : isJustHitSlot
                      ? 'cursor-not-allowed border-orange-400/70 bg-orange-500/15 text-orange-200'
                      : occupant
                        ? 'border-cyan-400/75 bg-cyan-950/45 text-cyan-100 shadow-[0_0_18px_-6px_rgba(34,211,238,0.45)]'
                        : panel.status === 'cleared'
                          ? 'cursor-not-allowed border-slate-800 bg-slate-950/40 text-slate-500'
                          : panel.status === 'eliminated'
                            ? 'cursor-not-allowed border-rose-500/65 bg-rose-950/35 text-rose-200'
                            : phase === 'HIDING'
                              ? 'cursor-pointer border-cyan-500/30 bg-slate-950/75 text-slate-300 hover:border-cyan-400 hover:bg-cyan-950/30'
                              : 'cursor-default border-slate-800 bg-slate-950/70 text-slate-400'
                }`}
              >
                {panel.status === 'intact' && (occupant || isRelocateTarget || isJustHitSlot) && (
                  <span className="absolute top-1 left-1.5 font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                    {panel.slot}
                  </span>
                )}

                {occupant && panel.status === 'intact' && !isJustHitSlot && (
                  <div className="flex flex-col items-center justify-center">
                    <SniperSilhouetteIcon
                      team="A"
                      className="h-7 w-7 sm:h-8 sm:w-8"
                    />
                    <div className="mt-0.5 flex items-center gap-1">
                      <span className="font-mono text-[10px] font-bold text-cyan-300">
                        {occupant.shortTag}
                      </span>
                      {phase !== 'HIDING' && (
                        <HeartMeter
                          hp={occupant.hp}
                          maxHp={occupant.maxHp}
                          team="A"
                        />
                      )}
                    </div>
                  </div>
                )}

                {!occupant && panel.status === 'intact' && (
                  <div className="flex flex-col items-center justify-center">
                    {isRelocateTarget ? (
                      <span className="text-[11px] font-bold text-cyan-300">
                        MOVE HERE
                      </span>
                    ) : isJustHitSlot ? (
                      <span className="text-[10px] font-bold text-orange-300">
                        JUST HIT
                      </span>
                    ) : (
                      <span className="font-mono text-base font-bold text-slate-400 tabular-nums sm:text-lg">
                        {panel.slot}
                      </span>
                    )}
                  </div>
                )}

                {panel.status === 'cleared' && (
                  <div className="ws-crack-pop relative flex h-full w-full flex-col items-center justify-center px-1">
                    <BunkerCracksOverlay variant="cleared" />
                    <span className="relative z-10 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                      #{panel.slot}
                    </span>
                    <span className="relative z-10 mt-0.5 text-[10px] font-bold text-slate-400">
                      ❌ CLEARED
                    </span>
                  </div>
                )}

                {panel.status === 'eliminated' && (
                  <div className="ws-crack-pop relative flex h-full w-full flex-col items-center justify-center px-1">
                    <BunkerCracksOverlay variant="eliminated" />
                    <SniperSilhouetteIcon
                      team="A"
                      eliminated
                      className="relative z-10 h-7 w-7 sm:h-8 sm:w-8"
                    />
                    <span className="relative z-10 mt-0.5 rounded bg-rose-500/90 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-white">
                      {eliminatedUnit?.shortTag ?? ''} ELIMINATED
                    </span>
                  </div>
                )}

                {/* Direct Hit Explosion Burst */}
                {isImpacting && activeImpact?.outcome === 'hit' && (
                  <div className="ws-crack-pop pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-orange-500/25 backdrop-blur-[1px]">
                    <BunkerCracksOverlay variant="hit" />
                    <span className="relative z-10 rounded bg-orange-500 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-950 shadow-md">
                      💥 HIT! -1 HP
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Hidden Enemy Quick Summary in 2v2 / 1v1 Footer */}
        {phase !== 'HIDING' && partnerUnit && partnerUnit.hp > 0 && (
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Partner A2 is guarding Cover #{partnerUnit.slot} · You (A1) are on Cover #{playerUnit.slot}
          </p>
        )}
      </section>

      {/* VICTORY / MATCH SUMMARY MODAL */}
      {phase === 'MATCH_OVER' && winningTeam && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws-match-result-title"
        >
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-cyan-400/35 bg-slate-900/95 p-6 shadow-[0_24px_70px_-15px_rgba(34,211,238,0.35)]">
            <div className="text-center">
              <p
                className={`text-xs font-bold tracking-wider uppercase ${
                  winningTeam === 'A' ? 'text-cyan-400' : 'text-rose-400'
                }`}
              >
                {winningTeam === 'A' ? 'Mission Complete' : 'Squad Eliminated'}
              </p>
              <h2
                id="ws-match-result-title"
                className="mt-1 font-display text-3xl font-extrabold text-white"
              >
                {winningTeam === 'A' ? 'Victory!' : 'Defeat'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {winningTeam === 'A'
                  ? config.mode === '2v2'
                    ? 'Team A eliminated both enemy snipers.'
                    : 'You eliminated Ghost AI.'
                  : config.mode === '2v2'
                    ? 'Team B broke through your bunker wall.'
                    : 'Ghost AI uncovered your hiding spot.'}
              </p>
            </div>

            {/* Key Stats Strip */}
            <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-3.5 text-center">
              <div>
                <p className="text-[11px] text-slate-400">Team Shots</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-white tabular-nums">
                  {teamATotalShots}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Direct Hits</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-cyan-300 tabular-nums">
                  {teamATotalHits}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Accuracy</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-purple-300 tabular-nums">
                  {teamAAccuracy}%
                </p>
              </div>
            </div>

            {/* Per-Operative Breakdown */}
            <div className="mt-4 space-y-1.5">
              {units.map((u) => {
                const acc =
                  u.shotsFired > 0
                    ? Math.round((u.hits / u.shotsFired) * 100)
                    : 0;
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-950/50 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono font-bold ${
                          u.team === 'A' ? 'text-cyan-300' : 'text-purple-300'
                        }`}
                      >
                        {u.shortTag}
                      </span>
                      <span className="text-slate-200">{u.label}</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums text-slate-300">
                      <span>
                        {u.hits}/{u.shotsFired} hits
                      </span>
                      <span className="text-slate-400">{acc}%</span>
                      <span
                        className={
                          u.hp > 0 ? 'text-emerald-400' : 'text-rose-400'
                        }
                      >
                        {u.hp > 0 ? `${u.hp} HP` : 'OUT'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Replay Actions */}
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  wallSniperAudio.playLock();
                  resetMatch();
                }}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 px-5 py-2.5 text-sm font-bold text-slate-950 shadow-[0_0_24px_-4px_rgba(34,211,238,0.55)] transition-transform duration-150 hover:brightness-110 active:scale-[0.98]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Play Again</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  wallSniperAudio.playSelect();
                  onReturnToSetup();
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
              >
                <Settings2 className="h-4 w-4" aria-hidden="true" />
                <span>Setup</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
