import React from 'react';
import {
  Crosshair,
  Heart,
  Home,
  RotateCcw,
  Skull,
  Smartphone,
  Target,
  ZoomIn,
} from 'lucide-react';
import {
  Sniper3DMatchState,
  Sniper3DSoldierState,
  TeamId,
} from '../types/game';
import { ProjectedHitMarker } from '../types/wallSniper3d';
import { wallSniper3DAudio } from '../utils/wallSniper3dAudio';
import { Sniper3DLocalHudTelemetry } from './WallSniper3DCanvas';
import { TeamTurnBanner } from './TeamTurnBanner';
import { VirtualJoystick } from './VirtualJoystick';

interface WallSniper3DHUDProps {
  match: Sniper3DMatchState;
  telemetry: Sniper3DLocalHudTelemetry;
  hitMarkers: ProjectedHitMarker[];
  localPlayerId: string;
  localTeam: TeamId;
  canAimLocally: boolean;
  canSkipReposition: boolean;
  zoomed: boolean;
  isPortrait: boolean;
  askPending?: boolean;
  onJoystickChange: (x: number, y: number) => void;
  onToggleZoom: () => void;
  onFireShot: () => void;
  onSkipReposition: () => void;
  onRequestFullscreen: () => void;
  onAskForTurn?: () => void;
  onPlayAITurn?: () => void;
  onRematch: () => void;
  onExit: () => void;
}

const HeartRow: React.FC<{ unit: Sniper3DSoldierState }> = ({ unit }) => {
  const activeColor = unit.team === 'A' ? 'text-cyan-400' : 'text-purple-400';
  return (
    <div className="flex items-center gap-1 whitespace-nowrap">
      <span
        className={`font-mono text-[11px] font-bold ${
          unit.hp <= 0
            ? 'text-slate-500 line-through'
            : unit.team === 'A'
              ? 'text-cyan-200'
              : 'text-purple-200'
        }`}
      >
        {unit.shortTag}
      </span>
      {unit.hp > 0 ? (
        <span className="inline-flex items-center gap-0.5">
          {Array.from({ length: unit.maxHp }, (_, idx) => (
            <Heart
              key={idx}
              className={`h-3 w-3 ${
                idx < unit.hp ? `${activeColor} fill-current` : 'text-slate-600/60'
              }`}
              aria-hidden="true"
            />
          ))}
        </span>
      ) : (
        <Skull className="h-3 w-3 text-rose-400" aria-hidden="true" />
      )}
    </div>
  );
};

