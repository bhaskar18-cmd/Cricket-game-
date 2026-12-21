import React, { useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Edit3,
  HelpCircle,
  RefreshCw,
  Share2,
  ShieldCheck,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  ActiveGame,
  AIDifficulty,
  ConnectionStatus,
  CricketLobbySlot,
  CricketSwapRequest,
  CricketTeamId,
  CricketTeamMode,
  DotsGridSize,
  GameTeamMode,
  JoinStage,
  LudoMode,
  LudoPlayerCount,
  LudoTokensPerPlayer,
  MatchFormat,
  OversOption,
  PeerPingResult,
  RoomPlayer,
  SoccerTargetGoals,
  WicketOption,
  WordLength,
  WordRuleMode,
} from '../types/game';
import { BingoGridDim, BingoPlayerCount } from '../types/bingoPro';
import {
  GRID_DIMS as BINGO_GRID_DIMS,
  GRID_PRESETS as BINGO_GRID_PRESETS,
  PLAYER_COUNTS as BINGO_PLAYER_COUNTS,
  getTargetLines as getBingoTargetLines,
  getTotalNumbers as getBingoTotalNumbers,
  hasDiagonalLines as hasBingoDiagonals,
} from '../utils/bingoProEngine';
import { buildRoomRoster, LUDO_COLOR_META } from '../utils/ludoEngine';
import { GameSwitcherBar } from './GameSwitcherBar';
import { HandIcon } from './HandIcon';
import { NetworkDiagnosticsModal } from './NetworkDiagnosticsModal';

