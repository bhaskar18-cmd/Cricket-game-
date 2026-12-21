import React, { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Blocks,
  Bot,
  Check,
  CircleDot,
  Copy,
  Crosshair,
  Dices,
  Edit3,
  Gamepad2,
  Globe,
  Grid2x2,
  Grid3x3,
  Hand,
  HelpCircle,
  MessageSquare,
  RefreshCw,
  Share2,
  ShieldCheck,
  Swords,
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
  ChatMessage,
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
  // Optional navigation & online waiting-room chat
  requestedTab?: { tab: 'games' | 'online' | 'solo'; nonce: number } | null;
  isOnlineRoomActive?: boolean;
  unreadCount?: number;
  floatingBubble?: ChatMessage | null;
  onOpenChatDrawer?: () => void;
}

type LobbyTab = 'games' | 'online' | 'solo';

interface GameMeta {
  id: ActiveGame;
  title: string;
  subtitle: string;
  borderAccent: string;
  iconBg: string;
  iconColor: string;
  pillActive: string;
  btnHover: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const ARCADE_GAMES: GameMeta[] = [
  {
    id: 'cricket',
    title: 'Hand Cricket',
    subtitle: '1v1 • 2v2 Classic Duel',
    borderAccent: 'border-l-orange-500',
    iconBg: 'bg-orange-500/15 border-orange-400/30',
    iconColor: 'text-orange-400',
    pillActive: 'bg-orange-500/20 border-orange-400/70 text-orange-100',
    btnHover: 'hover:bg-orange-500/25 hover:border-orange-400/60 hover:text-orange-100',
    Icon: Hand,
  },
  {
    id: 'soccer',
    title: 'Flick Soccer',
    subtitle: '1v1 • 2v2 Penalty Flick',
    borderAccent: 'border-l-cyan-400',
    iconBg: 'bg-cyan-500/15 border-cyan-400/30',
    iconColor: 'text-cyan-300',
    pillActive: 'bg-cyan-500/20 border-cyan-400/70 text-cyan-100',
    btnHover: 'hover:bg-cyan-500/25 hover:border-cyan-400/60 hover:text-cyan-100',
    Icon: CircleDot,
  },
  {
    id: 'dots',
    title: 'Dots & Boxes',
    subtitle: '1v1 • 2v2 Strategy Grid',
    borderAccent: 'border-l-blue-500',
    iconBg: 'bg-blue-500/15 border-blue-400/30',
    iconColor: 'text-blue-400',
    pillActive: 'bg-blue-500/20 border-blue-400/70 text-blue-100',
    btnHover: 'hover:bg-blue-500/25 hover:border-blue-400/60 hover:text-blue-100',
    Icon: Grid2x2,
  },
  {
    id: 'bricks',
    title: 'Word Bricks',
    subtitle: '1v1 • 2v2 Word Puzzle',
    borderAccent: 'border-l-amber-400',
    iconBg: 'bg-amber-500/15 border-amber-400/30',
    iconColor: 'text-amber-300',
    pillActive: 'bg-amber-500/20 border-amber-400/70 text-amber-100',
    btnHover: 'hover:bg-amber-500/25 hover:border-amber-400/60 hover:text-amber-100',
    Icon: Blocks,
  },
  {
    id: 'ludo',
    title: 'Ludo',
    subtitle: '2–4 Players Board Game',
    borderAccent: 'border-l-rose-500',
    iconBg: 'bg-rose-500/15 border-rose-400/30',
    iconColor: 'text-rose-400',
    pillActive: 'bg-rose-500/20 border-rose-400/70 text-rose-100',
    btnHover: 'hover:bg-rose-500/25 hover:border-rose-400/60 hover:text-rose-100',
    Icon: Dices,
  },
  {
    id: 'sniper3d',
    title: 'Wall Sniper 3D',
    subtitle: '1v1 • 2v2 Tactical Aim',
    borderAccent: 'border-l-purple-500',
    iconBg: 'bg-purple-500/15 border-purple-400/30',
    iconColor: 'text-purple-300',
    pillActive: 'bg-purple-500/20 border-purple-400/70 text-purple-100',
    btnHover: 'hover:bg-purple-500/25 hover:border-purple-400/60 hover:text-purple-100',
    Icon: Crosshair,
  },
  {
    id: 'bingo',
    title: 'Bingo Pro',
    subtitle: '2–4P • Custom Grid',
    borderAccent: 'border-l-violet-400',
    iconBg: 'bg-gradient-to-br from-cyan-500/20 to-violet-500/20 border-cyan-300/35',
    iconColor: 'text-cyan-300',
    pillActive: 'bg-gradient-to-r from-cyan-500/20 to-violet-500/20 border-cyan-300/75 text-white',
    btnHover: 'hover:bg-cyan-500/20 hover:border-cyan-300/60 hover:text-white',
    Icon: Grid3x3,
  },
];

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
  requestedTab,
  isOnlineRoomActive = false,
  unreadCount = 0,
  floatingBubble = null,
  onOpenChatDrawer,
}) => {
  const [activeTab, setActiveTab] = useState<LobbyTab>(() =>
    requestedTab?.tab ?? (onlineMode !== 'none' ? 'online' : 'games')
  );
  useEffect(() => {
    if (requestedTab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);
  const [launchSheetGame, setLaunchSheetGame] = useState<ActiveGame | null>(null);
  const [showNameModal, setShowNameModal] = useState(!playerName.trim());
  const [nameDraft, setNameDraft] = useState(playerName);
  const [copied, setCopied] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [liveAvgPingMs, setLiveAvgPingMs] = useState<number | null>(null);

  useEffect(() => {
    if (onlineMode !== 'none') {
      setActiveTab('online');
    }
  }, [onlineMode]);

  const currentGameMeta =
    ARCADE_GAMES.find((g) => g.id === activeGame) || ARCADE_GAMES[0];
  const sheetGameMeta = launchSheetGame
    ? ARCADE_GAMES.find((g) => g.id === launchSheetGame) || null
    : null;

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

  const displayName = playerName.trim() || 'Player';
  const initials = displayName.slice(0, 2).toUpperCase();

  const handleMeasurePings = async (): Promise<PeerPingResult[]> => {
    const results = await onMeasureLiveRoomPings();
    const valid = results
      .map((r) => r.rttMs)
      .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms >= 0);
    if (valid.length > 0) {
      setLiveAvgPingMs(Math.round(valid.reduce((acc, v) => acc + v, 0) / valid.length));
    }
    return results;
  };

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 16) || 'Player 1';
    setNameDraft(cleaned);
    onSaveName(cleaned);
    setShowNameModal(false);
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
    const shareText = `${displayName} challenged you to ${currentGameMeta.title}! Join Room Code: ${roomCode}`;
    const shareUrl = url.toString();

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${currentGameMeta.title} Challenge`,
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

  const handleSelectGameCard = (gameId: ActiveGame) => {
    onSwitchGame(gameId);
    setLaunchSheetGame(gameId);
  };

  const handleQuickLaunchTab = (tab: 'online' | 'solo') => {
    if (launchSheetGame) {
      onSwitchGame(launchSheetGame);
    }
    setLaunchSheetGame(null);
    setActiveTab(tab);
  };

  const wicketOptions: WicketOption[] =
    matchFormat === 'limited' ? [1, 3, 5, 7] : [1, 3, 5];
  const oversOptions: OversOption[] = [2, 5, 7];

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
                      ? 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                      : 'bg-black/35 border-white/10 text-slate-300 hover:border-white/25'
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
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/35 border border-white/10">
            {BINGO_GRID_DIMS.map((d) => (
              <button
                key={`br-${d}`}
                type="button"
                onClick={() => onChangeBingoRows(d)}
                className={`min-h-[36px] rounded-lg font-mono text-xs font-bold cursor-pointer transition-all ${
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
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/35 border border-white/10">
            {BINGO_GRID_DIMS.map((d) => (
              <button
                key={`bc-${d}`}
                type="button"
                onClick={() => onChangeBingoCols(d)}
                className={`min-h-[36px] rounded-lg font-mono text-xs font-bold cursor-pointer transition-all ${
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
                  : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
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

      <div className="flex items-center justify-between gap-2 rounded-xl bg-black/30 border border-white/10 px-3 py-2">
        <span className="text-[11px] text-slate-300">
          {bingoHasDiags ? 'Rows · Cols · Diags' : 'Rows · Cols only'}
        </span>
        <button
          type="button"
          onClick={() => onChangeBingoTimerEnabled(!bingoTimerEnabled)}
          className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-bold cursor-pointer transition-all ${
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

  const renderTeamModeSelector = (
    value: GameTeamMode,
    onChange: (mode: GameTeamMode) => void,
    variant: 'online' | 'solo'
  ) => (
    <div>
      <p className="text-xs font-medium text-slate-400 mb-1.5">Team Mode</p>
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
        <button
          type="button"
          onClick={() => onChange('1v1')}
          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
            value === '1v1'
              ? 'bg-cyan-500/20 border border-cyan-400/55 text-cyan-100'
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
              ? 'bg-emerald-500/20 border border-emerald-400/55 text-emerald-100'
              : 'text-slate-400 hover:text-white border border-transparent'
          }`}
        >
          2v2 Teams
        </button>
      </div>
      {variant === 'solo' && value === '2v2' && (
        <p className="text-[11px] text-cyan-300 mt-1.5 px-1">
          {displayName} + AI Partner vs. AI Bot 1 + AI Bot 2
        </p>
      )}
    </div>
  );

  const renderCricketTeamSlots = (interactive: boolean) => {
    const teams: CricketTeamId[] = ['A', 'B'];
    const humanCount = cricketSlots.filter((s) => s.playerId !== null).length;
    const aiCount = Math.max(0, 4 - humanCount);

    return (
      <div className="rounded-xl bg-black/30 border border-white/10 p-3 flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="text-xs font-semibold text-cyan-200">
            2v2 Lineup ({humanCount} {humanCount === 1 ? 'Human' : 'Humans'} · {aiCount} AI{' '}
            {aiCount === 1 ? 'Bot' : 'Bots'})
          </p>
          {interactive && (
            <span className="text-[10px] text-slate-400">
              Tap empty to move · Tap player to swap
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                            ? 'bg-black/40 hover:bg-black/60 border-white/15 hover:border-amber-400/50 text-slate-100 cursor-pointer'
                            : 'bg-black/20 hover:bg-black/40 border-dashed border-white/20 hover:border-cyan-400/50 text-slate-400 cursor-pointer'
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

  const renderGameQuickSelector = (disabled = false) => (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Selected Game
        </span>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-semibold text-white">
          <currentGameMeta.Icon className={`w-3.5 h-3.5 ${currentGameMeta.iconColor}`} />
          <span>{currentGameMeta.title}</span>
        </span>
      </div>
      {!disabled && (
        <div
          className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          style={{ scrollbarWidth: 'none' }}
        >
          {ARCADE_GAMES.map((g) => {
            const selected = activeGame === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSwitchGame(g.id)}
                className={`shrink-0 min-h-[34px] px-3 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                  selected
                    ? g.pillActive
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <g.Icon className={`w-3.5 h-3.5 ${selected ? '' : g.iconColor}`} />
                <span>{g.title}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="relative h-[100dvh] w-full bg-gradient-to-b from-[#0b0f19] via-[#07090e] to-[#0a0c14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Subtle Ambient Radial Cyan & Purple Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-28 -left-20 w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full bg-cyan-500/12 blur-[110px]" />
        <div className="absolute top-1/3 -right-24 w-72 h-72 sm:w-[420px] sm:h-[420px] rounded-full bg-purple-600/12 blur-[120px]" />
        <div className="absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-cyan-500/8 blur-[110px]" />
      </div>

      {/* 1. Compact Single-Row Top Header Bar */}
      <header className="relative z-20 shrink-0 w-full max-w-3xl mx-auto px-3 sm:px-5 pt-2.5 pb-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 px-2.5 sm:px-3.5 py-2">
          {/* Left: Avatar Initials + Name + Compact Edit Pill */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan-500/30 to-purple-500/30 border border-cyan-400/40 flex items-center justify-center font-display text-[11px] font-extrabold text-cyan-100 shrink-0">
              {initials}
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-1.5 min-w-0">
              <span className="text-xs font-bold text-white truncate max-w-[72px] sm:max-w-[110px] leading-tight">
                {displayName}
              </span>
              <button
                type="button"
                onClick={() => {
                  setNameDraft(playerName);
                  setShowNameModal(true);
                }}
                className="inline-flex items-center gap-1 self-start sm:self-auto px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[10px] font-semibold text-cyan-200 transition-all cursor-pointer whitespace-nowrap leading-tight"
              >
                <Edit3 className="w-2.5 h-2.5" />
                <span>Edit</span>
              </button>
            </div>
          </div>

          {/* Center: Compact Official Logo + ARCADE HUB */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 shrink-0">
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-[#07090e] border border-cyan-400/40 overflow-hidden shadow-[0_0_14px_rgba(34,211,238,0.32)]">
              <img
                src="/logo.png"
                alt="Arcade Hub Logo"
                className="w-full h-full object-cover"
                draggable={false}
              />
            </div>
            <span className="font-display text-[9px] sm:text-xs font-black tracking-[0.14em] text-white whitespace-nowrap leading-none">
              ARCADE HUB
            </span>
          </div>

          {/* Right: Compact Ping Pill + Audio Mute Toggle */}
          <div className="flex items-center justify-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowDiagnostics(true)}
              className="min-h-[34px] px-2 sm:px-2.5 rounded-xl bg-white/5 hover:bg-cyan-500/15 border border-cyan-400/25 hover:border-cyan-400/50 text-cyan-200 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
              aria-label="Open network ping diagnostics"
            >
              <Activity className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="flex flex-col items-start sm:flex-row sm:items-center sm:gap-1 leading-none">
                <span className="text-[9px] sm:text-[11px] font-medium text-slate-300">
                  Ping{liveAvgPingMs !== null ? ':' : ''}
                </span>
                <span className="font-mono text-[10px] sm:text-[11px] font-bold text-cyan-200 tabular-nums">
                  {liveAvgPingMs !== null ? `${liveAvgPingMs}ms` : 'Test'}
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Audio Off — Tap to turn on' : 'Audio On — Tap to mute'}
              className={`min-h-[34px] min-w-[34px] sm:px-2.5 rounded-xl border flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                muted
                  ? 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
                  : 'bg-emerald-500/12 border-emerald-400/30 text-emerald-300 hover:bg-emerald-500/20'
              }`}
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline text-[11px] font-semibold">
                {muted ? 'Audio Off' : 'Audio On'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. 3-Segment Top Pill Tab Bar */}
      <nav
        aria-label="Lobby Views"
        className="relative z-20 shrink-0 w-full max-w-3xl mx-auto px-3 sm:px-5 pb-3"
      >
        <div className="grid grid-cols-3 gap-1 rounded-full bg-white/5 backdrop-blur-md p-1 border border-white/10">
          {(
            [
              { id: 'games', label: 'Games', Icon: Gamepad2 },
              { id: 'online', label: 'Online Room', Icon: Globe },
              { id: 'solo', label: 'Solo AI', Icon: Bot },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] rounded-full text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap px-2 ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500/25 via-slate-900/70 to-purple-500/25 border border-cyan-400/60 text-white shadow-[0_0_18px_-4px_rgba(34,211,238,0.48)]'
                    : 'border border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/5'
                }`}
              >
                <tab.Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-cyan-300' : ''}`} />
                <span>{tab.label}</span>
                {tab.id === 'online' && onlineMode !== 'none' && (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 3. Scrollable Tab Content */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto w-full max-w-3xl mx-auto px-3 sm:px-5 pb-4">
        {/* TAB 1: GAMES (Horizontal Glass List Rows) */}
        {activeTab === 'games' && (
          <section aria-label="Arcade Games List" className="flex flex-col gap-2.5">
            {ARCADE_GAMES.map((game) => {
              const isSelected = activeGame === game.id;
              return (
                <div
                  key={game.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectGameCard(game.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectGameCard(game.id);
                    }
                  }}
                  className={`group w-full rounded-2xl bg-white/5 hover:bg-white/[0.08] backdrop-blur-md border border-white/10 ${game.borderAccent} border-l-4 px-3.5 py-3 flex items-center gap-3.5 transition-all active:scale-[0.99] cursor-pointer ${
                    isSelected
                      ? 'shadow-[0_0_24px_-10px_rgba(34,211,238,0.4)] border-white/20'
                      : ''
                  }`}
                >
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${game.iconBg}`}
                  >
                    <game.Icon className={`w-5 h-5 ${game.iconColor}`} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-display text-sm sm:text-base font-extrabold text-white truncate">
                        {game.title}
                      </h2>
                      {isSelected && (
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0 shadow-[0_0_8px_#22d3ee]" />
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-0.5">{game.subtitle}</p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectGameCard(game.id);
                    }}
                    className={`min-h-[38px] px-3.5 rounded-xl bg-white/8 border border-white/15 text-xs font-bold text-slate-100 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${game.btnHover}`}
                  >
                    <span>Play</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </section>
        )}

        {/* TAB 2: ONLINE ROOM */}
        {activeTab === 'online' && (
          <section className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-4 sm:p-5 flex flex-col gap-4">
            {renderGameQuickSelector(onlineMode !== 'none')}

            <div className="border-t border-white/10 pt-3">
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-white">
                {activeGame === 'bingo'
                  ? 'Online 2–4P Bingo Pro'
                  : activeGame === 'ludo'
                    ? ludoMode === '2v2'
                      ? 'Online 2v2 Team Ludo'
                      : 'Online 2–4P Ludo'
                    : isCurrentGame2v2
                      ? `Online 2v2 ${currentGameMeta.title}`
                      : `Online ${currentGameMeta.title}`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 leading-relaxed">
                {activeGame === 'bingo'
                  ? 'Private boards stay hidden until match over. Open seats auto-fill with AI Bots.'
                  : isCurrentGame2v2
                    ? 'Up to 4 friends can join Team A vs Team B—open slots auto-fill with AI Bots.'
                    : activeGame === 'ludo'
                      ? 'Create a 5-letter room for up to 4 players—open seats auto-fill with AI Bots.'
                      : 'Create a private 5-letter room or join a friend over low-latency P2P with live chat.'}
              </p>
            </div>

            {/* When not inside an active room: Create Room + Join With Code */}
            {onlineMode === 'none' && (
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={onCreateRoom}
                  className="min-h-[52px] w-full px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(6,182,212,0.28)] active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>Create Room</span>
                </button>

                <div className="rounded-xl bg-black/25 border border-white/10 p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-200">Join With Code</p>
                    <span className="text-[10px] font-medium text-slate-400">
                      5-character room code
                    </span>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (joinCodeInput.length === 5) {
                        setOnlineMode('join');
                        onJoinRoom();
                      } else {
                        setOnlineMode('join');
                      }
                    }}
                    className="flex flex-col sm:flex-row gap-2"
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
                      className="h-11 flex-1 px-3.5 rounded-xl bg-black/40 border border-white/15 focus:border-cyan-400 font-mono text-base font-bold tracking-[0.24em] text-center sm:text-left text-cyan-200 placeholder:text-slate-500 placeholder:tracking-normal placeholder:text-xs focus:outline-none uppercase"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-4 rounded-xl bg-transparent hover:bg-cyan-500/15 border border-cyan-400/70 text-cyan-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                    >
                      <Swords className="w-4 h-4" />
                      <span>Join With Code</span>
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* Create Room Staging View */}
            {onlineMode === 'create' && (
              <div className="rounded-xl bg-black/30 border border-white/10 p-4 flex flex-col gap-4">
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
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    Cancel Room
                  </button>
                </div>

                {/* Room Code Display */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/5 border border-cyan-400/25 rounded-xl p-3.5">
                  <div>
                    <p className="text-[11px] text-slate-400 font-medium">Room Code</p>
                    <p className="font-mono text-3xl font-bold tracking-[0.22em] text-cyan-300 tabular-nums mt-0.5">
                      {roomCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="min-h-[42px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Copy className="w-4 h-4 text-cyan-400" />
                      )}
                      <span>{copied ? 'Copied' : 'Copy Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleShareChallenge}
                      className="min-h-[42px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-xs font-semibold text-emerald-300 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>Share</span>
                    </button>
                  </div>
                </div>

                {sharedFeedback && (
                  <p className="text-xs text-emerald-400 font-medium">{sharedFeedback}</p>
                )}

                {/* Host Match Settings */}
                {activeGame === 'cricket' ? (
                  <div className="flex flex-col gap-3">
                    {renderTeamModeSelector(cricketTeamMode, onChangeCricketTeamMode, 'online')}
                    {cricketTeamMode === '2v2' && renderCricketTeamSlots(true)}

                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1.5">Match Format</p>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                        <button
                          type="button"
                          onClick={() => onChangeFormat('unlimited')}
                          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                            matchFormat === 'unlimited'
                              ? 'bg-cyan-500/20 border border-cyan-400/55 text-cyan-100'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          Unlimited Overs
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeFormat('limited')}
                          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                            matchFormat === 'limited'
                              ? 'bg-emerald-500/20 border border-emerald-400/55 text-emerald-100'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          Limited Overs
                        </button>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1.5">
                        Wickets per Innings
                      </p>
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
                            className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                              maxWickets === w
                                ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100 shadow-[0_0_16px_rgba(6,182,212,0.18)]'
                                : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            {w} {w === 1 ? 'Wkt' : 'Wkts'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {matchFormat === 'limited' && (
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1.5">
                          Overs per Innings (Tie = 1-Over Super Over)
                        </p>
                        <div className="grid grid-cols-3 gap-2">
                          {oversOptions.map((ov) => (
                            <button
                              key={ov}
                              type="button"
                              onClick={() => onChangeOvers(ov)}
                              className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                                maxOvers === ov
                                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                                  : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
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
                      <p className="text-xs font-medium text-slate-400 mb-1.5">
                        Flick Soccer Match Target
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        {([3, 5] as SoccerTargetGoals[]).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => onChangeSoccerGoals(g)}
                            className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                              soccerTargetGoals === g
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                                : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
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
                      <p className="text-xs font-medium text-slate-400 mb-1.5">
                        Dots &amp; Boxes Grid Size (Boxes)
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {([5, 7, 8, 10] as DotsGridSize[]).map((size) => (
                          <button
                            key={size}
                            type="button"
                            onClick={() => onChangeDotsGridSize(size)}
                            className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                              dotsGridSize === size
                                ? 'bg-sky-500/20 border-sky-400 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.16)]'
                                : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <span>
                              {size}×{size}
                            </span>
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
                      <p className="text-xs font-medium text-slate-400 mb-1.5">
                        Word Length (Hidden Bricks)
                      </p>
                      <div className="grid grid-cols-5 gap-1.5">
                        {([4, 5, 6, 7, 8] as WordLength[]).map((len) => (
                          <button
                            key={len}
                            type="button"
                            onClick={() => onChangeBricksWordLength(len)}
                            className={`min-h-[42px] px-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                              bricksWordLength === len
                                ? 'bg-amber-500/20 border-amber-400 text-amber-100 shadow-[0_0_16px_rgba(245,158,11,0.16)]'
                                : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                            }`}
                          >
                            <span>{len}</span>
                            <span className="text-[10px] text-slate-400 font-normal">Letters</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1.5">
                        Word Validation Rule
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                        <button
                          type="button"
                          onClick={() => onChangeBricksWordRule('dictionary')}
                          className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            bricksWordRule === 'dictionary'
                              ? 'bg-emerald-500/20 border border-emerald-400/55 text-emerald-100'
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
                              ? 'bg-amber-500/20 border border-amber-400/55 text-amber-100'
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
                    <div className="rounded-xl bg-black/30 border border-purple-400/25 p-3 text-xs text-slate-300 flex items-center justify-between gap-2">
                      <span>3D Tactical Cover Shooter · 2 HP</span>
                      <span className="font-mono text-cyan-300 font-semibold">24-Brick Walls</span>
                    </div>
                  </div>
                ) : activeGame === 'bingo' ? (
                  renderBingoConfigControls('online')
                ) : (
                  <div className="flex flex-col gap-3">
                    <div>
                      <p className="text-xs font-medium text-slate-400 mb-1.5">Ludo Mode</p>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                        <button
                          type="button"
                          onClick={() => onChangeLudoMode('ffa')}
                          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                            ludoMode === 'ffa'
                              ? 'bg-rose-500/20 border border-rose-400/55 text-rose-100'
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
                              ? 'bg-emerald-500/20 border border-emerald-400/55 text-emerald-100'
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
                        <p className="text-xs font-medium text-slate-400 mb-1.5">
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
                                className={`min-h-[42px] px-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                  ludoPlayerCount === count
                                    ? 'bg-rose-500/20 border-rose-400 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.16)]'
                                    : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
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
                      <p className="text-xs font-medium text-slate-400 mb-1.5">
                        Tokens per Player
                      </p>
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                        <button
                          type="button"
                          onClick={() => onChangeLudoTokensPerPlayer(4)}
                          className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                            ludoTokensPerPlayer === 4
                              ? 'bg-rose-500/20 border border-rose-400/55 text-rose-100'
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
                              ? 'bg-amber-500/20 border border-amber-400/55 text-amber-100'
                              : 'text-slate-400 hover:text-white border border-transparent'
                          }`}
                        >
                          Quick 2 Tokens
                        </button>
                      </div>
                    </div>

                    {ludoMode === 'ffa' && (
                      <div>
                        <p className="text-xs font-medium text-slate-400 mb-1.5">
                          Seat Assignment ({1 + connectedPeersCount}/
                          {Math.max(ludoPlayerCount, 1 + connectedPeersCount)} Humans)
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {(roomRoster.length > 0
                            ? roomRoster
                            : buildRoomRoster(
                                [{ id: 'host', name: displayName, isHost: true }],
                                ludoPlayerCount
                              )
                          ).map((seat) => {
                            const meta = LUDO_COLOR_META[seat.color];
                            return (
                              <div
                                key={seat.color}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/10 text-xs"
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
                      className="min-h-[34px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold text-rose-100 flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}

                {activeGame === 'ludo' || activeGame === 'bingo' || isCurrentGame2v2 || opponentName ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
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
                            : activeGame === 'bingo'
                              ? `${1 + connectedPeersCount} Human · ${Math.max(0, bingoPlayerCount - (1 + connectedPeersCount))} AI ${
                                  Math.max(0, bingoPlayerCount - (1 + connectedPeersCount)) === 1
                                    ? 'Bot'
                                    : 'Bots'
                                }`
                              : opponentName}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onStartOnlineMatch}
                      className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.28)] cursor-pointer"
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
                    Share the 5-letter code with your friend to unlock the match start button.
                  </p>
                )}
              </div>
            )}

            {/* Join Room View */}
            {onlineMode === 'join' && (
              <div className="rounded-xl bg-black/30 border border-white/10 p-4 flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-white">Enter 5-Character Room Code</p>
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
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
                    className="h-12 flex-1 px-4 rounded-xl bg-black/45 border border-white/15 focus:border-cyan-400 font-mono text-xl font-bold tracking-[0.26em] text-center sm:text-left text-cyan-200 placeholder:text-slate-600 placeholder:tracking-normal placeholder:text-sm focus:outline-none uppercase"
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

                    {(connectionStatus === 'disconnected' ||
                      connectionStatus === 'reconnecting') && (
                      <button
                        type="button"
                        onClick={onReconnect}
                        className="min-h-[34px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-100 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}

                {connectionStatus === 'connected' && (
                  <div className="flex flex-col gap-2">
                    <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-xs text-slate-300 flex items-center justify-between gap-2">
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
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/35 border border-white/10 text-xs"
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
          </section>
        )}

        {/* TAB 3: SOLO AI */}
        {activeTab === 'solo' && (
          <section className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 p-4 sm:p-5 flex flex-col gap-4">
            {renderGameQuickSelector(false)}

            {/* AI Difficulty Toggle */}
            <div className="border-t border-white/10 pt-3">
              <p className="text-xs font-medium text-slate-400 mb-1.5">AI Difficulty</p>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                <button
                  type="button"
                  onClick={() => onChangeAiDifficulty('casual')}
                  className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                    aiDifficulty === 'casual'
                      ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/50'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  Casual
                </button>
                <button
                  type="button"
                  onClick={() => onChangeAiDifficulty('pro')}
                  className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                    aiDifficulty === 'pro'
                      ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  Pro Adaptive
                </button>
              </div>
            </div>

            {activeGame === 'cricket' ? (
              <div className="flex flex-col gap-3">
                {renderTeamModeSelector(cricketTeamMode, onChangeCricketTeamMode, 'solo')}

                <div>
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Match Format</p>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                    <button
                      type="button"
                      onClick={() => onChangeFormat('unlimited')}
                      className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                        matchFormat === 'unlimited'
                          ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-400/50'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      Unlimited Overs
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeFormat('limited')}
                      className={`min-h-[42px] px-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                        matchFormat === 'limited'
                          ? 'bg-cyan-500/20 text-cyan-100 border border-cyan-400/50'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      Limited Overs
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Match Wickets</p>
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
                        className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                          maxWickets === w
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                            : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        {w} {w === 1 ? 'Wkt' : 'Wkts'}
                      </button>
                    ))}
                  </div>
                </div>

                {matchFormat === 'limited' && (
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-1.5">
                      Overs per Innings (Tie = Super Over)
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {oversOptions.map((ov) => (
                        <button
                          key={ov}
                          type="button"
                          onClick={() => onChangeOvers(ov)}
                          className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                            maxOvers === ov
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                              : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                          }`}
                        >
                          {ov} Overs
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : activeGame === 'soccer' ? (
              <div className="flex flex-col gap-3">
                {renderTeamModeSelector(soccerTeamMode, onChangeSoccerTeamMode, 'solo')}
                <div>
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Target Goals</p>
                  <div className="grid grid-cols-2 gap-2">
                    {([3, 5] as SoccerTargetGoals[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => onChangeSoccerGoals(g)}
                        className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                          soccerTargetGoals === g
                            ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                            : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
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
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Grid Size (Boxes)</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {([5, 7, 8, 10] as DotsGridSize[]).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => onChangeDotsGridSize(size)}
                        className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                          dotsGridSize === size
                            ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                            : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span>
                          {size}×{size}
                        </span>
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
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Word Length</p>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([4, 5, 6, 7, 8] as WordLength[]).map((len) => (
                      <button
                        key={len}
                        type="button"
                        onClick={() => onChangeBricksWordLength(len)}
                        className={`min-h-[42px] px-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                          bricksWordLength === len
                            ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                            : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <span>{len}</span>
                        <span className="text-[10px] text-slate-400 font-normal">Letters</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Word Rule</p>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                    <button
                      type="button"
                      onClick={() => onChangeBricksWordRule('dictionary')}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        bricksWordRule === 'dictionary'
                          ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100'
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
                          ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100'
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
                <div className="rounded-xl bg-black/30 border border-purple-400/25 p-3 text-xs text-slate-300 space-y-1">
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
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Ludo Mode</p>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                    <button
                      type="button"
                      onClick={() => onChangeLudoMode('ffa')}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        ludoMode === 'ffa'
                          ? 'bg-rose-500/20 border border-rose-400/50 text-rose-100'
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
                          ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-100'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      2v2 Teams
                    </button>
                  </div>
                  {ludoMode === '2v2' && (
                    <p className="text-[11px] text-cyan-300 mt-1.5 px-1">
                      Team A (Red {displayName} + Yellow AI) vs Team B (Green + Blue AI)
                    </p>
                  )}
                </div>

                {ludoMode === 'ffa' && (
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-1.5">
                      Players (1 You + {ludoPlayerCount - 1} AI Bots)
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {([2, 3, 4] as LudoPlayerCount[]).map((count) => (
                        <button
                          key={count}
                          type="button"
                          onClick={() => onChangeLudoPlayerCount(count)}
                          className={`min-h-[42px] px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center justify-center ${
                            ludoPlayerCount === count
                              ? 'bg-rose-500/20 border-rose-400 text-rose-100'
                              : 'bg-black/30 border-white/10 text-slate-300 hover:border-white/25'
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
                  <p className="text-xs font-medium text-slate-400 mb-1.5">Tokens per Player</p>
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/35 border border-white/10">
                    <button
                      type="button"
                      onClick={() => onChangeLudoTokensPerPlayer(4)}
                      className={`min-h-[42px] px-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        ludoTokensPerPlayer === 4
                          ? 'bg-rose-500/20 border border-rose-400/50 text-rose-100'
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
                          ? 'bg-amber-500/20 border border-amber-400/50 text-amber-100'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      Quick 2 Tokens
                    </button>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onStartSoloMatch}
              className="min-h-[52px] w-full px-5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.26)] active:scale-[0.98] transition-all cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              <span>
                {activeGame === 'cricket'
                  ? cricketTeamMode === '2v2'
                    ? 'Play Solo 2v2 Cricket'
                    : 'Play Solo Cricket'
                  : activeGame === 'soccer'
                    ? soccerTeamMode === '2v2'
                      ? 'Play Solo 2v2 Soccer'
                      : 'Play Solo Soccer'
                    : activeGame === 'dots'
                      ? dotsTeamMode === '2v2'
                        ? 'Play Solo 2v2 Dots'
                        : 'Play Solo Dots & Boxes'
                      : activeGame === 'bricks'
                        ? bricksTeamMode === '2v2'
                          ? 'Play Solo 2v2 Bricks'
                          : 'Play Solo Word Bricks'
                        : activeGame === 'sniper3d'
                          ? sniper3dTeamMode === '2v2'
                            ? 'Play Solo 2v2 Sniper 3D'
                            : 'Play Solo Sniper 3D'
                          : activeGame === 'bingo'
                            ? `Play Solo ${bingoRows}×${bingoCols} Bingo Pro`
                            : ludoMode === '2v2'
                              ? 'Play Solo 2v2 Ludo'
                              : 'Play Solo Ludo'}
              </span>
            </button>
          </section>
        )}
      </main>

      {/* Floating Online Room Chat Bubble & Toggle Button (Online Rooms Only) */}
      {isOnlineRoomActive && onOpenChatDrawer && (
        <div className="fixed bottom-[64px] right-4 sm:right-6 z-30 flex flex-col items-end gap-2 pointer-events-none">
          {floatingBubble && (
            <div
              key={floatingBubble.id}
              className="max-w-[240px] rounded-2xl rounded-br-sm bg-[#0d1322]/92 backdrop-blur-xl border border-cyan-400/40 px-3 py-2 text-xs text-slate-100 shadow-2xl animate-float-bubble"
            >
              <span className="font-bold text-cyan-300 mr-1">{floatingBubble.senderName}:</span>
              <span className="break-words">{floatingBubble.text}</span>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenChatDrawer}
            aria-label="Open online room chat"
            className="pointer-events-auto relative min-h-[48px] px-4 rounded-full bg-gradient-to-r from-cyan-500/90 to-purple-500/90 hover:brightness-110 backdrop-blur-md border border-cyan-200/40 text-slate-950 font-extrabold text-xs flex items-center gap-2 shadow-[0_10px_30px_-6px_rgba(34,211,238,0.55)] active:scale-95 transition-all cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>Chat</span>
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 border-2 border-[#07090e] text-white font-mono text-[10px] font-extrabold flex items-center justify-center">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* 4. Slim Pinned Bottom Status Bar */}
      <footer className="relative z-20 shrink-0 w-full max-w-3xl mx-auto px-3 sm:px-5 pt-1 pb-2.5">
        <div className="rounded-2xl bg-white/5 backdrop-blur-md border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-[11px] sm:text-xs font-medium text-slate-300 truncate">
              STUN + TURN Active • Low Latency P2P
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="min-h-[32px] px-3 rounded-full bg-white/8 hover:bg-cyan-500/15 border border-white/15 hover:border-cyan-400/45 text-[11px] sm:text-xs font-semibold text-cyan-200 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
            <span>Rules</span>
          </button>
        </div>
      </footer>

      {/* Quick Game Launch Sheet (Online Room vs Solo AI) */}
      {sheetGameMeta && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Launch ${sheetGameMeta.title}`}
          onClick={() => setLaunchSheetGame(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-sm rounded-2xl bg-[#0d1322]/95 backdrop-blur-xl border border-white/15 ${sheetGameMeta.borderAccent} border-l-4 p-5 shadow-2xl flex flex-col gap-4`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${sheetGameMeta.iconBg}`}
                >
                  <sheetGameMeta.Icon className={`w-5 h-5 ${sheetGameMeta.iconColor}`} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-extrabold text-white truncate">
                    {sheetGameMeta.title}
                  </h3>
                  <p className="text-xs text-slate-400 truncate">{sheetGameMeta.subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLaunchSheetGame(null)}
                aria-label="Close"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleQuickLaunchTab('online')}
                className="min-h-[50px] rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <Globe className="w-4 h-4" />
                <span>Online Room</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickLaunchTab('solo')}
                className="min-h-[50px] rounded-xl bg-white/10 hover:bg-white/15 border border-purple-400/50 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer transition-all"
              >
                <Bot className="w-4 h-4 text-purple-300" />
                <span>Solo AI</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Player Name Edit Modal */}
      {showNameModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit Player Name"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1322]/95 backdrop-blur-xl border border-cyan-400/30 p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-white">Your Player Name</h3>
              {playerName.trim() && (
                <button
                  type="button"
                  onClick={() => setShowNameModal(false)}
                  aria-label="Close"
                  className="min-h-[36px] min-w-[36px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <form onSubmit={handleNameSubmit} className="flex flex-col gap-3">
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                placeholder="Enter your name"
                maxLength={16}
                autoFocus
                className="h-12 px-4 rounded-xl bg-black/45 border border-cyan-400/40 text-sm font-semibold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
              />
              <button
                type="submit"
                className="min-h-[46px] rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-sm cursor-pointer"
              >
                Save Name
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Game Rules"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0d1322]/95 backdrop-blur-xl border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-4 max-h-[85dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg sm:text-xl font-bold text-white">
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
                className="min-h-[40px] min-w-[40px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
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
              className="min-h-[46px] w-full rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-extrabold text-sm cursor-pointer"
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
          <div className="w-full max-w-sm rounded-2xl bg-[#0d1322]/95 backdrop-blur-xl border border-amber-400/40 p-5 shadow-2xl flex flex-col gap-4">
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
                className="min-h-[46px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-semibold text-sm cursor-pointer"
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
        onMeasureLiveRoomPings={handleMeasurePings}
      />
    </div>
  );
};
