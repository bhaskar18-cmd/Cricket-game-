import React, { useState } from 'react';
import {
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
  AIDifficulty,
  ConnectionStatus,
  WicketOption,
} from '../types/game';
import { HandIcon } from './HandIcon';

interface LobbyScreenProps {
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
  connectionError: string | null;
  opponentName: string | null;
  maxWickets: WicketOption;
  onChangeWickets: (w: WicketOption) => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onReconnect: () => void;
  onLeaveRoom: () => void;
  onStartOnlineMatch: () => void;
  // Solo state
  aiDifficulty: AIDifficulty;
  onChangeAiDifficulty: (d: AIDifficulty) => void;
  onStartSoloMatch: () => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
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
  connectionError,
  opponentName,
  maxWickets,
  onChangeWickets,
  onCreateRoom,
  onJoinRoom,
  onReconnect,
  onLeaveRoom,
  onStartOnlineMatch,
  aiDifficulty,
  onChangeAiDifficulty,
  onStartSoloMatch,
}) => {
  const [editingName, setEditingName] = useState(!playerName.trim());
  const [nameDraft, setNameDraft] = useState(playerName);
  const [copied, setCopied] = useState(false);
  const [sharedFeedback, setSharedFeedback] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);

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

  const wicketOptions: WicketOption[] = [1, 3, 5];

  return (
    <div className="min-h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] overflow-y-auto">
      {/* Subtle Stadium Ambient Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 left-1/4 w-96 h-96 rounded-full bg-cyan-500/10 blur-[120px]" />
        <div className="absolute -bottom-32 right-1/4 w-96 h-96 rounded-full bg-emerald-500/10 blur-[120px]" />
      </div>

      {/* Top Header */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 border-b border-white/8">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/25 to-emerald-500/20 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0 shadow-[0_0_20px_rgba(6,182,212,0.18)]">
            <HandIcon value={6} className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
              Hand Cricket Pro
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="min-h-[44px] px-3 rounded-xl bg-slate-900/70 border border-white/10 hover:border-cyan-400/40 text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <HelpCircle className="w-4 h-4 text-cyan-400" />
            <span>Rules</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900/70 border border-white/10 hover:border-cyan-400/40 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-5 h-5 text-slate-400" /> : <Volume2 className="w-5 h-5 text-emerald-400" />}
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

        {/* Two-Column Mode Grid on Desktop, Clean Stack on Mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Card 1: Play Online 1v1 (PeerJS) */}
          <section className="lg:col-span-7 rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-cyan-500/25 shadow-[0_0_35px_rgba(6,182,212,0.07)] p-5 sm:p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-cyan-300 text-xs font-semibold tracking-wide">
                    <Users className="w-4 h-4" />
                    <span>Online 1v1 Multiplayer</span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white mt-1">
                    Play With a Friend
                  </h2>
                  <p className="text-sm text-slate-300 mt-1 leading-relaxed">
                    Create a private 5-letter room or join a friend over real-time P2P with live chat.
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

                  {/* Host Match Settings: Wickets */}
                  <div>
                    <p className="text-xs font-medium text-slate-400 mb-2">Wickets per Innings</p>
                    <div className="grid grid-cols-3 gap-2">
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
                          {w} {w === 1 ? 'Wicket' : 'Wickets'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {connectionError && (
                    <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-300">
                      <span>{connectionError}</span>
                      <button
                        type="button"
                        onClick={onReconnect}
                        className="min-h-[36px] px-3 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 font-semibold text-rose-100 flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Reconnect</span>
                      </button>
                    </div>
                  )}

                  {/* Start Match CTA once Guest connects */}
                  {opponentName ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
                      <div>
                        <p className="text-xs text-slate-400">Opponent Joined</p>
                        <p className="text-sm font-bold text-emerald-300">{opponentName}</p>
                      </div>
                      <button
                        type="button"
                        onClick={onStartOnlineMatch}
                        className="min-h-[48px] px-6 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.28)] cursor-pointer"
                      >
                        <span>Start Live Toss</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Share the 5-letter code with your friend. The match starts as soon as they join.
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
                        {connectionStatus === 'connected'
                          ? `Connected to ${opponentName || 'Host'} — Waiting for Host to start...`
                          : connectionStatus === 'reconnecting'
                            ? 'Reconnecting...'
                            : connectionStatus === 'connecting'
                              ? 'Connecting to Host...'
                              : 'Disconnected'}
                      </span>

                      {(connectionStatus === 'disconnected' || connectionStatus === 'reconnecting') && (
                        <button
                          type="button"
                          onClick={onReconnect}
                          className="min-h-[36px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Reconnect</span>
                        </button>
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
              <span>Multi-STUN ICE enabled for cross-network 4G & 5G play</span>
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

              {/* Wickets Selector */}
              <div>
                <p className="text-xs font-medium text-slate-400 mb-2">Match Wickets</p>
                <div className="grid grid-cols-3 gap-2">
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
            </div>

            <button
              type="button"
              onClick={onStartSoloMatch}
              className="min-h-[54px] w-full px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.24)] active:scale-[0.98] transition-all cursor-pointer"
            >
              <Swords className="w-4 h-4" />
              <span>Play Solo Match</span>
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
          aria-label="How to play Hand Cricket Pro"
        >
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-bold text-white">Hand Cricket Rules (0–6)</h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                aria-label="Close rules"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex flex-col gap-3 text-sm text-slate-300 leading-relaxed">
              <p>
                <strong className="text-white">1. Secret Simultaneous Pick:</strong> Every ball, both the Batter and Bowler secretly tap a number from <span className="font-mono text-cyan-300">0</span> to <span className="font-mono text-cyan-300">6</span>. Choices stay hidden until both lock in.
              </p>
              <p>
                <strong className="text-rose-400">2. Same Number = OUT!</strong> If both players reveal the exact same number (including both picking <span className="font-mono">0</span>), the Batter loses a wicket.
              </p>
              <p>
                <strong className="text-slate-100">3. Batter 0 vs Bowler 1–6:</strong> Dot ball! <span className="font-mono">0</span> runs scored and the Batter stays safe.
              </p>
              <p>
                <strong className="text-emerald-400">4. Different Numbers (1–6):</strong> The Batter scores their chosen number of runs (<span className="font-mono">1</span> to <span className="font-mono">6</span>).
              </p>
              <p>
                <strong className="text-cyan-300">5. Chase & Win:</strong> Once all wickets fall in the 1st Innings, roles swap. Beat the target before losing all wickets to win!
              </p>
            </div>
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
    </div>
  );
};
