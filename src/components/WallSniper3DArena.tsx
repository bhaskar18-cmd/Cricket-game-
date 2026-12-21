import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Maximize2,
  MessageSquare,
  Minimize2,
  RefreshCw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  ChatMessage,
  ConnectionStatus,
  Sniper3DMatchState,
  Sniper3DUnitId,
  TeamId,
} from '../types/game';
import { ProjectedHitMarker } from '../types/wallSniper3d';
import { wallSniper3DAudio } from '../utils/wallSniper3dAudio';
import { LeaveLobbyModal } from './LeaveLobbyModal';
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
  onLocalMove: (unitId: Sniper3DUnitId, x: number, z: number, yaw: number) => void;
  onRequestFire: (targetPoint: { x: number; y: number; z: number }) => void;
  onSkipReposition: () => void;
  onAskForTurn?: () => void;
  onPlayAITurn?: () => void;
  onRematch: () => void;
  onChangeSettings?: () => void;
  onBackToLobby?: () => void;
  messages: ChatMessage[];
  unreadCount: number;
  floatingBubble: ChatMessage | null;
  onOpenChatDrawer: () => void;
}

const DEFAULT_TELEMETRY: Sniper3DLocalHudTelemetry = {
  playerCovered: true,
  hasAimTarget: false,
  aimingAtEnemyWall: false,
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
  onLocalMove,
  onRequestFire,
  onSkipReposition,
  onAskForTurn,
  onPlayAITurn,
  onRematch,
  onChangeSettings,
  onBackToLobby,
  unreadCount,
  floatingBubble,
  onOpenChatDrawer,
}) => {
  const canvasRef = useRef<WallSniper3DHandle | null>(null);
  const [telemetry, setTelemetry] =
    useState<Sniper3DLocalHudTelemetry>(DEFAULT_TELEMETRY);
  const [hitMarkers, setHitMarkers] = useState<ProjectedHitMarker[]>([]);
  const [zoomed, setZoomed] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerHeight > window.innerWidth
      : false
  );

  useEffect(() => {
    wallSniper3DAudio.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    if (match.phase !== 'AIM_SHOOT' && zoomed) {
      setZoomed(false);
    }
  }, [match.phase, zoomed]);

  useEffect(() => {
    const syncViewportState = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      setIsFullscreen(
        Boolean(doc.fullscreenElement || doc.webkitFullscreenElement)
      );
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

  const handleToggleFullscreen = useCallback(async () => {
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
          // Graceful fallback if orientation lock isn't supported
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
      // Ignore fullscreen denial in restricted iframes
    }
  }, []);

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

  const handleToggleZoom = useCallback(() => {
    setZoomed((prev) => {
      const next = !prev;
      wallSniper3DAudio.playZoomClick(next);
      return next;
    });
  }, []);

  const handleFireShot = useCallback(() => {
    canvasRef.current?.fireActiveAim();
  }, []);

  return (
    <div className="h-[100dvh] w-full bg-[#20263a] text-slate-100 flex flex-col overflow-hidden select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Compact Header Bar (No mid-match Game Switcher) */}
      <header className="relative z-20 shrink-0 w-full bg-slate-950/95 border-b border-white/10 px-2.5 sm:px-4 py-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowLeaveConfirm(true)}
            aria-label="Leave to Lobby"
            className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Leave to Lobby</span>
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

        <div className="px-3 py-1 rounded-xl bg-slate-900 border border-cyan-500/30 text-xs sm:text-sm font-display font-bold text-cyan-200 tracking-wide truncate">
          🎯 Wall Sniper 3D
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen / Landscape'}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen / Landscape'}
            className="min-h-[36px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-cyan-500/35 text-cyan-200 flex items-center gap-1 text-xs font-semibold cursor-pointer"
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">
              {isFullscreen ? 'Exit Full' : 'Landscape'}
            </span>
          </button>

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
          zoomed={zoomed}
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
          zoomed={zoomed}
          isPortrait={isPortrait}
          askPending={askPending}
          onJoystickChange={handleJoystickChange}
          onToggleZoom={handleToggleZoom}
          onFireShot={handleFireShot}
          onSkipReposition={onSkipReposition}
          onRequestFullscreen={handleToggleFullscreen}
          onAskForTurn={onAskForTurn}
          onPlayAITurn={onPlayAITurn}
          onRematch={onRematch}
          onChangeSettings={onChangeSettings}
          onBackToLobby={onBackToLobby}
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

      <LeaveLobbyModal
        open={showLeaveConfirm}
        gameTitle="Wall Sniper 3D"
        onCancel={() => setShowLeaveConfirm(false)}
        onConfirmLeave={() => {
          setShowLeaveConfirm(false);
          onExit();
        }}
      />
    </div>
  );
};
