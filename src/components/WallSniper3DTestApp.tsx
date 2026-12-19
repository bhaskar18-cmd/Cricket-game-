import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Target,
  Users,
  Volume2,
  VolumeX,
  ZoomIn,
} from 'lucide-react';
import type {
  TestHudSnapshot,
  TestMode,
  TestProjectedHitMarker,
} from '../types/ws3dTest';
import { ws3dTestAudio } from '../utils/ws3dTestAudio';
import { createInitialTestUnits } from '../utils/ws3dTestEngine';
import { VirtualJoystick } from './VirtualJoystick';
import {
  WallSniper3DTestCanvas,
  type WallSniper3DTestHandle,
} from './WallSniper3DTestCanvas';

interface ActiveHitMarker extends TestProjectedHitMarker {
  createdAt: number;
}

const INITIAL_HUD: TestHudSnapshot = {
  phase: 'SETUP',
  roundNumber: 1,
  repositionRemainingMs: 5000,
  activeShooterId: 'A1',
  partnerCountdownMs: 0,
  partnerTakeoverActive: false,
  partnerPlayerControlled: false,
  units: createInitialTestUnits('2v2'),
  shotsFiredTeamA: 0,
  hitsTeamA: 0,
  bricksBreachedTeamA: 0,
  totalBricksRemainingA: 24,
  totalBricksRemainingB: 24,
  bannerText: 'CHOOSE MODE TO DEPLOY',
  bannerTone: 'cyan',
  winner: null,
  hasAimTarget: false,
  aimingAtEnemyWall: false,
  playerCovered: true,
  radar: {
    wallACols: Array(12).fill(2),
    wallBCols: Array(12).fill(2),
    teamAPositions: [],
    shotMarks: [],
    revealedEnemies: [],
  },
};

