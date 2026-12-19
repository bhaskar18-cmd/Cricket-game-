import React from 'react';
import { Award, Flame, Home, RotateCcw, Trophy } from 'lucide-react';
import {
  CricketPlayerMatchStats,
  InningsSummary,
  MatchState,
  PlayerSide,
} from '../types/game';
import {
  buildCricketFinalScorecard,
  formatOvers,
  getCricketSideLabel,
  getLocalCricketSide,
} from '../utils/gameEngine';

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

  const scorecard = match.finalScorecard ?? buildCricketFinalScorecard(match);
  const isTie = scorecard.winnerSide === 'TIE';
  const didLocalWin = scorecard.winnerSide === effectiveSide;
  const hasSuperOver = Boolean(scorecard.superOver1 || scorecard.superOver2);

  const inn1 = scorecard.innings1;
  const inn2 = scorecard.innings2;
  const so1 = scorecard.superOver1;
  const so2 = scorecard.superOver2;

  const allSummaries = [inn1, inn2, so1, so2].filter(
    (x): x is InningsSummary => x !== null
  );

  const getSideName = (side: PlayerSide) => getCricketSideLabel(match, side);

  const highestStreak = Math.max(
    ...allSummaries.map((item) => item.highestStreak),
    0
  );
  const totalSixes = allSummaries.reduce((acc, item) => acc + item.sixes, 0);
  const totalFours = allSummaries.reduce((acc, item) => acc + item.fours, 0);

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

  const teamAPlayers = scorecard.players.filter((p) => p.team === 'A');
  const teamBPlayers = scorecard.players.filter((p) => p.team === 'B');

  const getInningsBadge = (
    summary: InningsSummary,
    isMainInnings: boolean
  ): { text: string; toneClass: string } | null => {
    if (isMainInnings && hasSuperOver) {
      return {
        text: 'Super Over',
        toneClass: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
      };
    }
    if (scorecard.winnerSide === 'TIE') {
      return {
        text: 'Tie',
        toneClass: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
      };
    }
    if (scorecard.winnerSide === summary.batterSide) {
      return {
        text: 'Winner',
        toneClass: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200',
      };
    }
    return null;
  };

  const renderInningsCard = (
    title: string,
    summary: InningsSummary | null,
    isMainInnings: boolean
  ) => {
    if (!summary) {
      return (
        <div className="rounded-2xl bg-slate-950/60 border border-white/8 p-3.5 flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500">{title}</span>
          <p className="font-mono text-sm text-slate-500 mt-2">Did not bat</p>
        </div>
      );
    }

    const sideName = getSideName(summary.batterSide);
    const isLocalBatter = summary.batterSide === effectiveSide;
    const badge = getInningsBadge(summary, isMainInnings);
    const isWinnerCard = !isMainInnings
      ? scorecard.winnerSide === summary.batterSide
      : !hasSuperOver && scorecard.winnerSide === summary.batterSide;

    return (
      <div
        className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-2 ${
          isWinnerCard
            ? 'bg-emerald-500/10 border-emerald-400/40'
            : 'bg-slate-950/75 border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 whitespace-nowrap">
            {title}
          </span>
          {badge && (
            <span
              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${badge.toneClass}`}
            >
              {badge.text}
            </span>
          )}
        </div>

        <div className="min-w-0">
          <p className="text-sm font-bold text-white truncate">
            {sideName}
            {isLocalBatter && (
              <span className="text-xs font-medium text-cyan-300">
                {' '}
                {is2v2 ? '(Your Team)' : '(You)'}
              </span>
            )}
          </p>
        </div>

        <div>
          <p className="font-mono text-2xl font-extrabold text-cyan-300 tabular-nums leading-none">
            {summary.runs}
            <span className="text-slate-400 text-lg">/{summary.wickets}</span>
          </p>
          <p className="text-[11px] font-mono text-slate-400 tabular-nums mt-1.5">
            {formatOvers(summary.balls)} ov · {summary.fours}×4 · {summary.sixes}×6
          </p>
        </div>
      </div>
    );
  };

  const render1v1PlayerCard = (player: CricketPlayerMatchStats) => {
    const isTeamA = player.team === 'A';
    const isLocalPlayer =
      (player.id === 'host' && effectiveSide === 'host') ||
      (player.id === 'guest' && effectiveSide === 'guest');
    const isWinner =
      (isTeamA && scorecard.winnerSide === 'host') ||
      (!isTeamA && scorecard.winnerSide === 'guest');

    return (
      <div
        key={player.id}
        className={`rounded-2xl p-3.5 border flex flex-col gap-2.5 ${
          isWinner
            ? 'bg-emerald-500/8 border-emerald-400/35'
            : 'bg-slate-950/75 border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                isTeamA
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : 'bg-purple-500/20 text-purple-300'
              }`}
            >
              {player.slotLabel}
            </span>
            <p className="text-sm font-bold text-white truncate">
              {player.name}
              {isLocalPlayer && (
                <span className="text-xs font-medium text-cyan-300"> (You)</span>
              )}
            </p>
          </div>
          {isWinner && (
            <span className="text-[10px] font-bold text-emerald-300 whitespace-nowrap shrink-0">
              Winner
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8">
          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] font-semibold text-slate-400">Batting</span>
            <p className="font-mono text-sm font-bold text-white tabular-nums">
              {player.batting.runs}
              <span className="text-xs font-normal text-slate-400">
                {' '}
                ({player.batting.balls}b)
              </span>
            </p>
            <p className="font-mono text-[11px] text-slate-400 tabular-nums">
              {player.batting.fours}×4 · {player.batting.sixes}×6
            </p>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[10px] font-semibold text-slate-400">Bowling</span>
            <p className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
              {player.bowling.wickets}
              <span className="text-xs font-normal text-slate-400">
                {' '}
                {player.bowling.wickets === 1 ? 'wkt' : 'wkts'} ·{' '}
                {player.bowling.runsConceded} rc
              </span>
            </p>
            <p className="font-mono text-[11px] text-slate-400 tabular-nums">
              {formatOvers(player.bowling.balls)} ov bowled
            </p>
          </div>
        </div>
      </div>
    );
  };

  const render2v2TeamBlock = (
    teamLabel: string,
    teamSide: PlayerSide,
    players: CricketPlayerMatchStats[]
  ) => {
    const isTeamA = teamSide === 'host';
    const isMyTeam = effectiveSide === teamSide;
    const isWinner = scorecard.winnerSide === teamSide;

    return (
      <div
        className={`rounded-2xl p-3 border flex flex-col gap-2 ${
          isWinner
            ? 'bg-emerald-500/8 border-emerald-400/35'
            : 'bg-slate-950/75 border-white/10'
        }`}
      >
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/8">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`text-xs font-bold ${
                isTeamA ? 'text-cyan-300' : 'text-emerald-300'
              }`}
            >
              {teamLabel}
            </span>
            {isMyTeam && (
              <span className="text-[11px] font-medium text-slate-400">
                (Your Team)
              </span>
            )}
          </div>
          {isWinner && (
            <span className="text-[10px] font-bold text-emerald-300 whitespace-nowrap">
              Winner
            </span>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {players.map((p) => (
            <div
              key={p.id}
              className="rounded-xl bg-slate-900/80 border border-white/8 px-2.5 py-2 flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                      isTeamA
                        ? 'bg-cyan-500/20 text-cyan-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {p.slotLabel}
                  </span>
                  <span className="text-xs font-bold text-white truncate">
                    {p.name}
                    {p.id === myId ? ' (You)' : ''}
                  </span>
                </div>
                {p.isAI && (
                  <span className="text-[10px] font-medium text-slate-400 shrink-0">
                    AI
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="flex items-baseline justify-between gap-1 bg-slate-950/60 rounded-lg px-2 py-1">
                  <span className="text-slate-400">Bat</span>
                  <span className="font-mono text-white tabular-nums font-semibold">
                    {p.batting.runs}({p.batting.balls})
                    <span className="text-slate-400 font-normal">
                      {' '}
                      · {p.batting.fours}×4 · {p.batting.sixes}×6
                    </span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-1 bg-slate-950/60 rounded-lg px-2 py-1">
                  <span className="text-slate-400">Bowl</span>
                  <span className="font-mono text-cyan-200 tabular-nums font-semibold">
                    {p.bowling.wickets}w-{p.bowling.runsConceded}r
                    <span className="text-slate-400 font-normal">
                      {' '}
                      ({formatOvers(p.bowling.balls)})
                    </span>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match Summary"
    >
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900/95 border border-white/15 p-4 sm:p-6 shadow-2xl flex flex-col gap-4">
        {/* Winner Header */}
        <div className="text-center flex flex-col items-center gap-1.5">
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
              isTie
                ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                : didLocalWin
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.22)]'
                  : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300'
            }`}
          >
            {isTie ? <Award className="w-6 h-6" /> : <Trophy className="w-6 h-6" />}
          </div>
          <p className="text-xs font-semibold tracking-wide text-slate-400">
            {is2v2 ? '2v2 Match Complete' : '1v1 Match Complete'}
          </p>
          <h2
            className="font-display text-2xl sm:text-3xl font-extrabold text-white"
            style={{ textWrap: 'balance' }}
          >
            {isTie
              ? 'Match Tied!'
              : didLocalWin
                ? 'Victory!'
                : `${getSideName(scorecard.winnerSide as PlayerSide)} Wins`}
          </h2>
          <p className="text-sm font-semibold text-emerald-300">
            {scorecard.winMarginText}
          </p>
        </div>

        {/* 1. Side-by-Side Team / Innings Totals */}
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2.5">
            {renderInningsCard('Innings 1', inn1, true)}
            {renderInningsCard('Innings 2', inn2, true)}
          </div>

          {hasSuperOver && (
            <div className="flex flex-col gap-1.5 pt-1">
              <p className="text-[11px] font-semibold text-amber-300 text-center">
                Super Over Decider
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {renderInningsCard('Super Over 1', so1, false)}
                {renderInningsCard('Super Over 2', so2, false)}
              </div>
            </div>
          )}
        </div>

        {/* 2. Individual Batting & Bowling Scorecard (All Players) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="text-xs font-bold text-slate-300">
              {is2v2
                ? 'All Players · Batting & Bowling Stats'
                : 'Player Batting & Bowling Stats'}
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">
              {is2v2 ? 'Bat: R(B) · Bowl: W-RC' : 'Full Scorecard'}
            </span>
          </div>

          {is2v2 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {render2v2TeamBlock('Team A', 'host', teamAPlayers)}
              {render2v2TeamBlock('Team B', 'guest', teamBPlayers)}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {scorecard.players.map((player) => render1v1PlayerCard(player))}
            </div>
          )}
        </div>

        {/* Highlights */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-slate-950/60 border border-white/8 p-2.5">
            <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              <span>Best Streak</span>
            </p>
            <p className="font-mono text-base font-bold text-white tabular-nums mt-0.5">
              {highestStreak}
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
              : `${getSideName(effectiveSide === 'host' ? 'guest' : 'host')} wants a rematch! Tap Play Again.`}
          </p>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onPlayAgain}
            disabled={match.mode === 'online' && localRematchReady}
            className="min-h-[48px] flex-1 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap active:scale-[0.98] transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 shrink-0" />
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
            className="min-h-[48px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Lobby</span>
          </button>
        </div>
      </div>
    </div>
  );
};
