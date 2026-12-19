import React from 'react';
import { Home, X } from 'lucide-react';

interface LeaveLobbyModalProps {
  open: boolean;
  gameTitle?: string;
  onCancel: () => void;
  onConfirmLeave: () => void;
}

export const LeaveLobbyModal: React.FC<LeaveLobbyModalProps> = ({
  open,
  gameTitle,
  onCancel,
  onConfirmLeave,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/88 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-lobby-title"
    >
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-cyan-500/35 p-5 shadow-2xl flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              {gameTitle || 'Active Match'}
            </p>
            <h3
              id="leave-lobby-title"
              className="font-display text-lg font-extrabold text-white mt-0.5"
            >
              Leave to Main Lobby?
            </h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Returning to the lobby will end the current match and reset active timers.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Stay in match"
            className="min-h-[34px] min-w-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-sm cursor-pointer"
          >
            Stay
          </button>
          <button
            type="button"
            onClick={onConfirmLeave}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-500 to-purple-500 hover:brightness-110 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Leave to Lobby</span>
          </button>
        </div>
      </div>
    </div>
  );
};