export const WallSniper3DTestApp: React.FC = () => {
  const canvasRef = useRef<WallSniper3DTestHandle | null>(null);
  const [mode, setMode] = useState<TestMode>('2v2');
  const [hud, setHud] = useState<TestHudSnapshot>(INITIAL_HUD);
  const [zoomed, setZoomed] = useState(false);
  const [muted, setMuted] = useState(() => ws3dTestAudio.isMuted());
  const [markers, setMarkers] = useState<ActiveHitMarker[]>([]);
  const [showSetup, setShowSetup] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  const handleHitMarker = useCallback((marker: TestProjectedHitMarker) => {
    const entry: ActiveHitMarker = { ...marker, createdAt: performance.now() };
    setMarkers((prev) => [...prev.slice(-6), entry]);
  }, []);

  useEffect(() => {
    if (markers.length === 0) return;
    const timer = window.setInterval(() => {
      const now = performance.now();
      setMarkers((prev) => prev.filter((m) => now - m.createdAt < 1150));
    }, 120);
    return () => window.clearInterval(timer);
  }, [markers.length]);

  useEffect(() => {
    const syncViewportState = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncViewportState();
    window.addEventListener('resize', syncViewportState);
    window.addEventListener('orientationchange', syncViewportState);
    document.addEventListener('fullscreenchange', syncViewportState);
    document.addEventListener('webkitfullscreenchange', syncViewportState);
    return () => {
      window.removeEventListener('resize', syncViewportState);
      window.removeEventListener('orientationchange', syncViewportState);
      document.removeEventListener('fullscreenchange', syncViewportState);
      document.removeEventListener('webkitfullscreenchange', syncViewportState);
    };
  }, []);

  const handleToggleFullscreen = async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    try {
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        if (root.requestFullscreen) {
          await root.requestFullscreen();
        } else if (root.webkitRequestFullscreen) {
          await root.webkitRequestFullscreen();
        }
        try {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (orientation: string) => Promise<void>;
          };
          await orientation?.lock?.('landscape');
        } catch {
          // Graceful fallback on browsers that restrict orientation.lock
        }
      } else {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        }
        try {
          screen.orientation?.unlock?.();
        } catch {
          // Ignore unlock failure
        }
      }
    } catch {
      // Ignore fullscreen denial inside restricted iframes
    }
  };

  const startGame = (chosenMode: TestMode) => {
    setMode(chosenMode);
    setZoomed(false);
    setMarkers([]);
    setShowSetup(false);
    canvasRef.current?.setZoomed(false);
    canvasRef.current?.startMatch(chosenMode);
  };

  const handleToggleZoom = () => {
    const next = !zoomed;
    setZoomed(next);
    canvasRef.current?.setZoomed(next);
    ws3dTestAudio.playZoomClick(next);
  };

  const handleToggleMute = () => {
    const next = ws3dTestAudio.toggleMute();
    setMuted(next);
  };

  // Reset zoom cleanly outside AIM_SHOOT
  useEffect(() => {
    if (hud.phase !== 'AIM_SHOOT' && zoomed) {
      setZoomed(false);
      canvasRef.current?.setZoomed(false);
    }
  }, [hud.phase, zoomed]);

  const isLocalAiming =
    hud.phase === 'AIM_SHOOT' &&
    (hud.activeShooterId === 'A1' ||
      (hud.activeShooterId === 'A2' && hud.partnerPlayerControlled));

  const teamAUnits = hud.units.filter((u) => u.team === 'A');
  const teamBUnits = hud.units.filter((u) => u.team === 'B');
  const accuracyPct =
    hud.shotsFiredTeamA > 0
      ? Math.round((hud.hitsTeamA / hud.shotsFiredTeamA) * 100)
      : 0;

  const bannerBorder =
    hud.bannerTone === 'crimson'
      ? 'border-red-500/55 text-red-200'
      : hud.bannerTone === 'amber'
      ? 'border-amber-400/60 text-amber-200'
      : 'border-cyan-400/55 text-cyan-200';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-slate-950 font-sans text-slate-100 select-none">
      {/* 3D Three.js Dusk Combat Arena */}
      <WallSniper3DTestCanvas
        ref={canvasRef}
        zoomed={zoomed}
        onHudUpdate={setHud}
        onHitMarker={handleHitMarker}
      />

      {/* Sniper Scope Vignette + Mil-Dot Crosshair (Local Aim View) */}
      {isLocalAiming && (
        <div className="pointer-events-none fixed inset-0 z-10">
          {/* Optical dark edge vignette */}
          <div
            className="absolute inset-0 transition-opacity duration-300"
            style={{
              background: zoomed
                ? 'radial-gradient(circle at center, transparent 27%, rgba(3, 6, 12, 0.56) 54%, rgba(2, 4, 9, 0.92) 78%)'
                : 'radial-gradient(circle at center, transparent 36%, rgba(4, 7, 14, 0.34) 68%, rgba(2, 4, 9, 0.74) 100%)',
            }}
          />

          {/* Center Mil-Dot Crosshair */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <svg
              width={zoomed ? 210 : 170}
              height={zoomed ? 210 : 170}
              viewBox="0 0 200 200"
              className="overflow-visible transition-all duration-200"
            >
              <circle
                cx="100"
                cy="100"
                r={zoomed ? 76 : 56}
                fill="none"
                stroke={
                  hud.hasAimTarget
                    ? '#ef4444'
                    : hud.aimingAtEnemyWall
                    ? '#22d3ee'
                    : '#e2e8f0'
                }
                strokeWidth="1.2"
                strokeOpacity={hud.hasAimTarget ? 0.95 : 0.45}
                strokeDasharray="6 6"
              />
              <line x1="16" y1="100" x2="86" y2="100" stroke="#e2e8f0" strokeWidth="1.1" strokeOpacity="0.7" />
              <line x1="114" y1="100" x2="184" y2="100" stroke="#e2e8f0" strokeWidth="1.1" strokeOpacity="0.7" />
              <line x1="100" y1="16" x2="100" y2="86" stroke="#e2e8f0" strokeWidth="1.1" strokeOpacity="0.7" />
              <line x1="100" y1="114" x2="100" y2="184" stroke="#e2e8f0" strokeWidth="1.1" strokeOpacity="0.7" />

              {[-45, -30, -15, 15, 30, 45].map((off) => (
                <React.Fragment key={off}>
                  <circle cx={100 + off} cy="100" r="1.6" fill="#94a3b8" fillOpacity="0.85" />
                  <circle cx="100" cy={100 + off} r="1.6" fill="#94a3b8" fillOpacity="0.85" />
                </React.Fragment>
              ))}

              <circle
                cx="100"
                cy="100"
                r={hud.hasAimTarget ? 3.2 : 2.2}
                fill={
                  hud.hasAimTarget
                    ? '#ef4444'
                    : hud.aimingAtEnemyWall
                    ? '#22d3ee'
                    : '#f8fafc'
                }
              />
            </svg>
            <div className="mt-1 text-center font-mono text-[10px] font-bold tracking-widest text-slate-300/85">
              {zoomed ? 'OPTIC 2.0×' : 'OPTIC 1.0×'}
              {hud.hasAimTarget && (
                <span className="ml-2 text-red-400">TARGET LOCKED</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating 3D-Projected Impact Markers */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
        {markers.map((m) => (
          <div
            key={m.id}
            style={{
              left: `${m.screenX}px`,
              top: `${m.screenY}px`,
              transform: 'translate(-50%, -100%)',
            }}
            className={`absolute whitespace-nowrap rounded border px-2 py-0.5 text-center font-mono text-xs font-extrabold tracking-wider shadow-lg transition-transform duration-700 ${
              m.tone === 'eliminated'
                ? 'border-red-400 bg-red-950/90 text-red-200'
                : m.tone === 'hit'
                ? 'border-amber-400 bg-amber-950/90 text-amber-200'
                : 'border-cyan-400/70 bg-slate-950/85 text-cyan-200'
            }`}
          >
            <div>{m.text}</div>
            {m.subtext && (
              <div className="text-[9px] font-semibold opacity-80">{m.subtext}</div>
            )}
          </div>
        ))}
      </div>

      {/* Top Tactical HUD Bar (Safe-area aware, never overlaps soldier) */}
      {!showSetup && (
        <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-1.5 pt-[max(0.5rem,env(safe-area-inset-top))] pl-[max(0.65rem,env(safe-area-inset-left))] pr-[max(0.65rem,env(safe-area-inset-right))] sm:gap-2">
          {/* Left: Compact Squad HP & Wall Integrity */}
          <div className="pointer-events-auto flex flex-col gap-1 rounded-lg border border-slate-700/75 bg-slate-950/78 px-2 py-1.5 shadow-lg">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold sm:gap-3 sm:text-[11px]">
              <div className="flex items-center gap-1">
                <span className="font-mono text-[9px] font-bold tracking-wider text-cyan-400 sm:text-[10px]">
                  ALPHA
                </span>
                {teamAUnits.map((u) => (
                  <div
                    key={u.id}
                    className={`flex items-center gap-1 rounded border px-1 py-0.5 ${
                      u.hp > 0
                        ? 'border-cyan-500/45 bg-cyan-950/50 text-cyan-100'
                        : 'border-slate-700 bg-slate-900/70 text-slate-500 line-through'
                    }`}
                  >
                    <span className="text-[9px] font-bold sm:text-[10px]">{u.shortTag}</span>
                    <div className="flex gap-0.5">
                      {Array.from({ length: u.maxHp }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-2 w-1.5 rounded-[1px] ${
                            idx < u.hp ? 'bg-cyan-400' : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <span className="text-slate-600">vs</span>

              <div className="flex items-center gap-1">
                <span className="font-mono text-[9px] font-bold tracking-wider text-red-400 sm:text-[10px]">
                  CRIMSON
                </span>
                {teamBUnits.map((u) => (
                  <div
                    key={u.id}
                    className={`flex items-center gap-1 rounded border px-1 py-0.5 ${
                      u.hp > 0
                        ? 'border-red-500/45 bg-red-950/50 text-red-100'
                        : 'border-slate-700 bg-slate-900/70 text-slate-500 line-through'
                    }`}
                  >
                    <span className="text-[9px] font-bold sm:text-[10px]">{u.shortTag}</span>
                    <div className="flex gap-0.5">
                      {Array.from({ length: u.maxHp }).map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-2 w-1.5 rounded-[1px] ${
                            idx < u.hp ? 'bg-red-400' : 'bg-slate-700'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 font-mono text-[9px] text-slate-400 sm:text-[10px]">
              <span>RND {hud.roundNumber} · {mode.toUpperCase()}</span>
              <span>
                WALLS <strong className="text-cyan-300">{hud.totalBricksRemainingA}</strong>
                /
                <strong className="text-red-300">{hud.totalBricksRemainingB}</strong>
              </span>
            </div>
          </div>

          {/* Center: HIDE & MOVE Countdown Pill & Cover Status (Non-overlapping) */}
          <div className="hidden flex-col items-center gap-1 md:flex">
            {hud.phase === 'REPOSITION' ? (
              <div className="flex items-center gap-2 rounded-full border border-cyan-400/75 bg-slate-950/88 px-4 py-1 font-mono text-xs font-black tracking-wider text-cyan-200 shadow-lg">
                <span>
                  HIDE &amp; MOVE:{' '}
                  {Math.max(1, Math.ceil(hud.repositionRemainingMs / 1000))}s
                </span>
                <span
                  className={`flex items-center gap-1 border-l border-slate-700 pl-2 ${
                    hud.playerCovered ? 'text-cyan-300' : 'text-amber-300'
                  }`}
                >
                  {hud.playerCovered ? (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                      <span>HIDDEN</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      <span>EXPOSED</span>
                    </>
                  )}
                </span>
              </div>
            ) : (
              <div
                className={`rounded-lg border bg-slate-950/80 px-3.5 py-1 text-center shadow-lg ${bannerBorder}`}
              >
                <div className="font-mono text-xs font-extrabold tracking-widest">
                  {hud.bannerText}
                </div>
              </div>
            )}
          </div>

          {/* Right: Compact Mini-Radar Strip + Fullscreen/Mute/Reset Controls */}
          <div className="pointer-events-auto flex items-start gap-1.5">
            {/* Top-Corner Mini-Radar Strip */}
            <div className="rounded-lg border border-slate-700/75 bg-slate-950/80 p-1 shadow-lg sm:p-1.5">
              <div className="mb-0.5 flex items-center justify-between font-mono text-[8px] text-slate-400 sm:text-[9px]">
                <span>RADAR</span>
                <span className="text-cyan-300">
                  {hud.radar.revealedEnemies.length > 0
                    ? `${hud.radar.revealedEnemies.length} SPOTTED`
                    : 'FOG'}
                </span>
              </div>
              <div className="relative h-10 w-24 overflow-hidden rounded border border-slate-800 bg-slate-900/90 sm:h-12 sm:w-32">
                {/* Enemy Wall B Brick Strip */}
                <div className="absolute inset-x-1 top-1.5 flex gap-[1px] sm:top-2">
                  {hud.radar.wallBCols.map((count, col) => (
                    <div
                      key={col}
                      className={`h-1.5 flex-1 rounded-[1px] ${
                        count === 2
                          ? 'bg-red-500/85'
                          : count === 1
                          ? 'bg-amber-400/85'
                          : 'bg-slate-800'
                      }`}
                    />
                  ))}
                </div>

                {/* Revealed Enemies Behind Broken Gaps */}
                {hud.radar.revealedEnemies.map((e) => (
                  <div
                    key={e.id}
                    style={{
                      left: `${e.nx * 100}%`,
                      top: `${Math.min(35, Math.max(4, e.nz * 100))}%`,
                    }}
                    className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-red-500"
                  />
                ))}

                {/* Recent Shot Marks */}
                {hud.radar.shotMarks.map((mark, idx) => (
                  <div
                    key={idx}
                    style={{
                      left: `${((mark.col + 0.5) / 12) * 100}%`,
                      top: mark.team === 'B' ? '26%' : '74%',
                    }}
                    className={`absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ${
                      mark.hit ? 'bg-amber-300' : 'bg-slate-400/70'
                    }`}
                  />
                ))}

                {/* Ally Wall A Brick Strip */}
                <div className="absolute inset-x-1 bottom-1.5 flex gap-[1px] sm:bottom-2">
                  {hud.radar.wallACols.map((count, col) => (
                    <div
                      key={col}
                      className={`h-1.5 flex-1 rounded-[1px] ${
                        count === 2
                          ? 'bg-cyan-400/85'
                          : count === 1
                          ? 'bg-amber-400/85'
                          : 'bg-slate-800'
                      }`}
                    />
                  ))}
                </div>

                {/* Team A Soldier Positions */}
                {hud.radar.teamAPositions.map((a) => (
                  <div
                    key={a.id}
                    style={{
                      left: `${a.nx * 100}%`,
                      top: `${Math.max(66, Math.min(92, a.nz * 100))}%`,
                    }}
                    className={`absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                      a.id === 'A1'
                        ? 'border border-white bg-cyan-300'
                        : 'bg-cyan-500'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                onClick={handleToggleFullscreen}
                title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen / Landscape'}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-500/45 bg-slate-950/85 text-cyan-300 transition-colors hover:border-cyan-300 sm:h-8 sm:w-8"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                )}
              </button>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  title={muted ? 'Unmute Audio' : 'Mute Audio'}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950/85 text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-cyan-300 sm:h-8 sm:w-8"
                >
                  {muted ? (
                    <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSetup(true)}
                  title="Change Mode / Restart"
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-950/85 text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-cyan-300 sm:h-8 sm:w-8"
                >
                  <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
              </div>
            </div>
          </div>
        </header>
      )}

      {/* Mobile Top Pill Cluster: HIDE & MOVE Countdown Pill, Banner, & Portrait Hint */}
      {!showSetup && hud.phase !== 'MATCH_OVER' && (
        <div className="pointer-events-none fixed inset-x-0 top-[calc(max(0.5rem,env(safe-area-inset-top))+4.15rem)] z-20 flex flex-col items-center gap-1 md:hidden">
          {hud.phase === 'REPOSITION' ? (
            <div className="flex items-center gap-1.5 rounded-full border border-cyan-400/75 bg-slate-950/88 px-3 py-0.5 font-mono text-[11px] font-black tracking-wider text-cyan-200 shadow">
              <span>
                HIDE &amp; MOVE:{' '}
                {Math.max(1, Math.ceil(hud.repositionRemainingMs / 1000))}s
              </span>
              <span
                className={`flex items-center gap-1 border-l border-slate-700 pl-1.5 ${
                  hud.playerCovered ? 'text-cyan-300' : 'text-amber-300'
                }`}
              >
                {hud.playerCovered ? (
                  <>
                    <ShieldCheck className="h-3 w-3 text-cyan-400" />
                    <span>HIDDEN</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3 text-amber-400" />
                    <span>EXPOSED</span>
                  </>
                )}
              </span>
            </div>
          ) : (
            <div
              className={`rounded border bg-slate-950/80 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider ${bannerBorder}`}
            >
              {hud.bannerText}
            </div>
          )}

          {isPortrait && (
            <button
              type="button"
              onClick={handleToggleFullscreen}
              className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-950/78 px-2.5 py-0.5 font-mono text-[9px] text-slate-300"
            >
              <Smartphone className="h-2.5 w-2.5 text-cyan-400" />
              <span>Best played in Landscape</span>
            </button>
          )}
        </div>
      )}

      {/* REPOSITION PHASE CONTROLS (Bottom-Left Joystick + Right-Thumb Free-Look Hint) */}
      {!showSetup && hud.phase === 'REPOSITION' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.85rem,env(safe-area-inset-left))] pr-[max(0.85rem,env(safe-area-inset-right))]">
          <div className="pointer-events-auto flex flex-col items-center gap-1 opacity-90">
            <VirtualJoystick
              onChange={(x, y) => canvasRef.current?.setJoystick(x, y)}
            />
            <span className="rounded bg-slate-950/75 px-2 py-0.5 font-mono text-[9px] text-slate-400">
              MOVE · WASD
            </span>
          </div>

          <div className="rounded-lg border border-slate-700/75 bg-slate-950/75 px-2.5 py-1 font-mono text-[10px] text-slate-300">
            DRAG RIGHT HALF TO LOOK AROUND
          </div>
        </div>
      )}

      {/* SHOOT PHASE CONTROLS */}
      {!showSetup && hud.phase === 'AIM_SHOOT' && (
        <>
          {/* AI Partner Takeover Button (2-second window when A2 is up) */}
          {hud.activeShooterId === 'A2' && hud.partnerTakeoverActive && (
            <div className="fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-30 flex justify-center px-4">
              <button
                type="button"
                onClick={() => canvasRef.current?.takeOverPartnerShot()}
                className="flex items-center gap-2.5 rounded-xl border-2 border-cyan-300 bg-cyan-500/90 px-5 py-3 font-mono text-sm font-black tracking-wider text-slate-950 shadow-[0_0_28px_rgba(34,211,238,0.65)] transition-transform active:scale-95"
              >
                <Crosshair className="h-5 w-5" />
                <span>Play AI&apos;s Shot</span>
                <span className="rounded bg-slate-950/25 px-2 py-0.5 text-xs">
                  {(hud.partnerCountdownMs / 1000).toFixed(1)}s
                </span>
              </button>
            </div>
          )}

          {/* Local Sniper Fire + Zoom Toggle Controls (Safe-area Bottom-Right) */}
          {isLocalAiming && (
            <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between pb-[max(0.85rem,env(safe-area-inset-bottom))] pl-[max(0.85rem,env(safe-area-inset-left))] pr-[max(0.85rem,env(safe-area-inset-right))]">
              <div className="hidden rounded-lg border border-slate-700/75 bg-slate-950/75 px-3 py-1.5 font-mono text-[10px] text-slate-300 sm:block">
                DRAG TO AIM · SPACE / FIRE TO SHOOT
              </div>

              <div className="pointer-events-auto ml-auto flex items-center gap-2.5">
                {/* 1x / 2x Zoom Toggle right beside FIRE button */}
                <button
                  type="button"
                  onClick={handleToggleZoom}
                  className={`flex h-12 items-center gap-1 rounded-xl border-2 px-3.5 font-mono text-xs font-extrabold tracking-wider transition-all active:scale-95 sm:h-14 sm:px-4 sm:text-sm ${
                    zoomed
                      ? 'border-cyan-300 bg-cyan-500/90 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.5)]'
                      : 'border-slate-500/80 bg-slate-950/80 text-slate-100 hover:border-cyan-400'
                  }`}
                >
                  <ZoomIn className="h-4 w-4" />
                  <span>{zoomed ? '2×' : '1×'}</span>
                </button>

                {/* Red FIRE Button */}
                <button
                  type="button"
                  onClick={() => canvasRef.current?.fireLocalShot()}
                  className="flex h-14 w-24 items-center justify-center gap-1.5 rounded-xl border-2 border-red-300 bg-red-600/95 font-mono text-sm font-black tracking-widest text-white shadow-[0_0_28px_rgba(239,68,68,0.6)] transition-transform hover:bg-red-500 active:scale-95 sm:h-16 sm:w-28 sm:text-base"
                >
                  <Target className="h-5 w-5" />
                  <span>FIRE</span>
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* PRE-MATCH SETUP OVERLAY */}
      {showSetup && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-cyan-500/40 bg-slate-950/92 p-5 shadow-2xl sm:p-6">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-bold tracking-widest text-amber-400">
                TACTICAL COMBAT TEST
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="flex items-center gap-1 rounded border border-cyan-500/45 bg-slate-900 px-2 py-1 font-mono text-[10px] text-cyan-300 hover:border-cyan-300"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                  <span>{isFullscreen ? 'EXIT FULL' : 'LANDSCAPE'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-cyan-400"
                >
                  {muted ? (
                    <VolumeX className="h-3.5 w-3.5" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" />
                  )}
                  <span>{muted ? 'MUTED' : 'SFX ON'}</span>
                </button>
              </div>
            </div>

            <h1 className="text-2xl font-black tracking-tight text-white sm:text-3xl">
              WALL SNIPER <span className="text-cyan-400">3D</span>
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">
              Wide 20-unit tactical dusk yard with destructible red-brick walls,
              elevated over-wall sniper aim, and screen-aligned movement.
            </p>

            {isPortrait && (
              <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-400/35 bg-amber-950/35 px-3 py-1.5 font-mono text-[10px] text-amber-200">
                <span className="flex items-center gap-1.5">
                  <Smartphone className="h-3.5 w-3.5" />
                  Best played in Landscape
                </span>
                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="font-bold text-cyan-300 underline"
                >
                  Rotate
                </button>
              </div>
            )}

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => startGame('1v1')}
                className="group flex flex-col items-start rounded-xl border border-cyan-500/45 bg-slate-900/90 p-4 text-left transition-all hover:border-cyan-300 hover:bg-slate-800/90 active:scale-[0.98]"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono text-sm font-black text-cyan-300">
                    1v1 DUEL
                  </span>
                  <Crosshair className="h-4 w-4 text-cyan-400" />
                </div>
                <span className="mt-1.5 text-xs text-slate-300">
                  You vs. AI Sniper
                </span>
                <span className="mt-2 font-mono text-[10px] text-slate-400">
                  2 HP · Alternating Shots
                </span>
              </button>

              <button
                type="button"
                onClick={() => startGame('2v2')}
                className="group flex flex-col items-start rounded-xl border border-red-500/45 bg-slate-900/90 p-4 text-left transition-all hover:border-cyan-300 hover:bg-slate-800/90 active:scale-[0.98]"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="font-mono text-sm font-black text-amber-300">
                    2v2 SQUAD
                  </span>
                  <Users className="h-4 w-4 text-amber-400" />
                </div>
                <span className="mt-1.5 text-xs text-slate-300">
                  You + Wingman vs. 2 AI
                </span>
                <span className="mt-2 font-mono text-[10px] text-slate-400">
                  Play AI&apos;s Shot Takeover
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT SUMMARY MODAL */}
      {!showSetup && hud.phase === 'MATCH_OVER' && hud.winner && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4">
          <div
            className={`w-full max-w-md rounded-2xl border-2 bg-slate-950/94 p-6 shadow-2xl ${
              hud.winner === 'A' ? 'border-cyan-400/75' : 'border-red-500/75'
            }`}
          >
            <div className="font-mono text-[11px] font-bold tracking-widest text-slate-400">
              MATCH COMPLETE · ROUND {hud.roundNumber}
            </div>
            <h2
              className={`mt-1 text-2xl font-black tracking-tight ${
                hud.winner === 'A' ? 'text-cyan-300' : 'text-red-400'
              }`}
            >
              {hud.winner === 'A' ? 'TEAM ALPHA VICTORY' : 'TEAM CRIMSON VICTORY'}
            </h2>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 text-center">
                <div className="font-mono text-lg font-black text-white">
                  {hud.shotsFiredTeamA}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  SHOTS FIRED
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 text-center">
                <div className="font-mono text-lg font-black text-cyan-300">
                  {accuracyPct}%
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  ACCURACY
                </div>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 text-center">
                <div className="font-mono text-lg font-black text-amber-300">
                  {hud.bricksBreachedTeamA}
                </div>
                <div className="font-mono text-[10px] text-slate-400">
                  BRICKS BREACHED
                </div>
              </div>
            </div>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => startGame(mode)}
                className="flex-1 rounded-xl border border-cyan-300 bg-cyan-500 py-3 font-mono text-sm font-black tracking-wider text-slate-950 transition-colors hover:bg-cyan-400 active:scale-[0.98]"
              >
                PLAY AGAIN ({mode.toUpperCase()})
              </button>
              <button
                type="button"
                onClick={() => setShowSetup(true)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 font-mono text-xs font-bold text-slate-300 hover:border-slate-500"
              >
                MODES
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
