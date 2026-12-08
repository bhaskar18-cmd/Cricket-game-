import React from 'react';
import { Bot, Hand, Sparkles } from 'lucide-react';
import { TurnHandoverRequest } from '../types/game';

interface TeamTurnBannerProps {
  activePlayerName: string;
  isMyTurn: boolean;
  isPartnerTurn: boolean;
  isAITeammateTurn: boolean;
  isTakeoverActive?: boolean;
  onAskForTurn?: () => void;
  onPlayAITurn?: () => void;
  askPending?: boolean;
  roleLabel?: string;
}

export const TeamTurnBanner: React.FC<TeamTurnBannerProps> = ({
  activePlayerName,
  isMyTurn,
  isPartnerTurn,
  isAITeammateTurn,
  isTakeoverActive = false,
  onAskForTurn,
  onPlayAITurn,
  askPending = false,
  roleLabel,
}) => {
  return (
    <div className="w-full rounded-xl bg-slate-900/85 border border-white/12 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
            isMyTurn
              ? 'bg-emerald-400 animate-pulse'
              : isAITeammateTurn
                ? 'bg-cyan-400 animate-pulse'
                : 'bg-amber-400'
          }`}
        />
        <span className="text-xs font-semibold text-slate-200 truncate">
          {roleLabel ? `${roleLabel}: ` : 'Now Acting: '}
          <strong className={isMyTurn ? 'text-emerald-300' : 'text-white'}>
            {isMyTurn ? `${activePlayerName} (You)` : activePlayerName}
          </strong>
        </span>
      </div>

      {isPartnerTurn && onAskForTurn && (
        <button
          type="button"
          onClick={onAskForTurn}
          disabled={askPending}
          className="min-h-[34px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-60 border border-amber-400/50 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
        >
          <Hand className="w-3.5 h-3.5" />
          <span>{askPending ? 'Asked Partner...' : '🙋 Ask for Turn'}</span>
        </button>
      )}

      {isAITeammateTurn && !isTakeoverActive && onPlayAITurn && (
        <button
          type="button"
          onClick={onPlayAITurn}
          className="min-h-[34px] px-3 rounded-lg bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 shadow-[0_0_18px_rgba(6,182,212,0.45)] animate-pulse cursor-pointer shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>🎮 Play AI&apos;s Turn</span>
        </button>
      )}

      {isTakeoverActive && (
        <span className="px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-[11px] font-bold text-cyan-200 flex items-center gap-1 shrink-0">
          <Bot className="w-3 h-3" />
          <span>Playing AI&apos;s Turn</span>
        </span>
      )}
    </div>
  );
};

interface TurnHandoverModalProps {
  request: TurnHandoverRequest | null;
  onRespond: (accepted: boolean) => void;
}

export const TurnHandoverModal: React.FC<TurnHandoverModalProps> = ({
  request,
  onRespond,
}) => {
  if (!request) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Turn Handover Request"
    >
      <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-amber-400/45 p-5 shadow-2xl flex flex-col gap-4">
        <div>
          <p className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
            Teammate Request · Team {request.team}
          </p>
          <h3 className="font-display text-lg font-bold text-white mt-1">
            {request.fromPlayerName} wants to play this turn
          </h3>
          <p className="text-xs text-slate-300 mt-1">
            Give chance to {request.fromPlayerName} for this turn or keep your turn.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onRespond(false)}
            className="min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-sm cursor-pointer"
          >
            Keep Turn
          </button>
          <button
            type="button"
            onClick={() => onRespond(true)}
            className="min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm cursor-pointer"
          >
            Give Chance
          </button>
        </div>
      </div>
    </div>
  );
};
