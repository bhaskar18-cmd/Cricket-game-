import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  MessageSquare,
  RefreshCw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ActiveGame,
  ChatMessage,
  ConnectionStatus,
  Sniper3DMatchState,
  Sniper3DUnitId,
  TeamId,
} from '../types/game';
import { ProjectedHitMarker } from '../types/wallSniper3d';
import { wallSniper3DAudio } from '../utils/wallSniper3dAudio';
import { GameSwitcherBar } from './GameSwitcherBar';
import {
  Sniper3DLocalHudTelemetry,
  WallSniper3DCanvas,
  WallSniper3DHandle,
} from './WallSniper3DCanvas';
import { WallSniper3DHUD } from './WallSniper3DHUD';

interface WallSniper3DArenaProps {
  match: Sniper3DMatchState;
  positionsOverrideRef: React.MutableRefObject<
    Record<string, { x: number; z: number; yaw: number }>
  >;
  localPlayerId: string;
  isRoomHost: boolean;
  askPending?: boolean;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onReconnect: () => void;
  onExit: () => void;
  onSwitchGame: (game: ActiveGame) => void;
  onLocalMove: (unitId: Sniper3DUnitId, x: number, z: number, yaw: number) => void;
  onRequestFire: (targetPoint: { x: number; y: number; z: number }) => void;
  onSkipReposition: () => void;
  onAskForTurn?: () => void;
  onPlayAITurn?: () => void;
  onRematch: () => void;
  messages: ChatMessage[];
  unreadCount: number;
  floatingBubble: ChatMessage | null;
  onOpenChatDrawer: () => void;
}

const DEFAULT_TELEMETRY: Sniper3DLocalHudTelemetry = {
  playerCovered: true,
  hasAimTarget: false,
  radar: {
    ownWallCols: new Array(12).fill(2),
    enemyWallCols: new Array(12).fill(2),
    ownTeamPositions: [],
    revealedEnemies: [],
    shotMarks: [],
  },
};

export const WallSniper3DArena: React.FC<WallSniper3DArenaProps> = ({
  match,
  positionsOverrideRef,
  localPlayerId,
  isRoomHost,
  askPending = false,
  connectionStatus,
  muted,
  onToggleMute,
  onReconnect,
  onExit,
  onSwitchGame,
  onLocalMove,
  onRequestFire,
  onSkipReposition,
  onAskForTurn,
  onPlayAITurn,
  onRematch,
  unreadCount,
  floatingBubble,
  onOpenChatDrawer,
}) => {
  const canvasRef = useRef<WallSniper3DHandle | null>(null);
  const [telemetry, setTelemetry] =
    useState<Sniper3DLocalHudTelemetry>(DEFAULT_TELEMETRY);
  const [hitMarkers, setHitMarkers] = useState<ProjectedHitMarker[]>([]);

  useEffect(() => {
    wallSniper3DAudio.setMuted(muted);
  }, [muted]);

  const localSoldier = useMemo(
    () => match.soldiers.find((s) => s.playerId === localPlayerId) ?? null,
    [match.soldiers, localPlayerId]
  );

  const localTeam: TeamId = localSoldier
    ? localSoldier.team
    : isRoomHost
      ? 'A'
      : 'B';

  const localUnitId: Sniper3DUnitId | null = localSoldier?.id ?? null;

  const activeSoldier = match.soldiers[match.turnIndex];
  const canAimLocally = Boolean(
    match.phase === 'AIM_SHOOT' &&
      activeSoldier &&
      activeSoldier.hp > 0 &&
      (match.activeTurnOverridePlayerId
        ? match.activeTurnOverridePlayerId === localPlayerId
        : match.aiTakeoverPlayerId
          ? match.aiTakeoverPlayerId === localPlayerId
          : !activeSoldier.isAI && activeSoldier.playerId === localPlayerId)
  );

  const canSkipReposition = Boolean(
    match.mode === 'solo' ||
      (isRoomHost && match.soldiers.filter((s) => !s.isAI).length <= 1)
  );

  const handleJoystickChange = useCallback((x: number, y: number) => {
    canvasRef.current?.setJoystickInput(x, y);
  }, []);

  const handleFireShot = useCallback(() => {
    canvasRef.current?.fireActiveAim();
  }, []);

  return (
    <div className="h-[100dvh] w-full bg-[#090d16] text-slate-100 flex flex-col overflow-hidden select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Compact Arcade Hub Header Bar (Consistent across all 6 games) */}
      <header className="relative z-20 shrink-0 w-full bg-slate-950/95 border-b border-white/10 px-2.5 sm:px-4 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onExit}
            aria-label="Leave Match"
            className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Lobby</span>
          </button>

          {match.mode === 'online' && (
            <div className="flex items-center gap-1.5">
              {connectionStatus === 'connected' ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Live</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onReconnect}
                  className="min-h-[32px] px-2 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="order-3 sm:order-2 w-full sm:w-auto flex justify-center">
          <GameSwitcherBar
            activeGame="sniper3d"
            onSwitchGame={onSwitchGame}
            compact
          />
        </div>

        <div className="order-2 sm:order-3 flex items-center gap-1.5 shrink-0">
          {match.mode === 'online' && (
            <button
              type="button"
              onClick={onOpenChatDrawer}
              aria-label="Open match chat"
              className="relative min-h-[36px] min-w-[36px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 flex items-center gap-1 text-xs font-semibold cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden sm:inline">Chat</span>
              {unreadCount > 0 && (
                <span className="ml-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[36px] min-w-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-slate-400" />
            ) : (
              <Volume2 className="w-4 h-4 text-cyan-300" />
            )}
          </button>
        </div>
      </header>

      {/* Main 3D Arena Viewport + Tactical HUD */}
      <main className="relative flex-1 min-h-0 w-full overflow-hidden">
        <WallSniper3DCanvas
          ref={canvasRef}
          match={match}
          positionsOverrideRef={positionsOverrideRef}
          localPlayerId={localPlayerId}
          localTeam={localTeam}
          localUnitId={localUnitId}
          canAimLocally={canAimLocally}
          onLocalMove={onLocalMove}
          onRequestFire={onRequestFire}
          onTelemetryUpdate={setTelemetry}
          onHitMarkersUpdate={setHitMarkers}
        />

        <WallSniper3DHUD
          match={match}
          telemetry={telemetry}
          hitMarkers={hitMarkers}
          localPlayerId={localPlayerId}
          localTeam={localTeam}
          canAimLocally={canAimLocally}
          canSkipReposition={canSkipReposition}
          askPending={askPending}
          onJoystickChange={handleJoystickChange}
          onFireShot={handleFireShot}
          onSkipReposition={onSkipReposition}
          onAskForTurn={onAskForTurn}
          onPlayAITurn={onPlayAITurn}
          onRematch={onRematch}
          onExit={onExit}
        />

        {/* Floating Chat Reaction Toast */}
        {floatingBubble && match.mode === 'online' && (
          <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-30 rounded-xl border border-cyan-400/50 bg-slate-950/92 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg">
            <span className="text-cyan-300">{floatingBubble.senderName}:</span>{' '}
            {floatingBubble.text}
          </div>
        )}
      </main>
    </div>
  );
};
