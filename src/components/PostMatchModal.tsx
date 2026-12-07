import React from 'react';
import { Award, Flame, Home, RotateCcw, Trophy } from 'lucide-react';
import { MatchState, PlayerSide } from '../types/game';
import { getCricketSideLabel, getLocalCricketSide } from '../utils/gameEngine';

interface PostMatchModalProps {
  match: MatchState;
  localSide: PlayerSide;
  localPlayerId?: string;
  onPlayAgain: () => void;
  onExitLobby: () => void;
}

export const PostMatchModal: React.FC<PostMatchModalProps> = ({
  match,
  localSide,
  localPlayerId,
  onPlayAgain,
  onExitLobby,
}) => {
  const is2v2 = match.teamMode === '2v2' && Boolean(match.teamPlayers);
  const myId = localPlayerId || (localSide === 'host' ? 'host' : 'guest');
  const effectiveSide = getLocalCricketSide(match, myId, localSide);

  const isTie = match.winnerSide === 'TIE';
  const didLocalWin = match.winnerSide === effectiveSide;

  const inn1 = match.innings1;
  const inn2 = match.innings2;
  const so1 = match.superOver1;
  const so2 = match.superOver2;

  const allSummaries = [
    inn1 ? { label: '1st Innings', summary: inn1 } : null,
    inn2 ? { label: '2nd Innings', summary: inn2 } : null,
    so1 ? { label: 'Super Over · 1st', summary: so1 } : null,
    so2 ? { label: 'Super Over · 2nd', summary: so2 } : null,
  ].filter((x): x is { label: string; summary: NonNullable<typeof inn1> } => x !== null);

  const getPlayerName = (side: PlayerSide) => getCricketSideLabel(match, side);

  const highestPartnership = Math.max(
    ...allSummaries.map((item) => item.summary.highestStreak),
    0
  );
  const totalSixes = allSummaries.reduce((acc, item) => acc + item.summary.sixes, 0);
  const totalFours = allSummaries.reduce((acc, item) => acc + item.summary.fours, 0);

  const humanPlayers =
    is2v2 && match.teamPlayers ? match.teamPlayers.filter((p) => !p.isAI) : [];
  const readyIds = match.rematchReadyIds ?? [];

  const localRematchReady = is2v2
    ? readyIds.includes(myId)
    : localSide === 'host'
      ? match.hostRematchReady
      : match.guestRematchReady;
  const opponentRematchReady = is2v2
    ? readyIds.some((id) => id !== myId)
    : localSide === 'host'
      ? match.guestRematchReady
      : match.hostRematchReady;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match Summary"
    >
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900/95 border border-white/15 p-5 sm:p-6 shadow-2xl flex flex-col gap-5">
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
            {is2v2 ? '2v2 Match Complete' : 'Match Complete'}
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
          {allSummaries.map(({ label, summary }, idx) => {
            const name = getPlayerName(summary.batterSide);
            const isLocalBatter = summary.batterSide === effectiveSide;
            return (
              <div key={idx} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-400">{label}</p>
                  <p className="text-sm font-bold text-white truncate">
                    {name} {isLocalBatter ? (is2v2 ? '(Your Team)' : '(You)') : ''}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-lg font-bold text-cyan-300 tabular-nums">
                    {summary.runs}/{summary.wickets}
                  </p>
                  <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {summary.balls}b · {summary.fours}×4 · {summary.sixes}×6
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* 2v2 4-Player Individual Scorecard */}
        {is2v2 && match.teamPlayers && (
          <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3 flex flex-col gap-2">
            <p className="text-xs font-semibold text-slate-400">Player Batting Scorecard</p>
            <div className="flex flex-col gap-1.5">
              {match.teamPlayers.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-xl bg-slate-900/70 border border-white/8"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        p.team === 'A'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {p.team}
                    </span>
                    <span className="font-semibold text-white truncate">
                      {p.name}
                      {p.id === myId ? ' (You)' : ''}
                    </span>
                  </div>
                  <span className="font-mono text-slate-300 tabular-nums shrink-0">
                    <strong className="text-white">{p.runs}</strong>({p.balls}) · {p.fours}×4 ·{' '}
                    {p.sixes}×6
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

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
            {is2v2
              ? `${readyIds.length}/${humanPlayers.length} players ready for rematch! Tap Play Again.`
              : `${getPlayerName(effectiveSide === 'host' ? 'guest' : 'host')} wants a rematch! Tap Play Again.`}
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
                ? is2v2
                  ? `Waiting (${readyIds.length}/${humanPlayers.length} Ready)...`
                  : 'Waiting for Opponent...'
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
