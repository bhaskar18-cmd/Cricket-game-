import React from 'react';
import { Home, RotateCcw, SlidersHorizontal } from 'lucide-react';

interface PostMatchActionsProps {
  onPlayAgain: () => void;
  onChangeSettings: () => void;
  onBackToLobby: () => void;
  isOnline?: boolean;
  waitingForRematch?: boolean;
  waitingLabel?: string;
  rematchHint?: string | null;
  primaryGradientClass?: string;
}

export const PostMatchActions: React.FC<PostMatchActionsProps> = ({
  onPlayAgain,
  onChangeSettings,
  onBackToLobby,
  isOnline = false,
  waitingForRematch = false,
  waitingLabel = 'Waiting for Opponent...',
  rematchHint = null,
  primaryGradientClass = 'from-cyan-400 to-emerald-400',
}) => {
  return (
    <div className="shrink-0 flex flex-col gap-2 pt-2 border-t border-white/10">
      {isOnline && rematchHint && !waitingForRematch && (
        <p className="text-xs text-center font-semibold text-emerald-300 bg-emerald-500/12 border border-emerald-400/35 rounded-xl py-1.5 px-3">
          {rematchHint}
        </p>
      )}

      <button
        type="button"
        onClick={onPlayAgain}
        disabled={isOnline && waitingForRematch}
        className={`min-h-[46px] w-full px-4 rounded-xl bg-gradient-to-r ${primaryGradientClass} hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-[0_0_22px_-6px_rgba(34,211,238,0.45)] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap`}
      >
        <RotateCcw className="w-4 h-4 shrink-0" />
        <span>{isOnline && waitingForRematch ? waitingLabel : 'Play Again'}</span>
      </button>

      <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onChangeSettings}
          className="min-h-[42px] px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 hover:border-cyan-400/45 text-slate-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <span>Change Mode / Settings</span>
        </button>

        <button
          type="button"
          onClick={onBackToLobby}
          className="min-h-[42px] px-3 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/12 hover:border-rose-400/40 text-slate-200 hover:text-rose-100 font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
        >
          <Home className="w-3.5 h-3.5 shrink-0" />
          <span>Back to Lobby</span>
        </button>
      </div>
    </div>
  );
};
