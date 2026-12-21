import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BingoProArena } from './components/BingoProArena';
import { ChatDrawer } from './components/ChatDrawer';
import { DotsBoxesArena } from './components/DotsBoxesArena';
import { FlickSoccerArena, IncomingSoccerShot } from './components/FlickSoccerArena';
import { LobbyScreen } from './components/LobbyScreen';
import { LudoArena } from './components/LudoArena';
import { MatchArena } from './components/MatchArena';
import { PostMatchModal } from './components/PostMatchModal';
import { TurnHandoverModal } from './components/TeamTurnBanner';
import { TossScreen } from './components/TossScreen';
import { WallSniper3DArena } from './components/WallSniper3DArena';
import { WordBricksArena } from './components/WordBricksArena';
import {
  generateRoomCode,
  normalizeRoomCode,
  usePeerConnection,
} from './hooks/usePeerConnection';
import {
  AIDifficulty,
  ActiveGame,
  BricksMatchState,
  BricksSecretSetup,
  ChatMessage,
  CoinSide,
  CricketLobbySlot,
  CricketSwapRequest,
  CricketTeamId,
  CricketTeamMode,
  DotsGridSize,
  DotsLineOrientation,
  DotsMatchState,
  GameTeamMode,
  HandNumber,
  LudoMatchState,
  LudoMode,
  LudoPlayerCount,
  LudoTokensPerPlayer,
  MatchFormat,
  MatchState,
  OversOption,
  PeerMessage,
  PlayerSide,
  RoomPlayer,
  Sniper3DMatchState,
  Sniper3DUnitId,
  SoccerBall,
  SoccerMatchState,
  SoccerPuck,
  SoccerTargetGoals,
  TurnHandoverRequest,
  WicketOption,
  WordLength,
  WordRuleMode,
} from './types/game';
import {
  BingoGridDim,
  BingoPlayerCount,
  BingoPublicMatchState,
} from './types/bingoPro';
import {
  chooseBingoNumberForBoard,
  createBingoPublicState,
  createShuffledBoard,
  isValidCompleteBingoBoard,
  markBingoPlayerReady,
  resolveBingoHostCall,
} from './utils/bingoProEngine';
import { chooseAINumber, chooseAITossDecision } from './utils/ai';
import {
  applyBricksGuessResult,
  applyBricksSmashResult,
  createAISecretSetup,
  createInitialBricksState,
  evaluateSmashAgainstSecret,
} from './utils/bricksEngine';
import { applyDotsMove, createInitialDotsState } from './utils/dotsEngine';
import {
  createDefaultCricketSlots,
  createInitialMatchState,
  createRematchState,
  getLocalCricketSide,
  resolveBallOutcome,
  startCricketMatchFromToss,
  syncCricketSlotsWithPlayers,
  transitionToNextInnings,
} from './utils/gameEngine';
import {
  advanceLudoNoMoveTurn,
  applyLudoDiceRoll,
  applyLudoTokenMove,
  buildRoomRoster,
  createInitialLudoState,
} from './utils/ludoEngine';
import {
  SNIPER3D_AI_TAKEOVER_MS,
  advanceSniper3DTurnOrFinish,
  chooseSniper3DAiAimPoint,
  computeAuthoritativeSniperShot,
  createInitialSniper3DState,
  stepSniper3DAiReposition,
} from './utils/sniper3dEngine';
import { createInitialSoccerState, createKickoffFormation } from './utils/soccerPhysics';
import { soundEngine } from './utils/sound';
import {
  advanceTurnSlotToSide,
  getPlayerAtTurnSlot,
  getTurnSideForSlot,
  hasHumanOnTeam,
} from './utils/teamUtils';

const PLAYER_NAME_KEY = 'hcp_player_name_v1';

