import React from 'react';
import { Crosshair, Shield, Users, Zap } from 'lucide-react';
import {
  HealthMode,
  WallSize,
  WallSniperConfig,
  WallSniperMode,
} from '../types/wallSniper';
import { wallSniperAudio } from '../utils/wallSniperAudio';

interface WallSniperSetupProps {
  config: WallSniperConfig;
  onChangeConfig: (next: WallSniperConfig) => void;
  onStartMatch: () => void;
}

export const WallSniperSetup: React.FC<WallSniperSetupProps> = ({
  config,
  onChangeConfig,
  onStartMatch,
}) => {
  const selectMode = (mode: WallSniperMode) => {
    wallSniperAudio.playSelect();
    onChangeConfig({ ...config, mode });
  };

  const selectWallSize = (wallSize: WallSize) => {
    wallSniperAudio.playSelect();
    onChangeConfig({ ...config, wallSize });
  };

  const selectHealth = (maxHp: HealthMode) => {
    wallSniperAudio.playSelect();
    onChangeConfig({ ...config, maxHp });
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 px-4 py-5 sm:py-8">
      {/* Main Setup Glass Panel */}
      <section className="relative overflow-hidden rounded-2xl border border-cyan-500/25 bg-slate-900/75 p-5 shadow-[0_24px_60px_-20px_rgba(34,211,238,0.22)] backdrop-blur-xl sm:p-7">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-purple-600/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-56 w-56 rounded-full bg-cyan-500/15 blur-3xl"
        />

        <div className="relative flex flex-col gap-6">
          <div className="space-y-1.5">
            <h1
              className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
              style={{ textWrap: 'balance' }}
            >
              Lock cover. Track targets. Break the enemy wall.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Hide behind numbered bunker panels and snipe opposing operatives before they uncover your position.
            </p>
          </div>

          {/* 1. Battle Mode */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                Battle Mode
              </span>
              <span className="text-slate-400">
                {config.mode === '1v1' ? 'Solo Duel' : 'A1 → B1 → A2 → B2'}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => selectMode('1v1')}
                className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  config.mode === '1v1'
                    ? 'border-cyan-400/80 bg-cyan-500/15 text-white shadow-[0_0_24px_-6px_rgba(34,211,238,0.45)]'
                    : 'border-slate-700/80 bg-slate-950/50 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="text-sm font-semibold">1v1 vs. AI</span>
                <span className="text-xs text-slate-400">You vs. 1 Rival Sniper</span>
              </button>

              <button
                type="button"
                onClick={() => selectMode('2v2')}
                className={`flex min-h-[56px] flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400 ${
                  config.mode === '2v2'
                    ? 'border-purple-400/80 bg-purple-500/15 text-white shadow-[0_0_24px_-6px_rgba(168,85,247,0.45)]'
                    : 'border-slate-700/80 bg-slate-950/50 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="text-sm font-semibold">2v2 Team Battle</span>
                <span className="text-xs text-slate-400">
                  Team A (You + AI Partner) vs. Team B
                </span>
              </button>
            </div>
          </div>

          {/* 2. Wall Size */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
                Wall Size
              </span>
              <span className="text-slate-400">2-Row Bunker Grid</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => selectWallSize(8)}
                className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  config.wallSize === 8
                    ? 'border-cyan-400/80 bg-cyan-500/15 text-white shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)]'
                    : 'border-slate-700/80 bg-slate-950/50 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="text-sm font-semibold tabular-nums">8 Cover Slots</span>
                <span className="text-xs text-slate-400">Panels 1–8 (4 × 2)</span>
              </button>

              <button
                type="button"
                onClick={() => selectWallSize(10)}
                className={`flex min-h-[52px] flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  config.wallSize === 10
                    ? 'border-cyan-400/80 bg-cyan-500/15 text-white shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)]'
                    : 'border-slate-700/80 bg-slate-950/50 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="text-sm font-semibold tabular-nums">10 Cover Slots</span>
                <span className="text-xs text-slate-400">Panels 1–10 (5 × 2)</span>
              </button>
            </div>
          </div>

          {/* 3. Player Health */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-purple-400" aria-hidden="true" />
                Player Health
              </span>
              <span className="text-slate-400">Survival Rule</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => selectHealth(1)}
                className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
                  config.maxHp === 1
                    ? 'border-cyan-400/80 bg-cyan-500/15 text-white shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)]'
                    : 'border-slate-700/80 bg-slate-950/50 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="text-sm font-semibold">1-Hit Sudden Death</span>
                <span className="text-xs text-slate-400">One direct hit eliminates</span>
              </button>

              <button
                type="button"
                onClick={() => selectHealth(2)}
                className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border px-4 py-2.5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400 ${
                  config.maxHp === 2
                    ? 'border-purple-400/80 bg-purple-500/15 text-white shadow-[0_0_20px_-6px_rgba(168,85,247,0.4)]'
                    : 'border-slate-700/80 bg-slate-950/50 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span className="text-sm font-semibold">2 HP (Relocate After Hit)</span>
                <span className="text-xs text-slate-400">Survive 1 hit & dash to new cover</span>
              </button>
            </div>
          </div>

          {/* Primary Start Action */}
          <button
            type="button"
            onClick={() => {
              wallSniperAudio.playLock();
              onStartMatch();
            }}
            className="mt-1 flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-purple-500 px-6 py-3 text-base font-bold text-slate-950 shadow-[0_0_28px_-4px_rgba(34,211,238,0.55)] transition-transform duration-150 hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <Crosshair className="h-5 w-5" aria-hidden="true" />
            <span>Start Match</span>
          </button>
        </div>
      </section>

      {/* Concise Tactical Rules Row */}
      <div className="grid grid-cols-1 gap-3 text-xs text-slate-300 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3.5">
          <p className="font-semibold text-cyan-300">01. Lock Your Cover</p>
          <p className="mt-1 leading-relaxed text-slate-400">
            Tap a numbered panel on your bunker wall. In 2v2, your AI partner takes a separate slot.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3.5">
          <p className="font-semibold text-purple-300">02. Fire & Track</p>
          <p className="mt-1 leading-relaxed text-slate-400">
            Misses clear a panel permanently. Direct hits in 2 HP mode force the target to relocate.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-3.5">
          <p className="font-semibold text-cyan-300">03. Command Your Ally</p>
          <p className="mt-1 leading-relaxed text-slate-400">
            In 2v2, tap Play AI Partner&apos;s Shot within 2s to take control of A2&apos;s sniper shot.
          </p>
        </div>
      </div>
    </div>
  );
};
