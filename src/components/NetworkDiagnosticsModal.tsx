import React, { useCallback, useEffect, useRef, useState } from 'react';
import Peer from 'peerjs';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { getIceServers } from '../hooks/usePeerConnection';
import { PeerPingResult, RoomPlayer } from '../types/game';

type CheckStatus = 'idle' | 'running' | 'pass' | 'fallback' | 'fail' | 'neutral';

interface StepState {
  status: CheckStatus;
  summary: string;
  detail?: string;
}

interface NetworkDiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
  connectedPeersCount: number;
  roomRoster: RoomPlayer[];
  onMeasureLiveRoomPings: () => Promise<PeerPingResult[]>;
}

const INITIAL_STEP: StepState = {
  status: 'idle',
  summary: 'Waiting...',
};

function renderBadge(status: CheckStatus) {
  switch (status) {
    case 'running':
      return <Loader2 className="w-4 h-4 text-cyan-300 animate-spin shrink-0" />;
    case 'pass':
      return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />;
    case 'fallback':
      return <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />;
    case 'fail':
      return <XCircle className="w-4 h-4 text-rose-400 shrink-0" />;
    case 'neutral':
      return <Activity className="w-4 h-4 text-slate-400 shrink-0" />;
    default:
      return <span className="w-3.5 h-3.5 rounded-full bg-slate-700 shrink-0" />;
  }
}

function getCardBorder(status: CheckStatus): string {
  switch (status) {
    case 'pass':
      return 'border-emerald-500/35 bg-emerald-500/8';
    case 'fallback':
      return 'border-amber-500/35 bg-amber-500/8';
    case 'fail':
      return 'border-rose-500/40 bg-rose-500/10';
    case 'running':
      return 'border-cyan-500/40 bg-cyan-500/8';
    default:
      return 'border-white/10 bg-slate-950/60';
  }
}