interface LobbyScreenProps {
  activeGame: ActiveGame;
  onSwitchGame: (game: ActiveGame) => void;
  playerName: string;
  onSaveName: (name: string) => void;
  muted: boolean;
  onToggleMute: () => void;
  // Online state
  onlineMode: 'none' | 'create' | 'join';
  setOnlineMode: (mode: 'none' | 'create' | 'join') => void;
  roomCode: string;
  joinCodeInput: string;
  setJoinCodeInput: (val: string) => void;
  connectionStatus: ConnectionStatus;
  joinStage: JoinStage;
  connectionError: string | null;
  opponentName: string | null;
  connectedPeersCount: number;
  roomRoster: RoomPlayer[];
  localPlayerId: string;
  cricketTeamMode: CricketTeamMode;
  onChangeCricketTeamMode: (mode: CricketTeamMode) => void;
  soccerTeamMode: GameTeamMode;
  onChangeSoccerTeamMode: (mode: GameTeamMode) => void;
  dotsTeamMode: GameTeamMode;
  onChangeDotsTeamMode: (mode: GameTeamMode) => void;
  bricksTeamMode: GameTeamMode;
  onChangeBricksTeamMode: (mode: GameTeamMode) => void;
  ludoMode: LudoMode;
  onChangeLudoMode: (mode: LudoMode) => void;
  sniper3dTeamMode: GameTeamMode;
  onChangeSniper3dTeamMode: (mode: GameTeamMode) => void;
  cricketSlots: CricketLobbySlot[];
  onTapCricketSlot: (team: CricketTeamId, slotIndex: 0 | 1) => void;
  pendingSwapRequest: CricketSwapRequest | null;
  onRespondSwapRequest: (accepted: boolean) => void;
  swapStatusBanner: string | null;
  matchFormat: MatchFormat;
  onChangeFormat: (f: MatchFormat) => void;
  maxWickets: WicketOption;
  onChangeWickets: (w: WicketOption) => void;
  maxOvers: OversOption;
  onChangeOvers: (o: OversOption) => void;
  soccerTargetGoals: SoccerTargetGoals;
  onChangeSoccerGoals: (g: SoccerTargetGoals) => void;
  dotsGridSize: DotsGridSize;
  onChangeDotsGridSize: (g: DotsGridSize) => void;
  bricksWordLength: WordLength;
  onChangeBricksWordLength: (len: WordLength) => void;
  bricksWordRule: WordRuleMode;
  onChangeBricksWordRule: (rule: WordRuleMode) => void;
  ludoPlayerCount: LudoPlayerCount;
  onChangeLudoPlayerCount: (count: LudoPlayerCount) => void;
  ludoTokensPerPlayer: LudoTokensPerPlayer;
  onChangeLudoTokensPerPlayer: (count: LudoTokensPerPlayer) => void;
  bingoRows: BingoGridDim;
  onChangeBingoRows: (r: BingoGridDim) => void;
  bingoCols: BingoGridDim;
  onChangeBingoCols: (c: BingoGridDim) => void;
  bingoPlayerCount: BingoPlayerCount;
  onChangeBingoPlayerCount: (cnt: BingoPlayerCount) => void;
  bingoTimerEnabled: boolean;
  onChangeBingoTimerEnabled: (enabled: boolean) => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onReconnect: () => void;
  onLeaveRoom: () => void;
  onStartOnlineMatch: () => void;
  // Solo state
  aiDifficulty: AIDifficulty;
  onChangeAiDifficulty: (d: AIDifficulty) => void;
  onStartSoloMatch: () => void;
  onMeasureLiveRoomPings: () => Promise<PeerPingResult[]>;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  activeGame,
  onSwitchGame,
  playerName,
  onSaveName,
  muted,
  onToggleMute,
  onlineMode,
  setOnlineMode,
  roomCode,
  joinCodeInput,
  setJoinCodeInput,
  connectionStatus,
  joinStage,
  connectionError,
  opponentName,
  connectedPeersCount,
  roomRoster,
  localPlayerId,
  cricketTeamMode,
  onChangeCricketTeamMode,
  soccerTeamMode,
  onChangeSoccerTeamMode,
  dotsTeamMode,
  onChangeDotsTeamMode,
  bricksTeamMode,
  onChangeBricksTeamMode,
  ludoMode,
  onChangeLudoMode,
  sniper3dTeamMode,
  onChangeSniper3dTeamMode,
  cricketSlots,
  onTapCricketSlot,
  pendingSwapRequest,
  onRespondSwapRequest,
  swapStatusBanner,
  matchFormat,
  onChangeFormat,
  maxWickets,
  onChangeWickets,
  maxOvers,
  onChangeOvers,
  soccerTargetGoals,
  onChangeSoccerGoals,
  dotsGridSize,
  onChangeDotsGridSize,
  bricksWordLength,
  onChangeBricksWordLength,
  bricksWordRule,
  onChangeBricksWordRule,
  ludoPlayerCount,
  onChangeLudoPlayerCount,
  ludoTokensPerPlayer,
  onChangeLudoTokensPerPlayer,
  bingoRows,
  onChangeBingoRows,
  bingoCols,
  onChangeBingoCols,
  bingoPlayerCount,
  onChangeBingoPlayerCount,
  bingoTimerEnabled,
  onChangeBingoTimerEnabled,
  onCreateRoom,
  onJoinRoom,
  onReconnect,
  onLeaveRoom,
  onStartOnlineMatch,
  aiDifficulty,
  onChangeAiDifficulty,
  onStartSoloMatch,
  onMeasureLiveRoomPings,
}) => {
  const [editingName, setEditingName] = useState(!playerName.trim());
  const [nameDraft, setNameDraft] = useState(playerName);
  const [copied, setCopied] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const isCurrentGame2v2 =
    activeGame === 'cricket'
      ? cricketTeamMode === '2v2'
      : activeGame === 'soccer'
        ? soccerTeamMode === '2v2'
        : activeGame === 'dots'
          ? dotsTeamMode === '2v2'
          : activeGame === 'bricks'
            ? bricksTeamMode === '2v2'
            : activeGame === 'sniper3d'
              ? sniper3dTeamMode === '2v2'
              : activeGame === 'ludo'
                ? ludoMode === '2v2'
                : false;

  const bingoTotalNums = getBingoTotalNumbers(bingoRows, bingoCols);
  const bingoTargetLines = getBingoTargetLines(bingoRows, bingoCols);
  const bingoHasDiags = hasBingoDiagonals(bingoRows, bingoCols);

  const renderBingoConfigControls = (variant: 'online' | 'solo') => (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-xs font-medium text-slate-400">Grid Presets</p>
          <span className="font-mono text-[11px] font-bold text-cyan-300 tabular-nums">
            {bingoRows}×{bingoCols} · 1–{bingoTotalNums} · Win {bingoTargetLines}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {BINGO_GRID_PRESETS.map((preset) => {
            const active = bingoRows === preset.rows && bingoCols === preset.cols;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  onChangeBingoRows(preset.rows);
                  onChangeBingoCols(preset.cols);
                }}
                className={`min-h-[44px] rounded-xl border font-mono text-xs font-bold flex flex-col items-center justify-center transition-all cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/75 text-white shadow-[0_0_16px_-6px_rgba(34,211,238,0.5)]'
                    : variant === 'online'
                      ? 'bg-slate-900/90 border-white/10 text-slate-300 hover:border-white/25'
                      : 'bg-slate-950/65 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <span>{preset.label}</span>
                <span className="text-[10px] font-normal text-slate-400">
                  1–{getBingoTotalNumbers(preset.rows, preset.cols)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <p className="text-[11px] font-medium text-slate-400 mb-1">Rows (4–7)</p>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/70 border border-white/10">
            {BINGO_GRID_DIMS.map((d) => (
              <button
                key={`br-${d}`}
                type="button"
                onClick={() => onChangeBingoRows(d)}
                className={`min-h-[34px] rounded-lg font-mono text-xs font-bold cursor-pointer ${
                  bingoRows === d
                    ? 'bg-cyan-500/25 border border-cyan-400/70 text-cyan-100'
                    : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-medium text-slate-400 mb-1">Cols (4–7)</p>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/70 border border-white/10">
            {BINGO_GRID_DIMS.map((d) => (
              <button
                key={`bc-${d}`}
                type="button"
                onClick={() => onChangeBingoCols(d)}
                className={`min-h-[34px] rounded-lg font-mono text-xs font-bold cursor-pointer ${
                  bingoCols === d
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

      <div>
        <p className="text-[11px] font-medium text-slate-400 mb-1.5">
          Players (AI fills open seats)
        </p>
        <div className="grid grid-cols-3 gap-2">
          {BINGO_PLAYER_COUNTS.map((cnt) => (
            <button
              key={cnt}
              type="button"
              onClick={() => onChangeBingoPlayerCount(cnt)}
              className={`min-h-[42px] px-2 rounded-xl border text-xs font-bold flex flex-col items-center justify-center cursor-pointer transition-all ${
                bingoPlayerCount === cnt
                  ? 'bg-purple-500/22 border-purple-400/75 text-white'
                  : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
              }`}
            >
              <span className="font-mono">{cnt}P</span>
              <span className="text-[10px] font-normal text-slate-400">
                {cnt === 2 ? '1v1' : cnt === 3 ? '1v1v1' : 'FFA'}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-white/10 px-3 py-2">
        <span className="text-[11px] text-slate-300">
          {bingoHasDiags ? 'Rows · Cols · Diags' : 'Rows · Cols only'}
        </span>
        <button
          type="button"
          onClick={() => onChangeBingoTimerEnabled(!bingoTimerEnabled)}
          className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold cursor-pointer ${
            bingoTimerEnabled
              ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
              : 'bg-white/5 border-white/10 text-slate-400'
          }`}
        >
          15s Timer: {bingoTimerEnabled ? 'ON' : 'OFF'}
        </button>
      </div>
    </div>
  );

  const joinProgressLabel =
    connectionStatus === 'connected'
      ? joinStage === 'syncing'
        ? '3/3 Syncing Room Roster...'
        : `Connected to ${opponentName || 'Host'} — Waiting for Host to start...`
      : connectionStatus === 'disconnected'
        ? 'Disconnected'
        : connectionStatus === 'reconnecting'
          ? 'Reconnecting across network...'
          : joinStage === 'signaling'
            ? '1/3 Connecting to Signaling Cloud...'
            : joinStage === 'ice'
              ? '2/3 Linking via STUN/TURN...'
              : joinStage === 'syncing'
                ? '3/3 Syncing Room Roster...'
                : 'Connecting to Host...';

  const renderTeamModeSelector = (
    value: GameTeamMode,
    onChange: (mode: GameTeamMode) => void,
    variant: 'online' | 'solo'
  ) => (
    <div>
      <p className="text-xs font-medium text-slate-400 mb-2">Team Mode</p>
      <div
        className={`grid grid-cols-2 gap-2 p-1 rounded-xl border border-white/10 ${
          variant === 'online' ? 'bg-slate-900/90' : 'bg-slate-950/70'
        }`}
      >
        <button
          type="button"
          onClick={() => onChange('1v1')}
          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            value === '1v1'
              ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          1v1 Duel
        </button>
        <button
          type="button"
          onClick={() => onChange('2v2')}
          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            value === '2v2'
              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          2v2 Teams
        </button>
      </div>
      {variant === 'solo' && value === '2v2' && (
        <p className="text-[11px] text-cyan-300 mt-1.5 px-1">
          {playerName || 'You'} + AI Partner vs. AI Bot 1 + AI Bot 2
        </p>
      )}
    </div>
  );

  const renderCricketTeamSlots = (interactive: boolean) => {
    const teams: CricketTeamId[] = ['A', 'B'];
    const humanCount = cricketSlots.filter((s) => s.playerId !== null).length;
    const aiCount = Math.max(0, 4 - humanCount);

    return (
      <div className="rounded-xl bg-slate-900/75 border border-white/10 p-3 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-cyan-200">
            2v2 Team Lineup ({humanCount} {humanCount === 1 ? 'Human' : 'Humans'} · {aiCount} AI{' '}
            {aiCount === 1 ? 'Bot' : 'Bots'})
          </p>
          {interactive && (
            <span className="text-[10px] text-slate-400">
              Tap empty slot to move · Tap player to swap
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {teams.map((team) => {
            const teamSlots = cricketSlots
              .filter((s) => s.team === team)
              .sort((a, b) => a.slotIndex - b.slotIndex);
            const isTeamA = team === 'A';
            return (
              <div
                key={team}
                className={`rounded-xl border p-2.5 flex flex-col gap-1.5 ${
                  isTeamA
                    ? 'bg-cyan-500/8 border-cyan-400/30'
                    : 'bg-emerald-500/8 border-emerald-400/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold ${
                      isTeamA ? 'text-cyan-300' : 'text-emerald-300'
                    }`}
                  >
                    {activeGame === 'ludo'
                      ? isTeamA
                        ? 'Team A (Red & Yellow)'
                        : 'Team B (Green & Blue)'
                      : `Team ${team}`}
                  </span>
                  <span className="text-[10px] text-slate-400">2 Players</span>
                </div>
                {([0, 1] as const).map((slotIdx) => {
                  const slot = teamSlots.find((s) => s.slotIndex === slotIdx);
                  const isOccupied = Boolean(slot?.playerId);
                  const isMe = Boolean(slot?.playerId && slot.playerId === localPlayerId);
                  const ludoTag =
                    activeGame === 'ludo'
                      ? isTeamA
                        ? slotIdx === 0
                          ? 'Red'
                          : 'Yellow'
                        : slotIdx === 0
                          ? 'Green'
                          : 'Blue'
                      : null;
                  return (
                    <button
                      key={`${team}-${slotIdx}`}
                      type="button"
                      disabled={!interactive || isMe}
                      onClick={() => onTapCricketSlot(team, slotIdx)}
                      className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-all ${
                        isMe
                          ? 'bg-cyan-500/20 border-cyan-400/60 text-white cursor-default'
                          : isOccupied
                            ? 'bg-slate-950/75 hover:bg-slate-900 border-white/15 hover:border-amber-400/50 text-slate-100 cursor-pointer'
                            : 'bg-slate-950/40 hover:bg-slate-900/80 border-dashed border-white/20 hover:border-cyan-400/50 text-slate-400 cursor-pointer'
                      } disabled:opacity-90`}
                    >
                      <span className="text-xs font-semibold truncate">
                        {ludoTag ? `[${ludoTag}] ` : ''}
                        {isOccupied ? slot?.playerName : 'Empty (AI Bot)'}
                      </span>
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          isMe
                            ? 'text-cyan-200'
                            : isOccupied
                              ? 'text-amber-300'
                              : 'text-slate-500'
                        }`}
                      >
                        {isMe ? 'You' : isOccupied ? 'Swap' : 'Move Here'}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {swapStatusBanner && (
          <p className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-lg px-2.5 py-1.5">
            {swapStatusBanner}
          </p>
        )}
      </div>
    );
  };

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 16) || 'Player 1';
    setNameDraft(cleaned);
    onSaveName(cleaned);
    setEditingName(false);
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleShareChallenge = async () => {
    if (!roomCode) return;
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    const shareText = `${playerName || 'A friend'} challenged you to Hand Cricket Pro! Join Room Code: ${roomCode}`;
    const shareUrl = url.toString();

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Hand Cricket Pro Challenge',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported, fall through to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setSharedFeedback('Invite copied to clipboard!');
      window.setTimeout(() => setSharedFeedback(null), 2400);
    } catch {
      setSharedFeedback(`Room Code: ${roomCode}`);
      window.setTimeout(() => setSharedFeedback(null), 2400);
    }
  };

  const wicketOptions: WicketOption[] =
    matchFormat === 'limited' ? [1, 3, 5, 7] : [1, 3, 5];
  const oversOptions: OversOption[] = [2, 5, 7];

  return (
    <div className="min-h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overflow-y-auto">
      {/* Subtle Stadium Ambient Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/4 w-96 h-96 rounded-full bg-cyan-500/10 blur-[120px]" />
        <div className="absolute -bottom-32 right-1/4 w-96 h-96 rounded-full bg-emerald-500/10 blur-[120px]" />
      </div>

      {/* Top Header with Always-Accessible Game Switcher */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/8">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-cyan-500/25 to-emerald-500/20 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0 shadow-[0_0_20px_rgba(6,182,212,0.18)]">
            {activeGame === 'cricket' ? (
              <HandIcon value={6} className="w-4 h-4 sm:w-6 sm:h-6" />
            ) : activeGame === 'soccer' ? (
              <span className="text-base sm:text-lg" aria-hidden="true">⚽</span>
            ) : activeGame === 'dots' ? (
              <span className="text-base sm:text-lg" aria-hidden="true">🟦</span>
            ) : activeGame === 'bricks' ? (
              <span className="text-base sm:text-lg" aria-hidden="true">🧱</span>
            ) : activeGame === 'sniper3d' ? (
              <span className="text-base sm:text-lg" aria-hidden="true">🎯</span>
            ) : activeGame === 'bingo' ? (
              <span className="text-base sm:text-lg" aria-hidden="true">🔢</span>
            ) : (
              <span className="text-base sm:text-lg" aria-hidden="true">🎲</span>
            )}
          </div>
          <h1 className="font-display text-base sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
            Hand Cricket Pro
          </h1>
        </div>

        <div className="order-3 sm:order-2 w-full sm:w-auto flex justify-center">
          <GameSwitcherBar activeGame={activeGame} onSwitchGame={onSwitchGame} compact />
        </div>

        <div className="order-2 sm:order-3 flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowDiagnostics(true)}
            className="min-h-[40px] px-2 sm:px-3 rounded-xl bg-slate-900/70 border border-cyan-500/30 hover:border-cyan-400/60 text-cyan-200 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400" />
            <span>Ping / Test</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="min-h-[40px] px-2 sm:px-3 rounded-xl bg-slate-900/70 border border-white/10 hover:border-cyan-400/40 text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-1 sm:gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <HelpCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400" />
            <span>Rules</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[40px] min-w-[38px] sm:min-w-[40px] rounded-xl bg-slate-900/70 border border-white/10 hover:border-cyan-400/40 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 flex flex-col gap-5">
        {/* Player Profile Setup Card */}
        <section className="rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-slate-800 border border-cyan-400/30 flex items-center justify-center font-display text-lg font-bold text-cyan-300 shrink-0">
              {(playerName || 'P').slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-400">Your Player Name</p>
              {editingName ? (
                <form onSubmit={handleNameSubmit} className="mt-1 flex items-center gap-2">
                  <input
                    type="text"
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    placeholder="Enter your name"
                    maxLength={16}
                    autoFocus
                    className="h-11 px-3 rounded-xl bg-slate-950/90 border border-cyan-500/50 text-sm font-medium text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/40 w-44 sm:w-56"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer shrink-0"
                  >
                    Save
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2.5 mt-0.5">
                  <p className="font-display text-lg font-bold text-white truncate">
                    {playerName || 'Player 1'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setNameDraft(playerName);
                      setEditingName(true);
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-cyan-300 flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span>Zero-Backend WebRTC</span>
            <span aria-hidden="true">·</span>
            <span>0–6 Classic Rules</span>
          </div>
        </section>

        {/* 7-Game Arcade Hub Selector Grid (with dark glassmorphism Bingo Pro card) */}
        <section
          aria-label="Arcade Games"
          className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5"
        >
          {(
            [
              { id: 'cricket', icon: '🏏', title: 'Hand Cricket', badge: '1v1 / 2v2', accent: 'cyan' },
              { id: 'soccer', icon: '⚽', title: 'Flick Soccer', badge: '1v1 / 2v2', accent: 'emerald' },
              { id: 'dots', icon: '🟦', title: 'Dots & Boxes', badge: '1v1 / 2v2', accent: 'sky' },
              { id: 'bricks', icon: '🧱', title: 'Word Bricks', badge: '1v1 / 2v2', accent: 'amber' },
              { id: 'ludo', icon: '🎲', title: 'Ludo', badge: '2–4P', accent: 'rose' },
              { id: 'sniper3d', icon: '🎯', title: 'Wall Sniper 3D', badge: '1v1 / 2v2', accent: 'purple' },
              { id: 'bingo', icon: '🔢', title: 'Bingo Pro', badge: '2–4P • Custom Grid', accent: 'bingo' },
            ] as const
          ).map((g) => {
            const selected = activeGame === g.id;
            const isBingo = g.id === 'bingo';
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSwitchGame(g.id)}
                className={`rounded-2xl p-2.5 text-left border backdrop-blur-xl transition-all cursor-pointer flex flex-col gap-1 min-w-0 ${
                  selected
                    ? isBingo
                      ? 'bg-gradient-to-br from-cyan-500/22 via-slate-900/75 to-purple-500/22 border-cyan-300/80 shadow-[0_0_24px_-6px_rgba(34,211,238,0.5)]'
                      : 'bg-slate-800/80 border-cyan-400/70 shadow-[0_0_20px_-8px_rgba(34,211,238,0.45)]'
                    : isBingo
                      ? 'bg-gradient-to-br from-slate-900/75 to-purple-950/45 border-cyan-400/30 hover:border-cyan-300/70'
                      : 'bg-slate-900/55 border-white/10 hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-lg" aria-hidden="true">{g.icon}</span>
                  {selected && (
                    <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
                  )}
                </div>
                <span className="text-xs font-extrabold text-white truncate">
                  {g.title}
                </span>
                <span
                  className={`text-[10px] font-semibold truncate ${
                    isBingo ? 'text-cyan-200' : 'text-slate-400'
                  }`}
                >
                  {g.badge}
                </span>
              </button>
            );
          })}
        </section>

        {/* Two-Column Mode Grid on Desktop, Clean Stack on Mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Card 1: Play Online 1v1 (PeerJS) */}
          <section className="lg:col-span-7 rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-cyan-500/25 shadow-[0_0_35px_rgba(6,182,212,0.07)] p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-cyan-300 text-xs font-semibold tracking-wide">
                    <Users className="w-4 h-4" />
                    <span>
                      {activeGame === 'bingo'
                        ? 'Online 2–4P Bingo Pro · Strict Privacy'
                        : activeGame === 'ludo'
                          ? ludoMode === '2v2'
                            ? 'Online 2v2 Team Ludo & Chat'
                            : 'Online 2–4P Ludo & Group Chat'
                          : isCurrentGame2v2
                            ? 'Online 2v2 Teams & Group Chat'
                            : 'Online 1v1 Multiplayer'}
                    </span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white mt-1">
                    {activeGame === 'bingo' || activeGame === 'ludo' || isCurrentGame2v2
                      ? 'Play With Friends'
                      : 'Play With a Friend'}
                  </h2>
                  <p className="text-sm text-slate-300 mt-1 leading-relaxed">
                    {activeGame === 'bingo'
                      ? 'Arrange your private grid while opponents stay hidden. Empty seats auto-fill with smart AI Bots.'
                      : isCurrentGame2v2
                        ? 'Up to 4 friends can join Team A vs Team B—empty team slots auto-fill with AI Bots.'
                        : activeGame === 'ludo'
                          ? 'Up to 4 friends can join your 5-letter room—empty Ludo seats auto-fill with AI Bots.'
                          : 'Create a private 5-letter room or join a friend over real-time P2P with live chat.'}
                  </p>
                </div>
              </div>

              {/* Mode Switcher when not actively inside a room */}
              {onlineMode === 'none' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onCreateRoom}
                    className="min-h-[56px] px-5 py-3.5 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(6,182,212,0.28)] active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Zap className="w-4 h-4" />
                    <span>Create Room</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlineMode('join')}
                    className="min-h-[56px] px-5 py-3.5 rounded-xl bg-slate-800/90 hover:bg-slate-800 border border-white/15 hover:border-cyan-400/50 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Swords className="w-4 h-4 text-cyan-400" />
                    <span>Join With Code</span>
                  </button>
                </div>
              )}

              {/* Create Room Staging View */}
              {onlineMode === 'create' && (
                <div className="rounded-xl bg-slate-950/70 border border-white/10 p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {connectionStatus === 'connected' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                          <Wifi className="w-3.5 h-3.5" />
                          <span>Connected</span>
                        </span>
                      ) : connectionStatus === 'disconnected' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-400">
                          <span className="w-2 h-2 rounded-full bg-rose-400" />
                          <WifiOff className="w-3.5 h-3.5" />
                          <span>Disconnected</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                          <Wifi className="w-3.5 h-3.5" />
                          <span>Waiting for opponent...</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      Cancel Room
                    </button>
                  </div>

                  {/* Room Code Display */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/80 border border-cyan-500/25 rounded-xl p-3.5">
                    <div>
                      <p className="text-xs text-slate-400 font-medium">Room Code</p>
                      <p className="font-mono text-3xl font-bold tracking-[0.22em] text-cyan-300 tabular-nums mt-0.5">
                        {roomCode}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-cyan-400" />}
                        <span>{copied ? 'Copied' : 'Copy Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleShareChallenge}
                        className="min-h-[44px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Share2 className="w-4 h-4" />
                        <span>Share Challenge</span>
                      </button>
                    </div>
                  </div>

                  {sharedFeedback && (
                    <p className="text-xs text-emerald-400 font-medium">{sharedFeedback}</p>
                  )}

                  {/* Host Match Settings */}
                  {activeGame === 'cricket' ? (
                    <div className="flex flex-col gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">Team Mode</p>
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                          <button
                            type="button"
                            onClick={() => onChangeCricketTeamMode('1v1')}
                            className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              cricketTeamMode === '1v1'
                                ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            1v1 Duel
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeCricketTeamMode('2v2')}
                            className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              cricketTeamMode === '2v2'
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            2v2 Teams
                          </button>
                        </div>
                      </div>

                      {cricketTeamMode === '2v2' && renderCricketTeamSlots(true)}

                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">Match Format</p>
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                          <button
                            type="button"
                            onClick={() => onChangeFormat('unlimited')}
                            className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              matchFormat === 'unlimited'
                                ? 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Unlimited Overs
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeFormat('limited')}
                            className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              matchFormat === 'limited'
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Limited Overs
                          </button>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">Wickets per Innings</p>
                        <div
                          className={`grid gap-2 ${
                            matchFormat === 'limited' ? 'grid-cols-4' : 'grid-cols-3'
                          }`}
                        >
                          {wicketOptions.map((w) => (
                            <button
                              key={w}
                              type="button"
                              onClick={() => onChangeWickets(w)}
                              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                                maxWickets === w
                                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-[0_0_16px_rgba(6,182,212,0.18)]'
                                  : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              {w} {w === 1 ? 'Wkt' : 'Wkts'}
                            </button>
                          ))}
                        </div>
                      </div>

                      {matchFormat === 'limited' && (
                        <div>
                          <p className="text-xs font-medium text-slate-400 mb-2">
                            Overs per Innings (Tie = 1-Over Super Over)
                          </p>
                          <div className="grid grid-cols-3 gap-2">
                            {oversOptions.map((ov) => (
                              <button
                                key={ov}
                                type="button"
                                onClick={() => onChangeOvers(ov)}
                                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                                  maxOvers === ov
                                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                    : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                                }`}
                              >
                                {ov} Overs ({ov * 6}b)
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : activeGame === 'soccer' ? (
                    <div className="flex flex-col gap-3">
                      {renderTeamModeSelector(soccerTeamMode, onChangeSoccerTeamMode, 'online')}
                      {soccerTeamMode === '2v2' && renderCricketTeamSlots(true)}
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">
                          Flick Soccer Match Target
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {([3, 5] as SoccerTargetGoals[]).map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => onChangeSoccerGoals(g)}
                              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                                soccerTargetGoals === g
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                  : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              First to {g} Goals
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : activeGame === 'dots' ? (
                    <div className="flex flex-col gap-3">
                      {renderTeamModeSelector(dotsTeamMode, onChangeDotsTeamMode, 'online')}
                      {dotsTeamMode === '2v2' && renderCricketTeamSlots(true)}
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">
                          Dots &amp; Boxes Grid Size (Boxes)
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {([5, 7, 8, 10] as DotsGridSize[]).map((size) => (
                            <button
                              key={size}
                              type="button"
                              onClick={() => onChangeDotsGridSize(size)}
                              className={`min-h-[46px] px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                                dotsGridSize === size
                                  ? 'bg-sky-500/20 border-sky-400 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.16)]'
                                  : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <span>{size}×{size}</span>
                              <span className="text-[10px] text-slate-400 font-normal">
                                {size * size} sq
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : activeGame === 'bricks' ? (
                    <div className="flex flex-col gap-3">
                      {renderTeamModeSelector(bricksTeamMode, onChangeBricksTeamMode, 'online')}
                      {bricksTeamMode === '2v2' && renderCricketTeamSlots(true)}
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">
                          Word Length (Hidden Bricks)
                        </p>
                        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                          {([4, 5, 6, 7, 8] as WordLength[]).map((len) => (
                            <button
                              key={len}
                              type="button"
                              onClick={() => onChangeBricksWordLength(len)}
                              className={`min-h-[44px] px-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                                bricksWordLength === len
                                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.16)]'
                                  : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                              }`}
                            >
                              <span>{len}</span>
                              <span className="text-[10px] text-slate-400 font-normal">Letters</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">Word Validation Rule</p>
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                          <button
                            type="button"
                            onClick={() => onChangeBricksWordRule('dictionary')}
                            className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              bricksWordRule === 'dictionary'
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Valid Dictionary Only
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeBricksWordRule('freestyle')}
                            className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              bricksWordRule === 'freestyle'
                                ? 'bg-amber-500/20 border border-amber-400/50 text-amber-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Freestyle
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : activeGame === 'sniper3d' ? (
                    <div className="flex flex-col gap-3">
                      {renderTeamModeSelector(sniper3dTeamMode, onChangeSniper3dTeamMode, 'online')}
                      {sniper3dTeamMode === '2v2' && renderCricketTeamSlots(true)}
                      <div className="rounded-xl bg-slate-900/75 border border-purple-400/25 p-3 text-xs text-slate-300 flex items-center justify-between gap-2">
                        <span>3D Tactical Cover Shooter · 2 HP</span>
                        <span className="font-mono text-cyan-300 font-semibold">24-Brick Walls</span>
                      </div>
                    </div>
                  ) : activeGame === 'bingo' ? (
                    renderBingoConfigControls('online')
                  ) : (
                    <div className="flex flex-col gap-3">
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">Ludo Mode</p>
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                          <button
                            type="button"
                            onClick={() => onChangeLudoMode('ffa')}
                            className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              ludoMode === 'ffa'
                                ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Free-For-All
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeLudoMode('2v2')}
                            className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              ludoMode === '2v2'
                                ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            2v2 Teams
                          </button>
                        </div>
                      </div>

                      {ludoMode === '2v2' ? (
                        renderCricketTeamSlots(true)
                      ) : (
                        <div>
                          <p className="text-xs font-medium text-slate-400 mb-2">
                            Ludo Player Count (Empty Seats Auto-Fill AI Bots)
                          </p>
                          <div className="grid grid-cols-3 gap-2">
                            {([2, 3, 4] as LudoPlayerCount[]).map((count) => {
                              const disabled = count < Math.min(4, 1 + connectedPeersCount);
                              return (
                                <button
                                  key={count}
                                  type="button"
                                  disabled={disabled}
                                  onClick={() => onChangeLudoPlayerCount(count)}
                                  className={`min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                    ludoPlayerCount === count
                                      ? 'bg-rose-500/20 border-rose-400 text-rose-200 shadow-[0_0_16px_rgba(244,63,94,0.16)]'
                                      : 'bg-slate-900/70 border-white/10 text-slate-300 hover:border-white/25'
                                  }`}
                                >
                                  {count} Players
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-2">Tokens per Player</p>
                        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-900/90 border border-white/10">
                          <button
                            type="button"
                            onClick={() => onChangeLudoTokensPerPlayer(4)}
                            className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              ludoTokensPerPlayer === 4
                                ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Classic 4 Tokens
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeLudoTokensPerPlayer(2)}
                            className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                              ludoTokensPerPlayer === 2
                                ? 'bg-amber-500/20 border border-amber-400/50 text-amber-200'
                                : 'text-slate-400 hover:text-white border border-transparent'
                            }`}
                          >
                            Quick 2 Tokens
                          </button>
                        </div>
                      </div>

                      {/* 4-Color Seat Roster Preview (FFA) */}
                      {ludoMode === 'ffa' && (
                        <div>
                          <p className="text-xs font-medium text-slate-400 mb-1.5">
                            Seat Assignment ({1 + connectedPeersCount}/{Math.max(ludoPlayerCount, 1 + connectedPeersCount)} Humans)
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(roomRoster.length > 0
                              ? roomRoster
                              : buildRoomRoster(
                                  [{ id: 'host', name: playerName || 'Host', isHost: true }],
                                  ludoPlayerCount
                                )
                            ).map((seat) => {
                              const meta = LUDO_COLOR_META[seat.color];
                              return (
                                <div
                                  key={seat.color}
                                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-xs"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{ backgroundColor: meta.hex }}
                                    />
                                    <span className="font-semibold text-white truncate">
                                      {seat.name}
                                    </span>
                                  </div>
                                  <span
                                    className={`text-[10px] font-semibold shrink-0 ${
                                      seat.isAI ? 'text-slate-400' : 'text-emerald-300'
                                    }`}
                                  >
                                    {seat.isAI ? 'AI Bot' : seat.isHost ? 'Host' : 'Joined'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {connectionError && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                      <span>{connectionError}</span>
                      <button
                        type="button"
                        onClick={onReconnect}
                        className="min-h-[36px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold text-rose-100 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry Connection</span>
                      </button>
                    </div>
                  )}

                  {/* Start Match CTA once Guest connects (or anytime in Ludo / 2v2 Teams so empty seats auto-fill with AI Bots) */}
                  {activeGame === 'ludo' || isCurrentGame2v2 || opponentName ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
                      <div>
                        <p className="text-xs text-slate-400">
                          {connectedPeersCount > 0
                            ? `${connectedPeersCount} ${connectedPeersCount === 1 ? 'Friend' : 'Friends'} Connected`
                            : 'Share Code or Start with AI Fill'}
                        </p>
                        <p className="text-sm font-bold text-emerald-300">
                          {isCurrentGame2v2
                            ? `${1 + connectedPeersCount} Human · ${Math.max(0, 4 - (1 + connectedPeersCount))} AI Fill`
                            : activeGame === 'ludo'
                              ? `${1 + connectedPeersCount} Human · ${Math.max(0, ludoPlayerCount - (1 + connectedPeersCount))} AI ${
                                  Math.max(0, ludoPlayerCount - (1 + connectedPeersCount)) === 1
                                    ? 'Bot'
                                    : 'Bots'
                                }`
                              : opponentName}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onStartOnlineMatch}
                        className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.28)] cursor-pointer"
                      >
                        <span>
                          {activeGame === 'cricket'
                            ? cricketTeamMode === '2v2'
                              ? 'Start 2v2 Live Toss'
                              : 'Start Live Toss'
                            : activeGame === 'soccer'
                              ? soccerTeamMode === '2v2'
                                ? 'Kick Off 2v2 Soccer'
                                : 'Kick Off Flick Soccer'
                              : activeGame === 'dots'
                                ? dotsTeamMode === '2v2'
                                  ? 'Start 2v2 Dots & Boxes'
                                  : 'Start Dots & Boxes'
                                : activeGame === 'bricks'
                                  ? bricksTeamMode === '2v2'
                                    ? 'Start 2v2 Word Bricks'
                                    : 'Start Word Bricks'
                                  : activeGame === 'sniper3d'
                                    ? sniper3dTeamMode === '2v2'
                                      ? 'Deploy 2v2 Sniper 3D'
                                      : 'Deploy Sniper 3D'
                                    : activeGame === 'bingo'
                                      ? `Start ${bingoRows}×${bingoCols} Bingo Pro`
                                      : ludoMode === '2v2'
                                        ? 'Start 2v2 Ludo'
                                        : 'Start Ludo Match'}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Share the 5-letter code with your friend to unlock the 1v1 match start button.
                    </p>
                  )}
                </div>
              )}

              {/* Join Room View */}
              {onlineMode === 'join' && (
                <div className="rounded-xl bg-slate-950/70 border border-white/10 p-4 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-white">Enter 5-Character Room Code</p>
                    <button
                      type="button"
                      onClick={onLeaveRoom}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      Back
                    </button>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onJoinRoom();
                    }}
                    className="flex flex-col sm:flex-row gap-2.5"
                  >
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) =>
                        setJoinCodeInput(
                          e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5)
                        )
                      }
                      placeholder="E.G. K7M4P"
                      maxLength={5}
                      autoCapitalize="characters"
                      autoComplete="off"
                      className="h-12 flex-1 px-4 rounded-xl bg-slate-900 border border-white/15 focus:border-cyan-400 font-mono text-xl font-bold tracking-[0.26em] text-center sm:text-left text-cyan-200 placeholder:text-slate-600 placeholder:tracking-normal placeholder:text-sm focus:outline-none uppercase"
                    />
                    <button
                      type="submit"
                      disabled={joinCodeInput.length !== 5 || connectionStatus === 'connecting'}
                      className="min-h-[48px] px-6 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 disabled:pointer-events-none text-slate-950 font-bold text-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {connectionStatus === 'connecting' ? 'Connecting...' : 'Join Match'}
                    </button>
                  </form>

                  {connectionStatus !== 'idle' && (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-semibold ${
                          connectionStatus === 'connected'
                            ? 'text-emerald-400'
                            : connectionStatus === 'disconnected'
                              ? 'text-rose-400'
                              : 'text-cyan-300'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full ${
                            connectionStatus === 'connected'
                              ? 'bg-emerald-400'
                              : connectionStatus === 'disconnected'
                                ? 'bg-rose-400'
                                : 'bg-cyan-400 animate-pulse'
                          }`}
                        />
                        {joinProgressLabel}
                      </span>

                      {(connectionStatus === 'disconnected' || connectionStatus === 'reconnecting') && (
                        <button
                          type="button"
                          onClick={onReconnect}
                          className="min-h-[36px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry Connection</span>
                        </button>
                      )}
                    </div>
                  )}

                  {connectionStatus === 'connected' && (
                    <div className="flex flex-col gap-2">
                      <div className="rounded-xl bg-slate-900/80 border border-white/10 px-3 py-2 text-xs text-slate-300 flex items-center justify-between gap-2">
                        <span className="text-slate-400">
                          {activeGame === 'cricket'
                            ? cricketTeamMode === '2v2'
                              ? '2v2 Cricket Format'
                              : 'Cricket Format'
                            : activeGame === 'soccer'
                              ? soccerTeamMode === '2v2'
                                ? '2v2 Flick Soccer'
                                : 'Flick Soccer Target'
                              : activeGame === 'dots'
                                ? dotsTeamMode === '2v2'
                                  ? '2v2 Dots & Boxes'
                                  : 'Dots & Boxes Grid'
                                : activeGame === 'bricks'
                                  ? bricksTeamMode === '2v2'
                                    ? '2v2 Word Bricks'
                                    : 'Word Bricks Mode'
                                  : activeGame === 'sniper3d'
                                    ? sniper3dTeamMode === '2v2'
                                      ? '2v2 Wall Sniper 3D'
                                      : '1v1 Wall Sniper 3D'
                                    : activeGame === 'bingo'
                                      ? 'Bingo Pro (Custom Grid)'
                                      : ludoMode === '2v2'
                                        ? '2v2 Team Ludo'
                                        : 'Ludo Setup'}
                        </span>
                        <span className="font-semibold text-cyan-200">
                          {activeGame === 'cricket'
                            ? `${cricketTeamMode.toUpperCase()} · ${
                                matchFormat === 'unlimited'
                                  ? `Unlimited · ${maxWickets} ${maxWickets === 1 ? 'Wkt' : 'Wkts'}`
                                  : `${maxOvers} Overs · ${maxWickets} ${maxWickets === 1 ? 'Wkt' : 'Wkts'}`
                              }`
                            : activeGame === 'soccer'
                              ? `${soccerTeamMode === '2v2' ? '2v2 · ' : ''}First to ${soccerTargetGoals} Goals`
                              : activeGame === 'dots'
                                ? `${dotsTeamMode === '2v2' ? '2v2 · ' : ''}${dotsGridSize}×${dotsGridSize} (${dotsGridSize * dotsGridSize} sq)`
                                : activeGame === 'bricks'
                                  ? `${bricksTeamMode === '2v2' ? '2v2 · ' : ''}${bricksWordLength} Letters · ${bricksWordRule === 'dictionary' ? 'Dictionary' : 'Freestyle'}`
                                  : activeGame === 'sniper3d'
                                    ? `${sniper3dTeamMode.toUpperCase()} · 2 HP · Destructible Walls`
                                    : activeGame === 'bingo'
                                      ? `${bingoPlayerCount}P · ${bingoRows}×${bingoCols} (1–${bingoTotalNums}) · Win ${bingoTargetLines}`
                                      : ludoMode === '2v2'
                                        ? `2v2 Teams · ${ludoTokensPerPlayer} Tokens`
                                        : `${ludoPlayerCount} Players · ${ludoTokensPerPlayer} Tokens`}
                        </span>
                      </div>
                      {isCurrentGame2v2 && renderCricketTeamSlots(true)}
                      {activeGame === 'ludo' && ludoMode === 'ffa' && roomRoster.length > 0 && (
                        <div className="grid grid-cols-2 gap-1.5">
                          {roomRoster.map((seat) => {
                            const meta = LUDO_COLOR_META[seat.color];
                            return (
                              <div
                                key={seat.color}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-xs"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: meta.hex }}
                                  />
                                  <span className="font-semibold text-white truncate">
                                    {seat.name}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold shrink-0 ${
                                    seat.isAI ? 'text-slate-400' : 'text-emerald-300'
                                  }`}
                                >
                                  {seat.isAI ? 'AI' : seat.isHost ? 'Host' : 'Player'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {connectionError && (
                    <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                      {connectionError}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-400 pt-2 border-t border-white/8">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>STUN + TURN relay ICE enabled for cross-network 4G/5G & strict NAT play</span>
            </div>
          </section>

          {/* Card 2: Solo vs. Smart AI */}
          <section className="lg:col-span-5 rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-emerald-500/20 p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-4">
              <div>
                <div className="flex items-center gap-2 text-emerald-300 text-xs font-semibold tracking-wide">
                  <Sparkles className="w-4 h-4" />
                  <span>Offline Practice & Challenge</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-white mt-1">
                  Solo vs. Smart AI
                </h2>
                <p className="text-sm text-slate-300 mt-1 leading-relaxed">
                  Play an instant match against a pattern-adaptive AI that reads your habits.
                </p>
              </div>

              {/* AI Difficulty Toggle */}
              <div>
                <p className="text-xs font-medium text-slate-400 mb-2">AI Difficulty</p>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                  <button
                    type="button"
                    onClick={() => onChangeAiDifficulty('casual')}
                    className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                      aiDifficulty === 'casual'
                        ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    Casual
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeAiDifficulty('pro')}
                    className={`min-h-[44px] rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                      aiDifficulty === 'pro'
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    Pro Adaptive
                  </button>
                </div>
              </div>

              {activeGame === 'cricket' ? (
                <>
                  {/* Team Mode Selector (1v1 vs 2v2) */}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Team Mode</p>
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                      <button
                        type="button"
                        onClick={() => onChangeCricketTeamMode('1v1')}
                        className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                          cricketTeamMode === '1v1'
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        1v1 Duel
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeCricketTeamMode('2v2')}
                        className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                          cricketTeamMode === '2v2'
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        2v2 Teams
                      </button>
                    </div>
                    {cricketTeamMode === '2v2' && (
                      <p className="text-[11px] text-cyan-300 mt-1.5 px-1">
                        {playerName || 'You'} + AI Partner vs. AI Bot 1 + AI Bot 2
                      </p>
                    )}
                  </div>

                  {/* Format Selector */}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Match Format</p>
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                      <button
                        type="button"
                        onClick={() => onChangeFormat('unlimited')}
                        className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                          matchFormat === 'unlimited'
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Unlimited Overs
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeFormat('limited')}
                        className={`min-h-[44px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                          matchFormat === 'limited'
                            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Limited Overs
                      </button>
                    </div>
                  </div>

                  {/* Wickets Selector */}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Match Wickets</p>
                    <div
                      className={`grid gap-2 ${
                        matchFormat === 'limited' ? 'grid-cols-4' : 'grid-cols-3'
                      }`}
                    >
                      {wicketOptions.map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => onChangeWickets(w)}
                          className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                            maxWickets === w
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {w} {w === 1 ? 'Wkt' : 'Wkts'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Overs Selector (Limited Overs only) */}
                  {matchFormat === 'limited' && (
                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-2">
                        Overs per Innings (Tie = Super Over)
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {oversOptions.map((ov) => (
                          <button
                            key={ov}
                            type="button"
                            onClick={() => onChangeOvers(ov)}
                            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                              maxOvers === ov
                                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                                : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            {ov} Overs
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : activeGame === 'soccer' ? (
                <div className="flex flex-col gap-3">
                  {renderTeamModeSelector(soccerTeamMode, onChangeSoccerTeamMode, 'solo')}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Target Goals</p>
                    <div className="grid grid-cols-2 gap-2">
                      {([3, 5] as SoccerTargetGoals[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => onChangeSoccerGoals(g)}
                          className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                            soccerTargetGoals === g
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          First to {g} Goals
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activeGame === 'dots' ? (
                <div className="flex flex-col gap-3">
                  {renderTeamModeSelector(dotsTeamMode, onChangeDotsTeamMode, 'solo')}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Grid Size (Boxes)</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {([5, 7, 8, 10] as DotsGridSize[]).map((size) => (
                        <button
                          key={size}
                          type="button"
                          onClick={() => onChangeDotsGridSize(size)}
                          className={`min-h-[46px] px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                            dotsGridSize === size
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                              : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span>{size}×{size}</span>
                          <span className="text-[10px] text-slate-400 font-normal">
                            {size * size} sq
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : activeGame === 'bricks' ? (
                <div className="flex flex-col gap-3">
                  {renderTeamModeSelector(bricksTeamMode, onChangeBricksTeamMode, 'solo')}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Word Length</p>
                    <div className="grid grid-cols-5 gap-1.5">
                      {([4, 5, 6, 7, 8] as WordLength[]).map((len) => (
                        <button
                          key={len}
                          type="button"
                          onClick={() => onChangeBricksWordLength(len)}
                          className={`min-h-[44px] px-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                            bricksWordLength === len
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          <span>{len}</span>
                          <span className="text-[10px] text-slate-400 font-normal">Letters</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Word Rule</p>
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                      <button
                        type="button"
                        onClick={() => onChangeBricksWordRule('dictionary')}
                        className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          bricksWordRule === 'dictionary'
                            ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Valid Dictionary Only
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeBricksWordRule('freestyle')}
                        className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          bricksWordRule === 'freestyle'
                            ? 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Freestyle
                      </button>
                    </div>
                  </div>
                </div>
              ) : activeGame === 'sniper3d' ? (
                <div className="flex flex-col gap-3">
                  {renderTeamModeSelector(sniper3dTeamMode, onChangeSniper3dTeamMode, 'solo')}
                  <div className="rounded-xl bg-slate-950/70 border border-purple-400/25 p-3 text-xs text-slate-300 space-y-1">
                    <p className="font-semibold text-cyan-300">3D Tactical Cover Shooter</p>
                    <p className="text-slate-400">
                      5s Move &amp; Hide behind 24 destructible bricks, then sniper aim &amp; breach through blasted wall gaps (2 HP).
                    </p>
                  </div>
                </div>
              ) : activeGame === 'bingo' ? (
                renderBingoConfigControls('solo')
              ) : (
                <div className="flex flex-col gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Ludo Mode</p>
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                      <button
                        type="button"
                        onClick={() => onChangeLudoMode('ffa')}
                        className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          ludoMode === 'ffa'
                            ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Free-For-All
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeLudoMode('2v2')}
                        className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          ludoMode === '2v2'
                            ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        2v2 Teams
                      </button>
                    </div>
                    {ludoMode === '2v2' && (
                      <p className="text-[11px] text-cyan-300 mt-1.5 px-1">
                        Team A (Red {playerName || 'You'} + Yellow AI) vs Team B (Green + Blue AI)
                      </p>
                    )}
                  </div>

                  {ludoMode === 'ffa' && (
                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-2">
                        Players (1 You + {ludoPlayerCount - 1} AI Bots)
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {([2, 3, 4] as LudoPlayerCount[]).map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() => onChangeLudoPlayerCount(count)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                              ludoPlayerCount === count
                                ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                                : 'bg-slate-950/60 border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <span>{count} Players</span>
                            <span className="text-[10px] text-slate-400 font-normal">
                              {count - 1} AI {count - 1 === 1 ? 'Bot' : 'Bots'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Tokens per Player</p>
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-950/70 border border-white/10">
                      <button
                        type="button"
                        onClick={() => onChangeLudoTokensPerPlayer(4)}
                        className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          ludoTokensPerPlayer === 4
                            ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Classic 4 Tokens
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeLudoTokensPerPlayer(2)}
                        className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          ludoTokensPerPlayer === 2
                            ? 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        Quick 2 Tokens
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onStartSoloMatch}
              className="min-h-[54px] w-full px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.24)] active:scale-[0.98] transition-all cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>
                {activeGame === 'cricket'
                  ? cricketTeamMode === '2v2'
                    ? 'Play Solo 2v2 Cricket'
                    : 'Play Solo Cricket'
                  : activeGame === 'soccer'
                    ? soccerTeamMode === '2v2'
                      ? 'Play Solo 2v2 Soccer'
                      : 'Play Flick Soccer AI'
                    : activeGame === 'dots'
                      ? dotsTeamMode === '2v2'
                        ? 'Play Solo 2v2 Dots'
                        : 'Play Dots & Boxes AI'
                      : activeGame === 'bricks'
                        ? bricksTeamMode === '2v2'
                          ? 'Play Solo 2v2 Bricks'
                          : 'Play Word Bricks AI'
                        : activeGame === 'sniper3d'
                          ? sniper3dTeamMode === '2v2'
                            ? 'Deploy Solo 2v2 Sniper 3D'
                            : 'Deploy Sniper 3D AI'
                          : activeGame === 'bingo'
                            ? `Play Solo ${bingoRows}×${bingoCols} Bingo Pro`
                            : ludoMode === '2v2'
                              ? 'Play Solo 2v2 Ludo'
                              : 'Play Solo Ludo'}
              </span>
            </button>
          </section>
        </div>
      </main>

      {/* Rules Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Game Rules"
        >
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">
                {activeGame === 'cricket'
                  ? 'Hand Cricket Rules (0–6)'
                  : activeGame === 'soccer'
                    ? 'Flick Soccer Rules'
                    : activeGame === 'dots'
                      ? 'Dots & Boxes Rules'
                      : activeGame === 'bricks'
                        ? 'Word Bricks Rules'
                        : activeGame === 'sniper3d'
                          ? 'Wall Sniper 3D Rules'
                          : activeGame === 'bingo'
                            ? 'Bingo Pro Rules (Custom Grid)'
                            : 'Ludo Rules (2–4 Players)'}
              </h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                aria-label="Close rules"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {activeGame === 'cricket' ? (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-white">1. Secret Simultaneous Pick:</strong> Every ball, both the Batter and Bowler secretly tap a number from <span className="font-mono text-cyan-300">0</span> to <span className="font-mono text-cyan-300">6</span>. Choices stay hidden until both lock in.
                </p>
                <p>
                  <strong className="text-rose-400">2. Same Number = OUT!</strong> If both players reveal the exact same number (including <span className="font-mono">0</span> vs <span className="font-mono">0</span>), the Batter loses a wicket.
                </p>
                <p>
                  <strong className="text-amber-300">3. Batter 0 vs Bowler 1–6:</strong> The Batter steals and scores the <span className="font-semibold text-white">Bowler&apos;s number</span> (<span className="font-mono">+1</span> to <span className="font-mono">+6</span> runs)!
                </p>
                <p>
                  <strong className="text-emerald-400">4. Different Numbers (Batter 1–6):</strong> The Batter scores their own chosen number of runs (<span className="font-mono">1</span> to <span className="font-mono">6</span>).
                </p>
                <p>
                  <strong className="text-cyan-300">5. Limited Overs &amp; Super Over:</strong> In Limited Overs mode, innings end when all wickets fall or overs finish. Ties trigger a 1-Over, 1-Wicket Sudden Death Super Over!
                </p>
                <p>
                  <strong className="text-purple-300">6. 2v2 Team Mode:</strong> Play Team A vs Team B with odd-run (<span className="font-mono">1, 3, 5</span>) &amp; 6-ball over strike rotation, plus AI Teammate auto-fill!
                </p>
              </div>
            ) : activeGame === 'soccer' ? (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-white">1. Alternating Turns:</strong> Players take turns shooting 1 puck at a time with a 15-second turn clock.
                </p>
                <p>
                  <strong className="text-cyan-300">2. Drag to Aim &amp; Power:</strong> Touch and drag backward on any of your 5 pucks to aim the trajectory arrow and set shot power, then release to strike.
                </p>
                <p>
                  <strong className="text-emerald-400">3. Score Goals:</strong> Knock the white match ball into your opponent&apos;s recessed goal net at the top of your pitch.
                </p>
                <p>
                  <strong className="text-amber-300">4. First to 3 or 5 Wins:</strong> After each goal, pucks reset to kickoff formation and the conceding player gets kickoff!
                </p>
              </div>
            ) : activeGame === 'dots' ? (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-white">1. Tap or Swipe Lines:</strong> Take turns drawing one horizontal or vertical line between two adjacent dots—either tap the slot directly or swipe from dot to dot.
                </p>
                <p>
                  <strong className="text-cyan-300">2. Claim Squares (+1 pt):</strong> Drawing the 4th side of any 1×1 box fills it with your color and stamps your initials inside. Double-box lines score +2!
                </p>
                <p>
                  <strong className="text-amber-300">3. Bonus Turn Rule:</strong> Whenever you complete one or more squares, you immediately earn another turn until you draw a non-completing line.
                </p>
                <p>
                  <strong className="text-emerald-400">4. Most Boxes Wins:</strong> When all boxes are claimed across the 5×5, 7×7, 8×8, or 10×10 grid, the highest score wins!
                </p>
              </div>
            ) : activeGame === 'bricks' ? (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-amber-300">1. Hide Secret Letters:</strong> Pick a <span className="font-mono">4–8</span> letter word (Valid Dictionary or Freestyle) and bury each letter inside a 10×10 wall of 100 bricks.
                </p>
                <p>
                  <strong className="text-cyan-300">2. Smash 1 Brick per Turn:</strong> Take turns smashing strictly 1 brick on your opponent&apos;s wall. Found letters reveal directly in their word position!
                </p>
                <p>
                  <strong className="text-slate-200">3. Pure Deduction:</strong> Empty bricks shatter into rubble with no proximity hints—deduce from discovered letter positions.
                </p>
                <p>
                  <strong className="text-emerald-400">4. 1-Time Clutch Guess:</strong> In 6, 7, and 8-letter matches, when only 2 letters remain hidden, unlock a single full-word guess to win instantly!
                </p>
              </div>
            ) : activeGame === 'sniper3d' ? (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-cyan-300">1. 5s Move &amp; Hide:</strong> Use the left joystick or WASD to reposition behind intact brick cover while dragging the right screen to look left and right (±55°).
                </p>
                <p>
                  <strong className="text-purple-300">2. Line-of-Sight Fog of War:</strong> Enemies hidden behind intact bricks are invisible to both your 3D camera and radar. Blast brick gaps open to spot and snipe them!
                </p>
                <p>
                  <strong className="text-rose-300">3. Sniper Aim &amp; Fire:</strong> Drag or tap on the opposing brick wall to steer your 3D laser sight, then hit <span className="font-mono text-white">FIRE</span>. Each sniper has <span className="font-mono text-cyan-300">2 HP</span>.
                </p>
                <p>
                  <strong className="text-emerald-400">4. 2v2 Team Play:</strong> Rotate shots across Team A &amp; Team B, ask your partner for turns, or take over AI partner shots within 2 seconds!
                </p>
              </div>
            ) : activeGame === 'bingo' ? (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-cyan-300">1. Custom Grid (4×4 to 7×7):</strong> Host chooses presets (<span className="font-mono">5×5, 5×6, 6×6, 6×7</span>) or custom rows &amp; columns. Numbers run from <span className="font-mono">1</span> to <span className="font-mono">rows × cols</span>.
                </p>
                <p>
                  <strong className="text-purple-300">2. Private Board Setup:</strong> Auto-Shuffle or manually place <span className="font-mono">1, 2, 3...</span>, Undo, Clear, and swap two cells before tapping <span className="font-semibold text-white">Ready</span>.
                </p>
                <p>
                  <strong className="text-emerald-400">3. Strict Self-View Privacy:</strong> Opponents&apos; boards and live line counts stay hidden until the match ends. Only each player&apos;s last called number is shown under their name.
                </p>
                <p>
                  <strong className="text-amber-300">4. Win Target:</strong> First player to complete <span className="font-mono">min(rows, cols)</span> lines (rows, cols, and diagonals on square grids; rows &amp; cols on rectangular grids) wins and unlocks the side-by-side board reveal!
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
                <p>
                  <strong className="text-rose-300">1. Roll 6 to Enter:</strong> Roll a <span className="font-mono text-white">6</span> to move a token from your home yard onto your colored start square.
                </p>
                <p>
                  <strong className="text-amber-300">2. Star Safe Tiles:</strong> All 8 ⭐ Star and colored start squares are safe—no captures happen there.
                </p>
                <p>
                  <strong className="text-cyan-300">3. Captures &amp; Bonus Rolls:</strong> Landing on an unprotected opponent sends them back to their yard and grants a bonus roll! Rolling <span className="font-mono">6</span> or reaching Home also grants a bonus roll (3 consecutive 6s forfeits your turn).
                </p>
                <p>
                  <strong className="text-emerald-400">4. Auto AI Seat Fill:</strong> Play 2, 3, or 4 players—any empty seats fill automatically with AI Bots!
                </p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowRules(false)}
              className="min-h-[48px] w-full rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      {/* Team Swap Request Prompt Modal */}
      {pendingSwapRequest && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Team Swap Request"
        >
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-amber-400/40 p-5 shadow-2xl flex flex-col gap-4">
            <div>
              <p className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                Team Swap Request
              </p>
              <h3 className="font-display text-lg font-bold text-white mt-1">
                {pendingSwapRequest.fromPlayerName} wants to swap teams with you
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                You will move to Team {pendingSwapRequest.fromTeam} and{' '}
                {pendingSwapRequest.fromPlayerName} will move to Team {pendingSwapRequest.toTeam}.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onRespondSwapRequest(false)}
                className="min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-sm cursor-pointer"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => onRespondSwapRequest(true)}
                className="min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
              >
                Accept Swap
              </button>
            </div>
          </div>
        </div>
      )}
      <NetworkDiagnosticsModal
        open={showDiagnostics}
        onClose={() => setShowDiagnostics(false)}
        connectedPeersCount={connectedPeersCount}
        roomRoster={roomRoster}
        onMeasureLiveRoomPings={onMeasureLiveRoomPings}
      />
    </div>
  );
};
