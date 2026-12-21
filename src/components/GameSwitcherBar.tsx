import React from 'react';
import { ActiveGame } from '../types/game';

interface GameSwitcherBarProps {
  activeGame: ActiveGame;
  onSwitchGame: (game: ActiveGame) => void;
  compact?: boolean;
}

export const GameSwitcherBar: React.FC<GameSwitcherBarProps> = ({
  activeGame,
  onSwitchGame,
  compact = false,
}) => {
  const btnBase = `flex items-center justify-center gap-1 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
    compact
      ? 'min-h-[34px] px-1.5 sm:px-2.5 text-[10px] min-[390px]:text-[11px] sm:text-xs'
      : 'min-h-[38px] px-2.5 sm:px-3.5 text-xs sm:text-sm'
  }`;

  return (
    <div
      role="tablist"
      aria-label="Switch Arcade Game"
      className="inline-flex items-center max-w-full overflow-x-auto no-scrollbar p-0.5 sm:p-1 rounded-xl bg-slate-900/85 border border-white/12 shrink-1"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'cricket'}
        onClick={() => {
          if (activeGame !== 'cricket') onSwitchGame('cricket');
        }}
        className={`${btnBase} ${
          activeGame === 'cricket'
            ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">🏏</span>
        <span>Cricket</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'soccer'}
        onClick={() => {
          if (activeGame !== 'soccer') onSwitchGame('soccer');
        }}
        className={`${btnBase} ${
          activeGame === 'soccer'
            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">⚽</span>
        <span>Soccer</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'dots'}
        onClick={() => {
          if (activeGame !== 'dots') onSwitchGame('dots');
        }}
        className={`${btnBase} ${
          activeGame === 'dots'
            ? 'bg-sky-500/20 text-sky-200 border border-sky-400/50 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">🟦</span>
        <span>Dots</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'bricks'}
        onClick={() => {
          if (activeGame !== 'bricks') onSwitchGame('bricks');
        }}
        className={`${btnBase} ${
          activeGame === 'bricks'
            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/50 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">🧱</span>
        <span>Word Bricks</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'ludo'}
        onClick={() => {
          if (activeGame !== 'ludo') onSwitchGame('ludo');
        }}
        className={`${btnBase} ${
          activeGame === 'ludo'
            ? 'bg-rose-500/20 text-rose-200 border border-rose-400/50 shadow-[0_0_12px_rgba(244,63,94,0.2)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">🎲</span>
        <span>Ludo</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'sniper3d'}
        onClick={() => {
          if (activeGame !== 'sniper3d') onSwitchGame('sniper3d');
        }}
        className={`${btnBase} ${
          activeGame === 'sniper3d'
            ? 'bg-purple-500/20 text-purple-200 border border-purple-400/50 shadow-[0_0_12px_rgba(168,85,247,0.25)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">🎯</span>
        <span>Sniper 3D</span>
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={activeGame === 'bingo'}
        onClick={() => {
          if (activeGame !== 'bingo') onSwitchGame('bingo');
        }}
        className={`${btnBase} ${
          activeGame === 'bingo'
            ? 'bg-gradient-to-r from-cyan-500/25 to-purple-500/25 text-cyan-100 border border-cyan-400/60 shadow-[0_0_14px_rgba(34,211,238,0.28)]'
            : 'text-slate-400 hover:text-slate-200 border border-transparent'
        }`}
      >
        <span aria-hidden="true">🔢</span>
        <span>Bingo Pro</span>
      </button>
    </div>
  );
};