export const NetworkDiagnosticsModal: React.FC<NetworkDiagnosticsModalProps> = ({
  open,
  onClose,
  connectedPeersCount,
  roomRoster,
  onMeasureLiveRoomPings,
}) => {
  const [step1, setStep1] = useState<StepState>(INITIAL_STEP);
  const [step2, setStep2] = useState<StepState>(INITIAL_STEP);
  const [step3, setStep3] = useState<StepState>(INITIAL_STEP);
  const [step4, setStep4] = useState<StepState>(INITIAL_STEP);
  const [livePings, setLivePings] = useState<PeerPingResult[]>([]);
  const [isRunning, setIsRunning] = useState(false);

  const runIdRef = useRef(0);
  const cleanupFnsRef = useRef<Array<() => void>>([]);

  const runCleanup = useCallback(() => {
    cleanupFnsRef.current.forEach((fn) => {
      try {
        fn();
      } catch {
        // Ignore cleanup errors
      }
    });
    cleanupFnsRef.current = [];
  }, []);

  const runDiagnostics = useCallback(async () => {
    runCleanup();
    const runId = ++runIdRef.current;
    const isStale = () => runId !== runIdRef.current;

    setIsRunning(true);
    setLivePings([]);
    setStep1({ status: 'running', summary: 'Checking device & internet...' });
    setStep2({ status: 'idle', summary: 'Queued after internet check...' });
    setStep3({ status: 'idle', summary: 'Queued after signaling check...' });
    setStep4({
      status: connectedPeersCount > 0 ? 'idle' : 'neutral',
      summary:
        connectedPeersCount > 0
          ? 'Queued after ICE check...'
          : 'Not connected to a peer room yet',
    });

    // 1. Device Network & Internet Check
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      if (isStale()) return;
      setStep1({
        status: 'fail',
        summary: 'Device offline (navigator.onLine is false)',
        detail: 'Enable Wi-Fi or mobile data and tap Re-Test.',
      });
    } else {
      const controller = new AbortController();
      const abortTimer = window.setTimeout(() => controller.abort(), 3500);
      cleanupFnsRef.current.push(() => {
        window.clearTimeout(abortTimer);
        controller.abort();
      });

      const t0 = performance.now();
      try {
        await fetch('https://0.peerjs.com/', {
          mode: 'no-cors',
          cache: 'no-store',
          signal: controller.signal,
        });
        window.clearTimeout(abortTimer);
        if (isStale()) return;
        const ms = Math.max(1, Math.round(performance.now() - t0));
        setStep1({
          status: 'pass',
          summary: `Online · Internet reachable (${ms} ms)`,
        });
      } catch {
        window.clearTimeout(abortTimer);
        if (isStale()) return;
        setStep1({
          status: 'fail',
          summary: 'No internet response',
          detail: 'Wi-Fi router has no internet or DNS is blocked.',
        });
      }
    }

    if (isStale()) return;

    const iceServers = await getIceServers();
    if (isStale()) return;

    // 2. PeerJS Signaling Cloud Handshake
    setStep2({ status: 'running', summary: 'Handshaking with PeerServer cloud...' });
    await new Promise<void>((resolve) => {
      let settled = false;
      const t0 = performance.now();
      let tempPeer: Peer | null = null;
      let timerId = 0;

      const finish = (nextState: StepState) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timerId);
        if (tempPeer) {
          try {
            tempPeer.destroy();
          } catch {
            // Ignore destroy error
          }
          tempPeer = null;
        }
        if (!isStale()) {
          setStep2(nextState);
        }
        resolve();
      };

      cleanupFnsRef.current.push(() => {
        settled = true;
        window.clearTimeout(timerId);
        if (tempPeer) {
          try {
            tempPeer.destroy();
          } catch {
            // Ignore
          }
          tempPeer = null;
        }
      });

      try {
        tempPeer = new Peer({
          debug: 0,
          pingInterval: 5000,
          config: {
            iceServers,
            iceCandidatePoolSize: 4,
          },
        });

        timerId = window.setTimeout(() => {
          finish({
            status: 'fail',
            summary: 'Signaling timeout (6.5s)',
            detail: 'Wi-Fi router has no internet or PeerServer port 443 is blocked.',
          });
        }, 6500);

        tempPeer.on('open', (id) => {
          const ms = Math.max(1, Math.round(performance.now() - t0));
          finish({
            status: 'pass',
            summary: `Cloud ID ready (${ms} ms)`,
            detail: `ID: ${id.slice(0, 12)}…`,
          });
        });

        tempPeer.on('error', () => {
          finish({
            status: 'fail',
            summary: 'Signaling handshake failed',
            detail: 'Cannot reach PeerServer cloud — verify internet access.',
          });
        });
      } catch {
        finish({
          status: 'fail',
          summary: 'WebRTC / PeerJS unavailable',
          detail: 'Browser blocked Peer initialization.',
        });
      }
    });

    if (isStale()) return;

    // 3. STUN & TURN ICE Candidate Check (awaits up to 4500ms for TURN relay)
    setStep3({ status: 'running', summary: 'Testing STUN & TURN Relay servers...' });
    await new Promise<void>((resolve) => {
      let settled = false;
      let pc: RTCPeerConnection | null = null;
      let timerId = 0;
      let hasSrflx = false;
      let hasRelay = false;

      const evaluate = () => {
        if (hasRelay && hasSrflx) {
          return {
            status: 'pass' as CheckStatus,
            summary: '✅ TURN Relay Ready · Direct P2P Ready (STUN srflx)',
            detail: 'Cross-city Wi-Fi and Mobile Data relay verified.',
          };
        }
        if (hasRelay) {
          return {
            status: 'pass' as CheckStatus,
            summary: '✅ TURN Relay Ready (Carrier/Firewall Relay)',
            detail: 'Relay candidate gathered — cross-network rooms supported.',
          };
        }
        if (hasSrflx) {
          return {
            status: 'fallback' as CheckStatus,
            summary: 'Direct P2P Ready (STUN only)',
            detail: 'TURN relay candidate did not respond within 4.5s.',
          };
        }
        return {
          status: 'fail' as CheckStatus,
          summary: 'No STUN or TURN candidates gathered',
          detail: 'Wi-Fi router has no internet or TURN port 443 is blocked.',
        };
      };

      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timerId);
        if (pc) {
          try {
            pc.onicecandidate = null;
            pc.onicegatheringstatechange = null;
            pc.close();
          } catch {
            // Ignore
          }
          pc = null;
        }
        if (!isStale()) {
          setStep3(evaluate());
        }
        resolve();
      };

      cleanupFnsRef.current.push(() => {
        settled = true;
        window.clearTimeout(timerId);
        if (pc) {
          try {
            pc.onicecandidate = null;
            pc.onicegatheringstatechange = null;
            pc.close();
          } catch {
            // Ignore
          }
          pc = null;
        }
      });

      if (typeof RTCPeerConnection === 'undefined') {
        finish();
        return;
      }

      try {
        pc = new RTCPeerConnection({
          iceServers,
          iceCandidatePoolSize: 4,
        });

        pc.createDataChannel('diag');

        pc.onicecandidate = (ev) => {
          if (!ev.candidate) {
            finish();
            return;
          }
          const candStr = ev.candidate.candidate || '';
          const candType = ev.candidate.type;
          if (candType === 'srflx' || candStr.includes(' typ srflx')) {
            hasSrflx = true;
          }
          if (candType === 'relay' || candStr.includes(' typ relay')) {
            hasRelay = true;
          }
          if (hasSrflx && hasRelay) {
            finish();
          }
        };

        pc.onicegatheringstatechange = () => {
          if (pc && pc.iceGatheringState === 'complete') {
            finish();
          }
        };

        timerId = window.setTimeout(finish, 4500);

        pc.createOffer()
          .then((offer) => (pc ? pc.setLocalDescription(offer) : undefined))
          .catch(() => finish());
      } catch {
        finish();
      }
    });

    if (isStale()) return;

    // 4. Live Room Ping (RTT ms) When Inside an Active Room
    if (connectedPeersCount > 0) {
      setStep4({ status: 'running', summary: 'Pinging connected room peers...' });
      const results = await onMeasureLiveRoomPings();
      if (isStale()) return;

      const rosterMap = new Map(roomRoster.map((p) => [p.id, p.name]));
      const labeled = results.map((r) => {
        const playerName = rosterMap.get(r.peerId);
        return {
          ...r,
          label: playerName ? `${r.label} (${playerName})` : r.label,
        };
      });
      setLivePings(labeled);

      if (labeled.length === 0) {
        setStep4({
          status: 'neutral',
          summary: 'No open peer data channel yet',
        });
      } else {
        const allOk = labeled.every((r) => r.status === 'ok');
        const anyOk = labeled.some((r) => r.status === 'ok');
        setStep4({
          status: allOk ? 'pass' : anyOk ? 'fallback' : 'fail',
          summary: allOk
            ? `Measured ${labeled.length} live ${labeled.length === 1 ? 'peer' : 'peers'}`
            : 'Some peers timed out',
        });
      }
    } else {
      setStep4({
        status: 'neutral',
        summary: 'Join or create a room to measure live RTT ms',
      });
    }

    if (!isStale()) {
      setIsRunning(false);
    }
  }, [connectedPeersCount, onMeasureLiveRoomPings, roomRoster, runCleanup]);

  useEffect(() => {
    if (open) {
      void runDiagnostics();
    } else {
      runIdRef.current += 1;
      runCleanup();
      setIsRunning(false);
    }
    return () => {
      runIdRef.current += 1;
      runCleanup();
    };
  }, [open, runCleanup, runDiagnostics]);

  if (!open) return null;

  const steps: Array<{ num: number; title: string; state: StepState; isLivePing?: boolean }> = [
    { num: 1, title: 'Device Network & Internet', state: step1 },
    { num: 2, title: 'PeerJS Signaling Cloud', state: step2 },
    { num: 3, title: 'STUN & TURN ICE Candidates', state: step3 },
    { num: 4, title: 'Live Room Ping (RTT)', state: step4, isLivePing: true },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Connection Test and Diagnostics"
    >
      <div className="w-full max-w-md max-h-[92dvh] rounded-2xl bg-slate-900 border border-cyan-500/30 shadow-[0_0_40px_rgba(6,182,212,0.18)] p-4 flex flex-col gap-3">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shrink-0">
              <Wifi className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-white truncate">
                Connection Test &amp; Diagnostics
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                WebRTC, PeerServer &amp; TURN health check
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close diagnostics"
            className="min-h-[38px] min-w-[38px] rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4 Sequential Check Cards */}
        <div className="flex flex-col gap-2">
          {steps.map(({ num, title, state, isLivePing }) => (
            <div
              key={num}
              className={`rounded-xl border px-3 py-2 flex flex-col gap-1 transition-colors ${getCardBorder(
                state.status
              )}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[10px] font-bold text-slate-400 shrink-0">
                    0{num}
                  </span>
                  <span className="text-xs font-bold text-white truncate">{title}</span>
                </div>
                {renderBadge(state.status)}
              </div>

              <p className="text-[11px] font-medium text-slate-200 leading-snug">
                {state.summary}
              </p>

              {state.detail && (
                <p className="text-[10px] text-slate-400 leading-snug">{state.detail}</p>
              )}

              {isLivePing && livePings.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {livePings.map((ping) => {
                    const dot =
                      ping.status === 'timeout' || ping.rttMs === null
                        ? '🔴'
                        : ping.rttMs <= 110
                          ? '🟢'
                          : '🟡';
                    return (
                      <span
                        key={ping.peerId}
                        className="px-2 py-0.5 rounded-md bg-slate-900/90 border border-white/10 font-mono text-[11px] font-semibold text-cyan-200 tabular-nums"
                      >
                        {ping.label}:{' '}
                        {ping.status === 'ok' && ping.rttMs !== null
                          ? `${ping.rttMs} ms`
                          : 'Timeout'}{' '}
                        {dot}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Airplane Mode + Wi-Fi 2-Line Tip */}
        <div className="rounded-xl bg-cyan-500/8 border border-cyan-400/25 px-3 py-2">
          <p className="text-[11px] text-cyan-200/90 leading-snug">
            <strong className="text-cyan-300">Testing Airplane Mode?</strong> Turn Airplane Mode
            ON, enable Wi-Fi, connect to an internet-enabled router, and tap Re-Test — all 3
            checks should turn green.
          </p>
        </div>

        {/* Footer Controls */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => void runDiagnostics()}
            className="min-h-[44px] rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 disabled:opacity-55 text-slate-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRunning ? 'animate-spin' : ''}`} />
            <span>{isRunning ? 'Testing...' : 'Re-Test'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 font-semibold text-xs sm:text-sm cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