function loadInitialPlayerName(): string {
  try {
    return localStorage.getItem(PLAYER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

function getRandomCoinSide(): CoinSide {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] % 2 === 0 ? 'HEADS' : 'TAILS';
}

export function App() {
  // Core profile & lobby navigation
  const [activeGame, setActiveGame] = useState<ActiveGame>('cricket');
  const [playerName, setPlayerName] = useState<string>(loadInitialPlayerName);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Online room state
  const [onlineMode, setOnlineMode] = useState<'none' | 'create' | 'join'>('none');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [roomRoster, setRoomRoster] = useState<RoomPlayer[]>([]);

  // Per-game mode & setup options
  const [cricketTeamMode, setCricketTeamMode] = useState<CricketTeamMode>('1v1');
  const [soccerTeamMode, setSoccerTeamMode] = useState<GameTeamMode>('1v1');
  const [dotsTeamMode, setDotsTeamMode] = useState<GameTeamMode>('1v1');
  const [bricksTeamMode, setBricksTeamMode] = useState<GameTeamMode>('1v1');
  const [ludoMode, setLudoMode] = useState<LudoMode>('ffa');
  const [sniper3dTeamMode, setSniper3dTeamMode] = useState<GameTeamMode>('1v1');

  const [cricketSlots, setCricketSlots] = useState<CricketLobbySlot[]>(() =>
    createDefaultCricketSlots(loadInitialPlayerName() || 'Host')
  );
  const [pendingSwapRequest, setPendingSwapRequest] =
    useState<CricketSwapRequest | null>(null);
  const [swapStatusBanner, setSwapStatusBanner] = useState<string | null>(null);

  const [matchFormat, setMatchFormat] = useState<MatchFormat>('limited');
  const [maxWickets, setMaxWickets] = useState<WicketOption>(3);
  const [maxOvers, setMaxOvers] = useState<OversOption>(2);
  const [soccerTargetGoals, setSoccerTargetGoals] = useState<SoccerTargetGoals>(3);
  const [dotsGridSize, setDotsGridSize] = useState<DotsGridSize>(7);
  const [bricksWordLength, setBricksWordLength] = useState<WordLength>(5);
  const [bricksWordRule, setBricksWordRule] = useState<WordRuleMode>('dictionary');
  const [ludoPlayerCount, setLudoPlayerCount] = useState<LudoPlayerCount>(4);
  const [ludoTokensPerPlayer, setLudoTokensPerPlayer] =
    useState<LudoTokensPerPlayer>(4);
  const [bingoRows, setBingoRows] = useState<BingoGridDim>(5);
  const [bingoCols, setBingoCols] = useState<BingoGridDim>(5);
  const [bingoPlayerCount, setBingoPlayerCount] = useState<BingoPlayerCount>(2);
  const [bingoTimerEnabled, setBingoTimerEnabled] = useState<boolean>(true);
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('pro');

  // Active Match States (at most one active at a time)
  const [cricketMatch, setCricketMatch] = useState<MatchState | null>(null);
  const [soccerMatch, setSoccerMatch] = useState<SoccerMatchState | null>(null);
  const [dotsMatch, setDotsMatch] = useState<DotsMatchState | null>(null);
  const [bricksMatch, setBricksMatch] = useState<BricksMatchState | null>(null);
  const [ludoMatch, setLudoMatch] = useState<LudoMatchState | null>(null);
  const [sniper3dMatch, setSniper3dMatch] = useState<Sniper3DMatchState | null>(null);
  const [bingoMatch, setBingoMatch] = useState<BingoPublicMatchState | null>(null);

  // Auxiliary Arena States
  const [cricketLocalPick, setCricketLocalPick] = useState<HandNumber | null>(null);
  const [cricketAnimating, setCricketAnimating] = useState<boolean>(false);
  const [soccerIncomingShot, setSoccerIncomingShot] =
    useState<IncomingSoccerShot | null>(null);
  const [localBricksSecret, setLocalBricksSecret] =
    useState<BricksSecretSetup | null>(null);

  // Shared 2v2 Handover Modal & Live Chat
  const [pendingHandoverRequest, setPendingHandoverRequest] =
    useState<TurnHandoverRequest | null>(null);
  const [askPending, setAskPending] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [floatingBubble, setFloatingBubble] = useState<ChatMessage | null>(null);
  const [requestedLobbyTab, setRequestedLobbyTab] = useState<{
    tab: 'games' | 'online' | 'solo';
    nonce: number;
  } | null>(null);

  // High-frequency Sniper 3D positions ref (shared with 3D Canvas)
  const sniperPositionsOverrideRef = useRef<
    Record<string, { x: number; z: number; yaw: number }>
  >({});

  // Refs for Host-Authoritative processing & clean timer cancellation
  const guestPeersRef = useRef<Map<string, string>>(new Map()); // peerId -> name
  const cricketPicksRef = useRef<{
    ballNumber: number;
    host: HandNumber | null;
    guest: HandNumber | null;
  }>({ ballNumber: 0, host: null, guest: null });
  const hostBricksSecretRef = useRef<BricksSecretSetup | null>(null);
  const guestBricksSecretRef = useRef<BricksSecretSetup | null>(null);
  const bingoHostBoardsRef = useRef<Record<string, number[]>>({});
  const bricksSeqRef = useRef<number>(1);
  const lastSniperMoveSendAtRef = useRef<number>(0);
  const timersRef = useRef<Set<number>>(new Set());
  const intervalsRef = useRef<Set<number>>(new Set());

  // Latest state refs for async message handlers
  const cricketMatchRef = useRef(cricketMatch);
  cricketMatchRef.current = cricketMatch;
  const soccerMatchRef = useRef(soccerMatch);
  soccerMatchRef.current = soccerMatch;
  const dotsMatchRef = useRef(dotsMatch);
  dotsMatchRef.current = dotsMatch;
  const bricksMatchRef = useRef(bricksMatch);
  bricksMatchRef.current = bricksMatch;
  const ludoMatchRef = useRef(ludoMatch);
  ludoMatchRef.current = ludoMatch;
  const sniper3dMatchRef = useRef(sniper3dMatch);
  sniper3dMatchRef.current = sniper3dMatch;
  const bingoMatchRef = useRef(bingoMatch);
  bingoMatchRef.current = bingoMatch;
  const activeGameRef = useRef(activeGame);
  activeGameRef.current = activeGame;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  const scheduleTimeout = useCallback((fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
    return id;
  }, []);

  const clearAllTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
    intervalsRef.current.forEach((id) => window.clearInterval(id));
    intervalsRef.current.clear();
  }, []);

  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  // Ref wrapper for peer message handling (avoids stale closures in hook)
  const handlePeerMessageRef = useRef<(msg: PeerMessage, fromPeerId: string) => void>(
    () => {}
  );
  const handlePeerConnectedRef = useRef<(peerId: string) => void>(() => {});
  const handlePeerDisconnectedRef = useRef<(peerId: string) => void>(() => {});

  const peer = usePeerConnection({
    onMessage: (msg, fromPeerId) => handlePeerMessageRef.current(msg, fromPeerId),
    onPeerConnected: (peerId) => handlePeerConnectedRef.current(peerId),
    onPeerDisconnected: (peerId) => handlePeerDisconnectedRef.current(peerId),
  });

  const isOnlineRoomActive =
    onlineMode !== 'none' &&
    (peer.role === 'host' || peer.role === 'guest');
  const isRoomHost =
    peer.role === 'host' || !isOnlineRoomActive;
  const localSide: PlayerSide = peer.role === 'guest' ? 'guest' : 'host';
  const localPlayerId: string =
    peer.role === 'guest' ? peer.myPeerId || 'guest' : 'host';

  const opponentDisplayName = useMemo(() => {
    if (peer.role === 'guest') {
      const host = roomRoster.find((p) => p.isHost);
      return host?.name || 'Host';
    }
    const guests = roomRoster.filter((p) => !p.isHost && !p.isAI);
    if (guests.length === 0) return null;
    if (guests.length === 1) return guests[0].name;
    return `${guests.length} Players`;
  }, [peer.role, roomRoster]);

  const appendChatMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => [...prev.slice(-79), msg]);
    if (!chatOpenRef.current) {
      setUnreadCount((c) => c + 1);
      setFloatingBubble(msg);
      scheduleTimeout(() => {
        setFloatingBubble((cur) => (cur?.id === msg.id ? null : cur));
      }, 3200);
    }
  }, [scheduleTimeout]);

  // Build canonical human list for Host
  const buildCurrentHumansList = useCallback((): Array<{
    id: string;
    name: string;
    isHost: boolean;
  }> => {
    const list: Array<{ id: string; name: string; isHost: boolean }> = [
      { id: 'host', name: playerName.trim() || 'Host', isHost: true },
    ];
    guestPeersRef.current.forEach((gName, gId) => {
      list.push({ id: gId, name: gName || 'Player', isHost: false });
    });
    return list;
  }, [playerName]);

  const broadcastSettingsUpdate = useCallback(
    (overrides?: Partial<Extract<PeerMessage, { type: 'SETTINGS_UPDATE' }>>) => {
      if (peer.role !== 'host') return;
      peer.sendMessage({
        type: 'SETTINGS_UPDATE',
        activeGame: overrides?.activeGame ?? activeGameRef.current,
        cricketTeamMode: overrides?.cricketTeamMode ?? cricketTeamMode,
        soccerTeamMode: overrides?.soccerTeamMode ?? soccerTeamMode,
        dotsTeamMode: overrides?.dotsTeamMode ?? dotsTeamMode,
        bricksTeamMode: overrides?.bricksTeamMode ?? bricksTeamMode,
        ludoMode: overrides?.ludoMode ?? ludoMode,
        sniper3dTeamMode: overrides?.sniper3dTeamMode ?? sniper3dTeamMode,
        bingoRows: overrides?.bingoRows ?? bingoRows,
        bingoCols: overrides?.bingoCols ?? bingoCols,
        bingoPlayerCount: overrides?.bingoPlayerCount ?? bingoPlayerCount,
        bingoTimerEnabled: overrides?.bingoTimerEnabled ?? bingoTimerEnabled,
        cricketSlots: overrides?.cricketSlots ?? cricketSlots,
        format: overrides?.format ?? matchFormat,
        maxWickets: overrides?.maxWickets ?? maxWickets,
        maxOvers: overrides?.maxOvers ?? maxOvers,
        soccerTargetGoals: overrides?.soccerTargetGoals ?? soccerTargetGoals,
        dotsGridSize: overrides?.dotsGridSize ?? dotsGridSize,
        bricksWordLength: overrides?.bricksWordLength ?? bricksWordLength,
        bricksWordRule: overrides?.bricksWordRule ?? bricksWordRule,
        ludoPlayerCount: overrides?.ludoPlayerCount ?? ludoPlayerCount,
        ludoTokensPerPlayer: overrides?.ludoTokensPerPlayer ?? ludoTokensPerPlayer,
      });
    },
    [
      bingoCols,
      bingoPlayerCount,
      bingoRows,
      bingoTimerEnabled,
      bricksTeamMode,
      bricksWordLength,
      bricksWordRule,
      cricketSlots,
      cricketTeamMode,
      dotsGridSize,
      dotsTeamMode,
      ludoMode,
      ludoPlayerCount,
      ludoTokensPerPlayer,
      matchFormat,
      maxOvers,
      maxWickets,
      peer,
      sniper3dTeamMode,
      soccerTargetGoals,
      soccerTeamMode,
    ]
  );

  // Clean reset helper when returning to Lobby (clears timers, modals, active matches & disposes Three.js)
  const resetActiveMatchesLocally = useCallback(() => {
    clearAllTimers();
    cricketPicksRef.current = { ballNumber: 0, host: null, guest: null };
    hostBricksSecretRef.current = null;
    guestBricksSecretRef.current = null;
    bingoHostBoardsRef.current = {};
    sniperPositionsOverrideRef.current = {};
    setCricketMatch(null);
    setSoccerMatch(null);
    setDotsMatch(null);
    setBricksMatch(null);
    setLudoMatch(null);
    setSniper3dMatch(null);
    setBingoMatch(null);
    setCricketLocalPick(null);
    setCricketAnimating(false);
    setSoccerIncomingShot(null);
    setLocalBricksSecret(null);
    setPendingHandoverRequest(null);
    setPendingSwapRequest(null);
    setAskPending(false);
    setChatOpen(false);
    setFloatingBubble(null);
  }, [clearAllTimers]);

  const handleLeaveToLobby = useCallback(() => {
    resetActiveMatchesLocally();

    if (peer.role === 'host') {
      peer.sendMessage({
        type: 'FULL_STATE_SYNC',
        activeGame: activeGameRef.current,
        players: roomRoster,
        cricketTeamMode,
        soccerTeamMode,
        dotsTeamMode,
        bricksTeamMode,
        ludoMode,
        sniper3dTeamMode,
        bingoRows,
        bingoCols,
        bingoPlayerCount,
        bingoTimerEnabled,
        cricketSlots,
        cricketState: null,
        soccerState: null,
        dotsState: null,
        bricksState: null,
        ludoState: null,
        sniper3dState: null,
        bingoState: null,
      });
    } else if (peer.role === 'guest') {
      peer.cleanupPeer();
      guestPeersRef.current.clear();
      setOnlineMode('none');
      setRoomRoster([]);
    }
  }, [
    bingoCols,
    bingoPlayerCount,
    bingoRows,
    bingoTimerEnabled,
    bricksTeamMode,
    cricketSlots,
    cricketTeamMode,
    dotsTeamMode,
    ludoMode,
    peer,
    resetActiveMatchesLocally,
    roomRoster,
    sniper3dTeamMode,
    soccerTeamMode,
  ]);

  // Helper to sync Host roster + slots
  const syncHostRosterAndSlots = useCallback(
    (notifyPeers = true) => {
      const humans = buildCurrentHumansList();
      const nextRoster = buildRoomRoster(humans, 4);
      setRoomRoster(nextRoster);

      setCricketSlots((prevSlots) => {
        const nextSlots = syncCricketSlotsWithPlayers(prevSlots, humans);
        if (notifyPeers && peer.role === 'host') {
          peer.sendMessage({ type: 'ROSTER_UPDATE', players: nextRoster });
          peer.sendMessage({ type: 'CRICKET_SLOTS_UPDATE', slots: nextSlots });
        }
        return nextSlots;
      });
    },
    [buildCurrentHumansList, peer]
  );

  // =========================================================================
  // CRICKET AUTHORITATIVE BALL RESOLUTION
  // =========================================================================
  const resolveCricketBallOnHost = useCallback(
    (hostPick: HandNumber, guestPick: HandNumber) => {
      const cur = cricketMatchRef.current;
      if (!cur || cur.phase !== 'PLAYING') return;

      const ballNumber = cur.ballLog.length + 1;
      const shakingState: MatchState = {
        ...cur,
        hostLocked: true,
        guestLocked: true,
        reveal: {
          ballNumber,
          hostPick: 0,
          guestPick: 0,
          batterSide: cur.battingSide,
          runsScored: 0,
          isWicket: false,
          isDot: false,
          stage: 'SHAKING',
        },
      };
      setCricketMatch(shakingState);
      if (cur.mode === 'online' && peer.role === 'host') {
        peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: shakingState });
      }

      scheduleTimeout(() => {
        const latest = cricketMatchRef.current;
        if (!latest || latest.phase !== 'PLAYING') return;

        const { nextState } = resolveBallOutcome(latest, hostPick, guestPick);
        cricketPicksRef.current = {
          ballNumber: latest.ballLog.length + 1,
          host: null,
          guest: null,
        };
        setCricketLocalPick(null);
        setCricketMatch(nextState);

        if (nextState.mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'BALL_RESOLVED',
            ballNumber: nextState.reveal?.ballNumber ?? 0,
            hostPick,
            guestPick,
            nextState,
          });
        }

        if (nextState.phase === 'MATCH_OVER') {
          if (nextState.winnerSide === 'host') soundEngine.playVictory();
          else if (nextState.winnerSide === 'guest') soundEngine.playDefeat();
        }
      }, 360);
    },
    [peer, scheduleTimeout]
  );

  // Check if both Cricket picks are ready on Host
  const trySubmitCricketPickOnHost = useCallback(
    (side: PlayerSide, value: HandNumber) => {
      const cur = cricketMatchRef.current;
      if (!cur || cur.phase !== 'PLAYING') return;
      if (cur.reveal && cur.reveal.stage === 'SHAKING') return;

      const ballIdx = cur.ballLog.length;
      if (cricketPicksRef.current.ballNumber !== ballIdx) {
        cricketPicksRef.current = { ballNumber: ballIdx, host: null, guest: null };
      }

      if (side === 'host' && cricketPicksRef.current.host === null) {
        cricketPicksRef.current.host = value;
      } else if (side === 'guest' && cricketPicksRef.current.guest === null) {
        cricketPicksRef.current.guest = value;
      }

      const hLocked = cricketPicksRef.current.host !== null;
      const gLocked = cricketPicksRef.current.guest !== null;

      if (hLocked && gLocked) {
        resolveCricketBallOnHost(
          cricketPicksRef.current.host!,
          cricketPicksRef.current.guest!
        );
      } else {
        const updated: MatchState = {
          ...cur,
          hostLocked: hLocked,
          guestLocked: gLocked,
        };
        setCricketMatch(updated);
        if (cur.mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'PICK_LOCKED',
            ballNumber: ballIdx + 1,
            lockedSide: side,
          });
        }
      }
    },
    [peer, resolveCricketBallOnHost]
  );

  // =========================================================================
  // CRICKET AI AUTO-PICK EFFECT (Solo & 2v2 AI Bots)
  // =========================================================================
  useEffect(() => {
    const m = cricketMatch;
    if (!m || !isRoomHost) return;

    if (m.phase === 'TOSS') {
      if (m.mode === 'solo' && m.toss.stage === 'CHOOSE_INNINGS' && m.toss.winnerSide === 'guest') {
        const t = scheduleTimeout(() => {
          const decision = chooseAITossDecision(m.aiDifficulty);
          setCricketMatch((prev) =>
            prev ? startCricketMatchFromToss(prev, decision) : prev
          );
        }, 850);
        return () => window.clearTimeout(t);
      }
      return;
    }

    if (m.phase !== 'PLAYING') return;
    if (m.reveal?.stage === 'SHAKING' || cricketAnimating) return;

    const is2v2 = m.teamMode === '2v2' && Boolean(m.teamPlayers);
    const striker = is2v2
      ? m.teamPlayers?.find((p) => p.id === m.strikerId)
      : undefined;
    const bowler = is2v2
      ? m.teamPlayers?.find((p) => p.id === m.activeBowlerId)
      : undefined;

    const hostNeedsAI =
      is2v2 &&
      ((m.battingSide === 'host' && Boolean(striker?.isAI) && !m.batForAITakeover) ||
        (m.battingSide === 'guest' && Boolean(bowler?.isAI) && !m.bowlForAITakeover));

    const guestNeedsAI =
      m.mode === 'solo'
        ? is2v2
          ? (m.battingSide === 'guest' && Boolean(striker?.isAI) && !m.batForAITakeover) ||
            (m.battingSide === 'host' && Boolean(bowler?.isAI) && !m.bowlForAITakeover)
          : true
        : is2v2 &&
          ((m.battingSide === 'guest' && Boolean(striker?.isAI) && !m.batForAITakeover) ||
            (m.battingSide === 'host' && Boolean(bowler?.isAI) && !m.bowlForAITakeover));

    const ballIdx = m.ballLog.length;
    if (cricketPicksRef.current.ballNumber !== ballIdx) {
      cricketPicksRef.current = { ballNumber: ballIdx, host: null, guest: null };
    }

    const needHostTimer = hostNeedsAI && cricketPicksRef.current.host === null;
    const needGuestTimer = guestNeedsAI && cricketPicksRef.current.guest === null;

    if (!needHostTimer && !needGuestTimer) return;

    const t = scheduleTimeout(() => {
      const latest = cricketMatchRef.current;
      if (!latest || latest.phase !== 'PLAYING') return;
      const { maxWickets: effWickets } =
        latest.isSuperOver
          ? { maxWickets: 1 }
          : { maxWickets: latest.maxWickets };

      if (needHostTimer) {
        const pick = chooseAINumber({
          difficulty: latest.aiDifficulty,
          aiRole: latest.battingSide === 'host' ? 'BAT' : 'BOWL',
          ballLog: latest.ballLog,
          score: latest.score,
          target: latest.target,
          wicketsLeft: Math.max(1, effWickets - latest.wickets),
        });
        trySubmitCricketPickOnHost('host', pick);
      }

      if (needGuestTimer) {
        const pick = chooseAINumber({
          difficulty: latest.aiDifficulty,
          aiRole: latest.battingSide === 'guest' ? 'BAT' : 'BOWL',
          ballLog: latest.ballLog,
          score: latest.score,
          target: latest.target,
          wicketsLeft: Math.max(1, effWickets - latest.wickets),
        });
        trySubmitCricketPickOnHost('guest', pick);
      }
    }, 620);

    return () => window.clearTimeout(t);
  }, [cricketMatch, cricketAnimating, isRoomHost, scheduleTimeout, trySubmitCricketPickOnHost]);

  // =========================================================================
  // WORD BRICKS HOST RESOLUTION HELPERS
  // =========================================================================
  const resolveBricksSmashOnHost = useCallback(
    (attackerSide: PlayerSide, brickIndex: number, actorName?: string) => {
      const cur = bricksMatchRef.current;
      if (!cur || cur.phase !== 'PLAYING') return;

      const defenderSecret =
        attackerSide === 'host'
          ? guestBricksSecretRef.current
          : hostBricksSecretRef.current;
      if (!defenderSecret) return;

      const alreadyRevealed =
        attackerSide === 'host' ? cur.guestRevealedSlots : cur.hostRevealedSlots;

      const evalRes = evaluateSmashAgainstSecret(
        defenderSecret,
        brickIndex,
        alreadyRevealed
      );
      const seq = bricksSeqRef.current++;

      const nextState = applyBricksSmashResult(cur, {
        attackerSide,
        attackerName: actorName,
        brickIndex,
        hit: evalRes.hit,
        letter: evalRes.letter,
        letterIndex: evalRes.letterIndex,
        isVictory: evalRes.isVictory,
        defenderSecretWord: evalRes.isVictory ? defenderSecret.word : undefined,
        defenderPlacements: evalRes.isVictory
          ? defenderSecret.placements
          : undefined,
        seq,
      });

      setBricksMatch(nextState);
      if (evalRes.hit) soundEngine.playLetterFound();
      else soundEngine.playBrickSmash();

      if (cur.mode === 'online' && peer.role === 'host') {
        peer.sendMessage({
          type: 'BRICKS_SMASH_RESULT',
          attackerSide,
          attackerName: actorName,
          brickIndex,
          hit: evalRes.hit,
          letter: evalRes.letter,
          letterIndex: evalRes.letterIndex,
          isVictory: evalRes.isVictory,
          defenderSecretWord: evalRes.isVictory ? defenderSecret.word : undefined,
          defenderPlacements: evalRes.isVictory
            ? defenderSecret.placements
            : undefined,
          seq,
        });
      }
    },
    [peer]
  );

  const resolveBricksGuessOnHost = useCallback(
    (attackerSide: PlayerSide, guess: string, actorName?: string) => {
      const cur = bricksMatchRef.current;
      if (!cur || cur.phase !== 'PLAYING') return;

      const defenderSecret =
        attackerSide === 'host'
          ? guestBricksSecretRef.current
          : hostBricksSecretRef.current;
      if (!defenderSecret) return;

      const normalized = guess.trim().toUpperCase();
      const correct = normalized === defenderSecret.word.toUpperCase();
      const seq = bricksSeqRef.current++;

      const nextState = applyBricksGuessResult(cur, {
        attackerSide,
        attackerName: actorName,
        guess: normalized,
        correct,
        defenderSecretWord: correct ? defenderSecret.word : undefined,
        defenderPlacements: correct ? defenderSecret.placements : undefined,
        seq,
      });

      setBricksMatch(nextState);
      if (correct) soundEngine.playVictory();
      else soundEngine.playWrongGuess();

      if (cur.mode === 'online' && peer.role === 'host') {
        peer.sendMessage({
          type: 'BRICKS_GUESS_RESULT',
          attackerSide,
          attackerName: actorName,
          guess: normalized,
          correct,
          defenderSecretWord: correct ? defenderSecret.word : undefined,
          defenderPlacements: correct ? defenderSecret.placements : undefined,
          seq,
        });
      }
    },
    [peer]
  );

  // =========================================================================
  // WALL SNIPER 3D HOST-AUTHORITATIVE GAME LOOP (5s Reposition + 1.2s Impact Beat)
  // =========================================================================
  const fireSniperShotOnHost = useCallback(
    (shooterId: Sniper3DUnitId, targetPoint: { x: number; y: number; z: number }) => {
      const cur = sniper3dMatchRef.current;
      if (!cur || cur.phase !== 'AIM_SHOOT') return;

      // Merge any latest override positions into soldiers before ballistic raycast
      const syncedSoldiers = cur.soldiers.map((s) => {
        const ov = sniperPositionsOverrideRef.current[s.id];
        return ov ? { ...s, x: ov.x, z: ov.z, yaw: ov.yaw } : s;
      });

      const syncedState: Sniper3DMatchState = { ...cur, soldiers: syncedSoldiers };
      const afterShot = computeAuthoritativeSniperShot(
        syncedState,
        shooterId,
        targetPoint
      );

      setSniper3dMatch(afterShot);
      if (afterShot.mode === 'online' && peer.role === 'host' && afterShot.lastShotEvent) {
        peer.sendMessage({
          type: 'SNIPER3D_SHOT_FIRED',
          shotEvent: afterShot.lastShotEvent,
          nextState: afterShot,
        });
      }

      // 1.2-second Shot Impact/Result beat after bullet lands -> then 5s REPOSITION
      const flightMs = Math.round((afterShot.lastShotEvent?.duration ?? 0.25) * 1000);
      scheduleTimeout(() => {
        const latest = sniper3dMatchRef.current;
        if (!latest || latest.phase !== 'BULLET_FLIGHT') return;
        const advanced = advanceSniper3DTurnOrFinish(latest);
        setSniper3dMatch(advanced);
        if (advanced.mode === 'online' && peer.role === 'host') {
          peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: advanced });
        }
      }, flightMs + 1200);
    },
    [peer, scheduleTimeout]
  );

  // Wall Sniper 3D: Host 15Hz Reposition Tick + Countdown -> AIM_SHOOT
  useEffect(() => {
    if (!sniper3dMatch || !isRoomHost) return;
    if (sniper3dMatch.phase !== 'REPOSITION') return;

    let lastTick = performance.now();
    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(0.15, Math.max(0.016, (now - lastTick) / 1000));
      lastTick = now;

      const cur = sniper3dMatchRef.current;
      if (!cur || cur.phase !== 'REPOSITION') return;

      // Preserve live human positions from override ref
      const withHumanPos: Sniper3DMatchState = {
        ...cur,
        soldiers: cur.soldiers.map((s) => {
          if (s.isAI) return s;
          const ov = sniperPositionsOverrideRef.current[s.id];
          return ov ? { ...s, x: ov.x, z: ov.z, yaw: ov.yaw } : s;
        }),
      };

      const stepped = stepSniper3DAiReposition(withHumanPos, dtSec);
      stepped.soldiers.forEach((s) => {
        if (s.isAI) {
          sniperPositionsOverrideRef.current[s.id] = {
            x: s.x,
            z: s.z,
            yaw: s.yaw,
          };
        }
      });

      setSniper3dMatch(stepped);

      if (stepped.phase === 'AIM_SHOOT') {
        if (stepped.mode === 'online' && peer.role === 'host') {
          peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: stepped });
        }
      } else if (stepped.mode === 'online' && peer.role === 'host') {
        peer.sendMessage({
          type: 'SNIPER3D_POSITIONS',
          positions: stepped.soldiers.map((s) => ({
            id: s.id,
            x: s.x,
            z: s.z,
            yaw: s.yaw,
          })),
          remainingMs: stepped.repositionRemainingMs,
        });
      }
    }, 66);

    intervalsRef.current.add(intervalId);
    return () => {
      window.clearInterval(intervalId);
      intervalsRef.current.delete(intervalId);
    };
  }, [isRoomHost, peer, sniper3dMatch?.phase]);

  // Wall Sniper 3D: AI shooter only acts AFTER 5s REPOSITION finishes (when phase === 'AIM_SHOOT')
  useEffect(() => {
    const m = sniper3dMatch;
    if (!m || !isRoomHost || m.phase !== 'AIM_SHOOT') return;

    const activeSoldier = m.soldiers[m.turnIndex];
    if (
      !activeSoldier ||
      activeSoldier.hp <= 0 ||
      !activeSoldier.isAI ||
      m.aiTakeoverPlayerId ||
      m.activeTurnOverridePlayerId
    ) {
      return;
    }

    const hasHumanTeammate = m.soldiers.some(
      (s) => s.team === activeSoldier.team && !s.isAI
    );
    const delayMs = hasHumanTeammate ? SNIPER3D_AI_TAKEOVER_MS : 1050;

    const t = scheduleTimeout(() => {
      const latest = sniper3dMatchRef.current;
      if (!latest || latest.phase !== 'AIM_SHOOT') return;
      const curActive = latest.soldiers[latest.turnIndex];
      if (
        !curActive ||
        curActive.id !== activeSoldier.id ||
        !curActive.isAI ||
        latest.aiTakeoverPlayerId ||
        latest.activeTurnOverridePlayerId
      ) {
        return;
      }
      const aimPt = chooseSniper3DAiAimPoint(latest, curActive.id);
      fireSniperShotOnHost(curActive.id, aimPt);
    }, delayMs);

    return () => window.clearTimeout(t);
  }, [fireSniperShotOnHost, isRoomHost, scheduleTimeout, sniper3dMatch]);

  // Bingo Pro: Host/Solo AI turn execution (private boards stay strictly in Host ref)
  useEffect(() => {
    const bm = bingoMatch;
    if (!bm || bm.phase !== 'PLAYING') return;
    if (bm.mode === 'online' && !isRoomHost) return;
    const active = bm.players[bm.currentTurnIndex];
    if (!active || !active.isAI) return;

    const delayMs = 700 + Math.floor(Math.random() * 450);
    const id = scheduleTimeout(() => {
      const latest = bingoMatchRef.current;
      if (!latest || latest.phase !== 'PLAYING') return;
      const ai = latest.players[latest.currentTurnIndex];
      if (!ai || !ai.isAI) return;
      const aiBoard =
        bingoHostBoardsRef.current[ai.id] ??
        createShuffledBoard(latest.rows, latest.cols);
      bingoHostBoardsRef.current[ai.id] = aiBoard;
      const pick = chooseBingoNumberForBoard(
        latest.rows,
        latest.cols,
        aiBoard,
        latest.calledNumbers
      );
      const nextState = resolveBingoHostCall(
        latest,
        bingoHostBoardsRef.current,
        ai.id,
        pick,
        false
      );
      setBingoMatch(nextState);
      if (latest.mode === 'online' && isRoomHost) {
        peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: nextState });
      }
    }, delayMs);

    return () => {
      window.clearTimeout(id);
      timersRef.current.delete(id);
    };
  }, [
    bingoMatch?.phase,
    bingoMatch?.currentTurnIndex,
    bingoMatch?.lastCall?.seq,
    bingoMatch?.mode,
    isRoomHost,
    peer,
    scheduleTimeout,
  ]);

  // =========================================================================
  // PEER MESSAGE HANDLER (Star Topology: Host Authoritative)
  // =========================================================================
  const buildFullSyncPayload = useCallback(
    (): Extract<PeerMessage, { type: 'FULL_STATE_SYNC' }> => ({
      type: 'FULL_STATE_SYNC',
      activeGame: activeGameRef.current,
      players: roomRoster,
      cricketTeamMode,
      soccerTeamMode,
      dotsTeamMode,
      bricksTeamMode,
      ludoMode,
      sniper3dTeamMode,
      bingoRows,
      bingoCols,
      bingoPlayerCount,
      bingoTimerEnabled,
      cricketSlots,
      cricketState: cricketMatchRef.current,
      soccerState: soccerMatchRef.current,
      dotsState: dotsMatchRef.current,
      bricksState: bricksMatchRef.current,
      ludoState: ludoMatchRef.current,
      sniper3dState: sniper3dMatchRef.current,
      bingoState: bingoMatchRef.current,
    }),
    [
      bingoCols,
      bingoPlayerCount,
      bingoRows,
      bingoTimerEnabled,
      bricksTeamMode,
      cricketSlots,
      cricketTeamMode,
      dotsTeamMode,
      ludoMode,
      roomRoster,
      sniper3dTeamMode,
      soccerTeamMode,
    ]
  );

  useEffect(() => {
    handlePeerConnectedRef.current = (peerId: string) => {
      if (peer.role === 'host') {
        if (!guestPeersRef.current.has(peerId)) {
          guestPeersRef.current.set(peerId, 'Player');
        }
        syncHostRosterAndSlots(true);
        broadcastSettingsUpdate();
        peer.sendMessage(buildFullSyncPayload(), peerId);
      } else if (peer.role === 'guest') {
        peer.sendMessage({
          type: 'HELLO',
          name: playerName.trim() || 'Player 2',
          version: 5,
          peerId: peer.myPeerId || undefined,
        });
      }
    };

    handlePeerDisconnectedRef.current = (peerId: string) => {
      if (peer.role === 'host') {
        guestPeersRef.current.delete(peerId);
        syncHostRosterAndSlots(true);
      }
    };

    handlePeerMessageRef.current = (msg: PeerMessage, fromPeerId: string) => {
      const isHost = peer.role === 'host';

      switch (msg.type) {
        case 'HELLO': {
          if (isHost) {
            const pId = msg.peerId || fromPeerId;
            guestPeersRef.current.set(pId, msg.name || 'Player');
            syncHostRosterAndSlots(true);
            broadcastSettingsUpdate();
            peer.sendMessage(buildFullSyncPayload(), fromPeerId);
          }
          break;
        }

        case 'ROSTER_UPDATE': {
          if (!isHost) {
            setRoomRoster(msg.players);
          }
          break;
        }

        case 'SETTINGS_UPDATE': {
          if (!isHost) {
            setActiveGame(msg.activeGame);
            setCricketTeamMode(msg.cricketTeamMode);
            if (msg.soccerTeamMode) setSoccerTeamMode(msg.soccerTeamMode);
            if (msg.dotsTeamMode) setDotsTeamMode(msg.dotsTeamMode);
            if (msg.bricksTeamMode) setBricksTeamMode(msg.bricksTeamMode);
            if (msg.ludoMode) setLudoMode(msg.ludoMode);
            if (msg.sniper3dTeamMode) setSniper3dTeamMode(msg.sniper3dTeamMode);
            if (msg.bingoRows) setBingoRows(msg.bingoRows);
            if (msg.bingoCols) setBingoCols(msg.bingoCols);
            if (msg.bingoPlayerCount) setBingoPlayerCount(msg.bingoPlayerCount);
            if (typeof msg.bingoTimerEnabled === 'boolean') {
              setBingoTimerEnabled(msg.bingoTimerEnabled);
            }
            if (msg.cricketSlots) setCricketSlots(msg.cricketSlots);
            setMatchFormat(msg.format);
            setMaxWickets(msg.maxWickets);
            setMaxOvers(msg.maxOvers);
            setSoccerTargetGoals(msg.soccerTargetGoals);
            setDotsGridSize(msg.dotsGridSize);
            setBricksWordLength(msg.bricksWordLength);
            setBricksWordRule(msg.bricksWordRule);
            setLudoPlayerCount(msg.ludoPlayerCount);
            setLudoTokensPerPlayer(msg.ludoTokensPerPlayer);
          }
          break;
        }

        case 'CRICKET_SLOTS_UPDATE': {
          if (!isHost) {
            setCricketSlots(msg.slots);
          }
          break;
        }

        case 'CRICKET_MOVE_SLOT': {
          if (isHost) {
            setCricketSlots((prev) => {
              const moving = prev.find((s) => s.playerId === msg.playerId);
              const target = prev.find(
                (s) => s.team === msg.toTeam && s.slotIndex === msg.toSlot
              );
              if (!moving || !target || target.playerId !== null) return prev;
              const next = prev.map((s) => {
                if (s.team === moving.team && s.slotIndex === moving.slotIndex) {
                  return { ...s, playerId: null, playerName: null, isHost: false };
                }
                if (s.team === msg.toTeam && s.slotIndex === msg.toSlot) {
                  return {
                    ...s,
                    playerId: moving.playerId,
                    playerName: moving.playerName,
                    isHost: moving.isHost,
                  };
                }
                return s;
              });
              peer.sendMessage({ type: 'CRICKET_SLOTS_UPDATE', slots: next });
              return next;
            });
          }
          break;
        }

        case 'CRICKET_SWAP_REQUEST': {
          if (isHost && msg.request.toPlayerId !== 'host') {
            peer.sendMessage(msg, msg.request.toPlayerId);
          } else if (msg.request.toPlayerId === localPlayerId) {
            setPendingSwapRequest(msg.request);
          }
          break;
        }

        case 'CRICKET_SWAP_RESPONSE': {
          if (isHost) {
            peer.broadcastExcept(msg, fromPeerId);
          }
          setPendingSwapRequest((cur) => {
            if (cur && cur.requestId === msg.requestId) return null;
            return cur;
          });
          setSwapStatusBanner(
            msg.accepted ? 'Team swap accepted!' : 'Team swap declined.'
          );
          scheduleTimeout(() => setSwapStatusBanner(null), 2600);
          break;
        }

        case 'FULL_STATE_SYNC': {
          if (!isHost) {
            setActiveGame(msg.activeGame);
            if (msg.players) setRoomRoster(msg.players);
            if (msg.cricketTeamMode) setCricketTeamMode(msg.cricketTeamMode);
            if (msg.soccerTeamMode) setSoccerTeamMode(msg.soccerTeamMode);
            if (msg.dotsTeamMode) setDotsTeamMode(msg.dotsTeamMode);
            if (msg.bricksTeamMode) setBricksTeamMode(msg.bricksTeamMode);
            if (msg.ludoMode) setLudoMode(msg.ludoMode);
            if (msg.sniper3dTeamMode) setSniper3dTeamMode(msg.sniper3dTeamMode);
            if (msg.bingoRows) setBingoRows(msg.bingoRows);
            if (msg.bingoCols) setBingoCols(msg.bingoCols);
            if (msg.bingoPlayerCount) setBingoPlayerCount(msg.bingoPlayerCount);
            if (typeof msg.bingoTimerEnabled === 'boolean') {
              setBingoTimerEnabled(msg.bingoTimerEnabled);
            }
            if (msg.cricketSlots) setCricketSlots(msg.cricketSlots);

            const hasAnyState = Boolean(
              msg.cricketState ||
                msg.soccerState ||
                msg.dotsState ||
                msg.bricksState ||
                msg.ludoState ||
                msg.sniper3dState ||
                msg.bingoState
            );
            if (!hasAnyState) {
              resetActiveMatchesLocally();
            } else {
              setCricketMatch(msg.cricketState);
              setSoccerMatch(msg.soccerState);
              setDotsMatch(msg.dotsState);
              setBricksMatch(msg.bricksState);
              setLudoMatch(msg.ludoState);
              setSniper3dMatch(msg.sniper3dState ?? null);
              setBingoMatch(msg.bingoState ?? null);
            }
          }
          break;
        }

        case 'SWITCH_GAME': {
          if (!isHost) {
            resetActiveMatchesLocally();
            setActiveGame(msg.game);
            setCricketMatch(msg.cricketState ?? null);
            setSoccerMatch(msg.soccerState ?? null);
            setDotsMatch(msg.dotsState ?? null);
            setBricksMatch(msg.bricksState ?? null);
            setLudoMatch(msg.ludoState ?? null);
            setSniper3dMatch(msg.sniper3dState ?? null);
            setBingoMatch(msg.bingoState ?? null);
          }
          break;
        }

        case 'CHAT_MESSAGE': {
          if (isHost) {
            peer.broadcastExcept(msg, fromPeerId);
          }
          soundEngine.playChatPop();
          appendChatMessage(msg.message);
          break;
        }

        // ---- 2v2 SHARED TURN HANDOVER & PLAY-AI-TURN ----
        case 'TURN_HANDOVER_REQUEST': {
          if (isHost && msg.request.toPlayerId !== 'host') {
            peer.sendMessage(msg, msg.request.toPlayerId);
          } else if (msg.request.toPlayerId === localPlayerId) {
            setPendingHandoverRequest(msg.request);
          }
          break;
        }

        case 'TURN_HANDOVER_RESPONSE': {
          if (isHost) {
            // Host updates active override on whichever game is running
            if (msg.accepted && pendingHandoverRequest) {
              const req = pendingHandoverRequest;
              if (req.game === 'cricket' && cricketMatchRef.current) {
                const updated: MatchState = {
                  ...cricketMatchRef.current,
                  strikerId:
                    cricketMatchRef.current.battingSide ===
                    (req.team === 'A' ? 'host' : 'guest')
                      ? req.fromPlayerId
                      : cricketMatchRef.current.strikerId,
                  activeBowlerId:
                    cricketMatchRef.current.battingSide !==
                    (req.team === 'A' ? 'host' : 'guest')
                      ? req.fromPlayerId
                      : cricketMatchRef.current.activeBowlerId,
                };
                setCricketMatch(updated);
                peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
              } else if (req.game === 'soccer' && soccerMatchRef.current) {
                const updated = {
                  ...soccerMatchRef.current,
                  activeTurnPlayerId: req.fromPlayerId,
                };
                setSoccerMatch(updated);
                peer.sendMessage({ type: 'SOCCER_STATE_SYNC', state: updated });
              } else if (req.game === 'dots' && dotsMatchRef.current) {
                const updated = {
                  ...dotsMatchRef.current,
                  activeTurnPlayerId: req.fromPlayerId,
                };
                setDotsMatch(updated);
                peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: updated });
              } else if (req.game === 'bricks' && bricksMatchRef.current) {
                const updated = {
                  ...bricksMatchRef.current,
                  activeTurnPlayerId: req.fromPlayerId,
                };
                setBricksMatch(updated);
                peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: updated });
              } else if (req.game === 'ludo' && ludoMatchRef.current) {
                const updated = {
                  ...ludoMatchRef.current,
                  activeTurnOverridePlayerId: req.fromPlayerId,
                };
                setLudoMatch(updated);
                peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: updated });
              } else if (req.game === 'sniper3d' && sniper3dMatchRef.current) {
                const updated = {
                  ...sniper3dMatchRef.current,
                  activeTurnOverridePlayerId: req.fromPlayerId,
                };
                setSniper3dMatch(updated);
                peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: updated });
              }
            }
          }
          setAskPending(false);
          setPendingHandoverRequest(null);
          break;
        }

        case 'PLAY_AI_TURN': {
          if (isHost) {
            if (msg.game === 'soccer' && soccerMatchRef.current) {
              const updated = {
                ...soccerMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setSoccerMatch(updated);
              peer.sendMessage({ type: 'SOCCER_STATE_SYNC', state: updated });
            } else if (msg.game === 'dots' && dotsMatchRef.current) {
              const updated = {
                ...dotsMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setDotsMatch(updated);
              peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: updated });
            } else if (msg.game === 'bricks' && bricksMatchRef.current) {
              const updated = {
                ...bricksMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setBricksMatch(updated);
              peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: updated });
            } else if (msg.game === 'ludo' && ludoMatchRef.current) {
              const updated = {
                ...ludoMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setLudoMatch(updated);
              peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: updated });
            } else if (msg.game === 'sniper3d' && sniper3dMatchRef.current) {
              const updated = {
                ...sniper3dMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setSniper3dMatch(updated);
              peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        // ---- HAND CRICKET ----
        case 'CRICKET_STATE_SYNC': {
          if (!isHost) {
            setCricketMatch(msg.state);
          }
          break;
        }

        case 'CRICKET_BAT_FOR_AI': {
          if (isHost && cricketMatchRef.current) {
            const updated: MatchState = {
              ...cricketMatchRef.current,
              batForAITakeover: msg.enabled,
            };
            setCricketMatch(updated);
            peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
          }
          break;
        }

        case 'CRICKET_BOWL_FOR_AI': {
          if (isHost && cricketMatchRef.current) {
            const updated: MatchState = {
              ...cricketMatchRef.current,
              bowlForAITakeover: msg.enabled,
            };
            setCricketMatch(updated);
            peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
          }
          break;
        }

        case 'TOSS_CALL': {
          if (isHost && cricketMatchRef.current) {
            soundEngine.playTap();
            const updated: MatchState = {
              ...cricketMatchRef.current,
              toss: {
                ...cricketMatchRef.current.toss,
                stage: 'READY_TO_FLIP',
                guestCall: msg.call,
              },
            };
            setCricketMatch(updated);
            peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
          }
          break;
        }

        case 'TOSS_FLIP_START': {
          if (!isHost && cricketMatchRef.current) {
            soundEngine.playCoinFlip();
            setCricketMatch((prev) =>
              prev
                ? {
                    ...prev,
                    toss: {
                      ...prev.toss,
                      stage: 'FLIPPING',
                      coinResult: msg.coinResult,
                      winnerSide: msg.winnerSide,
                    },
                  }
                : prev
            );
          }
          break;
        }

        case 'TOSS_DECISION': {
          if (isHost && cricketMatchRef.current) {
            const cur = cricketMatchRef.current;
            const updated = startCricketMatchFromToss(cur, msg.firstBatterSide);
            setCricketMatch(updated);
            peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
          }
          break;
        }

        case 'PICK_LOCKED': {
          if (!isHost) {
            setCricketMatch((prev) => {
              if (!prev) return prev;
              const side = msg.lockedSide ?? 'host';
              return {
                ...prev,
                hostLocked: side === 'host' ? true : prev.hostLocked,
                guestLocked: side === 'guest' ? true : prev.guestLocked,
              };
            });
          }
          break;
        }

        case 'PICK_SUBMIT': {
          if (isHost && cricketMatchRef.current) {
            const cur = cricketMatchRef.current;
            const senderId = msg.playerId || fromPeerId;
            const side = getLocalCricketSide(cur, senderId, 'guest');
            trySubmitCricketPickOnHost(side, msg.value);
          }
          break;
        }

        case 'BALL_RESOLVED': {
          if (!isHost) {
            setCricketLocalPick(null);
            setCricketMatch(msg.nextState);
            if (msg.nextState.phase === 'MATCH_OVER') {
              const mySide = getLocalCricketSide(
                msg.nextState,
                localPlayerId,
                'guest'
              );
              if (msg.nextState.winnerSide === mySide) soundEngine.playVictory();
              else if (msg.nextState.winnerSide !== 'TIE') soundEngine.playDefeat();
            }
          }
          break;
        }

        case 'START_NEXT_INNINGS': {
          if (isHost && cricketMatchRef.current) {
            const next = transitionToNextInnings(cricketMatchRef.current);
            cricketPicksRef.current = {
              ballNumber: next.ballLog.length,
              host: null,
              guest: null,
            };
            setCricketLocalPick(null);
            setCricketMatch(next);
            peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }

        case 'REMATCH_READY': {
          if (isHost && cricketMatchRef.current) {
            const cur = cricketMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const nextReady = Array.from(
              new Set([...(cur.rematchReadyIds ?? []), pid])
            );
            const humans =
              cur.teamMode === '2v2' && cur.teamPlayers
                ? cur.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Array.from(guestPeersRef.current.keys())];
            const allReady = humans.every((id) => nextReady.includes(id));

            if (allReady) {
              const fresh = createRematchState(cur);
              cricketPicksRef.current = { ballNumber: 0, host: null, guest: null };
              setCricketLocalPick(null);
              setCricketMatch(fresh);
              peer.sendMessage({ type: 'REMATCH_START', state: fresh });
            } else {
              const updated: MatchState = {
                ...cur,
                rematchReadyIds: nextReady,
                hostRematchReady: nextReady.includes('host'),
                guestRematchReady: nextReady.some((id) => id !== 'host'),
              };
              setCricketMatch(updated);
              peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        case 'REMATCH_START': {
          if (!isHost) {
            setCricketLocalPick(null);
            setCricketMatch(msg.state);
          }
          break;
        }

        // ---- FLICK SOCCER ----
        case 'SOCCER_SHOT': {
          if (isHost) {
            peer.broadcastExcept(msg, fromPeerId);
          }
          setSoccerIncomingShot({
            shotId: msg.shotId,
            shooterSide: msg.shooterSide,
            puckIndex: msg.puckIndex,
            vx: msg.vx,
            vy: msg.vy,
          });
          setSoccerMatch((prev) =>
            prev ? { ...prev, phase: 'SIMULATING' } : prev
          );
          break;
        }

        case 'SOCCER_SNAPSHOT': {
          if (!isHost) {
            setSoccerMatch((prev) => {
              if (!prev) return prev;
              const nextActivePlayer =
                prev.teamMode === '2v2' && msg.turnSlotIndex !== undefined
                  ? getPlayerAtTurnSlot(prev.teamPlayers, msg.turnSlotIndex)
                  : undefined;
              return {
                ...prev,
                pucks: msg.pucks,
                ball: msg.ball,
                hostScore: msg.hostScore,
                guestScore: msg.guestScore,
                turnSide: msg.turnSide,
                turnSlotIndex: msg.turnSlotIndex ?? prev.turnSlotIndex,
                activeTurnPlayerId:
                  msg.activeTurnPlayerId ?? nextActivePlayer?.id,
                aiTakeoverPlayerId: null,
                phase: msg.phase,
                lastGoalBy: msg.lastGoalBy,
                winnerSide: msg.winnerSide,
              };
            });
          }
          break;
        }

        case 'SOCCER_TURN_TIMEOUT': {
          if (!isHost) {
            setSoccerMatch((prev) =>
              prev
                ? {
                    ...prev,
                    turnSide: msg.nextTurnSide,
                    turnSlotIndex: msg.nextTurnSlotIndex ?? prev.turnSlotIndex,
                    activeTurnPlayerId:
                      msg.nextActiveTurnPlayerId ?? prev.activeTurnPlayerId,
                    aiTakeoverPlayerId: null,
                    phase: 'AIMING',
                  }
                : prev
            );
          }
          break;
        }

        case 'SOCCER_KICKOFF_RESET': {
          if (!isHost) {
            setSoccerMatch((prev) =>
              prev
                ? {
                    ...prev,
                    phase: 'AIMING',
                    turnSide: msg.kickOffSide,
                    turnSlotIndex: msg.turnSlotIndex ?? prev.turnSlotIndex,
                    activeTurnPlayerId:
                      msg.activeTurnPlayerId ?? prev.activeTurnPlayerId,
                    aiTakeoverPlayerId: null,
                    pucks: msg.pucks,
                    ball: msg.ball,
                  }
                : prev
            );
          }
          break;
        }

        case 'SOCCER_STATE_SYNC': {
          if (!isHost) setSoccerMatch(msg.state);
          break;
        }

        case 'SOCCER_REMATCH_READY': {
          if (isHost && soccerMatchRef.current) {
            const cur = soccerMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const nextReady = Array.from(
              new Set([...(cur.rematchReadyIds ?? []), pid])
            );
            const humans =
              cur.teamMode === '2v2' && cur.teamPlayers
                ? cur.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Array.from(guestPeersRef.current.keys())];
            if (humans.every((id) => nextReady.includes(id))) {
              const fresh = createInitialSoccerState({
                mode: cur.mode,
                teamMode: cur.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: cur.aiDifficulty,
                targetGoals: cur.targetGoals,
                hostName: playerName.trim() || 'Host',
                guestName: opponentDisplayName || 'Opponent',
              });
              setSoccerMatch(fresh);
              peer.sendMessage({ type: 'SOCCER_REMATCH_START', state: fresh });
            } else {
              const updated: SoccerMatchState = {
                ...cur,
                rematchReadyIds: nextReady,
                hostRematchReady: nextReady.includes('host'),
                guestRematchReady: nextReady.some((id) => id !== 'host'),
              };
              setSoccerMatch(updated);
              peer.sendMessage({ type: 'SOCCER_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        case 'SOCCER_REMATCH_START': {
          if (!isHost) setSoccerMatch(msg.state);
          break;
        }

        // ---- DOTS & BOXES ----
        case 'DOTS_MOVE': {
          if (isHost && dotsMatchRef.current) {
            const cur = dotsMatchRef.current;
            const res = applyDotsMove(cur, msg.orientation, msg.index, msg.side);
            if (res) {
              if (res.capturedCount > 0) {
                soundEngine.playDotsCapture(
                  res.capturedCount,
                  res.nextState.bonusStreak
                );
              } else {
                soundEngine.playDotsLine();
              }
              setDotsMatch(res.nextState);
              peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: res.nextState });
            }
          }
          break;
        }

        case 'DOTS_STATE_SYNC': {
          if (!isHost) setDotsMatch(msg.state);
          break;
        }

        case 'DOTS_REMATCH_READY': {
          if (isHost && dotsMatchRef.current) {
            const cur = dotsMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const nextReady = Array.from(
              new Set([...(cur.rematchReadyIds ?? []), pid])
            );
            const humans =
              cur.teamMode === '2v2' && cur.teamPlayers
                ? cur.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Array.from(guestPeersRef.current.keys())];
            if (humans.every((id) => nextReady.includes(id))) {
              const fresh = createInitialDotsState({
                mode: cur.mode,
                teamMode: cur.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: cur.aiDifficulty,
                gridSize: cur.gridSize,
                hostName: playerName.trim() || 'Host',
                guestName: opponentDisplayName || 'Opponent',
              });
              setDotsMatch(fresh);
              peer.sendMessage({ type: 'DOTS_REMATCH_START', state: fresh });
            } else {
              const updated: DotsMatchState = {
                ...cur,
                rematchReadyIds: nextReady,
                hostRematchReady: nextReady.includes('host'),
                guestRematchReady: nextReady.some((id) => id !== 'host'),
              };
              setDotsMatch(updated);
              peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        case 'DOTS_REMATCH_START': {
          if (!isHost) setDotsMatch(msg.state);
          break;
        }

        // ---- WORD BRICKS ----
        case 'BRICKS_TEAM_SECRET_SYNC': {
          if (isHost) {
            if (msg.team === 'B') guestBricksSecretRef.current = msg.secret;
            else hostBricksSecretRef.current = msg.secret;
            setBricksMatch((prev) => {
              if (!prev) return prev;
              const next: BricksMatchState = {
                ...prev,
                hostReady: msg.team === 'A' ? true : prev.hostReady,
                guestReady: msg.team === 'B' ? true : prev.guestReady,
              };
              if (next.hostReady && next.guestReady && next.phase === 'SETUP') {
                next.phase = 'PLAYING';
              }
              peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: next });
              return next;
            });
          }
          break;
        }

        case 'BRICKS_SMASH_REQUEST': {
          if (isHost) {
            resolveBricksSmashOnHost(msg.attackerSide, msg.brickIndex);
          }
          break;
        }

        case 'BRICKS_SMASH_RESULT': {
          if (!isHost) {
            setBricksMatch((prev) =>
              prev ? applyBricksSmashResult(prev, msg) : prev
            );
            if (msg.hit) soundEngine.playLetterFound();
            else soundEngine.playBrickSmash();
          }
          break;
        }

        case 'BRICKS_GUESS_REQUEST': {
          if (isHost) {
            resolveBricksGuessOnHost(msg.attackerSide, msg.guess);
          }
          break;
        }

        case 'BRICKS_GUESS_RESULT': {
          if (!isHost) {
            setBricksMatch((prev) =>
              prev ? applyBricksGuessResult(prev, msg) : prev
            );
            if (msg.correct) soundEngine.playVictory();
            else soundEngine.playWrongGuess();
          }
          break;
        }

        case 'BRICKS_STATE_SYNC': {
          if (!isHost) setBricksMatch(msg.state);
          break;
        }

        case 'BRICKS_REMATCH_READY': {
          if (isHost && bricksMatchRef.current) {
            const cur = bricksMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const nextReady = Array.from(
              new Set([...(cur.rematchReadyIds ?? []), pid])
            );
            const humans =
              cur.teamMode === '2v2' && cur.teamPlayers
                ? cur.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Array.from(guestPeersRef.current.keys())];
            if (humans.every((id) => nextReady.includes(id))) {
              hostBricksSecretRef.current = null;
              guestBricksSecretRef.current = null;
              setLocalBricksSecret(null);
              const fresh = createInitialBricksState({
                mode: cur.mode,
                teamMode: cur.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: cur.aiDifficulty,
                wordLength: cur.wordLength,
                wordRule: cur.wordRule,
                hostName: playerName.trim() || 'Host',
                guestName: opponentDisplayName || 'Opponent',
              });
              if (fresh.guestReady) {
                guestBricksSecretRef.current = createAISecretSetup(cur.wordLength);
              }
              if (fresh.hostReady) {
                hostBricksSecretRef.current = createAISecretSetup(cur.wordLength);
              }
              setBricksMatch(fresh);
              peer.sendMessage({ type: 'BRICKS_REMATCH_START', state: fresh });
            } else {
              const updated: BricksMatchState = {
                ...cur,
                rematchReadyIds: nextReady,
                hostRematchReady: nextReady.includes('host'),
                guestRematchReady: nextReady.some((id) => id !== 'host'),
              };
              setBricksMatch(updated);
              peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        case 'BRICKS_REMATCH_START': {
          if (!isHost) {
            setLocalBricksSecret(null);
            setBricksMatch(msg.state);
          }
          break;
        }

        // ---- LUDO ----
        case 'LUDO_ROLL_REQUEST': {
          if (isHost && ludoMatchRef.current) {
            const cur = ludoMatchRef.current;
            const dice = Math.floor(Math.random() * 6) + 1;
            soundEngine.playDiceRattle();
            const next = applyLudoDiceRoll(cur, dice);
            setLudoMatch(next);
            peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: next });
          }
          break;
        }

        case 'LUDO_MOVE_REQUEST': {
          if (isHost && ludoMatchRef.current) {
            const cur = ludoMatchRef.current;
            const next = applyLudoTokenMove(cur, msg.tokenIndex);
            if (next.lastEvent?.type === 'CAPTURE') soundEngine.playLudoCapture();
            else if (next.lastEvent?.type === 'HOME') soundEngine.playLudoHome();
            else if (next.lastEvent?.type === 'SAFE_STAR') soundEngine.playLudoSafeStar();
            else soundEngine.playLudoHop();
            setLudoMatch(next);
            peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: next });
          }
          break;
        }

        case 'LUDO_STATE_SYNC': {
          if (!isHost) setLudoMatch(msg.state);
          break;
        }

        case 'LUDO_REMATCH_READY': {
          if (isHost && ludoMatchRef.current) {
            const cur = ludoMatchRef.current;
            const nextReady = Array.from(
              new Set([...cur.rematchReadyIds, msg.playerId])
            );
            const humans = cur.seats.filter((s) => !s.isAI).map((s) => s.playerId);
            if (humans.every((id) => nextReady.includes(id))) {
              const fresh = createInitialLudoState({
                mode: cur.mode,
                ludoMode: cur.ludoMode,
                teamSlots: cricketSlots,
                hostName: playerName.trim() || 'Host',
                aiDifficulty: cur.aiDifficulty,
                playerCount: cur.playerCount,
                tokensPerPlayer: cur.tokensPerPlayer,
                roster: roomRoster,
              });
              setLudoMatch(fresh);
              peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: fresh });
            } else {
              const updated = { ...cur, rematchReadyIds: nextReady };
              setLudoMatch(updated);
              peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        // ---- WALL SNIPER 3D ----
        case 'SNIPER3D_MOVE': {
          if (isHost) {
            sniperPositionsOverrideRef.current[msg.unitId] = {
              x: msg.x,
              z: msg.z,
              yaw: msg.yaw,
            };
          }
          break;
        }

        case 'SNIPER3D_POSITIONS': {
          if (!isHost) {
            msg.positions.forEach((p) => {
              const soldier = sniper3dMatchRef.current?.soldiers.find(
                (s) => s.id === p.id
              );
              // Keep local player's smooth client-predicted position during REPOSITION
              if (soldier && soldier.playerId === localPlayerId) return;
              sniperPositionsOverrideRef.current[p.id] = {
                x: p.x,
                z: p.z,
                yaw: p.yaw,
              };
            });
            setSniper3dMatch((prev) =>
              prev && prev.phase === 'REPOSITION'
                ? { ...prev, repositionRemainingMs: msg.remainingMs }
                : prev
            );
          }
          break;
        }

        case 'SNIPER3D_SHOT_REQUEST': {
          if (isHost && sniper3dMatchRef.current) {
            fireSniperShotOnHost(msg.unitId, msg.targetPoint);
          }
          break;
        }

        case 'SNIPER3D_SHOT_FIRED': {
          if (!isHost) {
            msg.nextState.soldiers.forEach((s) => {
              sniperPositionsOverrideRef.current[s.id] = {
                x: s.x,
                z: s.z,
                yaw: s.yaw,
              };
            });
            setSniper3dMatch(msg.nextState);
          }
          break;
        }

        case 'SNIPER3D_STATE_SYNC': {
          if (!isHost) {
            msg.state.soldiers.forEach((s) => {
              sniperPositionsOverrideRef.current[s.id] = {
                x: s.x,
                z: s.z,
                yaw: s.yaw,
              };
            });
            setSniper3dMatch(msg.state);
          }
          break;
        }

        case 'SNIPER3D_SKIP_REPOSITION': {
          if (isHost && sniper3dMatchRef.current?.phase === 'REPOSITION') {
            setSniper3dMatch((prev) => {
              if (!prev || prev.phase !== 'REPOSITION') return prev;
              const skipped = stepSniper3DAiReposition(prev, 10);
              peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: skipped });
              return skipped;
            });
          }
          break;
        }

        case 'SNIPER3D_REMATCH_READY': {
          if (isHost && sniper3dMatchRef.current) {
            const cur = sniper3dMatchRef.current;
            const nextReady = Array.from(
              new Set([...cur.rematchReadyIds, msg.playerId])
            );
            const humans = cur.soldiers
              .filter((s) => !s.isAI)
              .map((s) => s.playerId);
            if (humans.every((id) => nextReady.includes(id))) {
              sniperPositionsOverrideRef.current = {};
              const fresh = createInitialSniper3DState({
                mode: cur.mode,
                teamMode: cur.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: cur.aiDifficulty,
                hostName: playerName.trim() || 'Host',
                guestName: opponentDisplayName || 'Opponent',
                guestPeerId: Array.from(guestPeersRef.current.keys())[0] ?? null,
              });
              setSniper3dMatch(fresh);
              peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: fresh });
            } else {
              const updated = { ...cur, rematchReadyIds: nextReady };
              setSniper3dMatch(updated);
              peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: updated });
            }
          }
          break;
        }

        // ---- BINGO PRO (HOST-AUTHORITATIVE, STRICT BOARD PRIVACY) ----
        case 'BINGO_STATE_SYNC': {
          if (!isHost) {
            setBingoMatch(msg.state);
          }
          break;
        }

        case 'BINGO_BOARD_READY': {
          if (isHost && bingoMatchRef.current) {
            const cur = bingoMatchRef.current;
            if (!isValidCompleteBingoBoard(msg.board, cur.rows, cur.cols)) break;
            // Store guest's board privately on Host ONLY (never broadcast until MATCH_OVER)
            bingoHostBoardsRef.current[msg.playerId] = [...msg.board];
            const nextState = markBingoPlayerReady(cur, msg.playerId);
            setBingoMatch(nextState);
            peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: nextState });
          }
          break;
        }

        case 'BINGO_CALL_REQUEST': {
          if (isHost && bingoMatchRef.current) {
            const cur = bingoMatchRef.current;
            const nextState = resolveBingoHostCall(
              cur,
              bingoHostBoardsRef.current,
              msg.playerId,
              msg.number,
              Boolean(msg.autoTimedOut)
            );
            if (nextState !== cur) {
              setBingoMatch(nextState);
              peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: nextState });
            }
          }
          break;
        }

        case 'BINGO_REMATCH_REQUEST': {
          if (isHost && bingoMatchRef.current) {
            const cur = bingoMatchRef.current;
            if (msg.action === 'play_again') {
              const nextReady = Array.from(
                new Set([...cur.rematchReadyIds, msg.playerId])
              );
              const humanIds = cur.players.filter((p) => !p.isAI).map((p) => p.id);
              const allHumansReady = humanIds.every((id) => nextReady.includes(id));
              if (allHumansReady) {
                const { publicState, initialAIBoards } = createBingoPublicState({
                  mode: cur.mode,
                  rows: cur.rows,
                  cols: cur.cols,
                  playerCount: cur.playerCount,
                  timerEnabled: cur.timerEnabled,
                  humans: cur.players
                    .filter((p) => !p.isAI)
                    .map((p) => ({ id: p.id, name: p.name, isHost: p.isHost })),
                });
                bingoHostBoardsRef.current = { ...initialAIBoards };
                setBingoMatch(publicState);
                peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: publicState });
              } else {
                const updated = { ...cur, rematchReadyIds: nextReady };
                setBingoMatch(updated);
                peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: updated });
              }
            }
          }
          break;
        }

        default:
          break;
      }
    };
  }, [
    appendChatMessage,
    broadcastSettingsUpdate,
    buildFullSyncPayload,
    cricketSlots,
    fireSniperShotOnHost,
    localPlayerId,
    opponentDisplayName,
    peer,
    pendingHandoverRequest,
    playerName,
    resetActiveMatchesLocally,
    resolveBricksGuessOnHost,
    resolveBricksSmashOnHost,
    roomRoster,
    scheduleTimeout,
    syncHostRosterAndSlots,
    trySubmitCricketPickOnHost,
  ]);

  // =========================================================================
  // LOBBY HANDLERS & SETTINGS SYNC
  // =========================================================================
  const handleSaveName = useCallback(
    (name: string) => {
      const clean = name.trim().slice(0, 18) || 'Player';
      setPlayerName(clean);
      try {
        localStorage.setItem(PLAYER_NAME_KEY, clean);
      } catch {
        // Ignore
      }
      if (peer.role === 'host') {
        syncHostRosterAndSlots(true);
      } else if (peer.role === 'guest') {
        peer.sendMessage({
          type: 'HELLO',
          name: clean,
          version: 5,
          peerId: peer.myPeerId || undefined,
        });
      }
    },
    [peer, syncHostRosterAndSlots]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleCreateRoom = useCallback(() => {
    const code = generateRoomCode();
    guestPeersRef.current.clear();
    setOnlineMode('create');
    const hostRoster = buildRoomRoster(
      [{ id: 'host', name: playerName.trim() || 'Host', isHost: true }],
      4
    );
    setRoomRoster(hostRoster);
    setCricketSlots(createDefaultCricketSlots(playerName.trim() || 'Host'));
    peer.createRoom(code);
  }, [peer, playerName]);

  const handleJoinRoom = useCallback(() => {
    const code = normalizeRoomCode(joinCodeInput);
    if (code.length !== 5) return;
    setOnlineMode('join');
    peer.joinRoom(code);
  }, [joinCodeInput, peer]);

  const handleLeaveRoom = useCallback(() => {
    resetActiveMatchesLocally();
    peer.cleanupPeer();
    guestPeersRef.current.clear();
    setOnlineMode('none');
    setRoomRoster([]);
    setMessages([]);
    setUnreadCount(0);
    setChatOpen(false);
    setFloatingBubble(null);
  }, [peer, resetActiveMatchesLocally]);

  const handleChangeModeSettings = useCallback(
    (mode: 'online' | 'solo') => {
      handleLeaveToLobby();
      setRequestedLobbyTab({
        tab: mode === 'online' ? 'online' : 'solo',
        nonce: Date.now(),
      });
    },
    [handleLeaveToLobby]
  );

  const handleBackToArcadeLobby = useCallback(() => {
    handleLeaveRoom();
    setRequestedLobbyTab({
      tab: 'games',
      nonce: Date.now(),
    });
  }, [handleLeaveRoom]);

  const handleSwitchGame = useCallback(
    (game: ActiveGame) => {
      soundEngine.playTap();
      setActiveGame(game);
      if (peer.role === 'host') {
        broadcastSettingsUpdate({ activeGame: game });
      }
    },
    [broadcastSettingsUpdate, peer.role]
  );

  const handleTapCricketSlot = useCallback(
    (team: CricketTeamId, slotIndex: 0 | 1) => {
      const target = cricketSlots.find(
        (s) => s.team === team && s.slotIndex === slotIndex
      );
      if (!target) return;

      if (target.playerId === null) {
        if (peer.role === 'host') {
          setCricketSlots((prev) => {
            const curSlot = prev.find((s) => s.playerId === 'host');
            if (!curSlot) return prev;
            const next = prev.map((s) => {
              if (s.team === curSlot.team && s.slotIndex === curSlot.slotIndex) {
                return { ...s, playerId: null, playerName: null, isHost: false };
              }
              if (s.team === team && s.slotIndex === slotIndex) {
                return {
                  ...s,
                  playerId: 'host',
                  playerName: playerName.trim() || 'Host',
                  isHost: true,
                };
              }
              return s;
            });
            peer.sendMessage({ type: 'CRICKET_SLOTS_UPDATE', slots: next });
            return next;
          });
        } else if (peer.role === 'guest') {
          peer.sendMessage({
            type: 'CRICKET_MOVE_SLOT',
            playerId: localPlayerId,
            toTeam: team,
            toSlot: slotIndex,
          });
        }
        return;
      }

      if (target.playerId && target.playerId !== localPlayerId) {
        const mySlot = cricketSlots.find((s) => s.playerId === localPlayerId);
        if (!mySlot) return;
        const req: CricketSwapRequest = {
          requestId: `swap-${Date.now()}`,
          fromPlayerId: localPlayerId,
          fromPlayerName: playerName.trim() || 'Player',
          fromTeam: mySlot.team,
          fromSlot: mySlot.slotIndex,
          toPlayerId: target.playerId,
          toPlayerName: target.playerName || 'Teammate',
          toTeam: team,
          toSlot: slotIndex,
        };
        peer.sendMessage({ type: 'CRICKET_SWAP_REQUEST', request: req });
        setSwapStatusBanner(`Swap request sent to ${req.toPlayerName}...`);
        scheduleTimeout(() => setSwapStatusBanner(null), 2600);
      }
    },
    [cricketSlots, localPlayerId, peer, playerName, scheduleTimeout]
  );

  const handleRespondSwapRequest = useCallback(
    (accepted: boolean) => {
      const req = pendingSwapRequest;
      if (!req) return;
      setPendingSwapRequest(null);
      if (accepted) {
        setCricketSlots((prev) => {
          const next = prev.map((s) => {
            if (s.team === req.fromTeam && s.slotIndex === req.fromSlot) {
              return {
                ...s,
                playerId: req.toPlayerId,
                playerName: req.toPlayerName,
                isHost: req.toPlayerId === 'host',
              };
            }
            if (s.team === req.toTeam && s.slotIndex === req.toSlot) {
              return {
                ...s,
                playerId: req.fromPlayerId,
                playerName: req.fromPlayerName,
                isHost: req.fromPlayerId === 'host',
              };
            }
            return s;
          });
          if (peer.role === 'host') {
            peer.sendMessage({ type: 'CRICKET_SLOTS_UPDATE', slots: next });
          }
          return next;
        });
      }
      peer.sendMessage({
        type: 'CRICKET_SWAP_RESPONSE',
        requestId: req.requestId,
        accepted,
      });
    },
    [peer, pendingSwapRequest]
  );

  // =========================================================================
  // LAUNCH MATCH (SOLO OR ONLINE HOST)
  // =========================================================================
  const startMatchForActiveGame = useCallback(
    (mode: 'solo' | 'online') => {
      resetActiveMatchesLocally();
      const myName = playerName.trim() || (mode === 'solo' ? 'You' : 'Host');
      const oppName =
        mode === 'solo'
          ? aiDifficulty === 'pro'
            ? 'Pro AI'
            : 'Casual AI'
          : opponentDisplayName || 'Player 2';
      const firstGuestId = Array.from(guestPeersRef.current.keys())[0] ?? null;

      if (activeGame === 'cricket') {
        const init = createInitialMatchState({
          mode,
          teamMode: cricketTeamMode,
          cricketSlots: mode === 'online' ? cricketSlots : undefined,
          format: matchFormat,
          maxWickets,
          maxOvers,
          aiDifficulty,
          hostName: myName,
          guestName: oppName,
          phase: 'TOSS',
        });
        setCricketMatch(init);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'cricket',
            cricketState: init,
          });
        }
      } else if (activeGame === 'soccer') {
        const init = createInitialSoccerState({
          mode,
          teamMode: soccerTeamMode,
          teamSlots: mode === 'online' ? cricketSlots : undefined,
          aiDifficulty,
          targetGoals: soccerTargetGoals,
          hostName: myName,
          guestName: oppName,
        });
        setSoccerMatch(init);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'soccer',
            soccerState: init,
          });
        }
      } else if (activeGame === 'dots') {
        const init = createInitialDotsState({
          mode,
          teamMode: dotsTeamMode,
          teamSlots: mode === 'online' ? cricketSlots : undefined,
          aiDifficulty,
          gridSize: dotsGridSize,
          hostName: myName,
          guestName: oppName,
        });
        setDotsMatch(init);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'dots',
            dotsState: init,
          });
        }
      } else if (activeGame === 'bricks') {
        const init = createInitialBricksState({
          mode,
          teamMode: bricksTeamMode,
          teamSlots: mode === 'online' ? cricketSlots : undefined,
          aiDifficulty,
          wordLength: bricksWordLength,
          wordRule: bricksWordRule,
          hostName: myName,
          guestName: oppName,
        });
        if (init.guestReady) {
          guestBricksSecretRef.current = createAISecretSetup(bricksWordLength);
        }
        if (init.hostReady) {
          hostBricksSecretRef.current = createAISecretSetup(bricksWordLength);
        }
        setBricksMatch(init);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'bricks',
            bricksState: init,
          });
        }
      } else if (activeGame === 'ludo') {
        const effectiveRoster =
          mode === 'online'
            ? buildRoomRoster(buildCurrentHumansList(), ludoPlayerCount)
            : buildRoomRoster(
                [{ id: 'host', name: myName, isHost: true }],
                ludoPlayerCount
              );
        const init = createInitialLudoState({
          mode,
          ludoMode,
          teamSlots: mode === 'online' ? cricketSlots : undefined,
          hostName: myName,
          aiDifficulty,
          playerCount: ludoPlayerCount,
          tokensPerPlayer: ludoTokensPerPlayer,
          roster: effectiveRoster,
        });
        setLudoMatch(init);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'ludo',
            ludoState: init,
          });
        }
      } else if (activeGame === 'sniper3d') {
        const init = createInitialSniper3DState({
          mode,
          teamMode: sniper3dTeamMode,
          teamSlots: mode === 'online' ? cricketSlots : undefined,
          aiDifficulty,
          hostName: myName,
          guestName: oppName,
          guestPeerId: firstGuestId,
        });
        init.soldiers.forEach((s) => {
          sniperPositionsOverrideRef.current[s.id] = {
            x: s.x,
            z: s.z,
            yaw: s.yaw,
          };
        });
        setSniper3dMatch(init);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'sniper3d',
            sniper3dState: init,
          });
        }
      } else if (activeGame === 'bingo') {
        const humans =
          mode === 'online'
            ? buildCurrentHumansList()
            : [{ id: 'host', name: myName, isHost: true }];
        const { publicState, initialAIBoards } = createBingoPublicState({
          mode,
          rows: bingoRows,
          cols: bingoCols,
          playerCount: bingoPlayerCount,
          timerEnabled: bingoTimerEnabled,
          humans,
        });
        bingoHostBoardsRef.current = { ...initialAIBoards };
        setBingoMatch(publicState);
        if (mode === 'online' && peer.role === 'host') {
          peer.sendMessage({
            type: 'SWITCH_GAME',
            game: 'bingo',
            bingoState: publicState,
          });
        }
      }
    },
    [
      activeGame,
      aiDifficulty,
      bingoCols,
      bingoPlayerCount,
      bingoRows,
      bingoTimerEnabled,
      bricksTeamMode,
      bricksWordLength,
      bricksWordRule,
      buildCurrentHumansList,
      cricketSlots,
      cricketTeamMode,
      dotsGridSize,
      dotsTeamMode,
      ludoMode,
      ludoPlayerCount,
      ludoTokensPerPlayer,
      matchFormat,
      maxOvers,
      maxWickets,
      opponentDisplayName,
      peer,
      playerName,
      resetActiveMatchesLocally,
      sniper3dTeamMode,
      soccerTargetGoals,
      soccerTeamMode,
    ]
  );

  // =========================================================================
  // CHAT & 2v2 HANDOVER ACTIONS
  // =========================================================================
  const handleSendChat = useCallback(
    (text: string, isReaction = false) => {
      const msg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: localPlayerId,
        senderSide: localSide,
        senderName: playerName.trim() || 'Player',
        text,
        isReaction,
        timestamp: Date.now(),
      };
      soundEngine.playChatPop();
      appendChatMessage(msg);
      if (isOnlineRoomActive) {
        peer.sendMessage({ type: 'CHAT_MESSAGE', message: msg });
      }
    },
    [appendChatMessage, isOnlineRoomActive, localPlayerId, localSide, peer, playerName]
  );

  const handleOpenChatDrawer = useCallback(() => {
    setChatOpen(true);
    setUnreadCount(0);
    setFloatingBubble(null);
  }, []);

  const handleAskForTurn = useCallback(
    (game: ActiveGame, toPlayerId: string, toPlayerName: string, team: 'A' | 'B') => {
      if (!isOnlineRoomActive || askPending) return;
      const req: TurnHandoverRequest = {
        requestId: `ho-${Date.now()}`,
        game,
        fromPlayerId: localPlayerId,
        fromPlayerName: playerName.trim() || 'Teammate',
        toPlayerId,
        toPlayerName,
        team,
      };
      setPendingHandoverRequest(null);
      setAskPending(true);
      peer.sendMessage({ type: 'TURN_HANDOVER_REQUEST', request: req });
      scheduleTimeout(() => setAskPending(false), 8000);
    },
    [askPending, isOnlineRoomActive, localPlayerId, peer, playerName, scheduleTimeout]
  );

  const handleRespondHandover = useCallback(
    (accepted: boolean) => {
      const req = pendingHandoverRequest;
      if (!req) return;
      setPendingHandoverRequest(null);
      peer.sendMessage({
        type: 'TURN_HANDOVER_RESPONSE',
        requestId: req.requestId,
        accepted,
      });
    },
    [peer, pendingHandoverRequest]
  );

  const handlePlayAITurn = useCallback(
    (game: ActiveGame) => {
      if (peer.role === 'guest') {
        peer.sendMessage({ type: 'PLAY_AI_TURN', game, playerId: localPlayerId });
        return;
      }
      if (game === 'soccer' && soccerMatchRef.current) {
        const next = { ...soccerMatchRef.current, aiTakeoverPlayerId: localPlayerId };
        setSoccerMatch(next);
        if (next.mode === 'online') peer.sendMessage({ type: 'SOCCER_STATE_SYNC', state: next });
      } else if (game === 'dots' && dotsMatchRef.current) {
        const next = { ...dotsMatchRef.current, aiTakeoverPlayerId: localPlayerId };
        setDotsMatch(next);
        if (next.mode === 'online') peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: next });
      } else if (game === 'bricks' && bricksMatchRef.current) {
        const next = { ...bricksMatchRef.current, aiTakeoverPlayerId: localPlayerId };
        setBricksMatch(next);
        if (next.mode === 'online') peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: next });
      } else if (game === 'ludo' && ludoMatchRef.current) {
        const next = { ...ludoMatchRef.current, aiTakeoverPlayerId: localPlayerId };
        setLudoMatch(next);
        if (next.mode === 'online') peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: next });
      } else if (game === 'sniper3d' && sniper3dMatchRef.current) {
        const next = { ...sniper3dMatchRef.current, aiTakeoverPlayerId: localPlayerId };
        setSniper3dMatch(next);
        if (next.mode === 'online') peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: next });
      }
    },
    [localPlayerId, peer]
  );

  // =========================================================================
  // RENDER ACTIVE ARENA OR LOBBY
  // =========================================================================
  const renderActiveGame = () => {
    // 1. HAND CRICKET PRO
    if (cricketMatch) {
      const m = cricketMatch;
      const effectiveCricketSide = getLocalCricketSide(
        m,
        localPlayerId,
        localSide
      );
      if (m.phase === 'TOSS') {
        return (
          <TossScreen
            match={m}
            localSide={localSide}
            localPlayerId={localPlayerId}
            connectionStatus={peer.status}
            muted={muted}
            onToggleMute={handleToggleMute}
            onReconnect={peer.reconnect}
            onExit={handleLeaveToLobby}
            onGuestCall={(call: CoinSide) => {
              soundEngine.playTap();
              if (m.mode === 'online' && !isRoomHost) {
                peer.sendMessage({ type: 'TOSS_CALL', call, playerId: localPlayerId });
              } else {
                setCricketMatch((prev) =>
                  prev
                    ? {
                        ...prev,
                        toss: { ...prev.toss, stage: 'READY_TO_FLIP', guestCall: call },
                      }
                    : prev
                );
              }
            }}
            onHostFlip={() => {
              if (!isRoomHost || m.toss.stage !== 'READY_TO_FLIP') return;
              soundEngine.playCoinFlip();
              const coinResult: CoinSide = getRandomCoinSide();
              const callerSide: PlayerSide =
                m.mode === 'solo'
                  ? 'host'
                  : m.teamMode === '2v2' &&
                      m.teamPlayers &&
                      !hasHumanOnTeam(m.teamPlayers, 'B')
                    ? 'host'
                    : 'guest';
              const winnerSide: PlayerSide =
                m.toss.guestCall === coinResult
                  ? callerSide
                  : callerSide === 'host'
                    ? 'guest'
                    : 'host';

              const flipping: MatchState = {
                ...m,
                toss: {
                  ...m.toss,
                  stage: 'FLIPPING',
                  coinResult,
                  winnerSide,
                },
              };
              setCricketMatch(flipping);
              if (m.mode === 'online') {
                peer.sendMessage({
                  type: 'TOSS_FLIP_START',
                  coinResult,
                  winnerSide,
                });
              }

              scheduleTimeout(() => {
                setCricketMatch((prev) => {
                  if (!prev) return prev;
                  const next: MatchState = {
                    ...prev,
                    toss: { ...prev.toss, stage: 'CHOOSE_INNINGS' },
                  };
                  if (next.mode === 'online') {
                    peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: next });
                  }
                  return next;
                });
              }, 1150);
            }}
            onWinnerChoose={(firstBatterSide: PlayerSide) => {
              soundEngine.playLock();
              if (m.mode === 'online' && !isRoomHost) {
                peer.sendMessage({
                  type: 'TOSS_DECISION',
                  firstBatterSide,
                  playerId: localPlayerId,
                });
              } else {
                const updated = startCricketMatchFromToss(m, firstBatterSide);
                setCricketMatch(updated);
                if (m.mode === 'online') {
                  peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
                }
              }
            }}
          />
        );
      }

      const activeCricketTarget =
        m.battingSide === effectiveCricketSide
          ? m.teamPlayers?.find((p) => p.id === m.strikerId)
          : m.teamPlayers?.find((p) => p.id === m.activeBowlerId);

      return (
        <>
          <MatchArena
            match={m}
            localSide={localSide}
            localPlayerId={localPlayerId}
            isRoomHost={isRoomHost}
            localPick={cricketLocalPick}
            connectionStatus={peer.status}
            muted={muted}
            onToggleMute={handleToggleMute}
            onReconnect={peer.reconnect}
            onExit={handleLeaveToLobby}
            onAnimatingChange={setCricketAnimating}
            onPickNumber={(num: HandNumber) => {
              if (m.phase !== 'PLAYING' || cricketLocalPick !== null || cricketAnimating) return;
              soundEngine.playLock();
              setCricketLocalPick(num);
              if (m.mode === 'online' && !isRoomHost) {
                peer.sendMessage({
                  type: 'PICK_SUBMIT',
                  ballNumber: m.ballLog.length + 1,
                  value: num,
                  playerId: localPlayerId,
                });
              } else {
                trySubmitCricketPickOnHost(effectiveCricketSide, num);
              }
            }}
            onToggleBatForAI={(enabled) => {
              if (m.mode === 'online' && !isRoomHost) {
                peer.sendMessage({
                  type: 'CRICKET_BAT_FOR_AI',
                  playerId: localPlayerId,
                  enabled,
                });
              } else {
                const next: MatchState = { ...m, batForAITakeover: enabled };
                setCricketMatch(next);
                if (m.mode === 'online') {
                  peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: next });
                }
              }
            }}
            onToggleBowlForAI={(enabled) => {
              if (m.mode === 'online' && !isRoomHost) {
                peer.sendMessage({
                  type: 'CRICKET_BOWL_FOR_AI',
                  playerId: localPlayerId,
                  enabled,
                });
              } else {
                const next: MatchState = { ...m, bowlForAITakeover: enabled };
                setCricketMatch(next);
                if (m.mode === 'online') {
                  peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: next });
                }
              }
            }}
            onAskForTurn={
              activeCricketTarget && !activeCricketTarget.isAI
                ? () =>
                    handleAskForTurn(
                      'cricket',
                      activeCricketTarget.id,
                      activeCricketTarget.name,
                      activeCricketTarget.team
                    )
                : undefined
            }
            askPending={askPending}
            onStartNextInnings={() => {
              soundEngine.playTap();
              if (m.mode === 'online' && !isRoomHost) {
                peer.sendMessage({ type: 'START_NEXT_INNINGS' });
              } else {
                const next = transitionToNextInnings(m);
                cricketPicksRef.current = {
                  ballNumber: next.ballLog.length,
                  host: null,
                  guest: null,
                };
                setCricketLocalPick(null);
                setCricketMatch(next);
                if (m.mode === 'online') {
                  peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: next });
                }
              }
            }}
            messages={messages}
            unreadCount={unreadCount}
            floatingBubble={floatingBubble}
            onSendChat={handleSendChat}
            onOpenChatDrawer={handleOpenChatDrawer}
          />

          {m.phase === 'MATCH_OVER' && (
            <PostMatchModal
              match={m}
              localSide={localSide}
              localPlayerId={localPlayerId}
              onPlayAgain={() => {
                soundEngine.playTap();
                if (m.mode === 'solo') {
                  cricketPicksRef.current = { ballNumber: 0, host: null, guest: null };
                  setCricketLocalPick(null);
                  setCricketMatch(createRematchState(m));
                  return;
                }
                if (isRoomHost) {
                  const nextReady = Array.from(
                    new Set([...(m.rematchReadyIds ?? []), 'host'])
                  );
                  const humans =
                    m.teamMode === '2v2' && m.teamPlayers
                      ? m.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                      : ['host', ...Array.from(guestPeersRef.current.keys())];
                  if (humans.every((id) => nextReady.includes(id))) {
                    const fresh = createRematchState(m);
                    cricketPicksRef.current = { ballNumber: 0, host: null, guest: null };
                    setCricketLocalPick(null);
                    setCricketMatch(fresh);
                    peer.sendMessage({ type: 'REMATCH_START', state: fresh });
                  } else {
                    const updated: MatchState = {
                      ...m,
                      rematchReadyIds: nextReady,
                      hostRematchReady: true,
                    };
                    setCricketMatch(updated);
                    peer.sendMessage({ type: 'CRICKET_STATE_SYNC', state: updated });
                  }
                } else {
                  peer.sendMessage({
                    type: 'REMATCH_READY',
                    side: localSide,
                    playerId: localPlayerId,
                  });
                }
              }}
              onChangeSettings={() => handleChangeModeSettings(m.mode)}
              onBackToLobby={handleBackToArcadeLobby}
              onExitLobby={handleLeaveToLobby}
            />
          )}
        </>
      );
    }

    // 2. FLICK SOCCER
    if (soccerMatch) {
      const s = soccerMatch;
      const activeSoccerTarget =
        s.teamMode === '2v2'
          ? s.teamPlayers?.find((p) => p.id === s.activeTurnPlayerId) ??
            getPlayerAtTurnSlot(s.teamPlayers, s.turnSlotIndex)
          : undefined;

      return (
        <FlickSoccerArena
          match={s}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveToLobby}
          onChangeSettings={() => handleChangeModeSettings(s.mode)}
          onBackToLobby={handleBackToArcadeLobby}
          incomingShot={soccerIncomingShot}
          onClearIncomingShot={() => setSoccerIncomingShot(null)}
          onLocalShotFired={(shotId, puckIndex, vx, vy) => {
            setSoccerMatch((prev) =>
              prev ? { ...prev, phase: 'SIMULATING' } : prev
            );
            if (s.mode === 'online') {
              peer.sendMessage({
                type: 'SOCCER_SHOT',
                shotId,
                shooterSide: s.turnSide,
                shooterId: localPlayerId,
                puckIndex,
                vx,
                vy,
              });
            }
          }}
          onShotResolved={({
            pucks,
            ball,
            goalScoredBy,
          }: {
            shotId: number;
            pucks: SoccerPuck[];
            ball: SoccerBall;
            goalScoredBy: PlayerSide | null;
          }) => {
            if (!isRoomHost && s.mode === 'online') return;
            const cur = soccerMatchRef.current;
            if (!cur || cur.phase === 'MATCH_OVER') return;

            const nextHostScore =
              cur.hostScore + (goalScoredBy === 'host' ? 1 : 0);
            const nextGuestScore =
              cur.guestScore + (goalScoredBy === 'guest' ? 1 : 0);
            const wonSide: PlayerSide | null =
              nextHostScore >= cur.targetGoals
                ? 'host'
                : nextGuestScore >= cur.targetGoals
                  ? 'guest'
                  : null;

            const is2v2 = cur.teamMode === '2v2' && Boolean(cur.teamPlayers);
            const nextSlot =
              goalScoredBy !== null
                ? advanceTurnSlotToSide(
                    cur.turnSlotIndex,
                    goalScoredBy === 'host' ? 'guest' : 'host'
                  )
                : is2v2
                  ? (cur.turnSlotIndex + 1) % 4
                  : cur.turnSlotIndex;
            const nextTurnSide: PlayerSide = is2v2
              ? getTurnSideForSlot(nextSlot)
              : goalScoredBy !== null
                ? goalScoredBy === 'host'
                  ? 'guest'
                  : 'host'
                : cur.turnSide === 'host'
                  ? 'guest'
                  : 'host';
            const nextActivePlayer = is2v2
              ? getPlayerAtTurnSlot(cur.teamPlayers, nextSlot)
              : undefined;

            const resolvedState: SoccerMatchState = {
              ...cur,
              pucks,
              ball,
              hostScore: nextHostScore,
              guestScore: nextGuestScore,
              turnSide: nextTurnSide,
              turnSlotIndex: nextSlot,
              activeTurnPlayerId: nextActivePlayer?.id,
              aiTakeoverPlayerId: null,
              shotCount: cur.shotCount + 1,
              lastGoalBy: goalScoredBy,
              winnerSide: wonSide,
              phase: wonSide
                ? 'MATCH_OVER'
                : goalScoredBy
                  ? 'GOAL_CELEBRATION'
                  : 'AIMING',
            };

            setSoccerMatch(resolvedState);
            if (cur.mode === 'online' && peer.role === 'host') {
              peer.sendMessage({
                type: 'SOCCER_SNAPSHOT',
                shotId: cur.shotCount + 1,
                pucks,
                ball,
                hostScore: nextHostScore,
                guestScore: nextGuestScore,
                turnSide: nextTurnSide,
                turnSlotIndex: nextSlot,
                activeTurnPlayerId: nextActivePlayer?.id,
                phase: resolvedState.phase,
                lastGoalBy: goalScoredBy,
                winnerSide: wonSide,
              });
            }

            if (goalScoredBy && !wonSide) {
              scheduleTimeout(() => {
                const latest = soccerMatchRef.current;
                if (!latest || latest.phase !== 'GOAL_CELEBRATION') return;
                const kickoff = createKickoffFormation();
                const resetState: SoccerMatchState = {
                  ...latest,
                  phase: 'AIMING',
                  pucks: kickoff.pucks,
                  ball: kickoff.ball,
                };
                setSoccerMatch(resetState);
                if (latest.mode === 'online' && peer.role === 'host') {
                  peer.sendMessage({
                    type: 'SOCCER_KICKOFF_RESET',
                    kickOffSide: resetState.turnSide,
                    turnSlotIndex: resetState.turnSlotIndex,
                    activeTurnPlayerId: resetState.activeTurnPlayerId,
                    pucks: kickoff.pucks,
                    ball: kickoff.ball,
                  });
                }
              }, 1700);
            }
          }}
          onTurnTimeout={() => {
            if (!isRoomHost && s.mode === 'online') return;
            const cur = soccerMatchRef.current;
            if (!cur || cur.phase !== 'AIMING') return;
            const is2v2 = cur.teamMode === '2v2' && Boolean(cur.teamPlayers);
            const nextSlot = is2v2 ? (cur.turnSlotIndex + 1) % 4 : cur.turnSlotIndex;
            const nextSide: PlayerSide = is2v2
              ? getTurnSideForSlot(nextSlot)
              : cur.turnSide === 'host'
                ? 'guest'
                : 'host';
            const nextPlayer = is2v2
              ? getPlayerAtTurnSlot(cur.teamPlayers, nextSlot)
              : undefined;
            const next: SoccerMatchState = {
              ...cur,
              turnSide: nextSide,
              turnSlotIndex: nextSlot,
              activeTurnPlayerId: nextPlayer?.id,
              aiTakeoverPlayerId: null,
            };
            setSoccerMatch(next);
            if (cur.mode === 'online' && peer.role === 'host') {
              peer.sendMessage({
                type: 'SOCCER_TURN_TIMEOUT',
                nextTurnSide: nextSide,
                nextTurnSlotIndex: nextSlot,
                nextActiveTurnPlayerId: nextPlayer?.id,
              });
            }
          }}
          onRematch={() => {
            if (s.mode === 'solo') {
              setSoccerMatch(
                createInitialSoccerState({
                  mode: 'solo',
                  teamMode: s.teamMode,
                  aiDifficulty: s.aiDifficulty,
                  targetGoals: s.targetGoals,
                  hostName: playerName.trim() || 'You',
                  guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
                })
              );
              return;
            }
            if (isRoomHost) {
              const nextReady = Array.from(
                new Set([...(s.rematchReadyIds ?? []), 'host'])
              );
              const humans =
                s.teamMode === '2v2' && s.teamPlayers
                  ? s.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                  : ['host', ...Array.from(guestPeersRef.current.keys())];
              if (humans.every((id) => nextReady.includes(id))) {
                const fresh = createInitialSoccerState({
                  mode: 'online',
                  teamMode: s.teamMode,
                  teamSlots: cricketSlots,
                  aiDifficulty: s.aiDifficulty,
                  targetGoals: s.targetGoals,
                  hostName: playerName.trim() || 'Host',
                  guestName: opponentDisplayName || 'Opponent',
                });
                setSoccerMatch(fresh);
                peer.sendMessage({ type: 'SOCCER_REMATCH_START', state: fresh });
              } else {
                const updated: SoccerMatchState = {
                  ...s,
                  rematchReadyIds: nextReady,
                  hostRematchReady: true,
                };
                setSoccerMatch(updated);
                peer.sendMessage({ type: 'SOCCER_STATE_SYNC', state: updated });
              }
            } else {
              peer.sendMessage({
                type: 'SOCCER_REMATCH_READY',
                side: localSide,
                playerId: localPlayerId,
              });
            }
          }}
          onAskForTurn={
            activeSoccerTarget && !activeSoccerTarget.isAI
              ? () =>
                  handleAskForTurn(
                    'soccer',
                    activeSoccerTarget.id,
                    activeSoccerTarget.name,
                    activeSoccerTarget.team
                  )
              : undefined
          }
          onPlayAITurn={() => handlePlayAITurn('soccer')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={handleOpenChatDrawer}
        />
      );
    }

    // 3. DOTS & BOXES
    if (dotsMatch) {
      const d = dotsMatch;
      const activeDotsTarget =
        d.teamMode === '2v2'
          ? d.teamPlayers?.find((p) => p.id === d.activeTurnPlayerId) ??
            getPlayerAtTurnSlot(d.teamPlayers, d.turnSlotIndex)
          : undefined;

      return (
        <DotsBoxesArena
          match={d}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveToLobby}
          onChangeSettings={() => handleChangeModeSettings(d.mode)}
          onBackToLobby={handleBackToArcadeLobby}
          onDrawLine={(orientation: DotsLineOrientation, index: number, side: PlayerSide) => {
            if (d.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'DOTS_MOVE',
                orientation,
                index,
                side,
                playerId: localPlayerId,
                moveNumber: d.totalMoves + 1,
              });
              return;
            }
            const res = applyDotsMove(d, orientation, index, side);
            if (!res) return;
            if (res.capturedCount > 0) {
              soundEngine.playDotsCapture(res.capturedCount, res.nextState.bonusStreak);
            } else {
              soundEngine.playDotsLine();
            }
            setDotsMatch(res.nextState);
            if (d.mode === 'online') {
              peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: res.nextState });
            }
          }}
          onRematch={() => {
            if (d.mode === 'solo') {
              setDotsMatch(
                createInitialDotsState({
                  mode: 'solo',
                  teamMode: d.teamMode,
                  aiDifficulty: d.aiDifficulty,
                  gridSize: d.gridSize,
                  hostName: playerName.trim() || 'You',
                  guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
                })
              );
              return;
            }
            if (isRoomHost) {
              const nextReady = Array.from(
                new Set([...(d.rematchReadyIds ?? []), 'host'])
              );
              const humans =
                d.teamMode === '2v2' && d.teamPlayers
                  ? d.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                  : ['host', ...Array.from(guestPeersRef.current.keys())];
              if (humans.every((id) => nextReady.includes(id))) {
                const fresh = createInitialDotsState({
                  mode: 'online',
                  teamMode: d.teamMode,
                  teamSlots: cricketSlots,
                  aiDifficulty: d.aiDifficulty,
                  gridSize: d.gridSize,
                  hostName: playerName.trim() || 'Host',
                  guestName: opponentDisplayName || 'Opponent',
                });
                setDotsMatch(fresh);
                peer.sendMessage({ type: 'DOTS_REMATCH_START', state: fresh });
              } else {
                const updated: DotsMatchState = {
                  ...d,
                  rematchReadyIds: nextReady,
                  hostRematchReady: true,
                };
                setDotsMatch(updated);
                peer.sendMessage({ type: 'DOTS_STATE_SYNC', state: updated });
              }
            } else {
              peer.sendMessage({
                type: 'DOTS_REMATCH_READY',
                side: localSide,
                playerId: localPlayerId,
              });
            }
          }}
          onAskForTurn={
            activeDotsTarget && !activeDotsTarget.isAI
              ? () =>
                  handleAskForTurn(
                    'dots',
                    activeDotsTarget.id,
                    activeDotsTarget.name,
                    activeDotsTarget.team
                  )
              : undefined
          }
          onPlayAITurn={() => handlePlayAITurn('dots')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={handleOpenChatDrawer}
        />
      );
    }

    // 4. WORD BRICKS
    if (bricksMatch) {
      const b = bricksMatch;
      const activeBricksTarget =
        b.teamMode === '2v2'
          ? b.teamPlayers?.find((p) => p.id === b.activeTurnPlayerId) ??
            getPlayerAtTurnSlot(b.teamPlayers, b.turnSlotIndex)
          : undefined;

      return (
        <WordBricksArena
          match={b}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          localSecret={localBricksSecret}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveToLobby}
          onChangeSettings={() => handleChangeModeSettings(b.mode)}
          onBackToLobby={handleBackToArcadeLobby}
          onLockSetup={(setup: BricksSecretSetup) => {
            soundEngine.playLock();
            setLocalBricksSecret(setup);
            if (b.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'BRICKS_TEAM_SECRET_SYNC',
                team: 'B',
                secret: setup,
              });
            } else {
              hostBricksSecretRef.current = setup;
              const next: BricksMatchState = {
                ...b,
                hostReady: true,
                phase: b.guestReady ? 'PLAYING' : 'SETUP',
              };
              setBricksMatch(next);
              if (b.mode === 'online') {
                peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: next });
              }
            }
          }}
          onSmashBrick={(brickIndex: number, side: PlayerSide) => {
            if (b.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'BRICKS_SMASH_REQUEST',
                attackerSide: side,
                attackerId: localPlayerId,
                brickIndex,
                seq: bricksSeqRef.current++,
              });
              return;
            }
            resolveBricksSmashOnHost(side, brickIndex);
          }}
          onGuessWord={(guess: string, side: PlayerSide) => {
            if (b.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'BRICKS_GUESS_REQUEST',
                attackerSide: side,
                attackerId: localPlayerId,
                guess,
                seq: bricksSeqRef.current++,
              });
              return;
            }
            resolveBricksGuessOnHost(side, guess);
          }}
          onRematch={() => {
            if (b.mode === 'solo') {
              hostBricksSecretRef.current = null;
              guestBricksSecretRef.current = createAISecretSetup(b.wordLength);
              setLocalBricksSecret(null);
              const fresh = createInitialBricksState({
                mode: 'solo',
                teamMode: b.teamMode,
                aiDifficulty: b.aiDifficulty,
                wordLength: b.wordLength,
                wordRule: b.wordRule,
                hostName: playerName.trim() || 'You',
                guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
              });
              setBricksMatch(fresh);
              return;
            }
            if (isRoomHost) {
              const nextReady = Array.from(
                new Set([...(b.rematchReadyIds ?? []), 'host'])
              );
              const humans =
                b.teamMode === '2v2' && b.teamPlayers
                  ? b.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                  : ['host', ...Array.from(guestPeersRef.current.keys())];
              if (humans.every((id) => nextReady.includes(id))) {
                hostBricksSecretRef.current = null;
                guestBricksSecretRef.current = null;
                setLocalBricksSecret(null);
                const fresh = createInitialBricksState({
                  mode: 'online',
                  teamMode: b.teamMode,
                  teamSlots: cricketSlots,
                  aiDifficulty: b.aiDifficulty,
                  wordLength: b.wordLength,
                  wordRule: b.wordRule,
                  hostName: playerName.trim() || 'Host',
                  guestName: opponentDisplayName || 'Opponent',
                });
                if (fresh.guestReady) {
                  guestBricksSecretRef.current = createAISecretSetup(b.wordLength);
                }
                if (fresh.hostReady) {
                  hostBricksSecretRef.current = createAISecretSetup(b.wordLength);
                }
                setBricksMatch(fresh);
                peer.sendMessage({ type: 'BRICKS_REMATCH_START', state: fresh });
              } else {
                const updated: BricksMatchState = {
                  ...b,
                  rematchReadyIds: nextReady,
                  hostRematchReady: true,
                };
                setBricksMatch(updated);
                peer.sendMessage({ type: 'BRICKS_STATE_SYNC', state: updated });
              }
            } else {
              peer.sendMessage({
                type: 'BRICKS_REMATCH_READY',
                side: localSide,
                playerId: localPlayerId,
              });
            }
          }}
          onAskForTurn={
            activeBricksTarget && !activeBricksTarget.isAI
              ? () =>
                  handleAskForTurn(
                    'bricks',
                    activeBricksTarget.id,
                    activeBricksTarget.name,
                    activeBricksTarget.team
                  )
              : undefined
          }
          onPlayAITurn={() => handlePlayAITurn('bricks')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={handleOpenChatDrawer}
        />
      );
    }

    // 5. LUDO
    if (ludoMatch) {
      const l = ludoMatch;
      const activeSeat = l.seats[l.currentTurnIndex];

      return (
        <LudoArena
          match={l}
          localPlayerId={localPlayerId}
          isAuthority={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveToLobby}
          onChangeSettings={() => handleChangeModeSettings(l.mode)}
          onBackToLobby={handleBackToArcadeLobby}
          onRollDice={() => {
            if (l.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'LUDO_ROLL_REQUEST',
                playerId: localPlayerId,
              });
              return;
            }
            const dice = Math.floor(Math.random() * 6) + 1;
            soundEngine.playDiceRattle();
            const next = applyLudoDiceRoll(l, dice);
            setLudoMatch(next);
            if (l.mode === 'online') {
              peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }}
          onMoveToken={(tokenIndex: number) => {
            if (l.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'LUDO_MOVE_REQUEST',
                playerId: localPlayerId,
                tokenIndex,
              });
              return;
            }
            const next = applyLudoTokenMove(l, tokenIndex);
            if (next.lastEvent?.type === 'CAPTURE') soundEngine.playLudoCapture();
            else if (next.lastEvent?.type === 'HOME') soundEngine.playLudoHome();
            else if (next.lastEvent?.type === 'SAFE_STAR') soundEngine.playLudoSafeStar();
            else soundEngine.playLudoHop();
            setLudoMatch(next);
            if (l.mode === 'online') {
              peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }}
          onAutoAdvanceTurn={() => {
            if (!isRoomHost && l.mode === 'online') return;
            const next = advanceLudoNoMoveTurn(l);
            setLudoMatch(next);
            if (l.mode === 'online') {
              peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }}
          onRematch={() => {
            if (l.mode === 'solo') {
              const myName = playerName.trim() || 'Player 1';
              setLudoMatch(
                createInitialLudoState({
                  mode: 'solo',
                  ludoMode: l.ludoMode,
                  hostName: myName,
                  aiDifficulty: l.aiDifficulty,
                  playerCount: l.playerCount,
                  tokensPerPlayer: l.tokensPerPlayer,
                  roster: buildRoomRoster(
                    [{ id: 'host', name: myName, isHost: true }],
                    l.playerCount
                  ),
                })
              );
              return;
            }
            if (isRoomHost) {
              const nextReady = Array.from(new Set([...l.rematchReadyIds, 'host']));
              const humans = l.seats.filter((s) => !s.isAI).map((s) => s.playerId);
              if (humans.every((id) => nextReady.includes(id))) {
                const fresh = createInitialLudoState({
                  mode: 'online',
                  ludoMode: l.ludoMode,
                  teamSlots: cricketSlots,
                  hostName: playerName.trim() || 'Host',
                  aiDifficulty: l.aiDifficulty,
                  playerCount: l.playerCount,
                  tokensPerPlayer: l.tokensPerPlayer,
                  roster: roomRoster,
                });
                setLudoMatch(fresh);
                peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: fresh });
              } else {
                const updated = { ...l, rematchReadyIds: nextReady };
                setLudoMatch(updated);
                peer.sendMessage({ type: 'LUDO_STATE_SYNC', state: updated });
              }
            } else {
              peer.sendMessage({
                type: 'LUDO_REMATCH_READY',
                playerId: localPlayerId,
              });
            }
          }}
          onAskForTurn={
            l.ludoMode === '2v2' && activeSeat && !activeSeat.isAI && activeSeat.team
              ? () =>
                  handleAskForTurn(
                    'ludo',
                    activeSeat.playerId,
                    activeSeat.name,
                    activeSeat.team!
                  )
              : undefined
          }
          onPlayAITurn={() => handlePlayAITurn('ludo')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={handleOpenChatDrawer}
        />
      );
    }

    // 6. WALL SNIPER 3D
    if (sniper3dMatch) {
      const s3d = sniper3dMatch;
      const activeSoldier = s3d.soldiers[s3d.turnIndex];

      return (
        <WallSniper3DArena
          match={s3d}
          positionsOverrideRef={sniperPositionsOverrideRef}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveToLobby}
          onChangeSettings={() => handleChangeModeSettings(s3d.mode)}
          onBackToLobby={handleBackToArcadeLobby}
          onLocalMove={(unitId: Sniper3DUnitId, x: number, z: number, yaw: number) => {
            sniperPositionsOverrideRef.current[unitId] = { x, z, yaw };
            if (s3d.mode === 'online' && !isRoomHost) {
              const now = performance.now();
              if (now - lastSniperMoveSendAtRef.current >= 48) {
                lastSniperMoveSendAtRef.current = now;
                peer.sendMessage({
                  type: 'SNIPER3D_MOVE',
                  unitId,
                  x,
                  z,
                  yaw,
                  playerId: localPlayerId,
                });
              }
            }
          }}
          onRequestFire={(targetPoint: { x: number; y: number; z: number }) => {
            if (!activeSoldier) return;
            if (s3d.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'SNIPER3D_SHOT_REQUEST',
                unitId: activeSoldier.id,
                targetPoint,
                playerId: localPlayerId,
              });
              return;
            }
            fireSniperShotOnHost(activeSoldier.id, targetPoint);
          }}
          onSkipReposition={() => {
            if (s3d.phase !== 'REPOSITION') return;
            if (s3d.mode === 'online' && !isRoomHost) {
              peer.sendMessage({
                type: 'SNIPER3D_SKIP_REPOSITION',
                playerId: localPlayerId,
              });
              return;
            }
            const skipped = stepSniper3DAiReposition(s3d, 10);
            setSniper3dMatch(skipped);
            if (s3d.mode === 'online') {
              peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: skipped });
            }
          }}
          onAskForTurn={
            activeSoldier && !activeSoldier.isAI
              ? () =>
                  handleAskForTurn(
                    'sniper3d',
                    activeSoldier.playerId,
                    activeSoldier.label,
                    activeSoldier.team
                  )
              : undefined
          }
          onPlayAITurn={() => handlePlayAITurn('sniper3d')}
          onRematch={() => {
            if (s3d.mode === 'solo') {
              sniperPositionsOverrideRef.current = {};
              const fresh = createInitialSniper3DState({
                mode: 'solo',
                teamMode: s3d.teamMode,
                aiDifficulty: s3d.aiDifficulty,
                hostName: playerName.trim() || 'You',
                guestName: 'Ghost AI',
              });
              fresh.soldiers.forEach((s) => {
                sniperPositionsOverrideRef.current[s.id] = {
                  x: s.x,
                  z: s.z,
                  yaw: s.yaw,
                };
              });
              setSniper3dMatch(fresh);
              return;
            }
            if (isRoomHost) {
              const nextReady = Array.from(
                new Set([...s3d.rematchReadyIds, 'host'])
              );
              const humans = s3d.soldiers
                .filter((s) => !s.isAI)
                .map((s) => s.playerId);
              if (humans.every((id) => nextReady.includes(id))) {
                sniperPositionsOverrideRef.current = {};
                const fresh = createInitialSniper3DState({
                  mode: 'online',
                  teamMode: s3d.teamMode,
                  teamSlots: cricketSlots,
                  aiDifficulty: s3d.aiDifficulty,
                  hostName: playerName.trim() || 'Host',
                  guestName: opponentDisplayName || 'Opponent',
                  guestPeerId: Array.from(guestPeersRef.current.keys())[0] ?? null,
                });
                setSniper3dMatch(fresh);
                peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: fresh });
              } else {
                const updated = { ...s3d, rematchReadyIds: nextReady };
                setSniper3dMatch(updated);
                peer.sendMessage({ type: 'SNIPER3D_STATE_SYNC', state: updated });
              }
            } else {
              peer.sendMessage({
                type: 'SNIPER3D_REMATCH_READY',
                playerId: localPlayerId,
              });
            }
          }}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onOpenChatDrawer={handleOpenChatDrawer}
        />
      );
    }

    // 7. BINGO PRO (CUSTOM GRID EDITION — STRICT PRIVACY, HOST-AUTHORITATIVE)
    if (bingoMatch) {
      const bm = bingoMatch;
      return (
        <BingoProArena
          match={bm}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          muted={muted}
          onToggleMute={handleToggleMute}
          onLeaveToLobby={handleLeaveToLobby}
          onChangeSettings={() => handleChangeModeSettings(bm.mode)}
          onBackToLobby={handleBackToArcadeLobby}
          onSubmitBoardReady={(board) => {
            if (bm.mode === 'solo' || isRoomHost) {
              bingoHostBoardsRef.current[localPlayerId] = [...board];
              const nextState = markBingoPlayerReady(bm, localPlayerId);
              setBingoMatch(nextState);
              if (bm.mode === 'online') {
                peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: nextState });
              }
            } else {
              peer.sendMessage({
                type: 'BINGO_BOARD_READY',
                playerId: localPlayerId,
                board,
              });
            }
          }}
          onCallNumber={(num, autoTimedOut = false) => {
            if (bm.mode === 'solo' || isRoomHost) {
              const nextState = resolveBingoHostCall(
                bm,
                bingoHostBoardsRef.current,
                localPlayerId,
                num,
                autoTimedOut
              );
              if (nextState !== bm) {
                setBingoMatch(nextState);
                if (bm.mode === 'online') {
                  peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: nextState });
                }
              }
            } else {
              peer.sendMessage({
                type: 'BINGO_CALL_REQUEST',
                playerId: localPlayerId,
                number: num,
                autoTimedOut,
              });
            }
          }}
          onPlayAgain={() => {
            if (bm.mode === 'solo') {
              const { publicState, initialAIBoards } = createBingoPublicState({
                mode: 'solo',
                rows: bm.rows,
                cols: bm.cols,
                playerCount: bm.playerCount,
                timerEnabled: bm.timerEnabled,
                humans: [{ id: 'host', name: playerName.trim() || 'You', isHost: true }],
              });
              bingoHostBoardsRef.current = { ...initialAIBoards };
              setBingoMatch(publicState);
            } else if (isRoomHost) {
              const nextReady = Array.from(
                new Set([...bm.rematchReadyIds, localPlayerId])
              );
              const humanIds = bm.players.filter((p) => !p.isAI).map((p) => p.id);
              const allHumansReady = humanIds.every((id) => nextReady.includes(id));
              if (allHumansReady) {
                const { publicState, initialAIBoards } = createBingoPublicState({
                  mode: 'online',
                  rows: bm.rows,
                  cols: bm.cols,
                  playerCount: bm.playerCount,
                  timerEnabled: bm.timerEnabled,
                  humans: bm.players
                    .filter((p) => !p.isAI)
                    .map((p) => ({ id: p.id, name: p.name, isHost: p.isHost })),
                });
                bingoHostBoardsRef.current = { ...initialAIBoards };
                setBingoMatch(publicState);
                peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: publicState });
              } else {
                const updated = { ...bm, rematchReadyIds: nextReady };
                setBingoMatch(updated);
                peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: updated });
              }
            } else {
              peer.sendMessage({
                type: 'BINGO_REMATCH_REQUEST',
                playerId: localPlayerId,
                action: 'play_again',
              });
            }
          }}
          onChangeGridAndRestart={(cfg) => {
            setBingoRows(cfg.rows);
            setBingoCols(cfg.cols);
            setBingoPlayerCount(cfg.playerCount);
            setBingoTimerEnabled(cfg.timerEnabled);
            const humans =
              bm.mode === 'online'
                ? buildCurrentHumansList()
                : [{ id: 'host', name: playerName.trim() || 'You', isHost: true }];
            const { publicState, initialAIBoards } = createBingoPublicState({
              mode: bm.mode,
              rows: cfg.rows,
              cols: cfg.cols,
              playerCount: cfg.playerCount,
              timerEnabled: cfg.timerEnabled,
              humans,
            });
            bingoHostBoardsRef.current = { ...initialAIBoards };
            setBingoMatch(publicState);
            if (bm.mode === 'online' && isRoomHost) {
              broadcastSettingsUpdate({
                bingoRows: cfg.rows,
                bingoCols: cfg.cols,
                bingoPlayerCount: cfg.playerCount,
                bingoTimerEnabled: cfg.timerEnabled,
              });
              peer.sendMessage({ type: 'BINGO_STATE_SYNC', state: publicState });
            }
          }}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onOpenChatDrawer={handleOpenChatDrawer}
        />
      );
    }

    // 8. MAIN 7-IN-1 HUB LOBBY
    return (
      <LobbyScreen
        activeGame={activeGame}
        onSwitchGame={handleSwitchGame}
        playerName={playerName}
        onSaveName={handleSaveName}
        muted={muted}
        onToggleMute={handleToggleMute}
        onlineMode={onlineMode}
        setOnlineMode={setOnlineMode}
        roomCode={peer.roomCode}
        joinCodeInput={joinCodeInput}
        setJoinCodeInput={(v) => setJoinCodeInput(normalizeRoomCode(v))}
        connectionStatus={peer.status}
        joinStage={peer.joinStage}
        connectionError={peer.error}
        opponentName={opponentDisplayName}
        connectedPeersCount={peer.connectedPeersCount}
        roomRoster={roomRoster}
        localPlayerId={localPlayerId}
        cricketTeamMode={cricketTeamMode}
        onChangeCricketTeamMode={(m) => {
          setCricketTeamMode(m);
          broadcastSettingsUpdate({ cricketTeamMode: m });
        }}
        soccerTeamMode={soccerTeamMode}
        onChangeSoccerTeamMode={(m) => {
          setSoccerTeamMode(m);
          broadcastSettingsUpdate({ soccerTeamMode: m });
        }}
        dotsTeamMode={dotsTeamMode}
        onChangeDotsTeamMode={(m) => {
          setDotsTeamMode(m);
          broadcastSettingsUpdate({ dotsTeamMode: m });
        }}
        bricksTeamMode={bricksTeamMode}
        onChangeBricksTeamMode={(m) => {
          setBricksTeamMode(m);
          broadcastSettingsUpdate({ bricksTeamMode: m });
        }}
        ludoMode={ludoMode}
        onChangeLudoMode={(m) => {
          setLudoMode(m);
          broadcastSettingsUpdate({ ludoMode: m });
        }}
        sniper3dTeamMode={sniper3dTeamMode}
        onChangeSniper3dTeamMode={(m) => {
          setSniper3dTeamMode(m);
          broadcastSettingsUpdate({ sniper3dTeamMode: m });
        }}
        cricketSlots={cricketSlots}
        onTapCricketSlot={handleTapCricketSlot}
        pendingSwapRequest={pendingSwapRequest}
        onRespondSwapRequest={handleRespondSwapRequest}
        swapStatusBanner={swapStatusBanner}
        matchFormat={matchFormat}
        onChangeFormat={(f) => {
          setMatchFormat(f);
          broadcastSettingsUpdate({ format: f });
        }}
        maxWickets={maxWickets}
        onChangeWickets={(w) => {
          setMaxWickets(w);
          broadcastSettingsUpdate({ maxWickets: w });
        }}
        maxOvers={maxOvers}
        onChangeOvers={(o) => {
          setMaxOvers(o);
          broadcastSettingsUpdate({ maxOvers: o });
        }}
        soccerTargetGoals={soccerTargetGoals}
        onChangeSoccerGoals={(g) => {
          setSoccerTargetGoals(g);
          broadcastSettingsUpdate({ soccerTargetGoals: g });
        }}
        dotsGridSize={dotsGridSize}
        onChangeDotsGridSize={(g) => {
          setDotsGridSize(g);
          broadcastSettingsUpdate({ dotsGridSize: g });
        }}
        bricksWordLength={bricksWordLength}
        onChangeBricksWordLength={(len) => {
          setBricksWordLength(len);
          broadcastSettingsUpdate({ bricksWordLength: len });
        }}
        bricksWordRule={bricksWordRule}
        onChangeBricksWordRule={(rule) => {
          setBricksWordRule(rule);
          broadcastSettingsUpdate({ bricksWordRule: rule });
        }}
        ludoPlayerCount={ludoPlayerCount}
        onChangeLudoPlayerCount={(c) => {
          setLudoPlayerCount(c);
          broadcastSettingsUpdate({ ludoPlayerCount: c });
        }}
        ludoTokensPerPlayer={ludoTokensPerPlayer}
        onChangeLudoTokensPerPlayer={(c) => {
          setLudoTokensPerPlayer(c);
          broadcastSettingsUpdate({ ludoTokensPerPlayer: c });
        }}
        bingoRows={bingoRows}
        onChangeBingoRows={(r) => {
          setBingoRows(r);
          broadcastSettingsUpdate({ bingoRows: r });
        }}
        bingoCols={bingoCols}
        onChangeBingoCols={(c) => {
          setBingoCols(c);
          broadcastSettingsUpdate({ bingoCols: c });
        }}
        bingoPlayerCount={bingoPlayerCount}
        onChangeBingoPlayerCount={(cnt) => {
          setBingoPlayerCount(cnt);
          broadcastSettingsUpdate({ bingoPlayerCount: cnt });
        }}
        bingoTimerEnabled={bingoTimerEnabled}
        onChangeBingoTimerEnabled={(enabled) => {
          setBingoTimerEnabled(enabled);
          broadcastSettingsUpdate({ bingoTimerEnabled: enabled });
        }}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onReconnect={peer.reconnect}
        onLeaveRoom={handleLeaveRoom}
        onStartOnlineMatch={() => startMatchForActiveGame('online')}
        aiDifficulty={aiDifficulty}
        onChangeAiDifficulty={setAiDifficulty}
        onStartSoloMatch={() => startMatchForActiveGame('solo')}
        onMeasureLiveRoomPings={peer.measureLiveRoomPings}
        requestedTab={requestedLobbyTab}
        isOnlineRoomActive={isOnlineRoomActive}
        unreadCount={unreadCount}
        floatingBubble={floatingBubble}
        onOpenChatDrawer={handleOpenChatDrawer}
      />
    );
  };

  return (
    <>
      {renderActiveGame()}
      <TurnHandoverModal
        request={pendingHandoverRequest}
        onRespond={handleRespondHandover}
      />
      <ChatDrawer
        open={chatOpen && isOnlineRoomActive}
        onClose={() => setChatOpen(false)}
        messages={messages}
        localSide={localSide}
        localPlayerId={localPlayerId}
        activeGame={activeGame}
        onSendMessage={handleSendChat}
      />
    </>
  );
}

export default App;