export const WallSniper3DHUD: React.FC<WallSniper3DHUDProps> = ({
  match,
  telemetry,
  hitMarkers,
  localPlayerId,
  localTeam,
  canAimLocally,
  canSkipReposition,
  zoomed,
  isPortrait,
  askPending = false,
  onJoystickChange,
  onToggleZoom,
  onFireShot,
  onSkipReposition,
  onRequestFullscreen,
  onAskForTurn,
  onPlayAITurn,
  onRematch,
  onExit,
}) => {
  const teamAUnits = match.soldiers.filter((u) => u.team === 'A');
  const teamBUnits = match.soldiers.filter((u) => u.team === 'B');
  const activeUnit = match.soldiers[match.turnIndex];
  const oppTeam: TeamId = localTeam === 'A' ? 'B' : 'A';
  const oppWallRemaining = (
    oppTeam === 'B' ? match.bricksB : match.bricksA
  ).filter(Boolean).length;

  const repositionSeconds = Math.max(
    1,
    Math.ceil(match.repositionRemainingMs / 1000)
  );

  const is2v2 = match.teamMode === '2v2';
  const activeIsOwnTeam = Boolean(activeUnit && activeUnit.team === localTeam);
  const isMyTurn = Boolean(activeUnit && activeUnit.playerId === localPlayerId);
  const isOverrideMine =
    match.activeTurnOverridePlayerId === localPlayerId ||
    match.aiTakeoverPlayerId === localPlayerId;
  const effectiveMyTurn = canAimLocally || isMyTurn || isOverrideMine;
  const isPartnerTurn =
    is2v2 &&
    match.phase === 'AIM_SHOOT' &&
    activeIsOwnTeam &&
    !effectiveMyTurn &&
    Boolean(activeUnit && !activeUnit.isAI);
  const isAITeammateTurn =
    is2v2 &&
    match.phase === 'AIM_SHOOT' &&
    activeIsOwnTeam &&
    Boolean(activeUnit && activeUnit.isAI);

  const myTeamUnits = match.soldiers.filter((u) => u.team === localTeam);
  const myTeamShots = myTeamUnits.reduce((acc, u) => acc + u.shotsFired, 0);
  const myTeamHits = myTeamUnits.reduce((acc, u) => acc + u.hits, 0);
  const myTeamAccuracy =
    myTeamShots > 0 ? Math.round((myTeamHits / myTeamShots) * 100) : 0;
  const oppBricksBroken = 24 - oppWallRemaining;

  const isLocalWinner = match.winnerTeam === localTeam;
  const readyIds = match.rematchReadyIds ?? [];
  const localRematchReady = readyIds.includes(localPlayerId);
  const requiredHumans = match.soldiers.filter((s) => !s.isAI);
  const readyHumanCount = requiredHumans.filter((s) =>
    readyIds.includes(s.playerId)
  ).length;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between">
      {/* Optical Sniper Scope Vignette + Mil-Dot Crosshair during local aiming */}
      {canAimLocally && match.phase === 'AIM_SHOOT' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
        >
          <div
            className="absolute inset-0 transition-opacity duration-300"
            style={{
              background: zoomed
                ? 'radial-gradient(circle at center, transparent 27%, rgba(3, 6, 12, 0.56) 54%, rgba(2, 4, 9, 0.92) 78%)'
                : 'radial-gradient(circle at center, transparent 36%, rgba(4, 7, 14, 0.34) 68%, rgba(2, 4, 9, 0.74) 100%)',
            }}
          />

          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <svg
              width={zoomed ? 200 : 164}
              height={zoomed ? 200 : 164}
              viewBox="0 0 200 200"
              className="overflow-visible transition-all duration-200"
            >
              <circle
                cx="100"
                cy="100"
                r={zoomed ? 76 : 56}
                fill="none"
                stroke={
                  telemetry.hasAimTarget
                    ? '#ef4444'
                    : telemetry.aimingAtEnemyWall
                      ? '#22d3ee'
                      : '#e2e8f0'
                }
                strokeWidth="1.2"
                strokeOpacity={telemetry.hasAimTarget ? 0.95 : 0.45}
                strokeDasharray="6 6"
              />
              <line
                x1="16"
                y1="100"
                x2="86"
                y2="100"
                stroke="#e2e8f0"
                strokeWidth="1.1"
                strokeOpacity="0.72"
              />
              <line
                x1="114"
                y1="100"
                x2="184"
                y2="100"
                stroke="#e2e8f0"
                strokeWidth="1.1"
                strokeOpacity="0.72"
              />
              <line
                x1="100"
                y1="16"
                x2="100"
                y2="86"
                stroke="#e2e8f0"
                strokeWidth="1.1"
                strokeOpacity="0.72"
              />
              <line
                x1="100"
                y1="114"
                x2="100"
                y2="184"
                stroke="#e2e8f0"
                strokeWidth="1.1"
                strokeOpacity="0.72"
              />

              {[-45, -30, -15, 15, 30, 45].map((off) => (
                <React.Fragment key={off}>
                  <circle
                    cx={100 + off}
                    cy="100"
                    r="1.6"
                    fill="#94a3b8"
                    fillOpacity="0.85"
                  />
                  <circle
                    cx="100"
                    cy={100 + off}
                    r="1.6"
                    fill="#94a3b8"
                    fillOpacity="0.85"
                  />
                </React.Fragment>
              ))}

              <circle
                cx="100"
                cy="100"
                r={telemetry.hasAimTarget ? 3.2 : 2.2}
                fill={
                  telemetry.hasAimTarget
                    ? '#ef4444'
                    : telemetry.aimingAtEnemyWall
                      ? '#22d3ee'
                      : '#f8fafc'
                }
              />
            </svg>
            <div className="mt-1 text-center font-mono text-[10px] font-bold tracking-widest text-slate-300/90">
              {zoomed ? 'OPTIC 2.0×' : 'OPTIC 1.0×'}
              {telemetry.hasAimTarget && (
                <span className="ml-2 text-red-400">TARGET LOCKED</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Projected 3D Floating Hit-Markers */}
      {hitMarkers.map((m) => (
        <div
          key={m.id}
          style={{
            transform: `translate3d(${m.screenX}px, ${m.screenY}px, 0) translate(-50%, -50%)`,
          }}
          className="pointer-events-none absolute top-0 left-0 z-20 flex flex-col items-center text-center"
        >
          <span
            className={`rounded-md px-2 py-0.5 font-display text-xs font-extrabold tracking-wide shadow-lg sm:text-sm ${
              m.tone === 'eliminated'
                ? 'bg-rose-600/95 text-white'
                : m.tone === 'hit'
                  ? 'bg-orange-500/95 text-slate-950'
                  : 'bg-slate-900/90 text-cyan-300 border border-cyan-400/50'
            }`}
          >
            {m.text}
          </span>
          {m.subtext && (
            <span className="mt-0.5 font-mono text-xs font-bold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              {m.subtext}
            </span>
          )}
        </div>
      ))}

      {/* TOP TACTICAL HUD STACK */}
      <div className="relative z-10 flex flex-col gap-1.5 px-2.5 pt-2 sm:px-4">
        {/* Squad Health + Active Turn / HIDE & MOVE 5s Countdown Pill */}
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 rounded-xl border border-cyan-500/25 bg-slate-950/88 px-3 py-1.5 shadow-lg">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 shrink-0">
              Team A
            </span>
            <div className="flex items-center gap-2">
              {teamAUnits.map((u) => (
                <HeartRow key={u.id} unit={u} />
              ))}
            </div>
          </div>

          <span
            className={`rounded-full px-3 py-0.5 font-mono text-[11px] font-extrabold sm:text-xs whitespace-nowrap ${
              match.phase === 'REPOSITION'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/60'
                : canAimLocally
                  ? 'bg-rose-500/20 text-rose-200 border border-rose-400/60'
                  : 'bg-purple-500/20 text-purple-200 border border-purple-400/50'
            }`}
          >
            {match.phase === 'REPOSITION'
              ? `🏃 HIDE & MOVE: ${repositionSeconds}s`
              : canAimLocally
                ? '🎯 YOUR SHOT'
                : `🎯 ${activeUnit?.shortTag ?? 'AI'} SHOT`}
          </span>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-2">
              {teamBUnits.map((u) => (
                <HeartRow key={u.id} unit={u} />
              ))}
            </div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-purple-300 shrink-0">
              Team B
            </span>
          </div>
        </div>

        {/* Cover Status Badge + Portrait Landscape Hint + Top-Corner Mini-Radar Strip */}
        {match.phase !== 'MATCH_OVER' && (
          <div className="mx-auto flex w-full max-w-4xl items-start justify-between gap-2">
            <div className="flex flex-col items-start gap-1.5">
              <div
                className={`rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-bold shadow-md transition-colors sm:text-xs ${
                  telemetry.playerCovered
                    ? 'border-cyan-400/50 bg-slate-950/88 text-cyan-200'
                    : 'border-amber-400/80 bg-amber-950/90 text-amber-200'
                }`}
              >
                {telemetry.playerCovered
                  ? '🛡️ HIDDEN BEHIND BRICK'
                  : '⚠️ EXPOSED — WALL BROKEN!'}
              </div>

              {isPortrait && (
                <button
                  type="button"
                  onClick={onRequestFullscreen}
                  className="pointer-events-auto flex items-center gap-1 rounded-full border border-slate-700/80 bg-slate-950/85 px-2.5 py-0.5 font-mono text-[10px] text-slate-300 cursor-pointer hover:border-cyan-400/60"
                >
                  <Smartphone className="h-3 w-3 text-cyan-400" />
                  <span>Best played in Landscape</span>
                </button>
              )}

              {is2v2 && match.phase === 'AIM_SHOOT' && activeUnit && (
                <div className="pointer-events-auto max-w-sm">
                  <TeamTurnBanner
                    activePlayerName={activeUnit.label}
                    isMyTurn={effectiveMyTurn}
                    isPartnerTurn={isPartnerTurn}
                    isAITeammateTurn={isAITeammateTurn}
                    isTakeoverActive={Boolean(
                      match.aiTakeoverPlayerId === localPlayerId
                    )}
                    onAskForTurn={onAskForTurn}
                    onPlayAITurn={onPlayAITurn}
                    askPending={askPending}
                    roleLabel="Active Sniper"
                  />
                </div>
              )}
            </div>

            {/* Compact Top-Corner Mini-Radar Strip */}
            <div
              aria-label="Tactical wall radar"
              className="w-[154px] shrink-0 rounded-lg border border-cyan-500/30 bg-slate-950/88 p-1.5 shadow-lg sm:w-[180px]"
            >
              {/* Opposing Zone (Only LoS-visible enemies shown) */}
              <div className="relative h-3.5 w-full overflow-hidden rounded-t bg-purple-950/30">
                {telemetry.radar.revealedEnemies.map((e) => (
                  <span
                    key={e.id}
                    title={e.id}
                    style={{
                      left: `${e.nx * 100}%`,
                      top: `${e.nz * 72 + 14}%`,
                    }}
                    className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 bg-purple-400 shadow-[0_0_6px_rgba(192,132,252,0.9)]"
                  />
                ))}
                {telemetry.radar.shotMarks
                  .filter((m) => m.isEnemyWall)
                  .map((m, idx) => (
                    <span
                      key={`opp-${idx}`}
                      style={{ left: `${((m.screenCol + 0.5) / 12) * 100}%` }}
                      className={`absolute bottom-0.5 h-1 w-1 -translate-x-1/2 rounded-full ${
                        m.hit ? 'bg-orange-400' : 'bg-rose-400/80'
                      }`}
                    />
                  ))}
              </div>

              {/* Opposing Wall: 12 brick columns */}
              <div className="grid grid-cols-12 gap-[2px] py-[2px]">
                {telemetry.radar.enemyWallCols.map((count, col) => (
                  <div
                    key={col}
                    className={`h-1.5 rounded-[1px] ${
                      count === 2
                        ? 'bg-purple-400/90'
                        : count === 1
                          ? 'bg-amber-400/85'
                          : 'border border-dashed border-rose-500/45 bg-slate-900/60'
                    }`}
                  />
                ))}
              </div>

              <div className="my-[2px] border-t border-slate-700/70" />

              {/* Own Team Wall: 12 brick columns */}
              <div className="grid grid-cols-12 gap-[2px] py-[2px]">
                {telemetry.radar.ownWallCols.map((count, col) => (
                  <div
                    key={col}
                    className={`h-1.5 rounded-[1px] ${
                      count === 2
                        ? 'bg-cyan-400/90'
                        : count === 1
                          ? 'bg-amber-400/85'
                          : 'border border-dashed border-rose-500/45 bg-slate-900/60'
                    }`}
                  />
                ))}
              </div>

              {/* Own Team Zone */}
              <div className="relative h-3.5 w-full overflow-hidden rounded-b bg-cyan-950/30">
                {telemetry.radar.shotMarks
                  .filter((m) => !m.isEnemyWall)
                  .map((m, idx) => (
                    <span
                      key={`own-${idx}`}
                      style={{ left: `${((m.screenCol + 0.5) / 12) * 100}%` }}
                      className={`absolute top-0.5 h-1 w-1 -translate-x-1/2 rounded-full ${
                        m.hit ? 'bg-rose-500' : 'bg-amber-300/80'
                      }`}
                    />
                  ))}
                {telemetry.radar.ownTeamPositions
                  .filter((u) => u.hp > 0)
                  .map((u) => (
                    <span
                      key={u.id}
                      title={u.id}
                      style={{
                        left: `${u.nx * 100}%`,
                        top: `${u.nz * 65 + 22}%`,
                      }}
                      className={`absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/90 ${
                        u.isLocal
                          ? 'bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.95)]'
                          : 'bg-sky-400'
                      }`}
                    />
                  ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* VICTORY / DEFEAT MODAL (Phase === MATCH_OVER) */}
      {match.phase === 'MATCH_OVER' && match.winnerTeam && (
        <div
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-slate-950/88 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ws3d-victory-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-cyan-400/40 bg-slate-900 p-5 sm:p-6 shadow-[0_24px_70px_-15px_rgba(34,211,238,0.4)]">
            <div className="text-center">
              <p
                className={`text-xs font-bold tracking-wider uppercase ${
                  isLocalWinner ? 'text-cyan-400' : 'text-rose-400'
                }`}
              >
                {isLocalWinner ? 'Enemy Squad Eliminated' : 'Squad Down'}
              </p>
              <h2
                id="ws3d-victory-title"
                className="mt-1 font-display text-3xl font-extrabold text-white"
              >
                {isLocalWinner ? 'Victory!' : 'Defeat'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                Team {match.winnerTeam} cleared all opposing snipers.
              </p>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5 rounded-xl border border-slate-800 bg-slate-950 p-3 text-center">
              <div>
                <p className="text-[11px] text-slate-400">Team Shots</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-white tabular-nums">
                  {myTeamShots}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Bricks Broken</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-cyan-300 tabular-nums">
                  {oppBricksBroken}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Accuracy</p>
                <p className="mt-0.5 font-mono text-xl font-bold text-purple-300 tabular-nums">
                  {myTeamAccuracy}%
                </p>
              </div>
            </div>

            <div className="mt-3.5 space-y-1.5 max-h-40 overflow-y-auto">
              {match.soldiers.map((u) => {
                const acc =
                  u.shotsFired > 0
                    ? Math.round((u.hits / u.shotsFired) * 100)
                    : 0;
                return (
                  <div
                    key={u.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-mono font-bold ${
                          u.team === 'A' ? 'text-cyan-300' : 'text-purple-300'
                        }`}
                      >
                        {u.shortTag}
                      </span>
                      <span className="text-slate-200 truncate">{u.label}</span>
                    </div>
                    <div className="flex items-center gap-2.5 font-mono tabular-nums text-slate-300 shrink-0">
                      <span>
                        {u.hits}/{u.shotsFired} hits
                      </span>
                      <span className="text-slate-400">{acc}%</span>
                      <span className={u.hp > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {u.hp > 0 ? `${u.hp} HP` : 'OUT'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {match.mode === 'online' && requiredHumans.length > 1 && (
              <p className="mt-3 text-center text-xs font-medium text-cyan-300">
                Rematch Ready: {readyHumanCount}/{requiredHumans.length} Players
              </p>
            )}

            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={localRematchReady && match.mode === 'online'}
                onClick={() => {
                  wallSniper3DAudio.playPhaseTransition();
                  onRematch();
                }}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 px-5 py-2.5 text-sm font-extrabold text-slate-950 shadow-[0_0_24px_-4px_rgba(34,211,238,0.55)] transition-transform hover:brightness-110 active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>
                  {localRematchReady && match.mode === 'online'
                    ? 'Waiting for Players...'
                    : 'Rematch'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  wallSniper3DAudio.playUiTap();
                  onExit();
                }}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white cursor-pointer"
              >
                <Home className="h-4 w-4" aria-hidden="true" />
                <span>Return to Lobby</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM TACTICAL CONTROLS */}
      {match.phase !== 'MATCH_OVER' && (
        <div className="relative z-10 mx-auto mb-3 flex w-[calc(100%-1.5rem)] max-w-4xl flex-col gap-2.5 sm:mb-4">
          <div className="flex items-end justify-between gap-3">
            {/* Bottom-Left: Virtual Joystick (REPOSITION) or Status Banner */}
            <div className="flex items-end gap-3">
              {match.phase === 'REPOSITION' && (
                <div className="pointer-events-auto flex flex-col items-start gap-1.5">
                  <VirtualJoystick onChange={onJoystickChange} />
                  <span className="rounded bg-slate-950/88 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                    Left: Move / WASD · Right: Free Look 360°
                  </span>
                </div>
              )}

              {match.phase !== 'REPOSITION' && (
                <div className="rounded-xl border border-slate-700/80 bg-slate-950/88 px-3 py-2 text-xs text-slate-200 shadow-md">
                  <p className="font-semibold text-cyan-300">{match.bannerText}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Enemy Wall Intact: {oppWallRemaining}/24 bricks
                  </p>
                </div>
              )}
            </div>

            {/* Bottom-Right: 1x/2x Zoom + FIRE Button (AIM_SHOOT) or Skip Reposition */}
            <div className="flex items-end gap-2.5">
              {match.phase === 'REPOSITION' && canSkipReposition && (
                <button
                  type="button"
                  onClick={onSkipReposition}
                  className="pointer-events-auto min-h-[44px] rounded-xl border border-cyan-400/50 bg-slate-950/90 px-4 py-2 text-xs font-bold text-cyan-200 transition-colors hover:border-cyan-300 hover:bg-cyan-950/60 cursor-pointer"
                >
                  Ready to Aim →
                </button>
              )}

              {canAimLocally && match.phase === 'AIM_SHOOT' && (
                <div className="pointer-events-auto flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onToggleZoom}
                    className={`flex h-12 items-center gap-1 rounded-xl border-2 px-3.5 font-mono text-xs font-extrabold tracking-wider transition-all active:scale-95 sm:h-14 sm:px-4 sm:text-sm cursor-pointer ${
                      zoomed
                        ? 'border-cyan-300 bg-cyan-500/90 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.5)]'
                        : 'border-slate-500/80 bg-slate-950/85 text-slate-100 hover:border-cyan-400'
                    }`}
                  >
                    <ZoomIn className="h-4 w-4" aria-hidden="true" />
                    <span>{zoomed ? '2×' : '1×'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onFireShot}
                    className="flex h-14 w-24 items-center justify-center gap-1.5 rounded-xl border-2 border-red-300 bg-red-600/95 font-mono text-sm font-black tracking-widest text-white shadow-[0_0_28px_rgba(239,68,68,0.6)] transition-transform hover:bg-red-500 active:scale-95 sm:h-16 sm:w-28 sm:text-base cursor-pointer"
                  >
                    <Target className="h-5 w-5" aria-hidden="true" />
                    <span>FIRE</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
