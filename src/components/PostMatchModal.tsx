import React from 'react';
import { Award, Flame, Home, RotateCcw, Trophy } from 'lucide-react';
import { MatchState, PlayerSide } from '../types/game';

interface PostMatchModalProps {
  match: MatchState;
  localSide: PlayerSide;
  onPlayAgain: () => void;
  onExitLobby: () => void;
}

export const PostMatchModal: React.FC<PostMatchModalProps> = ({
  match,
  localSide,
  onPlayAgain,
  onExitLobby,
}) => {
  const isTie = match.winnerSide === 'TIE';
  const didLocalWin = match.winnerSide === localSide;

  const inn1 = match.innings1;
  const inn2 = match.innings2;

  const getPlayerName = (side: PlayerSide) =>
    side === 'host' ? match.hostName : match.guestName;

  const highestPartnership = Math.max(
    inn1?.highestStreak ?? 0,
    inn2?.highestStreak ?? 0
  );
  const totalSixes = (inn1?.sixes ?? 0) + (inn2?.sixes ?? 0);
  const totalFours = (inn1?.fours ?? 0) + (inn2?.fours ?? 0);

  const localRematchReady =
    localSide === 'host' ? match.hostRematchReady : match.guestRematchReady;
  const opponentRematchReady =
    localSide === 'host' ? match.guestRematchReady : match.hostRematchReady;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match Summary"
    >
      <div className="w-full max-w-md rounded-3xl bg-slate-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-5">
        {/* Winner Banner */}
        <div className="text-center flex flex-col items-center gap-2">
          <div
            className={`w-14 h-14 rounded-2xl flex items-center justify-center border ${
              isTie
                ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                : didLocalWin
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-[0_0_28px_rgba(16,185,129,0.25)]'
                  : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
            }`}
          >
            {isTie ? <Award className="w-7 h-7" /> : <Trophy className="w-7 h-7" />}
          </div>
          <p className="text-xs font-semibold tracking-wide text-slate-400">
            Match Complete
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
            {isTie
              ? 'Match Tied!'
              : didLocalWin
                ? 'Victory!'
                : `${getPlayerName(match.winnerSide as PlayerSide)} Wins`}
          </h2>
          <p className="text-sm font-medium text-emerald-300">{match.winMarginText}</p>
        </div>

        {/* Final Scorecards */}
        <div className="rounded-2xl bg-slate-950/75 border border-white/10 divide-y divide-white/8 overflow-hidden">
          {[inn1, inn2].map((inn, idx) => {
            if (!inn) return null;
            const name = getPlayerName(inn.batterSide);
            const isLocalBatter = inn.batterSide === localSide;
            return (
              <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-400">
                    {idx === 0 ? '1st Innings' : '2nd Innings'}
                  </p>
                  <p className="text-sm font-bold text-white truncate">
                    {name} {isLocalBatter ? '(You)' : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-lg font-bold text-cyan-300 tabular-nums">
                    {inn.runs}/{inn.wickets}
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {inn.balls} balls · {inn.fours}×4 · {inn.sixes}×6
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Highlights */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-slate-950/60 border border-white/8 p-2.5">
            <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>Best Streak</span>
            </p>
            <p className="font-mono text-base font-bold text-white tabular-nums mt-0.5">
              {highestPartnership}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-white/8 p-2.5">
            <p className="text-[11px] text-slate-400">Total Sixes</p>
            <p className="font-mono text-base font-bold text-emerald-300 tabular-nums mt-0.5">
              {totalSixes}
            </p>
          </div>
          <div className="rounded-xl bg-slate-950/60 border border-white/8 p-2.5">
            <p className="text-[11px] text-slate-400">Total Fours</p>
            <p className="font-mono text-base font-bold text-cyan-300 tabular-nums mt-0.5">
              {totalFours}
            </p>
          </div>
        </div>

        {/* Rematch Handshake Notice */}
        {match.mode === 'online' && opponentRematchReady && !localRematchReady && (
          <p className="text-xs text-center font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 rounded-xl py-2 px-3">
            {getPlayerName(localSide === 'host' ? 'guest' : 'host')} wants a rematch! Tap Play Again.
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onPlayAgain}
            disabled={match.mode === 'online' && localRematchReady}
            className="min-h-[50px] flex-1 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>
              {match.mode === 'online' && localRematchReady
                ? 'Waiting for Opponent...'
                : 'Play Again (Rematch)'}
            </span>
          </button>
          <button
            type="button"
            onClick={onExitLobby}
            className="min-h-[50px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Lobby</span>
          </button>
        </div>
      </div>
    </div>
  );
};
