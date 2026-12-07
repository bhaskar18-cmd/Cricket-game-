import React from 'react';
import {
  ArrowLeft,
  RefreshCw,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  CoinSide,
  ConnectionStatus,
  MatchState,
  PlayerSide,
} from '../types/game';
import { CoinSVG } from './HandIcon';

interface TossScreenProps {
  match: MatchState;
  localSide: PlayerSide;
  connectionStatus: ConnectionStatus;
  muted: boolean;
  onToggleMute: () => void;
  onReconnect: () => void;
  onExit: () => void;
  onGuestCall: (call: CoinSide) => void;
  onHostFlip: () => void;
  onWinnerChoose: (firstBatterSide: PlayerSide) => void;
}

export const TossScreen: React.FC<TossScreenProps> = ({
  match,
  localSide,
  connectionStatus,
  muted,
  onToggleMute,
  onReconnect,
  onExit,
  onGuestCall,
  onHostFlip,
  onWinnerChoose,
}) => {
  const { toss } = match;
  const isOnline = match.mode === 'online';

  // In Solo mode: localSide is 'host' (player), AI is 'guest'
  const canPickSide =
    toss.stage === 'PICK_SIDE' && (isOnline ? localSide === 'guest' : localSide === 'host');
  const canFlip =
    toss.stage === 'READY_TO_FLIP' && localSide === 'host';
  const isTossWinner =
    toss.stage === 'CHOOSE_INNINGS' && toss.winnerSide === localSide;

  const winnerName =
    toss.winnerSide === 'host'
      ? match.hostName
      : toss.winnerSide === 'guest'
        ? match.guestName
        : '';

  const coinFace: CoinSide = toss.coinResult || toss.guestCall || 'HEADS';

  return (
    <div className="h-[100dvh] w-full bg-[#070B14] text-slate-100 flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Ambient Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-80 h-80 rounded-full bg-cyan-500/12 blur-[110px]" />
      </div>

      {/* Top Bar */}
      <header className="relative z-10 h-14 px-4 sm:px-6 max-w-4xl w-full mx-auto flex items-center justify-between border-b border-white/8 shrink-0">
        <button
          type="button"
          onClick={onExit}
          className="min-h-[44px] px-3 -ml-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/8 flex items-center gap-1.5 text-sm font-medium cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Leave</span>
        </button>

        <div className="flex items-center gap-2">
          {isOnline && (
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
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
                  className="min-h-[36px] px-2.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-xs font-semibold text-rose-200 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reconnect</span>
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-900/70 border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>
        </div>
      </header>

      {/* Main Toss Arena */}
      <main className="relative z-10 flex-1 w-full max-w-xl mx-auto px-4 py-4 flex flex-col items-center justify-center gap-5">
        <div className="w-full rounded-3xl bg-slate-900/70 backdrop-blur-xl border border-white/10 p-5 sm:p-7 flex flex-col items-center text-center gap-5 shadow-2xl">
          <div>
            <p className="text-xs font-semibold text-cyan-300 tracking-wide">
              Match Toss · {match.maxWickets} {match.maxWickets === 1 ? 'Wicket' : 'Wickets'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
              {match.hostName} vs {match.guestName}
            </h2>
          </div>

          {/* 3D Animated Coin */}
          <div className="py-2 flex items-center justify-center" style={{ perspective: '800px' }}>
            <div className={toss.stage === 'FLIPPING' ? 'animate-coin-spin' : 'transition-transform duration-300'}>
              <CoinSVG side={coinFace} className="w-28 h-28 sm:w-32 sm:h-32 drop-shadow-[0_0_24px_rgba(6,182,212,0.3)]" />
            </div>
          </div>

          {/* Stage-specific Controls */}
          {toss.stage === 'PICK_SIDE' && (
            <div className="w-full flex flex-col gap-3">
              {canPickSide ? (
                <>
                  <p className="text-sm text-slate-300">
                    Call the coin toss to decide who chooses first!
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => onGuestCall('HEADS')}
                      className="min-h-[52px] rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-bold text-base active:scale-95 transition-all cursor-pointer"
                    >
                      Heads
                    </button>
                    <button
                      type="button"
                      onClick={() => onGuestCall('TAILS')}
                      className="min-h-[52px] rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold text-base active:scale-95 transition-all cursor-pointer"
                    >
                      Tails
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-sm text-cyan-300 font-medium py-2">
                  Waiting for {match.guestName} to call Heads or Tails...
                </p>
              )}
            </div>
          )}

          {toss.stage === 'READY_TO_FLIP' && (
            <div className="w-full flex flex-col gap-3">
              <p className="text-sm text-slate-300">
                {isOnline ? match.guestName : match.hostName} called{' '}
                <span className="font-mono font-bold text-cyan-300">{toss.guestCall}</span>
              </p>
              {canFlip ? (
                <button
                  type="button"
                  onClick={onHostFlip}
                  className="min-h-[52px] w-full rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 font-bold text-base shadow-[0_0_24px_rgba(6,182,212,0.3)] active:scale-[0.98] transition-all cursor-pointer"
                >
                  Flip Coin
                </button>
              ) : (
                <p className="text-sm text-cyan-300 font-medium py-2">
                  Waiting for {match.hostName} to flip the coin...
                </p>
              )}
            </div>
          )}

          {toss.stage === 'FLIPPING' && (
            <p className="text-sm font-semibold text-cyan-300 py-2">
              Flipping coin...
            </p>
          )}

          {toss.stage === 'CHOOSE_INNINGS' && (
            <div className="w-full flex flex-col gap-3.5">
              <div>
                <p className="text-xs font-semibold text-emerald-400">
                  Coin landed on {toss.coinResult}
                </p>
                <p className="font-display text-xl font-bold text-white mt-0.5">
                  {winnerName} won the toss!
                </p>
              </div>

              {isTossWinner ? (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onWinnerChoose(localSide)}
                    className="min-h-[52px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm sm:text-base active:scale-95 transition-all cursor-pointer"
                  >
                    Bat First
                  </button>
                  <button
                    type="button"
                    onClick={() => onWinnerChoose(localSide === 'host' ? 'guest' : 'host')}
                    className="min-h-[52px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm sm:text-base active:scale-95 transition-all cursor-pointer"
                  >
                    Bowl First
                  </button>
                </div>
              ) : (
                <p className="text-sm text-slate-300 py-2">
                  {winnerName} is choosing whether to Bat or Bowl first...
                </p>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
