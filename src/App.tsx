import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { usePeerConnection } from './hooks/usePeerConnection';
import {
  ActiveGame,
  AIDifficulty,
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
  TeamId,
  TurnHandoverRequest,
  WicketOption,
  WordLength,
  WordRuleMode,
} from './types/game';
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
  assign2v2InningsPlayers,
  createDefaultCricketSlots,
  createInitialMatchState,
  createRematchState,
  getEffectiveLimits,
  resolveBallOutcome,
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
  advanceSniper3DTurnOrFinish,
  chooseSniper3DAiAimPoint,
  computeAuthoritativeSniperShot,
  createInitialSniper3DState,
  enterSniper3DAimPhase,
  SNIPER3D_AI_TAKEOVER_MS,
  stepSniper3DAiReposition,
} from './utils/sniper3dEngine';
import { createInitialSoccerState, createKickoffFormation } from './utils/soccerPhysics';
import { soundEngine } from './utils/sound';
import {
  advanceTurnSlotToSide,
  buildTeamRosterPlayers,
  getPlayerAtTurnSlot,
  getTurnSideForSlot,
  hasHumanOnTeam,
} from './utils/teamUtils';
import { wallSniper3DAudio } from './utils/wallSniper3dAudio';

const NAME_STORAGE_KEY = 'hcp_player_name';

function loadSavedName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) || 'Player 1';
  } catch {
    return 'Player 1';
  }
}

export function App() {
  // Profile & Audio
  const [playerName, setPlayerName] = useState<string>(loadSavedName);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Hub Game & Lobby Settings
  const [activeGame, setActiveGame] = useState<ActiveGame>('cricket');
  const [onlineMode, setOnlineMode] = useState<'none' | 'create' | 'join'>('none');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('pro');

  const [cricketTeamMode, setCricketTeamMode] = useState<CricketTeamMode>('1v1');
  const [soccerTeamMode, setSoccerTeamMode] = useState<GameTeamMode>('1v1');
  const [dotsTeamMode, setDotsTeamMode] = useState<GameTeamMode>('1v1');
  const [bricksTeamMode, setBricksTeamMode] = useState<GameTeamMode>('1v1');
  const [ludoMode, setLudoMode] = useState<LudoMode>('ffa');
  const [sniper3dTeamMode, setSniper3dTeamMode] = useState<GameTeamMode>('1v1');

  const [matchFormat, setMatchFormat] = useState<MatchFormat>('limited');
  const [maxWickets, setMaxWickets] = useState<WicketOption>(3);
  const [maxOvers, setMaxOvers] = useState<OversOption>(2);
  const [soccerTargetGoals, setSoccerTargetGoals] = useState<SoccerTargetGoals>(3);
  const [dotsGridSize, setDotsGridSize] = useState<DotsGridSize>(5);
  const [bricksWordLength, setBricksWordLength] = useState<WordLength>(5);
  const [bricksWordRule, setBricksWordRule] = useState<WordRuleMode>('dictionary');
  const [ludoPlayerCount, setLudoPlayerCount] = useState<LudoPlayerCount>(4);
  const [ludoTokensPerPlayer, setLudoTokensPerPlayer] = useState<LudoTokensPerPlayer>(4);

  // Connected Peers & 4-Slot Team Lineup
  const [peerNames, setPeerNames] = useState<Record<string, string>>({});
  const [cricketSlots, setCricketSlots] = useState<CricketLobbySlot[]>(() =>
    createDefaultCricketSlots(loadSavedName())
  );
  const [pendingSwapRequest, setPendingSwapRequest] =
    useState<CricketSwapRequest | null>(null);
  const [swapStatusBanner, setSwapStatusBanner] = useState<string | null>(null);

  // Turn Handover Modal (2v2 across all games)
  const [pendingHandoverRequest, setPendingHandoverRequest] =
    useState<TurnHandoverRequest | null>(null);
  const [askPending, setAskPending] = useState<boolean>(false);

  // Active Match States
  const [cricketMatch, setCricketMatch] = useState<MatchState | null>(null);
  const [localPick, setLocalPick] = useState<HandNumber | null>(null);
  const [soccerMatch, setSoccerMatch] = useState<SoccerMatchState | null>(null);
  const [incomingSoccerShot, setIncomingSoccerShot] =
    useState<IncomingSoccerShot | null>(null);
  const [dotsMatch, setDotsMatch] = useState<DotsMatchState | null>(null);
  const [bricksMatch, setBricksMatch] = useState<BricksMatchState | null>(null);
  const [localBricksSecret, setLocalBricksSecret] =
    useState<BricksSecretSetup | null>(null);
  const [bricksTeamASecret, setBricksTeamASecret] =
    useState<BricksSecretSetup | null>(null);
  const [bricksTeamBSecret, setBricksTeamBSecret] =
    useState<BricksSecretSetup | null>(null);
  const [ludoMatch, setLudoMatch] = useState<LudoMatchState | null>(null);
  const [sniper3dMatch, setSniper3dMatch] = useState<Sniper3DMatchState | null>(
    null
  );

  // High-frequency 15 Hz Sniper 3D positions ref (avoids React jitter)
  const sniper3dPositionsRef = useRef<
    Record<string, { x: number; z: number; yaw: number }>
  >({});
  const pendingSwapsByIdRef = useRef<Record<string, CricketSwapRequest>>({});
  const pendingHandoversByIdRef = useRef<Record<string, TurnHandoverRequest>>({});

  // Live Chat State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [floatingBubble, setFloatingBubble] = useState<ChatMessage | null>(null);

  // Mutable Refs for async callbacks & timers
  const timersRef = useRef<number[]>([]);
  const cricketPicksRef = useRef<{ host: HandNumber | null; guest: HandNumber | null }>({
    host: null,
    guest: null,
  });
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const activeGameRef = useRef(activeGame);
  activeGameRef.current = activeGame;
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const cricketSlotsRef = useRef(cricketSlots);
  cricketSlotsRef.current = cricketSlots;
  const peerNamesRef = useRef(peerNames);
  peerNamesRef.current = peerNames;

  const cricketMatchRef = useRef(cricketMatch);
  cricketMatchRef.current = cricketMatch;
  const soccerMatchRef = useRef(soccerMatch);
  soccerMatchRef.current = soccerMatch;
  const dotsMatchRef = useRef(dotsMatch);
  dotsMatchRef.current = dotsMatch;
  const bricksMatchRef = useRef(bricksMatch);
  bricksMatchRef.current = bricksMatch;
  const bricksTeamASecretRef = useRef(bricksTeamASecret);
  bricksTeamASecretRef.current = bricksTeamASecret;
  const bricksTeamBSecretRef = useRef(bricksTeamBSecret);
  bricksTeamBSecretRef.current = bricksTeamBSecret;
  const ludoMatchRef = useRef(ludoMatch);
  ludoMatchRef.current = ludoMatch;
  const sniper3dMatchRef = useRef(sniper3dMatch);
  sniper3dMatchRef.current = sniper3dMatch;

  const settingsRef = useRef({
    cricketTeamMode,
    soccerTeamMode,
    dotsTeamMode,
    bricksTeamMode,
    ludoMode,
    sniper3dTeamMode,
    matchFormat,
    maxWickets,
    maxOvers,
    soccerTargetGoals,
    dotsGridSize,
    bricksWordLength,
    bricksWordRule,
    ludoPlayerCount,
    ludoTokensPerPlayer,
    aiDifficulty,
  });
  settingsRef.current = {
    cricketTeamMode,
    soccerTeamMode,
    dotsTeamMode,
    bricksTeamMode,
    ludoMode,
    sniper3dTeamMode,
    matchFormat,
    maxWickets,
    maxOvers,
    soccerTargetGoals,
    dotsGridSize,
    bricksWordLength,
    bricksWordRule,
    ludoPlayerCount,
    ludoTokensPerPlayer,
    aiDifficulty,
  };

  const registerTimeout = useCallback((fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const clearAllGameTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  // Sync audio mute state
  useEffect(() => {
    soundEngine.setMuted(muted);
    wallSniper3DAudio.setMuted(muted);
  }, [muted]);

  // URL Room Invite Pre-fill
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room');
      if (room) {
        const cleaned = room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
        if (cleaned.length === 5) {
          setJoinCodeInput(cleaned);
          setOnlineMode('join');
        }
      }
    } catch {
      // Ignore URL parse error
    }
  }, []);

  const humanPlayersList = useMemo(() => {
    const list: Array<{ id: string; name: string; isHost: boolean }> = [
      { id: 'host', name: playerName || 'Host', isHost: true },
    ];
    Object.entries(peerNames).forEach(([id, name]) => {
      list.push({ id, name: name || 'Player', isHost: false });
    });
    return list;
  }, [playerName, peerNames]);

  const roomRoster: RoomPlayer[] = useMemo(
    () => buildRoomRoster(humanPlayersList, ludoPlayerCount),
    [humanPlayersList, ludoPlayerCount]
  );

  // Sync slots whenever humanPlayersList changes on Host
  const syncSlotsAndBroadcastRef = useRef<(nextNames: Record<string, string>) => void>(
    () => {}
  );

  const sendMessageRef = useRef<(msg: PeerMessage, targetPeerId?: string) => boolean>(
    () => false
  );
  const broadcastExceptRef = useRef<
    (msg: PeerMessage, excludePeerId: string) => void
  >(() => {});
  const roleRef = useRef<'host' | 'guest' | null>(null);
  const myPeerIdRef = useRef<string>('');

  const appendChatMessage = useCallback((msg: ChatMessage, isIncoming: boolean) => {
    setMessages((prev) => [...prev.slice(-79), msg]);
    if (isIncoming) {
      soundEngine.playChatPop();
      if (!chatOpenRef.current) {
        setUnreadCount((c) => c + 1);
      }
      setFloatingBubble(msg);
      registerTimeout(() => {
        setFloatingBubble((curr) => (curr?.id === msg.id ? null : curr));
      }, 2800);
    }
  }, [registerTimeout]);

  const broadcastSettingsUpdate = useCallback(
    (overrideGame?: ActiveGame, overrideSlots?: CricketLobbySlot[]) => {
      if (roleRef.current !== 'host') return;
      const s = settingsRef.current;
      sendMessageRef.current({
        type: 'SETTINGS_UPDATE',
        activeGame: overrideGame ?? activeGameRef.current,
        cricketTeamMode: s.cricketTeamMode,
        soccerTeamMode: s.soccerTeamMode,
        dotsTeamMode: s.dotsTeamMode,
        bricksTeamMode: s.bricksTeamMode,
        ludoMode: s.ludoMode,
        sniper3dTeamMode: s.sniper3dTeamMode,
        cricketSlots: overrideSlots ?? cricketSlotsRef.current,
        format: s.matchFormat,
        maxWickets: s.maxWickets,
        maxOvers: s.maxOvers,
        soccerTargetGoals: s.soccerTargetGoals,
        dotsGridSize: s.dotsGridSize,
        bricksWordLength: s.bricksWordLength,
        bricksWordRule: s.bricksWordRule,
        ludoPlayerCount: s.ludoPlayerCount,
        ludoTokensPerPlayer: s.ludoTokensPerPlayer,
      });
    },
    []
  );

  // Helper to create initial match state for any of the 6 games
  const createMatchForGame = useCallback(
    (game: ActiveGame, mode: 'online' | 'solo'): void => {
      const s = settingsRef.current;
      const hostLabel = playerNameRef.current || 'Player 1';
      const firstGuestEntry = Object.entries(peerNamesRef.current)[0];
      const guestPeerId = firstGuestEntry?.[0] ?? null;
      const guestLabel =
        mode === 'solo'
          ? s.aiDifficulty === 'pro'
            ? 'Pro AI'
            : 'Casual AI'
          : firstGuestEntry?.[1] || 'Opponent';

      setCricketMatch(null);
      setSoccerMatch(null);
      setDotsMatch(null);
      setBricksMatch(null);
      setLudoMatch(null);
      setSniper3dMatch(null);
      setLocalPick(null);
      setLocalBricksSecret(null);
      setBricksTeamASecret(null);
      setBricksTeamBSecret(null);
      sniper3dPositionsRef.current = {};

      if (game === 'cricket') {
        cricketPicksRef.current = { host: null, guest: null };
        const st = createInitialMatchState({
          mode,
          teamMode: s.cricketTeamMode,
          cricketSlots: cricketSlotsRef.current,
          format: s.matchFormat,
          maxWickets: s.maxWickets,
          maxOvers: s.maxOvers,
          aiDifficulty: s.aiDifficulty,
          hostName: hostLabel,
          guestName: guestLabel,
          phase: 'TOSS',
        });
        setCricketMatch(st);
      } else if (game === 'soccer') {
        const st = createInitialSoccerState({
          mode,
          teamMode: s.soccerTeamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: s.aiDifficulty,
          targetGoals: s.soccerTargetGoals,
          hostName: hostLabel,
          guestName: guestLabel,
        });
        setSoccerMatch(st);
      } else if (game === 'dots') {
        const st = createInitialDotsState({
          mode,
          teamMode: s.dotsTeamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: s.aiDifficulty,
          gridSize: s.dotsGridSize,
          hostName: hostLabel,
          guestName: guestLabel,
        });
        setDotsMatch(st);
      } else if (game === 'bricks') {
        const st = createInitialBricksState({
          mode,
          teamMode: s.bricksTeamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: s.aiDifficulty,
          wordLength: s.bricksWordLength,
          wordRule: s.bricksWordRule,
          hostName: hostLabel,
          guestName: guestLabel,
        });
        if (st.guestReady) {
          setBricksTeamBSecret(createAISecretSetup(s.bricksWordLength));
        }
        if (st.hostReady) {
          setBricksTeamASecret(createAISecretSetup(s.bricksWordLength));
        }
        setBricksMatch(st);
      } else if (game === 'ludo') {
        const humans: Array<{ id: string; name: string; isHost: boolean }> =
          mode === 'solo'
            ? [{ id: 'host', name: hostLabel, isHost: true }]
            : [
                { id: 'host', name: hostLabel, isHost: true },
                ...Object.entries(peerNamesRef.current).map(([id, name]) => ({
                  id,
                  name,
                  isHost: false,
                })),
              ];
        const roster = buildRoomRoster(humans, s.ludoPlayerCount);
        const st = createInitialLudoState({
          mode,
          ludoMode: s.ludoMode,
          teamSlots: cricketSlotsRef.current,
          hostName: hostLabel,
          aiDifficulty: s.aiDifficulty,
          playerCount: s.ludoPlayerCount,
          tokensPerPlayer: s.ludoTokensPerPlayer,
          roster,
        });
        setLudoMatch(st);
      } else if (game === 'sniper3d') {
        const st = createInitialSniper3DState({
          mode,
          teamMode: s.sniper3dTeamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: s.aiDifficulty,
          hostName: hostLabel,
          guestName: guestLabel,
          guestPeerId,
        });
        const posMap: Record<string, { x: number; z: number; yaw: number }> = {};
        st.soldiers.forEach((sol) => {
          posMap[sol.id] = { x: sol.x, z: sol.z, yaw: sol.yaw };
        });
        sniper3dPositionsRef.current = posMap;
        setSniper3dMatch(st);
      }
    },
    []
  );

  // Check if any match is active right now
  const isInMatch = Boolean(
    cricketMatch || soccerMatch || dotsMatch || bricksMatch || ludoMatch || sniper3dMatch
  );
  const isInMatchRef = useRef(isInMatch);
  isInMatchRef.current = isInMatch;

  // Handle incoming PeerJS messages
  const handlePeerMessage = useCallback(
    (msg: PeerMessage, fromPeerId: string) => {
      switch (msg.type) {
        case 'HELLO': {
          if (roleRef.current === 'host') {
            const nextNames = {
              ...peerNamesRef.current,
              [fromPeerId]: msg.name || 'Friend',
            };
            setPeerNames(nextNames);
            syncSlotsAndBroadcastRef.current(nextNames);
          } else {
            // Host's HELLO
            setPeerNames({ host: msg.name || 'Host' });
          }
          break;
        }

        case 'ROSTER_UPDATE': {
          if (roleRef.current === 'guest') {
            const nextNames: Record<string, string> = {};
            msg.players.forEach((p) => {
              if (!p.isAI) nextNames[p.id] = p.name;
            });
            setPeerNames(nextNames);
          }
          break;
        }

        case 'SETTINGS_UPDATE': {
          if (roleRef.current === 'guest') {
            setActiveGame(msg.activeGame);
            setCricketTeamMode(msg.cricketTeamMode);
            if (msg.soccerTeamMode) setSoccerTeamMode(msg.soccerTeamMode);
            if (msg.dotsTeamMode) setDotsTeamMode(msg.dotsTeamMode);
            if (msg.bricksTeamMode) setBricksTeamMode(msg.bricksTeamMode);
            if (msg.ludoMode) setLudoMode(msg.ludoMode);
            if (msg.sniper3dTeamMode) setSniper3dTeamMode(msg.sniper3dTeamMode);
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
          setCricketSlots(msg.slots);
          break;
        }

        case 'CRICKET_MOVE_SLOT': {
          if (roleRef.current === 'host') {
            const slots = cricketSlotsRef.current.map((s) => ({ ...s }));
            const fromIdx = slots.findIndex((s) => s.playerId === msg.playerId);
            const toIdx = slots.findIndex(
              (s) => s.team === msg.toTeam && s.slotIndex === msg.toSlot
            );
            if (fromIdx >= 0 && toIdx >= 0 && slots[toIdx].playerId === null) {
              const mover = slots[fromIdx];
              slots[toIdx] = {
                ...slots[toIdx],
                playerId: mover.playerId,
                playerName: mover.playerName,
                isHost: mover.isHost,
              };
              slots[fromIdx] = {
                ...mover,
                playerId: null,
                playerName: null,
                isHost: false,
              };
              setCricketSlots(slots);
              sendMessageRef.current({ type: 'CRICKET_SLOTS_UPDATE', slots });
            }
          }
          break;
        }

        case 'CRICKET_SWAP_REQUEST': {
          if (roleRef.current === 'host') {
            pendingSwapsByIdRef.current[msg.request.requestId] = msg.request;
          }
          if (msg.request.toPlayerId === (roleRef.current === 'host' ? 'host' : myPeerIdRef.current)) {
            setPendingSwapRequest(msg.request);
          } else if (roleRef.current === 'host') {
            sendMessageRef.current(msg, msg.request.toPlayerId);
          }
          break;
        }

        case 'CRICKET_SWAP_RESPONSE': {
          if (roleRef.current === 'host') {
            const req = pendingSwapsByIdRef.current[msg.requestId];
            delete pendingSwapsByIdRef.current[msg.requestId];
            if (msg.accepted && req) {
              const nextSlots = cricketSlotsRef.current.map((s) => ({ ...s }));
              const idxA = nextSlots.findIndex(
                (s) => s.team === req.fromTeam && s.slotIndex === req.fromSlot
              );
              const idxB = nextSlots.findIndex(
                (s) => s.team === req.toTeam && s.slotIndex === req.toSlot
              );
              if (idxA >= 0 && idxB >= 0) {
                const slotA = nextSlots[idxA];
                const slotB = nextSlots[idxB];
                nextSlots[idxA] = {
                  ...slotA,
                  playerId: slotB.playerId,
                  playerName: slotB.playerName,
                  isHost: slotB.isHost,
                };
                nextSlots[idxB] = {
                  ...slotB,
                  playerId: slotA.playerId,
                  playerName: slotA.playerName,
                  isHost: slotA.isHost,
                };
                setCricketSlots(nextSlots);
                sendMessageRef.current({
                  type: 'CRICKET_SLOTS_UPDATE',
                  slots: nextSlots,
                });
              }
            }
            sendMessageRef.current(msg);
          }
          if (!msg.accepted) {
            setSwapStatusBanner('Team swap request declined.');
            registerTimeout(() => setSwapStatusBanner(null), 2600);
          }
          break;
        }

        case 'FULL_STATE_SYNC': {
          if (roleRef.current === 'guest') {
            clearAllGameTimers();
            setPendingHandoverRequest(null);
            setPendingSwapRequest(null);
            setAskPending(false);
            setActiveGame(msg.activeGame);
            if (msg.cricketTeamMode) setCricketTeamMode(msg.cricketTeamMode);
            if (msg.soccerTeamMode) setSoccerTeamMode(msg.soccerTeamMode);
            if (msg.dotsTeamMode) setDotsTeamMode(msg.dotsTeamMode);
            if (msg.bricksTeamMode) setBricksTeamMode(msg.bricksTeamMode);
            if (msg.ludoMode) setLudoMode(msg.ludoMode);
            if (msg.sniper3dTeamMode) setSniper3dTeamMode(msg.sniper3dTeamMode);
            if (msg.cricketSlots) setCricketSlots(msg.cricketSlots);
            setCricketMatch(msg.cricketState);
            setSoccerMatch(msg.soccerState);
            setDotsMatch(msg.dotsState);
            setBricksMatch(msg.bricksState);
            setLudoMatch(msg.ludoState);
            setSniper3dMatch(msg.sniper3dState ?? null);
            if (msg.sniper3dState) {
              const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
              msg.sniper3dState.soldiers.forEach((s) => {
                pMap[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
              });
              sniper3dPositionsRef.current = pMap;
            }
          }
          break;
        }

        case 'SWITCH_GAME': {
          clearAllGameTimers();
          setPendingHandoverRequest(null);
          setPendingSwapRequest(null);
          setAskPending(false);
          setLocalPick(null);
          setLocalBricksSecret(null);
          setActiveGame(msg.game);
          setCricketMatch(msg.cricketState ?? null);
          setSoccerMatch(msg.soccerState ?? null);
          setDotsMatch(msg.dotsState ?? null);
          setBricksMatch(msg.bricksState ?? null);
          setLudoMatch(msg.ludoState ?? null);
          setSniper3dMatch(msg.sniper3dState ?? null);
          if (msg.sniper3dState) {
            const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
            msg.sniper3dState.soldiers.forEach((s) => {
              pMap[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
            });
            sniper3dPositionsRef.current = pMap;
          } else {
            sniper3dPositionsRef.current = {};
          }
          break;
        }

        // Chat
        case 'CHAT_MESSAGE': {
          appendChatMessage(msg.message, true);
          if (roleRef.current === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          break;
        }

        // Universal Turn Handover
        case 'TURN_HANDOVER_REQUEST': {
          if (roleRef.current === 'host') {
            pendingHandoversByIdRef.current[msg.request.requestId] = msg.request;
          }
          const myId = roleRef.current === 'host' ? 'host' : myPeerIdRef.current;
          if (msg.request.toPlayerId === myId) {
            setPendingHandoverRequest(msg.request);
          } else if (roleRef.current === 'host') {
            sendMessageRef.current(msg, msg.request.toPlayerId);
          }
          break;
        }

        case 'TURN_HANDOVER_RESPONSE': {
          if (roleRef.current === 'host') {
            const req = pendingHandoversByIdRef.current[msg.requestId];
            delete pendingHandoversByIdRef.current[msg.requestId];
            sendMessageRef.current(msg);
            if (msg.accepted && req) {
              if (req.game === 'cricket' && cricketMatchRef.current) {
                const curr = cricketMatchRef.current;
                const isBatTeam =
                  (req.team === 'A' ? 'host' : 'guest') === curr.battingSide;
                const next: MatchState = {
                  ...curr,
                  strikerId: isBatTeam ? req.fromPlayerId : curr.strikerId,
                  nonStrikerId: isBatTeam ? curr.strikerId : curr.nonStrikerId,
                  activeBowlerId: !isBatTeam ? req.fromPlayerId : curr.activeBowlerId,
                };
                setCricketMatch(next);
                sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
              } else if (req.game === 'soccer' && soccerMatchRef.current) {
                const next = {
                  ...soccerMatchRef.current,
                  activeTurnPlayerId: req.fromPlayerId,
                };
                setSoccerMatch(next);
                sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: next });
              } else if (req.game === 'dots' && dotsMatchRef.current) {
                const next = {
                  ...dotsMatchRef.current,
                  activeTurnPlayerId: req.fromPlayerId,
                };
                setDotsMatch(next);
                sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: next });
              } else if (req.game === 'bricks' && bricksMatchRef.current) {
                const next = {
                  ...bricksMatchRef.current,
                  activeTurnPlayerId: req.fromPlayerId,
                };
                setBricksMatch(next);
                sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
              } else if (req.game === 'ludo' && ludoMatchRef.current) {
                const next = {
                  ...ludoMatchRef.current,
                  activeTurnOverridePlayerId: req.fromPlayerId,
                };
                setLudoMatch(next);
                sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
              } else if (req.game === 'sniper3d' && sniper3dMatchRef.current) {
                const next: Sniper3DMatchState = {
                  ...sniper3dMatchRef.current,
                  activeTurnOverridePlayerId: req.fromPlayerId,
                  bannerText: `${req.fromPlayerName} took the shot — Aim & FIRE!`,
                  bannerTone: req.team === 'A' ? 'cyan' : 'purple',
                };
                setSniper3dMatch(next);
                sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
              }
            }
          }
          setAskPending(false);
          break;
        }

        case 'PLAY_AI_TURN': {
          if (roleRef.current === 'host') {
            if (msg.game === 'cricket' && cricketMatchRef.current) {
              const curr = cricketMatchRef.current;
              const isBatterAI = curr.teamPlayers?.find(
                (p) => p.id === curr.strikerId
              )?.isAI;
              const isBowlerAI = curr.teamPlayers?.find(
                (p) => p.id === curr.activeBowlerId
              )?.isAI;
              const teamOfPlayer = curr.teamPlayers?.find(
                (p) => p.id === msg.playerId
              )?.team;
              const batTeam: TeamId = curr.battingSide === 'host' ? 'A' : 'B';
              const next = { ...curr };
              if (teamOfPlayer === batTeam && isBatterAI) {
                next.batForAITakeover = true;
              } else if (teamOfPlayer && teamOfPlayer !== batTeam && isBowlerAI) {
                next.bowlForAITakeover = true;
              }
              setCricketMatch(next);
              sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
            } else if (msg.game === 'soccer' && soccerMatchRef.current) {
              const next = {
                ...soccerMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setSoccerMatch(next);
              sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: next });
            } else if (msg.game === 'dots' && dotsMatchRef.current) {
              const next = {
                ...dotsMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setDotsMatch(next);
              sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: next });
            } else if (msg.game === 'bricks' && bricksMatchRef.current) {
              const next = {
                ...bricksMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setBricksMatch(next);
              sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
            } else if (msg.game === 'ludo' && ludoMatchRef.current) {
              const next = {
                ...ludoMatchRef.current,
                aiTakeoverPlayerId: msg.playerId,
              };
              setLudoMatch(next);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
            } else if (msg.game === 'sniper3d' && sniper3dMatchRef.current) {
              const curr = sniper3dMatchRef.current;
              if (curr.phase === 'AIM_SHOOT') {
                const next = {
                  ...curr,
                  aiTakeoverPlayerId: msg.playerId,
                  bannerText: 'Teammate took over AI shot — Drag to aim & FIRE!',
                  bannerTone: 'cyan' as const,
                };
                setSniper3dMatch(next);
                sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
              }
            }
          }
          break;
        }

        // ===========================
        // CRICKET MESSAGES
        // ===========================
        case 'CRICKET_STATE_SYNC': {
          setCricketMatch(msg.state);
          break;
        }
        case 'CRICKET_BAT_FOR_AI': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            const next = { ...cricketMatchRef.current, batForAITakeover: msg.enabled };
            setCricketMatch(next);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }
        case 'CRICKET_BOWL_FOR_AI': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            const next = { ...cricketMatchRef.current, bowlForAITakeover: msg.enabled };
            setCricketMatch(next);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }
        case 'TOSS_CALL': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            const next: MatchState = {
              ...cricketMatchRef.current,
              toss: {
                ...cricketMatchRef.current.toss,
                stage: 'READY_TO_FLIP',
                guestCall: msg.call,
              },
            };
            setCricketMatch(next);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }
        case 'TOSS_DECISION': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            const curr = cricketMatchRef.current;
            const roles =
              curr.teamMode === '2v2' && curr.teamPlayers
                ? assign2v2InningsPlayers(curr.teamPlayers, msg.firstBatterSide)
                : undefined;
            const next: MatchState = {
              ...curr,
              phase: 'PLAYING',
              battingSide: msg.firstBatterSide,
              strikerId: roles?.strikerId ?? curr.strikerId,
              nonStrikerId: roles?.nonStrikerId ?? curr.nonStrikerId,
              activeBowlerId: roles?.activeBowlerId ?? curr.activeBowlerId,
              toss: { ...curr.toss, firstBatterSide: msg.firstBatterSide },
            };
            setCricketMatch(next);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }
        case 'PICK_SUBMIT': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            const curr = cricketMatchRef.current;
            const senderId = msg.playerId || fromPeerId;
            const senderPlayer = curr.teamPlayers?.find((p) => p.id === senderId);
            const senderSide: PlayerSide =
              curr.teamMode === '2v2' && senderPlayer
                ? senderPlayer.team === 'A'
                  ? 'host'
                  : 'guest'
                : 'guest';
            if (senderSide === 'host') {
              cricketPicksRef.current.host = msg.value;
            } else {
              cricketPicksRef.current.guest = msg.value;
            }
            const next = {
              ...curr,
              hostLocked: senderSide === 'host' ? true : curr.hostLocked,
              guestLocked: senderSide === 'guest' ? true : curr.guestLocked,
            };
            setCricketMatch(next);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }
        case 'START_NEXT_INNINGS': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            cricketPicksRef.current = { host: null, guest: null };
            setLocalPick(null);
            const next = transitionToNextInnings(cricketMatchRef.current);
            setCricketMatch(next);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
          }
          break;
        }
        case 'REMATCH_READY': {
          if (roleRef.current === 'host' && cricketMatchRef.current) {
            const curr = cricketMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const readyIds = Array.from(
              new Set([...(curr.rematchReadyIds ?? []), pid])
            );
            const humans =
              curr.teamMode === '2v2' && curr.teamPlayers
                ? curr.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNamesRef.current).slice(0, 1)];
            const allReady = humans.every((id) => readyIds.includes(id));
            if (allReady) {
              cricketPicksRef.current = { host: null, guest: null };
              setLocalPick(null);
              const fresh = createRematchState(curr);
              setCricketMatch(fresh);
              sendMessageRef.current({ type: 'REMATCH_START', state: fresh });
            } else {
              const next = {
                ...curr,
                rematchReadyIds: readyIds,
                guestRematchReady: msg.side === 'guest' ? true : curr.guestRematchReady,
                hostRematchReady: msg.side === 'host' ? true : curr.hostRematchReady,
              };
              setCricketMatch(next);
              sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
            }
          }
          break;
        }
        case 'REMATCH_START': {
          cricketPicksRef.current = { host: null, guest: null };
          setLocalPick(null);
          setCricketMatch(msg.state);
          break;
        }

        // ===========================
        // FLICK SOCCER MESSAGES
        // ===========================
        case 'SOCCER_SHOT': {
          if (roleRef.current === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setIncomingSoccerShot({
            shotId: msg.shotId,
            shooterSide: msg.shooterSide,
            puckIndex: msg.puckIndex,
            vx: msg.vx,
            vy: msg.vy,
          });
          break;
        }
        case 'SOCCER_STATE_SYNC': {
          setSoccerMatch(msg.state);
          break;
        }
        case 'SOCCER_REMATCH_READY': {
          if (roleRef.current === 'host' && soccerMatchRef.current) {
            const curr = soccerMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const readyIds = Array.from(
              new Set([...(curr.rematchReadyIds ?? []), pid])
            );
            const humans =
              curr.teamMode === '2v2' && curr.teamPlayers
                ? curr.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNamesRef.current).slice(0, 1)];
            if (humans.every((id) => readyIds.includes(id))) {
              const fresh = createInitialSoccerState({
                mode: curr.mode,
                teamMode: curr.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: curr.aiDifficulty,
                targetGoals: curr.targetGoals,
                hostName: playerNameRef.current || 'Player 1',
                guestName: Object.values(peerNamesRef.current)[0] || 'Opponent',
              });
              setSoccerMatch(fresh);
              sendMessageRef.current({ type: 'SOCCER_REMATCH_START', state: fresh });
            } else {
              const next = {
                ...curr,
                rematchReadyIds: readyIds,
                guestRematchReady: msg.side === 'guest' ? true : curr.guestRematchReady,
                hostRematchReady: msg.side === 'host' ? true : curr.hostRematchReady,
              };
              setSoccerMatch(next);
              sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: next });
            }
          }
          break;
        }
        case 'SOCCER_REMATCH_START': {
          setSoccerMatch(msg.state);
          break;
        }

        // ===========================
        // DOTS & BOXES MESSAGES
        // ===========================
        case 'DOTS_MOVE': {
          if (roleRef.current === 'host' && dotsMatchRef.current) {
            const curr = dotsMatchRef.current;
            const res = applyDotsMove(curr, msg.orientation, msg.index, msg.side);
            if (res) {
              setDotsMatch(res.nextState);
              sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: res.nextState });
            }
          }
          break;
        }
        case 'DOTS_STATE_SYNC': {
          setDotsMatch(msg.state);
          break;
        }
        case 'DOTS_REMATCH_READY': {
          if (roleRef.current === 'host' && dotsMatchRef.current) {
            const curr = dotsMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const readyIds = Array.from(
              new Set([...(curr.rematchReadyIds ?? []), pid])
            );
            const humans =
              curr.teamMode === '2v2' && curr.teamPlayers
                ? curr.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNamesRef.current).slice(0, 1)];
            if (humans.every((id) => readyIds.includes(id))) {
              const fresh = createInitialDotsState({
                mode: curr.mode,
                teamMode: curr.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: curr.aiDifficulty,
                gridSize: curr.gridSize,
                hostName: playerNameRef.current || 'Player 1',
                guestName: Object.values(peerNamesRef.current)[0] || 'Opponent',
              });
              setDotsMatch(fresh);
              sendMessageRef.current({ type: 'DOTS_REMATCH_START', state: fresh });
            } else {
              const next = {
                ...curr,
                rematchReadyIds: readyIds,
                guestRematchReady: msg.side === 'guest' ? true : curr.guestRematchReady,
                hostRematchReady: msg.side === 'host' ? true : curr.hostRematchReady,
              };
              setDotsMatch(next);
              sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: next });
            }
          }
          break;
        }
        case 'DOTS_REMATCH_START': {
          setDotsMatch(msg.state);
          break;
        }

        // ===========================
        // WORD BRICKS MESSAGES
        // ===========================
        case 'BRICKS_TEAM_SECRET_SYNC': {
          if (msg.team === 'A') {
            setBricksTeamASecret(msg.secret);
          } else {
            setBricksTeamBSecret(msg.secret);
          }
          if (roleRef.current === 'host' && bricksMatchRef.current) {
            const curr = bricksMatchRef.current;
            const nextHostReady = msg.team === 'A' ? true : curr.hostReady;
            const nextGuestReady = msg.team === 'B' ? true : curr.guestReady;
            const nextPhase =
              nextHostReady && nextGuestReady ? 'PLAYING' : curr.phase;
            const next: BricksMatchState = {
              ...curr,
              hostReady: nextHostReady,
              guestReady: nextGuestReady,
              phase: nextPhase,
            };
            setBricksMatch(next);
            sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
          }
          break;
        }
        case 'BRICKS_SMASH_REQUEST': {
          if (roleRef.current === 'host' && bricksMatchRef.current) {
            const curr = bricksMatchRef.current;
            const defenderSecret =
              msg.attackerSide === 'host'
                ? bricksTeamBSecretRef.current
                : bricksTeamASecretRef.current;
            if (!defenderSecret) break;
            const revealed =
              msg.attackerSide === 'host'
                ? curr.guestRevealedSlots
                : curr.hostRevealedSlots;
            const evalRes = evaluateSmashAgainstSecret(
              defenderSecret,
              msg.brickIndex,
              revealed
            );
            const next = applyBricksSmashResult(curr, {
              attackerSide: msg.attackerSide,
              brickIndex: msg.brickIndex,
              hit: evalRes.hit,
              letter: evalRes.letter,
              letterIndex: evalRes.letterIndex,
              isVictory: evalRes.isVictory,
              defenderSecretWord: evalRes.isVictory ? defenderSecret.word : undefined,
              defenderPlacements: evalRes.isVictory
                ? defenderSecret.placements
                : undefined,
              seq: (curr.lastAction?.seq ?? 0) + 1,
            });
            setBricksMatch(next);
            sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
          }
          break;
        }
        case 'BRICKS_GUESS_REQUEST': {
          if (roleRef.current === 'host' && bricksMatchRef.current) {
            const curr = bricksMatchRef.current;
            const defenderSecret =
              msg.attackerSide === 'host'
                ? bricksTeamBSecretRef.current
                : bricksTeamASecretRef.current;
            if (!defenderSecret) break;
            const correct =
              msg.guess.trim().toUpperCase() === defenderSecret.word.toUpperCase();
            const next = applyBricksGuessResult(curr, {
              attackerSide: msg.attackerSide,
              guess: msg.guess.trim().toUpperCase(),
              correct,
              defenderSecretWord: correct ? defenderSecret.word : undefined,
              defenderPlacements: correct ? defenderSecret.placements : undefined,
              seq: (curr.lastAction?.seq ?? 0) + 1,
            });
            setBricksMatch(next);
            sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
          }
          break;
        }
        case 'BRICKS_STATE_SYNC': {
          setBricksMatch(msg.state);
          break;
        }
        case 'BRICKS_REMATCH_READY': {
          if (roleRef.current === 'host' && bricksMatchRef.current) {
            const curr = bricksMatchRef.current;
            const pid = msg.playerId || fromPeerId;
            const readyIds = Array.from(
              new Set([...(curr.rematchReadyIds ?? []), pid])
            );
            const humans =
              curr.teamMode === '2v2' && curr.teamPlayers
                ? curr.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNamesRef.current).slice(0, 1)];
            if (humans.every((id) => readyIds.includes(id))) {
              setLocalBricksSecret(null);
              setBricksTeamASecret(null);
              setBricksTeamBSecret(null);
              const fresh = createInitialBricksState({
                mode: curr.mode,
                teamMode: curr.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: curr.aiDifficulty,
                wordLength: curr.wordLength,
                wordRule: curr.wordRule,
                hostName: playerNameRef.current || 'Player 1',
                guestName: Object.values(peerNamesRef.current)[0] || 'Opponent',
              });
              if (fresh.guestReady) {
                setBricksTeamBSecret(createAISecretSetup(curr.wordLength));
              }
              if (fresh.hostReady) {
                setBricksTeamASecret(createAISecretSetup(curr.wordLength));
              }
              setBricksMatch(fresh);
              sendMessageRef.current({ type: 'BRICKS_REMATCH_START', state: fresh });
            } else {
              const next = {
                ...curr,
                rematchReadyIds: readyIds,
                guestRematchReady: msg.side === 'guest' ? true : curr.guestRematchReady,
                hostRematchReady: msg.side === 'host' ? true : curr.hostRematchReady,
              };
              setBricksMatch(next);
              sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
            }
          }
          break;
        }
        case 'BRICKS_REMATCH_START': {
          setLocalBricksSecret(null);
          setBricksTeamASecret(null);
          setBricksTeamBSecret(null);
          setBricksMatch(msg.state);
          break;
        }

        // ===========================
        // LUDO MESSAGES
        // ===========================
        case 'LUDO_ROLL_REQUEST': {
          if (roleRef.current === 'host' && ludoMatchRef.current) {
            const curr = ludoMatchRef.current;
            const seat = curr.seats[curr.currentTurnIndex];
            const allowedId =
              curr.activeTurnOverridePlayerId ||
              curr.aiTakeoverPlayerId ||
              seat?.playerId;
            if (allowedId === msg.playerId && curr.turnStep === 'ROLL') {
              const dice = Math.floor(Math.random() * 6) + 1;
              const next = applyLudoDiceRoll(curr, dice);
              setLudoMatch(next);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }
          break;
        }
        case 'LUDO_MOVE_REQUEST': {
          if (roleRef.current === 'host' && ludoMatchRef.current) {
            const curr = ludoMatchRef.current;
            const seat = curr.seats[curr.currentTurnIndex];
            const allowedId =
              curr.activeTurnOverridePlayerId ||
              curr.aiTakeoverPlayerId ||
              seat?.playerId;
            if (allowedId === msg.playerId && curr.turnStep === 'MOVE') {
              const next = applyLudoTokenMove(curr, msg.tokenIndex);
              setLudoMatch(next);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }
          break;
        }
        case 'LUDO_STATE_SYNC': {
          setLudoMatch(msg.state);
          break;
        }
        case 'LUDO_REMATCH_READY': {
          if (roleRef.current === 'host' && ludoMatchRef.current) {
            const curr = ludoMatchRef.current;
            const readyIds = Array.from(
              new Set([...curr.rematchReadyIds, msg.playerId])
            );
            const humans = curr.seats
              .filter((s) => !s.isAI)
              .map((s) => s.playerId);
            if (humans.every((id) => readyIds.includes(id))) {
              const s = settingsRef.current;
              const humansRoster = [
                { id: 'host', name: playerNameRef.current || 'Host', isHost: true },
                ...Object.entries(peerNamesRef.current).map(([id, name]) => ({
                  id,
                  name,
                  isHost: false,
                })),
              ];
              const fresh = createInitialLudoState({
                mode: 'online',
                ludoMode: curr.ludoMode,
                teamSlots: cricketSlotsRef.current,
                hostName: playerNameRef.current || 'Host',
                aiDifficulty: curr.aiDifficulty,
                playerCount: curr.playerCount,
                tokensPerPlayer: curr.tokensPerPlayer,
                roster: buildRoomRoster(humansRoster, s.ludoPlayerCount),
              });
              setLudoMatch(fresh);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: fresh });
            } else {
              const next = { ...curr, rematchReadyIds: readyIds };
              setLudoMatch(next);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }
          break;
        }

        // ===========================
        // WALL SNIPER 3D MESSAGES
        // ===========================
        case 'SNIPER3D_MOVE': {
          if (roleRef.current === 'host' && sniper3dMatchRef.current) {
            const curr = sniper3dMatchRef.current;
            if (curr.phase !== 'REPOSITION') break;
            const sol = curr.soldiers.find(
              (s) => s.id === msg.unitId && s.playerId === msg.playerId && s.hp > 0
            );
            if (sol) {
              sniper3dPositionsRef.current[msg.unitId] = {
                x: msg.x,
                z: msg.z,
                yaw: msg.yaw,
              };
            }
          }
          break;
        }
        case 'SNIPER3D_POSITIONS': {
          if (roleRef.current === 'guest') {
            msg.positions.forEach((p) => {
              sniper3dPositionsRef.current[p.id] = {
                x: p.x,
                z: p.z,
                yaw: p.yaw,
              };
            });
            setSniper3dMatch((prev) => {
              if (!prev || prev.phase !== 'REPOSITION') return prev;
              const prevSec = Math.ceil(prev.repositionRemainingMs / 1000);
              const nextSec = Math.ceil(msg.remainingMs / 1000);
              if (prevSec === nextSec && msg.remainingMs > 0) return prev;
              return { ...prev, repositionRemainingMs: msg.remainingMs };
            });
          }
          break;
        }
        case 'SNIPER3D_SHOT_REQUEST': {
          if (roleRef.current === 'host' && sniper3dMatchRef.current) {
            const curr = sniper3dMatchRef.current;
            if (curr.phase !== 'AIM_SHOOT') break;
            const active = curr.soldiers[curr.turnIndex];
            if (!active || active.id !== msg.unitId) break;
            const allowedId =
              curr.activeTurnOverridePlayerId ||
              curr.aiTakeoverPlayerId ||
              active.playerId;
            if (allowedId !== msg.playerId) break;

            const next = computeAuthoritativeSniperShot(
              curr,
              msg.unitId,
              msg.targetPoint
            );
            setSniper3dMatch(next);
            if (next.lastShotEvent) {
              sendMessageRef.current({
                type: 'SNIPER3D_SHOT_FIRED',
                shotEvent: next.lastShotEvent,
                nextState: next,
              });
            }
          }
          break;
        }
        case 'SNIPER3D_SHOT_FIRED': {
          if (roleRef.current === 'guest') {
            setSniper3dMatch(msg.nextState);
          }
          break;
        }
        case 'SNIPER3D_STATE_SYNC': {
          if (roleRef.current === 'guest') {
            msg.state.soldiers.forEach((s) => {
              sniper3dPositionsRef.current[s.id] = {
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
          if (roleRef.current === 'host' && sniper3dMatchRef.current) {
            const curr = sniper3dMatchRef.current;
            if (curr.phase !== 'REPOSITION') break;
            const syncedSoldiers = curr.soldiers.map((s) => {
              const pos = sniper3dPositionsRef.current[s.id];
              return pos ? { ...s, x: pos.x, z: pos.z, yaw: pos.yaw } : s;
            });
            const next = enterSniper3DAimPhase({
              ...curr,
              soldiers: syncedSoldiers,
            });
            setSniper3dMatch(next);
            sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
          }
          break;
        }
        case 'SNIPER3D_REMATCH_READY': {
          if (roleRef.current === 'host' && sniper3dMatchRef.current) {
            const curr = sniper3dMatchRef.current;
            const readyIds = Array.from(
              new Set([...curr.rematchReadyIds, msg.playerId])
            );
            const humans = curr.soldiers
              .filter((s) => !s.isAI)
              .map((s) => s.playerId);
            if (humans.every((id) => readyIds.includes(id))) {
              const firstGuest = Object.entries(peerNamesRef.current)[0];
              const fresh = createInitialSniper3DState({
                mode: 'online',
                teamMode: curr.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: curr.aiDifficulty,
                hostName: playerNameRef.current || 'Player 1',
                guestName: firstGuest?.[1] || 'Opponent',
                guestPeerId: firstGuest?.[0] ?? null,
              });
              const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
              fresh.soldiers.forEach((s) => {
                pMap[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
              });
              sniper3dPositionsRef.current = pMap;
              setSniper3dMatch(fresh);
              sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: fresh });
            } else {
              const next = { ...curr, rematchReadyIds: readyIds };
              setSniper3dMatch(next);
              sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
            }
          }
          break;
        }

        default:
          break;
      }
    },
    [appendChatMessage, clearAllGameTimers, registerTimeout]
  );

  const handlePeerConnected = useCallback((peerId: string) => {
    if (roleRef.current === 'host') {
      const nextNames = {
        ...peerNamesRef.current,
        [peerId]: peerNamesRef.current[peerId] || 'Friend',
      };
      setPeerNames(nextNames);
      sendMessageRef.current(
        {
          type: 'HELLO',
          name: playerNameRef.current || 'Host',
          version: 5,
          peerId: 'host',
        },
        peerId
      );
      syncSlotsAndBroadcastRef.current(nextNames);
      if (isInMatchRef.current) {
        const s = settingsRef.current;
        sendMessageRef.current(
          {
            type: 'FULL_STATE_SYNC',
            activeGame: activeGameRef.current,
            cricketTeamMode: s.cricketTeamMode,
            soccerTeamMode: s.soccerTeamMode,
            dotsTeamMode: s.dotsTeamMode,
            bricksTeamMode: s.bricksTeamMode,
            ludoMode: s.ludoMode,
            sniper3dTeamMode: s.sniper3dTeamMode,
            cricketSlots: cricketSlotsRef.current,
            cricketState: cricketMatchRef.current,
            soccerState: soccerMatchRef.current,
            dotsState: dotsMatchRef.current,
            bricksState: bricksMatchRef.current,
            ludoState: ludoMatchRef.current,
            sniper3dState: sniper3dMatchRef.current,
          },
          peerId
        );
      }
    } else {
      sendMessageRef.current({
        type: 'HELLO',
        name: playerNameRef.current || 'Player',
        version: 5,
      });
    }
  }, []);

  const handlePeerDisconnected = useCallback((peerId: string) => {
    if (roleRef.current === 'host') {
      const nextNames = { ...peerNamesRef.current };
      delete nextNames[peerId];
      setPeerNames(nextNames);
      syncSlotsAndBroadcastRef.current(nextNames);
    }
  }, []);

  const peer = usePeerConnection({
    onMessage: handlePeerMessage,
    onPeerConnected: handlePeerConnected,
    onPeerDisconnected: handlePeerDisconnected,
  });

  sendMessageRef.current = peer.sendMessage;
  broadcastExceptRef.current = peer.broadcastExcept;
  roleRef.current = peer.role;
  myPeerIdRef.current = peer.myPeerId;

  syncSlotsAndBroadcastRef.current = (nextNames: Record<string, string>) => {
    const humans: Array<{ id: string; name: string; isHost: boolean }> = [
      { id: 'host', name: playerNameRef.current || 'Host', isHost: true },
      ...Object.entries(nextNames).map(([id, name]) => ({
        id,
        name,
        isHost: false,
      })),
    ];
    const nextSlots = syncCricketSlotsWithPlayers(cricketSlotsRef.current, humans);
    setCricketSlots(nextSlots);
    const nextRoster = buildRoomRoster(humans, settingsRef.current.ludoPlayerCount);
    sendMessageRef.current({ type: 'ROSTER_UPDATE', players: nextRoster });
    broadcastSettingsUpdate(undefined, nextSlots);
  };

  const localSide: PlayerSide = peer.role === 'guest' ? 'guest' : 'host';
  const isRoomHost = peer.role !== 'guest';
  const localPlayerId =
    peer.role === 'guest' ? peer.myPeerId || 'guest' : 'host';

  // Local Team Resolution helper for Turn Handover / Chat
  const resolveLocalTeam = useCallback((): TeamId => {
    if (cricketMatch?.teamMode === '2v2' && cricketMatch.teamPlayers) {
      return (
        cricketMatch.teamPlayers.find((p) => p.id === localPlayerId)?.team ??
        (localSide === 'host' ? 'A' : 'B')
      );
    }
    if (soccerMatch?.teamMode === '2v2' && soccerMatch.teamPlayers) {
      return (
        soccerMatch.teamPlayers.find((p) => p.id === localPlayerId)?.team ??
        (localSide === 'host' ? 'A' : 'B')
      );
    }
    if (dotsMatch?.teamMode === '2v2' && dotsMatch.teamPlayers) {
      return (
        dotsMatch.teamPlayers.find((p) => p.id === localPlayerId)?.team ??
        (localSide === 'host' ? 'A' : 'B')
      );
    }
    if (bricksMatch?.teamMode === '2v2' && bricksMatch.teamPlayers) {
      return (
        bricksMatch.teamPlayers.find((p) => p.id === localPlayerId)?.team ??
        (localSide === 'host' ? 'A' : 'B')
      );
    }
    if (ludoMatch?.ludoMode === '2v2') {
      return (
        ludoMatch.seats.find((s) => s.playerId === localPlayerId)?.team ??
        (localSide === 'host' ? 'A' : 'B')
      );
    }
    if (sniper3dMatch) {
      return (
        sniper3dMatch.soldiers.find((s) => s.playerId === localPlayerId)?.team ??
        (localSide === 'host' ? 'A' : 'B')
      );
    }
    return localSide === 'host' ? 'A' : 'B';
  }, [
    bricksMatch,
    cricketMatch,
    dotsMatch,
    localPlayerId,
    localSide,
    ludoMatch,
    sniper3dMatch,
    soccerMatch,
  ]);

  // =========================================================================
  // GAME SWITCHER & CLEAN STATE RESET
  // =========================================================================
  const handleSwitchGame = useCallback(
    (nextGame: ActiveGame) => {
      if (nextGame === activeGame) return;
      if (onlineMode !== 'none' && peer.role === 'guest') {
        return; // Only Host switches active game in an online room
      }

      clearAllGameTimers();
      setPendingHandoverRequest(null);
      setPendingSwapRequest(null);
      setAskPending(false);
      setActiveGame(nextGame);

      if (!isInMatch) {
        if (peer.role === 'host') {
          broadcastSettingsUpdate(nextGame);
        }
        return;
      }

      const mode: 'online' | 'solo' =
        peer.role === 'host' || onlineMode !== 'none' ? 'online' : 'solo';

      createMatchForGame(nextGame, mode);

      if (peer.role === 'host') {
        // Send fresh state to all connected guests after creating it synchronously via helper
        const s = settingsRef.current;
        const hostLabel = playerNameRef.current || 'Player 1';
        const firstGuestEntry = Object.entries(peerNamesRef.current)[0];
        const guestPeerId = firstGuestEntry?.[0] ?? null;
        const guestLabel = firstGuestEntry?.[1] || 'Opponent';

        let cState: MatchState | null = null;
        let sState: SoccerMatchState | null = null;
        let dState: DotsMatchState | null = null;
        let bState: BricksMatchState | null = null;
        let lState: LudoMatchState | null = null;
        let snState: Sniper3DMatchState | null = null;

        if (nextGame === 'cricket') {
          cricketPicksRef.current = { host: null, guest: null };
          cState = createInitialMatchState({
            mode: 'online',
            teamMode: s.cricketTeamMode,
            cricketSlots: cricketSlotsRef.current,
            format: s.matchFormat,
            maxWickets: s.maxWickets,
            maxOvers: s.maxOvers,
            aiDifficulty: s.aiDifficulty,
            hostName: hostLabel,
            guestName: guestLabel,
            phase: 'TOSS',
          });
          setCricketMatch(cState);
        } else if (nextGame === 'soccer') {
          sState = createInitialSoccerState({
            mode: 'online',
            teamMode: s.soccerTeamMode,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: s.aiDifficulty,
            targetGoals: s.soccerTargetGoals,
            hostName: hostLabel,
            guestName: guestLabel,
          });
          setSoccerMatch(sState);
        } else if (nextGame === 'dots') {
          dState = createInitialDotsState({
            mode: 'online',
            teamMode: s.dotsTeamMode,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: s.aiDifficulty,
            gridSize: s.dotsGridSize,
            hostName: hostLabel,
            guestName: guestLabel,
          });
          setDotsMatch(dState);
        } else if (nextGame === 'bricks') {
          bState = createInitialBricksState({
            mode: 'online',
            teamMode: s.bricksTeamMode,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: s.aiDifficulty,
            wordLength: s.bricksWordLength,
            wordRule: s.bricksWordRule,
            hostName: hostLabel,
            guestName: guestLabel,
          });
          if (bState.guestReady) setBricksTeamBSecret(createAISecretSetup(s.bricksWordLength));
          if (bState.hostReady) setBricksTeamASecret(createAISecretSetup(s.bricksWordLength));
          setBricksMatch(bState);
        } else if (nextGame === 'ludo') {
          const humans = [
            { id: 'host', name: hostLabel, isHost: true },
            ...Object.entries(peerNamesRef.current).map(([id, name]) => ({
              id,
              name,
              isHost: false,
            })),
          ];
          lState = createInitialLudoState({
            mode: 'online',
            ludoMode: s.ludoMode,
            teamSlots: cricketSlotsRef.current,
            hostName: hostLabel,
            aiDifficulty: s.aiDifficulty,
            playerCount: s.ludoPlayerCount,
            tokensPerPlayer: s.ludoTokensPerPlayer,
            roster: buildRoomRoster(humans, s.ludoPlayerCount),
          });
          setLudoMatch(lState);
        } else if (nextGame === 'sniper3d') {
          snState = createInitialSniper3DState({
            mode: 'online',
            teamMode: s.sniper3dTeamMode,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: s.aiDifficulty,
            hostName: hostLabel,
            guestName: guestLabel,
            guestPeerId,
          });
          const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
          snState.soldiers.forEach((sol) => {
            pMap[sol.id] = { x: sol.x, z: sol.z, yaw: sol.yaw };
          });
          sniper3dPositionsRef.current = pMap;
          setSniper3dMatch(snState);
        }

        sendMessageRef.current({
          type: 'SWITCH_GAME',
          game: nextGame,
          cricketState: cState,
          soccerState: sState,
          dotsState: dState,
          bricksState: bState,
          ludoState: lState,
          sniper3dState: snState,
        });
      }
    },
    [
      activeGame,
      broadcastSettingsUpdate,
      clearAllGameTimers,
      createMatchForGame,
      isInMatch,
      onlineMode,
      peer.role,
    ]
  );

  // Exit Match back to Lobby
  const handleExitToLobby = useCallback(() => {
    clearAllGameTimers();
    setPendingHandoverRequest(null);
    setPendingSwapRequest(null);
    setAskPending(false);
    setCricketMatch(null);
    setSoccerMatch(null);
    setDotsMatch(null);
    setBricksMatch(null);
    setLudoMatch(null);
    setSniper3dMatch(null);
    setLocalPick(null);
    setLocalBricksSecret(null);
    setBricksTeamASecret(null);
    setBricksTeamBSecret(null);
    sniper3dPositionsRef.current = {};

    if (peer.role === 'host') {
      sendMessageRef.current({
        type: 'SWITCH_GAME',
        game: activeGameRef.current,
        cricketState: null,
        soccerState: null,
        dotsState: null,
        bricksState: null,
        ludoState: null,
        sniper3dState: null,
      });
    }
  }, [clearAllGameTimers, peer.role]);

  // =========================================================================
  // LOBBY ACTIONS
  // =========================================================================
  const handleSaveName = (name: string) => {
    setPlayerName(name);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // Ignore storage failure
    }
    const updated = cricketSlotsRef.current.map((s) =>
      s.playerId === localPlayerId ? { ...s, playerName: name } : s
    );
    setCricketSlots(updated);
    if (peer.role === 'host') {
      sendMessageRef.current({ type: 'CRICKET_SLOTS_UPDATE', slots: updated });
    }
  };

  const handleTapCricketSlot = (team: CricketTeamId, slotIndex: 0 | 1) => {
    const target = cricketSlots.find(
      (s) => s.team === team && s.slotIndex === slotIndex
    );
    if (!target || target.playerId === localPlayerId) return;

    if (!target.playerId) {
      // Move into empty AI slot
      if (peer.role === 'host') {
        const nextSlots = cricketSlots.map((s) => ({ ...s }));
        const fromIdx = nextSlots.findIndex((s) => s.playerId === localPlayerId);
        const toIdx = nextSlots.findIndex(
          (s) => s.team === team && s.slotIndex === slotIndex
        );
        if (fromIdx >= 0 && toIdx >= 0) {
          const me = nextSlots[fromIdx];
          nextSlots[toIdx] = {
            ...nextSlots[toIdx],
            playerId: me.playerId,
            playerName: me.playerName,
            isHost: me.isHost,
          };
          nextSlots[fromIdx] = {
            ...me,
            playerId: null,
            playerName: null,
            isHost: false,
          };
          setCricketSlots(nextSlots);
          sendMessageRef.current({ type: 'CRICKET_SLOTS_UPDATE', slots: nextSlots });
        }
      } else {
        sendMessageRef.current({
          type: 'CRICKET_MOVE_SLOT',
          playerId: localPlayerId,
          toTeam: team,
          toSlot: slotIndex,
        });
      }
      return;
    }

    // Request swap with another human player
    const mySlot = cricketSlots.find((s) => s.playerId === localPlayerId);
    if (!mySlot) return;
    const req: CricketSwapRequest = {
      requestId: `swap-${Date.now()}`,
      fromPlayerId: localPlayerId,
      fromPlayerName: playerName,
      fromTeam: mySlot.team,
      fromSlot: mySlot.slotIndex,
      toPlayerId: target.playerId,
      toPlayerName: target.playerName || 'Teammate',
      toTeam: team,
      toSlot: slotIndex,
    };
    sendMessageRef.current({ type: 'CRICKET_SWAP_REQUEST', request: req });
    setSwapStatusBanner(`Sent team swap request to ${target.playerName}...`);
    registerTimeout(() => setSwapStatusBanner(null), 2600);
  };

  const handleRespondSwapRequest = (accepted: boolean) => {
    if (!pendingSwapRequest) return;
    const req = pendingSwapRequest;
    setPendingSwapRequest(null);

    if (accepted && peer.role === 'host') {
      const nextSlots = cricketSlotsRef.current.map((s) => ({ ...s }));
      const idxA = nextSlots.findIndex(
        (s) => s.team === req.fromTeam && s.slotIndex === req.fromSlot
      );
      const idxB = nextSlots.findIndex(
        (s) => s.team === req.toTeam && s.slotIndex === req.toSlot
      );
      if (idxA >= 0 && idxB >= 0) {
        const slotA = nextSlots[idxA];
        const slotB = nextSlots[idxB];
        nextSlots[idxA] = {
          ...slotA,
          playerId: slotB.playerId,
          playerName: slotB.playerName,
          isHost: slotB.isHost,
        };
        nextSlots[idxB] = {
          ...slotB,
          playerId: slotA.playerId,
          playerName: slotA.playerName,
          isHost: slotA.isHost,
        };
        setCricketSlots(nextSlots);
        sendMessageRef.current({ type: 'CRICKET_SLOTS_UPDATE', slots: nextSlots });
      }
    }
    sendMessageRef.current({
      type: 'CRICKET_SWAP_RESPONSE',
      requestId: req.requestId,
      accepted,
    });
  };

  // =========================================================================
  // CHAT & UNIVERSAL TURN HANDOVER / PLAY AI TURN
  // =========================================================================
  const handleSendChat = useCallback(
    (text: string, isReaction = false) => {
      const msg: ChatMessage = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderId: localPlayerId,
        senderSide: localSide,
        senderName: playerName || 'Player',
        text,
        isReaction,
        timestamp: Date.now(),
      };
      appendChatMessage(msg, false);
      if (onlineMode !== 'none') {
        sendMessageRef.current({ type: 'CHAT_MESSAGE', message: msg });
      }
    },
    [appendChatMessage, localPlayerId, localSide, onlineMode, playerName]
  );

  const handleAskForTurn = useCallback(() => {
    let partnerId: string | undefined;
    let partnerName = 'Partner';
    const team = resolveLocalTeam();

    if (activeGame === 'cricket' && cricketMatch?.teamPlayers) {
      const isBat =
        (team === 'A' ? 'host' : 'guest') === cricketMatch.battingSide;
      const targetId = isBat ? cricketMatch.strikerId : cricketMatch.activeBowlerId;
      const partner = cricketMatch.teamPlayers.find((p) => p.id === targetId);
      if (partner && !partner.isAI && partner.id !== localPlayerId) {
        partnerId = partner.id;
        partnerName = partner.name;
      }
    } else if (activeGame === 'soccer' && soccerMatch?.teamPlayers) {
      const p = soccerMatch.teamPlayers.find(
        (x) => x.id === soccerMatch.activeTurnPlayerId
      );
      if (p && !p.isAI && p.id !== localPlayerId) {
        partnerId = p.id;
        partnerName = p.name;
      }
    } else if (activeGame === 'dots' && dotsMatch?.teamPlayers) {
      const p = dotsMatch.teamPlayers.find(
        (x) => x.id === dotsMatch.activeTurnPlayerId
      );
      if (p && !p.isAI && p.id !== localPlayerId) {
        partnerId = p.id;
        partnerName = p.name;
      }
    } else if (activeGame === 'bricks' && bricksMatch?.teamPlayers) {
      const p = bricksMatch.teamPlayers.find(
        (x) => x.id === bricksMatch.activeTurnPlayerId
      );
      if (p && !p.isAI && p.id !== localPlayerId) {
        partnerId = p.id;
        partnerName = p.name;
      }
    } else if (activeGame === 'ludo' && ludoMatch) {
      const seat = ludoMatch.seats[ludoMatch.currentTurnIndex];
      if (seat && !seat.isAI && seat.playerId !== localPlayerId) {
        partnerId = seat.playerId;
        partnerName = seat.name;
      }
    } else if (activeGame === 'sniper3d' && sniper3dMatch) {
      const active = sniper3dMatch.soldiers[sniper3dMatch.turnIndex];
      if (active && !active.isAI && active.playerId !== localPlayerId) {
        partnerId = active.playerId;
        partnerName = active.label;
      }
    }

    if (!partnerId) return;
    setAskPending(true);
    registerTimeout(() => setAskPending(false), 6000);
    const req: TurnHandoverRequest = {
      requestId: `turn-${Date.now()}`,
      game: activeGame,
      fromPlayerId: localPlayerId,
      fromPlayerName: playerName || 'Teammate',
      toPlayerId: partnerId,
      toPlayerName: partnerName,
      team,
    };
    sendMessageRef.current({ type: 'TURN_HANDOVER_REQUEST', request: req });
  }, [
    activeGame,
    bricksMatch,
    cricketMatch,
    dotsMatch,
    localPlayerId,
    ludoMatch,
    playerName,
    registerTimeout,
    resolveLocalTeam,
    sniper3dMatch,
    soccerMatch,
  ]);

  const handleRespondHandover = (accepted: boolean) => {
    if (!pendingHandoverRequest) return;
    const req = pendingHandoverRequest;
    setPendingHandoverRequest(null);

    sendMessageRef.current({
      type: 'TURN_HANDOVER_RESPONSE',
      requestId: req.requestId,
      accepted,
    });

    if (!accepted || peer.role !== 'host') return;

    if (req.game === 'cricket' && cricketMatchRef.current) {
      const curr = cricketMatchRef.current;
      const isBatTeam = (req.team === 'A' ? 'host' : 'guest') === curr.battingSide;
      const next: MatchState = {
        ...curr,
        strikerId: isBatTeam ? req.fromPlayerId : curr.strikerId,
        nonStrikerId: isBatTeam ? curr.strikerId : curr.nonStrikerId,
        activeBowlerId: !isBatTeam ? req.fromPlayerId : curr.activeBowlerId,
      };
      setCricketMatch(next);
      sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
    } else if (req.game === 'soccer' && soccerMatchRef.current) {
      const next = {
        ...soccerMatchRef.current,
        activeTurnPlayerId: req.fromPlayerId,
      };
      setSoccerMatch(next);
      sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: next });
    } else if (req.game === 'dots' && dotsMatchRef.current) {
      const next = {
        ...dotsMatchRef.current,
        activeTurnPlayerId: req.fromPlayerId,
      };
      setDotsMatch(next);
      sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: next });
    } else if (req.game === 'bricks' && bricksMatchRef.current) {
      const next = {
        ...bricksMatchRef.current,
        activeTurnPlayerId: req.fromPlayerId,
      };
      setBricksMatch(next);
      sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
    } else if (req.game === 'ludo' && ludoMatchRef.current) {
      const next = {
        ...ludoMatchRef.current,
        activeTurnOverridePlayerId: req.fromPlayerId,
      };
      setLudoMatch(next);
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
    } else if (req.game === 'sniper3d' && sniper3dMatchRef.current) {
      const next: Sniper3DMatchState = {
        ...sniper3dMatchRef.current,
        activeTurnOverridePlayerId: req.fromPlayerId,
        bannerText: `${req.fromPlayerName} took the shot — Aim & FIRE!`,
        bannerTone: req.team === 'A' ? 'cyan' : 'purple',
      };
      setSniper3dMatch(next);
      sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
    }
  };

  const handlePlayAITurn = useCallback(
    (game: ActiveGame) => {
      if (onlineMode === 'none') {
        if (game === 'soccer' && soccerMatchRef.current) {
          setSoccerMatch({ ...soccerMatchRef.current, aiTakeoverPlayerId: localPlayerId });
        } else if (game === 'dots' && dotsMatchRef.current) {
          setDotsMatch({ ...dotsMatchRef.current, aiTakeoverPlayerId: localPlayerId });
        } else if (game === 'bricks' && bricksMatchRef.current) {
          setBricksMatch({ ...bricksMatchRef.current, aiTakeoverPlayerId: localPlayerId });
        } else if (game === 'ludo' && ludoMatchRef.current) {
          setLudoMatch({ ...ludoMatchRef.current, aiTakeoverPlayerId: localPlayerId });
        } else if (game === 'sniper3d' && sniper3dMatchRef.current) {
          setSniper3dMatch({
            ...sniper3dMatchRef.current,
            aiTakeoverPlayerId: localPlayerId,
            bannerText: 'Controlling AI Partner — Drag to aim & tap FIRE!',
            bannerTone: 'cyan',
          });
        }
        return;
      }

      if (peer.role === 'host') {
        if (game === 'soccer' && soccerMatchRef.current) {
          const next = { ...soccerMatchRef.current, aiTakeoverPlayerId: localPlayerId };
          setSoccerMatch(next);
          sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: next });
        } else if (game === 'dots' && dotsMatchRef.current) {
          const next = { ...dotsMatchRef.current, aiTakeoverPlayerId: localPlayerId };
          setDotsMatch(next);
          sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: next });
        } else if (game === 'bricks' && bricksMatchRef.current) {
          const next = { ...bricksMatchRef.current, aiTakeoverPlayerId: localPlayerId };
          setBricksMatch(next);
          sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
        } else if (game === 'ludo' && ludoMatchRef.current) {
          const next = { ...ludoMatchRef.current, aiTakeoverPlayerId: localPlayerId };
          setLudoMatch(next);
          sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
        } else if (game === 'sniper3d' && sniper3dMatchRef.current) {
          const next: Sniper3DMatchState = {
            ...sniper3dMatchRef.current,
            aiTakeoverPlayerId: localPlayerId,
            bannerText: 'Controlling AI Partner — Drag to aim & tap FIRE!',
            bannerTone: 'cyan',
          };
          setSniper3dMatch(next);
          sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
        }
      } else {
        sendMessageRef.current({
          type: 'PLAY_AI_TURN',
          game,
          playerId: localPlayerId,
        });
      }
    },
    [localPlayerId, onlineMode, peer.role]
  );

  // =========================================================================
  // 1. HAND CRICKET ENGINE & TIMERS
  // =========================================================================
  const handleCricketHostFlip = useCallback(() => {
    const curr = cricketMatchRef.current;
    if (!curr || curr.phase !== 'TOSS') return;
    soundEngine.playCoinFlip();
    const coinResult: CoinSide = Math.random() < 0.5 ? 'HEADS' : 'TAILS';
    const winnerSide: PlayerSide =
      curr.toss.guestCall === coinResult ? 'guest' : 'host';
    const flipping: MatchState = {
      ...curr,
      toss: { ...curr.toss, stage: 'FLIPPING', coinResult, winnerSide },
    };
    setCricketMatch(flipping);
    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: flipping });
    }
    registerTimeout(() => {
      const latest = cricketMatchRef.current;
      if (!latest || latest.phase !== 'TOSS') return;
      const chooseState: MatchState = {
        ...latest,
        toss: { ...latest.toss, stage: 'CHOOSE_INNINGS' },
      };
      setCricketMatch(chooseState);
      if (latest.mode === 'online') {
        sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: chooseState });
      }
    }, 1050);
  }, [registerTimeout]);

  // Solo/AI auto-toss when guest/Team B has no human
  useEffect(() => {
    if (!cricketMatch || cricketMatch.phase !== 'TOSS') return;
    const isAuthority = cricketMatch.mode === 'solo' || isRoomHost;
    if (!isAuthority) return;

    const hasHumanTeamB =
      cricketMatch.teamMode === '2v2' && cricketMatch.teamPlayers
        ? hasHumanOnTeam(cricketMatch.teamPlayers, 'B')
        : cricketMatch.mode === 'online';

    if (cricketMatch.toss.stage === 'PICK_SIDE' && !hasHumanTeamB) {
      const t = registerTimeout(() => {
        const curr = cricketMatchRef.current;
        if (!curr || curr.phase !== 'TOSS' || curr.toss.stage !== 'PICK_SIDE') return;
        const call: CoinSide = Math.random() < 0.5 ? 'HEADS' : 'TAILS';
        setCricketMatch({
          ...curr,
          toss: { ...curr.toss, stage: 'READY_TO_FLIP', guestCall: call },
        });
      }, 600);
      return () => window.clearTimeout(t);
    }

    if (
      cricketMatch.toss.stage === 'CHOOSE_INNINGS' &&
      cricketMatch.toss.winnerSide === 'guest' &&
      !hasHumanTeamB
    ) {
      const t = registerTimeout(() => {
        const curr = cricketMatchRef.current;
        if (!curr || curr.phase !== 'TOSS') return;
        const choice = chooseAITossDecision(curr.aiDifficulty);
        const roles =
          curr.teamMode === '2v2' && curr.teamPlayers
            ? assign2v2InningsPlayers(curr.teamPlayers, choice)
            : undefined;
        const next: MatchState = {
          ...curr,
          phase: 'PLAYING',
          battingSide: choice,
          strikerId: roles?.strikerId ?? curr.strikerId,
          nonStrikerId: roles?.nonStrikerId ?? curr.nonStrikerId,
          activeBowlerId: roles?.activeBowlerId ?? curr.activeBowlerId,
          toss: { ...curr.toss, firstBatterSide: choice },
        };
        setCricketMatch(next);
        if (curr.mode === 'online') {
          sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
        }
      }, 850);
      return () => window.clearTimeout(t);
    }
  }, [cricketMatch, isRoomHost, registerTimeout]);

  // Cricket Authority: resolve ball when both host & guest locked, or drive AI picks
  useEffect(() => {
    if (!cricketMatch || cricketMatch.phase !== 'PLAYING') return;
    const isAuthority = cricketMatch.mode === 'solo' || isRoomHost;
    if (!isAuthority || cricketMatch.reveal?.stage === 'SHAKING') return;

    // 1. Check if AI needs to lock a side
    const is2v2 = cricketMatch.teamMode === '2v2' && Boolean(cricketMatch.teamPlayers);
    const striker = is2v2
      ? cricketMatch.teamPlayers?.find((p) => p.id === cricketMatch.strikerId)
      : undefined;
    const bowler = is2v2
      ? cricketMatch.teamPlayers?.find((p) => p.id === cricketMatch.activeBowlerId)
      : undefined;

    const hostNeedsAI =
      cricketMatch.mode === 'online' &&
      is2v2 &&
      !cricketMatch.hostLocked &&
      ((cricketMatch.battingSide === 'host' &&
        striker?.isAI &&
        !cricketMatch.batForAITakeover) ||
        (cricketMatch.battingSide === 'guest' &&
          bowler?.isAI &&
          !cricketMatch.bowlForAITakeover));

    const guestNeedsAI =
      !cricketMatch.guestLocked &&
      (cricketMatch.mode === 'solo' ||
        (is2v2 &&
          ((cricketMatch.battingSide === 'guest' &&
            striker?.isAI &&
            !cricketMatch.batForAITakeover) ||
            (cricketMatch.battingSide === 'host' &&
              bowler?.isAI &&
              !cricketMatch.bowlForAITakeover))));

    if (hostNeedsAI || guestNeedsAI) {
      const sideToPick: PlayerSide = hostNeedsAI ? 'host' : 'guest';
      const hasPartner =
        is2v2 &&
        hasHumanOnTeam(cricketMatch.teamPlayers, sideToPick === 'host' ? 'A' : 'B');
      const delay = hasPartner ? 1800 : 480;

      const t = registerTimeout(() => {
        const curr = cricketMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING') return;
        const alreadyLocked = sideToPick === 'host' ? curr.hostLocked : curr.guestLocked;
        if (alreadyLocked) return;

        const { maxWickets: effWkts } = getEffectiveLimits(curr);
        const aiRole = curr.battingSide === sideToPick ? 'BAT' : 'BOWL';
        const pick = chooseAINumber({
          difficulty: curr.aiDifficulty,
          aiRole,
          ballLog: curr.ballLog,
          score: curr.score,
          target: curr.target,
          wicketsLeft: Math.max(1, effWkts - curr.wickets),
        });
        if (sideToPick === 'host') {
          cricketPicksRef.current.host = pick;
        } else {
          cricketPicksRef.current.guest = pick;
        }
        const next: MatchState = {
          ...curr,
          hostLocked: sideToPick === 'host' ? true : curr.hostLocked,
          guestLocked: sideToPick === 'guest' ? true : curr.guestLocked,
        };
        setCricketMatch(next);
        if (curr.mode === 'online') {
          sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
        }
      }, delay);
      return () => window.clearTimeout(t);
    }

    // 2. Both locked -> Shake & Reveal!
    if (
      cricketMatch.hostLocked &&
      cricketMatch.guestLocked &&
      cricketPicksRef.current.host !== null &&
      cricketPicksRef.current.guest !== null
    ) {
      const hostPick = cricketPicksRef.current.host;
      const guestPick = cricketPicksRef.current.guest;
      const shaking: MatchState = {
        ...cricketMatch,
        reveal: {
          ballNumber: cricketMatch.ballLog.length + 1,
          hostPick,
          guestPick,
          batterSide: cricketMatch.battingSide,
          runsScored: 0,
          isWicket: false,
          isDot: false,
          stage: 'SHAKING',
        },
      };
      setCricketMatch(shaking);
      if (cricketMatch.mode === 'online') {
        sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: shaking });
      }

      registerTimeout(() => {
        const latest = cricketMatchRef.current;
        if (!latest || latest.phase !== 'PLAYING') return;
        const resolved = resolveBallOutcome(latest, hostPick, guestPick);
        cricketPicksRef.current = { host: null, guest: null };
        setLocalPick(null);

        if (resolved.isWicket) soundEngine.playWicket();
        else soundEngine.playRun(resolved.runsScored);

        if (resolved.nextState.phase === 'MATCH_OVER') {
          if (resolved.nextState.winnerSide === localSide) soundEngine.playVictory();
          else if (resolved.nextState.winnerSide !== 'TIE') soundEngine.playDefeat();
        }

        setCricketMatch(resolved.nextState);
        if (latest.mode === 'online') {
          sendMessageRef.current({
            type: 'CRICKET_STATE_SYNC',
            state: resolved.nextState,
          });
        }
      }, 420);
    }
  }, [cricketMatch, isRoomHost, localSide, registerTimeout]);

  // =========================================================================
  // 2. LUDO AUTHORITY DRIVERS
  // =========================================================================
  const handleLudoRollDice = useCallback(() => {
    const curr = ludoMatchRef.current;
    if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'ROLL') return;
    if (curr.mode === 'online' && !isRoomHost) {
      sendMessageRef.current({
        type: 'LUDO_ROLL_REQUEST',
        playerId: localPlayerId,
      });
      return;
    }
    const dice = Math.floor(Math.random() * 6) + 1;
    const next = applyLudoDiceRoll(curr, dice);
    setLudoMatch(next);
    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
    }
  }, [isRoomHost, localPlayerId]);

  const handleLudoMoveToken = useCallback(
    (tokenIndex: number) => {
      const curr = ludoMatchRef.current;
      if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'MOVE') return;
      if (curr.mode === 'online' && !isRoomHost) {
        sendMessageRef.current({
          type: 'LUDO_MOVE_REQUEST',
          playerId: localPlayerId,
          tokenIndex,
        });
        return;
      }
      const next = applyLudoTokenMove(curr, tokenIndex);
      setLudoMatch(next);
      if (curr.mode === 'online') {
        sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
      }
    },
    [isRoomHost, localPlayerId]
  );

  const handleLudoAutoAdvance = useCallback(() => {
    const curr = ludoMatchRef.current;
    if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'ANIMATING') return;
    if (curr.mode === 'online' && !isRoomHost) return;
    const next = advanceLudoNoMoveTurn(curr);
    setLudoMatch(next);
    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
    }
  }, [isRoomHost]);

  // =========================================================================
  // 3. WALL SNIPER 3D AUTHORITY ENGINE (15 Hz Pos Sync + AI + Bullet Flight)
  // =========================================================================
  useEffect(() => {
    if (!sniper3dMatch) return;
    const isAuthority = sniper3dMatch.mode === 'solo' || isRoomHost;
    if (!isAuthority) return;

    if (sniper3dMatch.phase === 'REPOSITION') {
      let lastSyncEmit = performance.now();
      const interval = window.setInterval(() => {
        const curr = sniper3dMatchRef.current;
        if (!curr || curr.phase !== 'REPOSITION') return;

        // Merge latest human coordinates from sniper3dPositionsRef
        const mergedSoldiers = curr.soldiers.map((s) => {
          if (s.isAI) return s;
          const pos = sniper3dPositionsRef.current[s.id];
          return pos ? { ...s, x: pos.x, z: pos.z, yaw: pos.yaw } : s;
        });

        const stepped = stepSniper3DAiReposition(
          { ...curr, soldiers: mergedSoldiers },
          0.066
        );

        stepped.soldiers.forEach((s) => {
          if (s.isAI) {
            sniper3dPositionsRef.current[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
          }
        });

        if (stepped.phase !== 'REPOSITION') {
          setSniper3dMatch(stepped);
          if (curr.mode === 'online') {
            sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: stepped });
          }
          return;
        }

        if (curr.mode === 'online') {
          sendMessageRef.current({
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

        const now = performance.now();
        const prevSec = Math.ceil(curr.repositionRemainingMs / 1000);
        const nextSec = Math.ceil(stepped.repositionRemainingMs / 1000);
        if (prevSec !== nextSec || now - lastSyncEmit >= 250) {
          lastSyncEmit = now;
          setSniper3dMatch(stepped);
        } else {
          // Keep ref up to date between UI timer ticks
          sniper3dMatchRef.current = stepped;
        }
      }, 66);

      return () => window.clearInterval(interval);
    }

    if (sniper3dMatch.phase === 'AIM_SHOOT') {
      const active = sniper3dMatch.soldiers[sniper3dMatch.turnIndex];
      if (!active || !active.isAI || sniper3dMatch.aiTakeoverPlayerId) return;

      const hasHumanPartner =
        sniper3dMatch.teamMode === '2v2' &&
        sniper3dMatch.soldiers.some((s) => s.team === active.team && !s.isAI);
      const delay = hasHumanPartner ? SNIPER3D_AI_TAKEOVER_MS : 850;

      const timer = registerTimeout(() => {
        const latest = sniper3dMatchRef.current;
        if (!latest || latest.phase !== 'AIM_SHOOT' || latest.aiTakeoverPlayerId) {
          return;
        }
        const currActive = latest.soldiers[latest.turnIndex];
        if (!currActive || !currActive.isAI) return;
        const aimPt = chooseSniper3DAiAimPoint(latest, currActive.id);
        const next = computeAuthoritativeSniperShot(latest, currActive.id, aimPt);
        setSniper3dMatch(next);
        if (latest.mode === 'online' && next.lastShotEvent) {
          sendMessageRef.current({
            type: 'SNIPER3D_SHOT_FIRED',
            shotEvent: next.lastShotEvent,
            nextState: next,
          });
        }
      }, delay);

      return () => window.clearTimeout(timer);
    }

    if (sniper3dMatch.phase === 'BULLET_FLIGHT') {
      const durationMs = (sniper3dMatch.lastShotEvent?.duration ?? 0.25) * 1000;
      const timer = registerTimeout(() => {
        const latest = sniper3dMatchRef.current;
        if (!latest || latest.phase !== 'BULLET_FLIGHT') return;
        const next = advanceSniper3DTurnOrFinish(latest);
        next.soldiers.forEach((s) => {
          sniper3dPositionsRef.current[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
        });
        setSniper3dMatch(next);
        if (latest.mode === 'online') {
          sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
        }
      }, durationMs + 950);

      return () => window.clearTimeout(timer);
    }
  }, [isRoomHost, registerTimeout, sniper3dMatch]);

  const handleSniper3DLocalMove = useCallback(
    (unitId: Sniper3DUnitId, x: number, z: number, yaw: number) => {
      sniper3dPositionsRef.current[unitId] = { x, z, yaw };
      const curr = sniper3dMatchRef.current;
      if (curr?.mode === 'online' && !isRoomHost) {
        sendMessageRef.current({
          type: 'SNIPER3D_MOVE',
          unitId,
          x,
          z,
          yaw,
          playerId: localPlayerId,
        });
      }
    },
    [isRoomHost, localPlayerId]
  );

  const handleSniper3DRequestFire = useCallback(
    (targetPoint: { x: number; y: number; z: number }) => {
      const curr = sniper3dMatchRef.current;
      if (!curr || curr.phase !== 'AIM_SHOOT') return;
      const active = curr.soldiers[curr.turnIndex];
      if (!active || active.hp <= 0) return;

      if (curr.mode === 'online' && !isRoomHost) {
        sendMessageRef.current({
          type: 'SNIPER3D_SHOT_REQUEST',
          unitId: active.id,
          targetPoint,
          playerId: localPlayerId,
        });
        return;
      }

      const next = computeAuthoritativeSniperShot(curr, active.id, targetPoint);
      setSniper3dMatch(next);
      if (curr.mode === 'online' && next.lastShotEvent) {
        sendMessageRef.current({
          type: 'SNIPER3D_SHOT_FIRED',
          shotEvent: next.lastShotEvent,
          nextState: next,
        });
      }
    },
    [isRoomHost, localPlayerId]
  );

  const handleSniper3DSkipReposition = useCallback(() => {
    const curr = sniper3dMatchRef.current;
    if (!curr || curr.phase !== 'REPOSITION') return;
    if (curr.mode === 'online' && !isRoomHost) {
      sendMessageRef.current({
        type: 'SNIPER3D_SKIP_REPOSITION',
        playerId: localPlayerId,
      });
      return;
    }
    const syncedSoldiers = curr.soldiers.map((s) => {
      const pos = sniper3dPositionsRef.current[s.id];
      return pos ? { ...s, x: pos.x, z: pos.z, yaw: pos.yaw } : s;
    });
    const next = enterSniper3DAimPhase({ ...curr, soldiers: syncedSoldiers });
    setSniper3dMatch(next);
    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
    }
  }, [isRoomHost, localPlayerId]);

  const handleSniper3DRematch = useCallback(() => {
    const curr = sniper3dMatchRef.current;
    if (!curr) return;
    if (curr.mode === 'solo') {
      const fresh = createInitialSniper3DState({
        mode: 'solo',
        teamMode: curr.teamMode,
        aiDifficulty: curr.aiDifficulty,
        hostName: playerNameRef.current || 'Player 1',
        guestName: curr.guestName,
      });
      const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
      fresh.soldiers.forEach((s) => {
        pMap[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
      });
      sniper3dPositionsRef.current = pMap;
      setSniper3dMatch(fresh);
      return;
    }

    if (!isRoomHost) {
      sendMessageRef.current({
        type: 'SNIPER3D_REMATCH_READY',
        playerId: localPlayerId,
      });
      setSniper3dMatch({
        ...curr,
        rematchReadyIds: Array.from(new Set([...curr.rematchReadyIds, localPlayerId])),
      });
      return;
    }

    const readyIds = Array.from(new Set([...curr.rematchReadyIds, localPlayerId]));
    const humans = curr.soldiers.filter((s) => !s.isAI).map((s) => s.playerId);
    if (humans.every((id) => readyIds.includes(id))) {
      const firstGuest = Object.entries(peerNamesRef.current)[0];
      const fresh = createInitialSniper3DState({
        mode: 'online',
        teamMode: curr.teamMode,
        teamSlots: cricketSlotsRef.current,
        aiDifficulty: curr.aiDifficulty,
        hostName: playerNameRef.current || 'Player 1',
        guestName: firstGuest?.[1] || 'Opponent',
        guestPeerId: firstGuest?.[0] ?? null,
      });
      const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
      fresh.soldiers.forEach((s) => {
        pMap[s.id] = { x: s.x, z: s.z, yaw: s.yaw };
      });
      sniper3dPositionsRef.current = pMap;
      setSniper3dMatch(fresh);
      sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: fresh });
    } else {
      const next = { ...curr, rematchReadyIds: readyIds };
      setSniper3dMatch(next);
      sendMessageRef.current({ type: 'SNIPER3D_STATE_SYNC', state: next });
    }
  }, [isRoomHost, localPlayerId]);

  // =========================================================================
  // RENDER ACTIVE ARENA OR LOBBY
  // =========================================================================
  const firstOpponentName = Object.values(peerNames)[0] ?? null;

  return (
    <>
      {/* 1. WALL SNIPER 3D ARENA */}
      {sniper3dMatch && activeGame === 'sniper3d' ? (
        <WallSniper3DArena
          match={sniper3dMatch}
          positionsOverrideRef={sniper3dPositionsRef}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onReconnect={peer.reconnect}
          onExit={handleExitToLobby}
          onSwitchGame={handleSwitchGame}
          onLocalMove={handleSniper3DLocalMove}
          onRequestFire={handleSniper3DRequestFire}
          onSkipReposition={handleSniper3DSkipReposition}
          onAskForTurn={handleAskForTurn}
          onPlayAITurn={() => handlePlayAITurn('sniper3d')}
          onRematch={handleSniper3DRematch}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onOpenChatDrawer={() => {
            setChatOpen(true);
            setUnreadCount(0);
          }}
        />
      ) : cricketMatch && activeGame === 'cricket' ? (
        cricketMatch.phase === 'TOSS' ? (
          <TossScreen
            match={cricketMatch}
            localSide={localSide}
            localPlayerId={localPlayerId}
            connectionStatus={peer.status}
            muted={muted}
            onToggleMute={() => setMuted((m) => !m)}
            onReconnect={peer.reconnect}
            onExit={handleExitToLobby}
            onSwitchGame={handleSwitchGame}
            onGuestCall={(call) => {
              if (cricketMatch.mode === 'online' && !isRoomHost) {
                sendMessageRef.current({
                  type: 'TOSS_CALL',
                  call,
                  playerId: localPlayerId,
                });
              } else {
                const next: MatchState = {
                  ...cricketMatch,
                  toss: {
                    ...cricketMatch.toss,
                    stage: 'READY_TO_FLIP',
                    guestCall: call,
                  },
                };
                setCricketMatch(next);
                if (cricketMatch.mode === 'online') {
                  sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
                }
              }
            }}
            onHostFlip={handleCricketHostFlip}
            onWinnerChoose={(firstBatterSide) => {
              if (cricketMatch.mode === 'online' && !isRoomHost) {
                sendMessageRef.current({
                  type: 'TOSS_DECISION',
                  firstBatterSide,
                  playerId: localPlayerId,
                });
                return;
              }
              const roles =
                cricketMatch.teamMode === '2v2' && cricketMatch.teamPlayers
                  ? assign2v2InningsPlayers(
                      cricketMatch.teamPlayers,
                      firstBatterSide
                    )
                  : undefined;
              const next: MatchState = {
                ...cricketMatch,
                phase: 'PLAYING',
                battingSide: firstBatterSide,
                strikerId: roles?.strikerId ?? cricketMatch.strikerId,
                nonStrikerId: roles?.nonStrikerId ?? cricketMatch.nonStrikerId,
                activeBowlerId: roles?.activeBowlerId ?? cricketMatch.activeBowlerId,
                toss: { ...cricketMatch.toss, firstBatterSide },
              };
              setCricketMatch(next);
              if (cricketMatch.mode === 'online') {
                sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
              }
            }}
          />
        ) : (
          <>
            <MatchArena
              match={cricketMatch}
              localSide={localSide}
              localPlayerId={localPlayerId}
              isRoomHost={isRoomHost}
              localPick={localPick}
              connectionStatus={peer.status}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onReconnect={peer.reconnect}
              onExit={handleExitToLobby}
              onSwitchGame={handleSwitchGame}
              onPickNumber={(num) => {
                if (cricketMatch.phase !== 'PLAYING') return;
                soundEngine.playLock();
                setLocalPick(num);
                const myPlayer = cricketMatch.teamPlayers?.find(
                  (p) => p.id === localPlayerId
                );
                const myEffectiveSide: PlayerSide =
                  cricketMatch.teamMode === '2v2' && myPlayer
                    ? myPlayer.team === 'A'
                      ? 'host'
                      : 'guest'
                    : localSide;

                if (cricketMatch.mode === 'online' && !isRoomHost) {
                  sendMessageRef.current({
                    type: 'PICK_SUBMIT',
                    ballNumber: cricketMatch.ballLog.length + 1,
                    value: num,
                    playerId: localPlayerId,
                  });
                  return;
                }
                if (myEffectiveSide === 'host') {
                  cricketPicksRef.current.host = num;
                } else {
                  cricketPicksRef.current.guest = num;
                }
                const next: MatchState = {
                  ...cricketMatch,
                  hostLocked:
                    myEffectiveSide === 'host' ? true : cricketMatch.hostLocked,
                  guestLocked:
                    myEffectiveSide === 'guest' ? true : cricketMatch.guestLocked,
                };
                setCricketMatch(next);
                if (cricketMatch.mode === 'online') {
                  sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
                }
              }}
              onToggleBatForAI={(enabled) => {
                if (cricketMatch.mode === 'online' && !isRoomHost) {
                  sendMessageRef.current({
                    type: 'CRICKET_BAT_FOR_AI',
                    playerId: localPlayerId,
                    enabled,
                  });
                } else {
                  const next = { ...cricketMatch, batForAITakeover: enabled };
                  setCricketMatch(next);
                  if (cricketMatch.mode === 'online') {
                    sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
                  }
                }
              }}
              onToggleBowlForAI={(enabled) => {
                if (cricketMatch.mode === 'online' && !isRoomHost) {
                  sendMessageRef.current({
                    type: 'CRICKET_BOWL_FOR_AI',
                    playerId: localPlayerId,
                    enabled,
                  });
                } else {
                  const next = { ...cricketMatch, bowlForAITakeover: enabled };
                  setCricketMatch(next);
                  if (cricketMatch.mode === 'online') {
                    sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
                  }
                }
              }}
              onAskForTurn={handleAskForTurn}
              askPending={askPending}
              onStartNextInnings={() => {
                if (cricketMatch.mode === 'online' && !isRoomHost) {
                  sendMessageRef.current({ type: 'START_NEXT_INNINGS' });
                  return;
                }
                cricketPicksRef.current = { host: null, guest: null };
                setLocalPick(null);
                const next = transitionToNextInnings(cricketMatch);
                setCricketMatch(next);
                if (cricketMatch.mode === 'online') {
                  sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
                }
              }}
              messages={messages}
              unreadCount={unreadCount}
              floatingBubble={floatingBubble}
              onSendChat={handleSendChat}
              onOpenChatDrawer={() => {
                setChatOpen(true);
                setUnreadCount(0);
              }}
            />

            {cricketMatch.phase === 'MATCH_OVER' && (
              <PostMatchModal
                match={cricketMatch}
                localSide={localSide}
                localPlayerId={localPlayerId}
                onPlayAgain={() => {
                  if (cricketMatch.mode === 'solo') {
                    cricketPicksRef.current = { host: null, guest: null };
                    setLocalPick(null);
                    setCricketMatch(createRematchState(cricketMatch));
                    return;
                  }
                  if (!isRoomHost) {
                    sendMessageRef.current({
                      type: 'REMATCH_READY',
                      side: localSide,
                      playerId: localPlayerId,
                    });
                    return;
                  }
                  const readyIds = Array.from(
                    new Set([...(cricketMatch.rematchReadyIds ?? []), localPlayerId])
                  );
                  const humans =
                    cricketMatch.teamMode === '2v2' && cricketMatch.teamPlayers
                      ? cricketMatch.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                      : ['host', ...Object.keys(peerNames).slice(0, 1)];
                  if (humans.every((id) => readyIds.includes(id))) {
                    cricketPicksRef.current = { host: null, guest: null };
                    setLocalPick(null);
                    const fresh = createRematchState(cricketMatch);
                    setCricketMatch(fresh);
                    sendMessageRef.current({ type: 'REMATCH_START', state: fresh });
                  } else {
                    const next = {
                      ...cricketMatch,
                      rematchReadyIds: readyIds,
                      hostRematchReady: true,
                    };
                    setCricketMatch(next);
                    sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: next });
                  }
                }}
                onExitLobby={handleExitToLobby}
              />
            )}
          </>
        )
      ) : soccerMatch && activeGame === 'soccer' ? (
        <FlickSoccerArena
          match={soccerMatch}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onReconnect={peer.reconnect}
          onExit={handleExitToLobby}
          onSwitchGame={handleSwitchGame}
          incomingShot={incomingSoccerShot}
          onClearIncomingShot={() => setIncomingSoccerShot(null)}
          onLocalShotFired={(shotId, puckIndex, vx, vy) => {
            const curr = soccerMatchRef.current;
            if (!curr) return;
            const next = { ...curr, phase: 'SIMULATING' as const, shotCount: shotId };
            setSoccerMatch(next);
            if (curr.mode === 'online') {
              sendMessageRef.current({
                type: 'SOCCER_SHOT',
                shotId,
                shooterSide: curr.turnSide,
                shooterId: localPlayerId,
                puckIndex,
                vx,
                vy,
              });
            }
          }}
          onShotResolved={({ shotId, pucks, ball, goalScoredBy }) => {
            const curr = soccerMatchRef.current;
            if (!curr) return;
            const nextHostScore = curr.hostScore + (goalScoredBy === 'host' ? 1 : 0);
            const nextGuestScore = curr.guestScore + (goalScoredBy === 'guest' ? 1 : 0);
            const isOver =
              nextHostScore >= curr.targetGoals || nextGuestScore >= curr.targetGoals;
            const winnerSide: PlayerSide | null = isOver
              ? nextHostScore >= curr.targetGoals
                ? 'host'
                : 'guest'
              : null;

            const is2v2 = curr.teamMode === '2v2' && Boolean(curr.teamPlayers);
            const nextSlot = is2v2 ? (curr.turnSlotIndex + 1) % 4 : curr.turnSlotIndex;
            const nextTurnSide: PlayerSide = is2v2
              ? getTurnSideForSlot(nextSlot)
              : curr.turnSide === 'host'
                ? 'guest'
                : 'host';
            const nextPlayer = is2v2
              ? getPlayerAtTurnSlot(curr.teamPlayers, nextSlot)
              : undefined;

            if (goalScoredBy) {
              soundEngine.playGoalCheer();
              const goalState: SoccerMatchState = {
                ...curr,
                hostScore: nextHostScore,
                guestScore: nextGuestScore,
                shotCount: shotId,
                pucks,
                ball,
                lastGoalBy: goalScoredBy,
                winnerSide,
                phase: isOver ? 'MATCH_OVER' : 'GOAL_CELEBRATION',
                aiTakeoverPlayerId: null,
              };
              setSoccerMatch(goalState);
              if (curr.mode === 'online') {
                sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: goalState });
              }
              if (!isOver) {
                registerTimeout(() => {
                  const latest = soccerMatchRef.current;
                  if (!latest || latest.phase !== 'GOAL_CELEBRATION') return;
                  const kickoff = createKickoffFormation();
                  const concededSide: PlayerSide =
                    goalScoredBy === 'host' ? 'guest' : 'host';
                  const kickSlot = is2v2
                    ? advanceTurnSlotToSide(latest.turnSlotIndex, concededSide)
                    : latest.turnSlotIndex;
                  const kickPlayer = is2v2
                    ? getPlayerAtTurnSlot(latest.teamPlayers, kickSlot)
                    : undefined;
                  const resetState: SoccerMatchState = {
                    ...latest,
                    phase: 'AIMING',
                    turnSide: concededSide,
                    turnSlotIndex: kickSlot,
                    activeTurnPlayerId: kickPlayer?.id,
                    pucks: kickoff.pucks,
                    ball: kickoff.ball,
                  };
                  soundEngine.playWhistle();
                  setSoccerMatch(resetState);
                  if (latest.mode === 'online') {
                    sendMessageRef.current({
                      type: 'SOCCER_STATE_SYNC',
                      state: resetState,
                    });
                  }
                }, 1600);
              }
            } else {
              const nextState: SoccerMatchState = {
                ...curr,
                phase: 'AIMING',
                shotCount: shotId,
                turnSide: nextTurnSide,
                turnSlotIndex: nextSlot,
                activeTurnPlayerId: nextPlayer?.id,
                aiTakeoverPlayerId: null,
                pucks,
                ball,
              };
              setSoccerMatch(nextState);
              if (curr.mode === 'online') {
                sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: nextState });
              }
            }
          }}
          onTurnTimeout={() => {
            const curr = soccerMatchRef.current;
            if (!curr || curr.phase !== 'AIMING') return;
            const is2v2 = curr.teamMode === '2v2' && Boolean(curr.teamPlayers);
            const nextSlot = is2v2 ? (curr.turnSlotIndex + 1) % 4 : curr.turnSlotIndex;
            const nextSide: PlayerSide = is2v2
              ? getTurnSideForSlot(nextSlot)
              : curr.turnSide === 'host'
                ? 'guest'
                : 'host';
            const nextPlayer = is2v2
              ? getPlayerAtTurnSlot(curr.teamPlayers, nextSlot)
              : undefined;
            const nextState: SoccerMatchState = {
              ...curr,
              turnSide: nextSide,
              turnSlotIndex: nextSlot,
              activeTurnPlayerId: nextPlayer?.id,
              aiTakeoverPlayerId: null,
            };
            setSoccerMatch(nextState);
            if (curr.mode === 'online') {
              sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: nextState });
            }
          }}
          onRematch={() => {
            if (soccerMatch.mode === 'solo') {
              setSoccerMatch(
                createInitialSoccerState({
                  mode: 'solo',
                  teamMode: soccerMatch.teamMode,
                  aiDifficulty: soccerMatch.aiDifficulty,
                  targetGoals: soccerMatch.targetGoals,
                  hostName: playerName || 'Player 1',
                  guestName: soccerMatch.guestName,
                })
              );
              return;
            }
            if (!isRoomHost) {
              sendMessageRef.current({
                type: 'SOCCER_REMATCH_READY',
                side: localSide,
                playerId: localPlayerId,
              });
              return;
            }
            const readyIds = Array.from(
              new Set([...(soccerMatch.rematchReadyIds ?? []), localPlayerId])
            );
            const humans =
              soccerMatch.teamMode === '2v2' && soccerMatch.teamPlayers
                ? soccerMatch.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNames).slice(0, 1)];
            if (humans.every((id) => readyIds.includes(id))) {
              const fresh = createInitialSoccerState({
                mode: 'online',
                teamMode: soccerMatch.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: soccerMatch.aiDifficulty,
                targetGoals: soccerMatch.targetGoals,
                hostName: playerName || 'Player 1',
                guestName: firstOpponentName || 'Opponent',
              });
              setSoccerMatch(fresh);
              sendMessageRef.current({ type: 'SOCCER_REMATCH_START', state: fresh });
            } else {
              const next = {
                ...soccerMatch,
                rematchReadyIds: readyIds,
                hostRematchReady: true,
              };
              setSoccerMatch(next);
              sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: next });
            }
          }}
          onAskForTurn={handleAskForTurn}
          onPlayAITurn={() => handlePlayAITurn('soccer')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => {
            setChatOpen(true);
            setUnreadCount(0);
          }}
        />
      ) : dotsMatch && activeGame === 'dots' ? (
        <DotsBoxesArena
          match={dotsMatch}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onReconnect={peer.reconnect}
          onExit={handleExitToLobby}
          onSwitchGame={handleSwitchGame}
          onDrawLine={(orientation: DotsLineOrientation, index: number, side: PlayerSide) => {
            if (dotsMatch.mode === 'online' && !isRoomHost) {
              sendMessageRef.current({
                type: 'DOTS_MOVE',
                orientation,
                index,
                side,
                playerId: localPlayerId,
                moveNumber: dotsMatch.totalMoves + 1,
              });
              return;
            }
            const res = applyDotsMove(dotsMatch, orientation, index, side);
            if (!res) return;
            if (res.capturedCount > 0) {
              soundEngine.playDotsCapture(res.capturedCount, res.nextState.bonusStreak);
            } else {
              soundEngine.playDotsLine();
            }
            setDotsMatch(res.nextState);
            if (dotsMatch.mode === 'online') {
              sendMessageRef.current({
                type: 'DOTS_STATE_SYNC',
                state: res.nextState,
              });
            }
          }}
          onRematch={() => {
            if (dotsMatch.mode === 'solo') {
              setDotsMatch(
                createInitialDotsState({
                  mode: 'solo',
                  teamMode: dotsMatch.teamMode,
                  aiDifficulty: dotsMatch.aiDifficulty,
                  gridSize: dotsMatch.gridSize,
                  hostName: playerName || 'Player 1',
                  guestName: dotsMatch.guestName,
                })
              );
              return;
            }
            if (!isRoomHost) {
              sendMessageRef.current({
                type: 'DOTS_REMATCH_READY',
                side: localSide,
                playerId: localPlayerId,
              });
              return;
            }
            const readyIds = Array.from(
              new Set([...(dotsMatch.rematchReadyIds ?? []), localPlayerId])
            );
            const humans =
              dotsMatch.teamMode === '2v2' && dotsMatch.teamPlayers
                ? dotsMatch.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNames).slice(0, 1)];
            if (humans.every((id) => readyIds.includes(id))) {
              const fresh = createInitialDotsState({
                mode: 'online',
                teamMode: dotsMatch.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: dotsMatch.aiDifficulty,
                gridSize: dotsMatch.gridSize,
                hostName: playerName || 'Player 1',
                guestName: firstOpponentName || 'Opponent',
              });
              setDotsMatch(fresh);
              sendMessageRef.current({ type: 'DOTS_REMATCH_START', state: fresh });
            } else {
              const next = {
                ...dotsMatch,
                rematchReadyIds: readyIds,
                hostRematchReady: true,
              };
              setDotsMatch(next);
              sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: next });
            }
          }}
          onAskForTurn={handleAskForTurn}
          onPlayAITurn={() => handlePlayAITurn('dots')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => {
            setChatOpen(true);
            setUnreadCount(0);
          }}
        />
      ) : bricksMatch && activeGame === 'bricks' ? (
        <WordBricksArena
          match={bricksMatch}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askPending}
          localSecret={localBricksSecret}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onReconnect={peer.reconnect}
          onExit={handleExitToLobby}
          onSwitchGame={handleSwitchGame}
          onLockSetup={(setup) => {
            setLocalBricksSecret(setup);
            const myTeam: TeamId =
              bricksMatch.teamMode === '2v2' && bricksMatch.teamPlayers
                ? bricksMatch.teamPlayers.find((p) => p.id === localPlayerId)?.team ??
                  (localSide === 'host' ? 'A' : 'B')
                : localSide === 'host'
                  ? 'A'
                  : 'B';
            if (myTeam === 'A') setBricksTeamASecret(setup);
            else setBricksTeamBSecret(setup);

            if (bricksMatch.mode === 'online' && !isRoomHost) {
              sendMessageRef.current({
                type: 'BRICKS_TEAM_SECRET_SYNC',
                team: myTeam,
                secret: setup,
              });
              return;
            }
            const nextHostReady = myTeam === 'A' ? true : bricksMatch.hostReady;
            const nextGuestReady = myTeam === 'B' ? true : bricksMatch.guestReady;
            const next: BricksMatchState = {
              ...bricksMatch,
              hostReady: nextHostReady,
              guestReady: nextGuestReady,
              phase: nextHostReady && nextGuestReady ? 'PLAYING' : bricksMatch.phase,
            };
            setBricksMatch(next);
            if (bricksMatch.mode === 'online') {
              sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
            }
          }}
          onSmashBrick={(brickIndex, side) => {
            if (bricksMatch.mode === 'online' && !isRoomHost) {
              sendMessageRef.current({
                type: 'BRICKS_SMASH_REQUEST',
                attackerSide: side,
                attackerId: localPlayerId,
                brickIndex,
                seq: (bricksMatch.lastAction?.seq ?? 0) + 1,
              });
              return;
            }
            const defenderSecret =
              side === 'host' ? bricksTeamBSecretRef.current : bricksTeamASecretRef.current;
            if (!defenderSecret) return;
            const revealed =
              side === 'host'
                ? bricksMatch.guestRevealedSlots
                : bricksMatch.hostRevealedSlots;
            const evalRes = evaluateSmashAgainstSecret(
              defenderSecret,
              brickIndex,
              revealed
            );
            if (evalRes.hit) soundEngine.playLetterFound();
            else soundEngine.playBrickSmash();
            const next = applyBricksSmashResult(bricksMatch, {
              attackerSide: side,
              brickIndex,
              hit: evalRes.hit,
              letter: evalRes.letter,
              letterIndex: evalRes.letterIndex,
              isVictory: evalRes.isVictory,
              defenderSecretWord: evalRes.isVictory ? defenderSecret.word : undefined,
              defenderPlacements: evalRes.isVictory
                ? defenderSecret.placements
                : undefined,
              seq: (bricksMatch.lastAction?.seq ?? 0) + 1,
            });
            setBricksMatch(next);
            if (bricksMatch.mode === 'online') {
              sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
            }
          }}
          onGuessWord={(guess, side) => {
            if (bricksMatch.mode === 'online' && !isRoomHost) {
              sendMessageRef.current({
                type: 'BRICKS_GUESS_REQUEST',
                attackerSide: side,
                attackerId: localPlayerId,
                guess,
                seq: (bricksMatch.lastAction?.seq ?? 0) + 1,
              });
              return;
            }
            const defenderSecret =
              side === 'host' ? bricksTeamBSecretRef.current : bricksTeamASecretRef.current;
            if (!defenderSecret) return;
            const correct =
              guess.trim().toUpperCase() === defenderSecret.word.toUpperCase();
            if (correct) soundEngine.playVictory();
            else soundEngine.playWrongGuess();
            const next = applyBricksGuessResult(bricksMatch, {
              attackerSide: side,
              guess: guess.trim().toUpperCase(),
              correct,
              defenderSecretWord: correct ? defenderSecret.word : undefined,
              defenderPlacements: correct ? defenderSecret.placements : undefined,
              seq: (bricksMatch.lastAction?.seq ?? 0) + 1,
            });
            setBricksMatch(next);
            if (bricksMatch.mode === 'online') {
              sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
            }
          }}
          onRematch={() => {
            if (bricksMatch.mode === 'solo') {
              setLocalBricksSecret(null);
              setBricksTeamASecret(null);
              const fresh = createInitialBricksState({
                mode: 'solo',
                teamMode: bricksMatch.teamMode,
                aiDifficulty: bricksMatch.aiDifficulty,
                wordLength: bricksMatch.wordLength,
                wordRule: bricksMatch.wordRule,
                hostName: playerName || 'Player 1',
                guestName: bricksMatch.guestName,
              });
              if (fresh.guestReady) {
                setBricksTeamBSecret(createAISecretSetup(bricksMatch.wordLength));
              }
              setBricksMatch(fresh);
              return;
            }
            if (!isRoomHost) {
              sendMessageRef.current({
                type: 'BRICKS_REMATCH_READY',
                side: localSide,
                playerId: localPlayerId,
              });
              return;
            }
            const readyIds = Array.from(
              new Set([...(bricksMatch.rematchReadyIds ?? []), localPlayerId])
            );
            const humans =
              bricksMatch.teamMode === '2v2' && bricksMatch.teamPlayers
                ? bricksMatch.teamPlayers.filter((p) => !p.isAI).map((p) => p.id)
                : ['host', ...Object.keys(peerNames).slice(0, 1)];
            if (humans.every((id) => readyIds.includes(id))) {
              setLocalBricksSecret(null);
              setBricksTeamASecret(null);
              setBricksTeamBSecret(null);
              const fresh = createInitialBricksState({
                mode: 'online',
                teamMode: bricksMatch.teamMode,
                teamSlots: cricketSlots,
                aiDifficulty: bricksMatch.aiDifficulty,
                wordLength: bricksMatch.wordLength,
                wordRule: bricksMatch.wordRule,
                hostName: playerName || 'Player 1',
                guestName: firstOpponentName || 'Opponent',
              });
              if (fresh.guestReady) {
                setBricksTeamBSecret(createAISecretSetup(bricksMatch.wordLength));
              }
              if (fresh.hostReady) {
                setBricksTeamASecret(createAISecretSetup(bricksMatch.wordLength));
              }
              setBricksMatch(fresh);
              sendMessageRef.current({ type: 'BRICKS_REMATCH_START', state: fresh });
            } else {
              const next = {
                ...bricksMatch,
                rematchReadyIds: readyIds,
                hostRematchReady: true,
              };
              setBricksMatch(next);
              sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: next });
            }
          }}
          onAskForTurn={handleAskForTurn}
          onPlayAITurn={() => handlePlayAITurn('bricks')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => {
            setChatOpen(true);
            setUnreadCount(0);
          }}
        />
      ) : ludoMatch && activeGame === 'ludo' ? (
        <LudoArena
          match={ludoMatch}
          localPlayerId={localPlayerId}
          isAuthority={ludoMatch.mode === 'solo' || isRoomHost}
          askPending={askPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onReconnect={peer.reconnect}
          onExit={handleExitToLobby}
          onSwitchGame={handleSwitchGame}
          onRollDice={handleLudoRollDice}
          onMoveToken={handleLudoMoveToken}
          onAutoAdvanceTurn={handleLudoAutoAdvance}
          onRematch={() => {
            if (ludoMatch.mode === 'solo') {
              setLudoMatch(
                createInitialLudoState({
                  mode: 'solo',
                  ludoMode: ludoMatch.ludoMode,
                  hostName: playerName || 'Player 1',
                  aiDifficulty: ludoMatch.aiDifficulty,
                  playerCount: ludoMatch.playerCount,
                  tokensPerPlayer: ludoMatch.tokensPerPlayer,
                  roster: buildRoomRoster(
                    [{ id: 'host', name: playerName || 'Player 1', isHost: true }],
                    ludoMatch.playerCount
                  ),
                })
              );
              return;
            }
            if (!isRoomHost) {
              sendMessageRef.current({
                type: 'LUDO_REMATCH_READY',
                playerId: localPlayerId,
              });
              return;
            }
            const readyIds = Array.from(
              new Set([...ludoMatch.rematchReadyIds, localPlayerId])
            );
            const humans = ludoMatch.seats
              .filter((s) => !s.isAI)
              .map((s) => s.playerId);
            if (humans.every((id) => readyIds.includes(id))) {
              const fresh = createInitialLudoState({
                mode: 'online',
                ludoMode: ludoMatch.ludoMode,
                teamSlots: cricketSlots,
                hostName: playerName || 'Host',
                aiDifficulty: ludoMatch.aiDifficulty,
                playerCount: ludoMatch.playerCount,
                tokensPerPlayer: ludoMatch.tokensPerPlayer,
                roster: roomRoster,
              });
              setLudoMatch(fresh);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: fresh });
            } else {
              const next = { ...ludoMatch, rematchReadyIds: readyIds };
              setLudoMatch(next);
              sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
            }
          }}
          onAskForTurn={handleAskForTurn}
          onPlayAITurn={() => handlePlayAITurn('ludo')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => {
            setChatOpen(true);
            setUnreadCount(0);
          }}
        />
      ) : (
        <LobbyScreen
          activeGame={activeGame}
          onSwitchGame={handleSwitchGame}
          playerName={playerName}
          onSaveName={handleSaveName}
          muted={muted}
          onToggleMute={() => setMuted((m) => !m)}
          onlineMode={onlineMode}
          setOnlineMode={setOnlineMode}
          roomCode={peer.roomCode}
          joinCodeInput={joinCodeInput}
          setJoinCodeInput={setJoinCodeInput}
          connectionStatus={peer.status}
          joinStage={peer.joinStage}
          connectionError={peer.error}
          opponentName={firstOpponentName}
          connectedPeersCount={peer.connectedPeersCount}
          roomRoster={roomRoster}
          localPlayerId={localPlayerId}
          cricketTeamMode={cricketTeamMode}
          onChangeCricketTeamMode={(m) => {
            setCricketTeamMode(m);
            if (peer.role === 'host') {
              settingsRef.current.cricketTeamMode = m;
              broadcastSettingsUpdate();
            }
          }}
          soccerTeamMode={soccerTeamMode}
          onChangeSoccerTeamMode={(m) => {
            setSoccerTeamMode(m);
            if (peer.role === 'host') {
              settingsRef.current.soccerTeamMode = m;
              broadcastSettingsUpdate();
            }
          }}
          dotsTeamMode={dotsTeamMode}
          onChangeDotsTeamMode={(m) => {
            setDotsTeamMode(m);
            if (peer.role === 'host') {
              settingsRef.current.dotsTeamMode = m;
              broadcastSettingsUpdate();
            }
          }}
          bricksTeamMode={bricksTeamMode}
          onChangeBricksTeamMode={(m) => {
            setBricksTeamMode(m);
            if (peer.role === 'host') {
              settingsRef.current.bricksTeamMode = m;
              broadcastSettingsUpdate();
            }
          }}
          ludoMode={ludoMode}
          onChangeLudoMode={(m) => {
            setLudoMode(m);
            if (peer.role === 'host') {
              settingsRef.current.ludoMode = m;
              broadcastSettingsUpdate();
            }
          }}
          sniper3dTeamMode={sniper3dTeamMode}
          onChangeSniper3dTeamMode={(m) => {
            setSniper3dTeamMode(m);
            if (peer.role === 'host') {
              settingsRef.current.sniper3dTeamMode = m;
              broadcastSettingsUpdate();
            }
          }}
          cricketSlots={cricketSlots}
          onTapCricketSlot={handleTapCricketSlot}
          pendingSwapRequest={pendingSwapRequest}
          onRespondSwapRequest={handleRespondSwapRequest}
          swapStatusBanner={swapStatusBanner}
          matchFormat={matchFormat}
          onChangeFormat={(f) => {
            setMatchFormat(f);
            if (peer.role === 'host') {
              settingsRef.current.matchFormat = f;
              broadcastSettingsUpdate();
            }
          }}
          maxWickets={maxWickets}
          onChangeWickets={(w) => {
            setMaxWickets(w);
            if (peer.role === 'host') {
              settingsRef.current.maxWickets = w;
              broadcastSettingsUpdate();
            }
          }}
          maxOvers={maxOvers}
          onChangeOvers={(o) => {
            setMaxOvers(o);
            if (peer.role === 'host') {
              settingsRef.current.maxOvers = o;
              broadcastSettingsUpdate();
            }
          }}
          soccerTargetGoals={soccerTargetGoals}
          onChangeSoccerGoals={(g) => {
            setSoccerTargetGoals(g);
            if (peer.role === 'host') {
              settingsRef.current.soccerTargetGoals = g;
              broadcastSettingsUpdate();
            }
          }}
          dotsGridSize={dotsGridSize}
          onChangeDotsGridSize={(g) => {
            setDotsGridSize(g);
            if (peer.role === 'host') {
              settingsRef.current.dotsGridSize = g;
              broadcastSettingsUpdate();
            }
          }}
          bricksWordLength={bricksWordLength}
          onChangeBricksWordLength={(len) => {
            setBricksWordLength(len);
            if (peer.role === 'host') {
              settingsRef.current.bricksWordLength = len;
              broadcastSettingsUpdate();
            }
          }}
          bricksWordRule={bricksWordRule}
          onChangeBricksWordRule={(rule) => {
            setBricksWordRule(rule);
            if (peer.role === 'host') {
              settingsRef.current.bricksWordRule = rule;
              broadcastSettingsUpdate();
            }
          }}
          ludoPlayerCount={ludoPlayerCount}
          onChangeLudoPlayerCount={(c) => {
            setLudoPlayerCount(c);
            if (peer.role === 'host') {
              settingsRef.current.ludoPlayerCount = c;
              broadcastSettingsUpdate();
            }
          }}
          ludoTokensPerPlayer={ludoTokensPerPlayer}
          onChangeLudoTokensPerPlayer={(c) => {
            setLudoTokensPerPlayer(c);
            if (peer.role === 'host') {
              settingsRef.current.ludoTokensPerPlayer = c;
              broadcastSettingsUpdate();
            }
          }}
          onCreateRoom={() => {
            setPeerNames({});
            setCricketSlots(createDefaultCricketSlots(playerName || 'Host'));
            setOnlineMode('create');
            peer.createRoom();
          }}
          onJoinRoom={() => {
            setPeerNames({});
            peer.joinRoom(joinCodeInput);
          }}
          onReconnect={peer.reconnect}
          onLeaveRoom={() => {
            peer.cleanupPeer();
            setOnlineMode('none');
            setPeerNames({});
            setCricketSlots(createDefaultCricketSlots(playerName || 'Host'));
          }}
          onStartOnlineMatch={() => {
            if (peer.role !== 'host') return;
            clearAllGameTimers();
            createMatchForGame(activeGame, 'online');

            // Build & send synchronous initial state to guests
            const s = settingsRef.current;
            const hostLabel = playerNameRef.current || 'Player 1';
            const firstGuest = Object.entries(peerNamesRef.current)[0];
            const guestPeerId = firstGuest?.[0] ?? null;
            const guestLabel = firstGuest?.[1] || 'Opponent';

            let cState: MatchState | null = null;
            let sState: SoccerMatchState | null = null;
            let dState: DotsMatchState | null = null;
            let bState: BricksMatchState | null = null;
            let lState: LudoMatchState | null = null;
            let snState: Sniper3DMatchState | null = null;

            if (activeGame === 'cricket') {
              cState = createInitialMatchState({
                mode: 'online',
                teamMode: s.cricketTeamMode,
                cricketSlots: cricketSlotsRef.current,
                format: s.matchFormat,
                maxWickets: s.maxWickets,
                maxOvers: s.maxOvers,
                aiDifficulty: s.aiDifficulty,
                hostName: hostLabel,
                guestName: guestLabel,
                phase: 'TOSS',
              });
              setCricketMatch(cState);
            } else if (activeGame === 'soccer') {
              sState = createInitialSoccerState({
                mode: 'online',
                teamMode: s.soccerTeamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: s.aiDifficulty,
                targetGoals: s.soccerTargetGoals,
                hostName: hostLabel,
                guestName: guestLabel,
              });
              setSoccerMatch(sState);
            } else if (activeGame === 'dots') {
              dState = createInitialDotsState({
                mode: 'online',
                teamMode: s.dotsTeamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: s.aiDifficulty,
                gridSize: s.dotsGridSize,
                hostName: hostLabel,
                guestName: guestLabel,
              });
              setDotsMatch(dState);
            } else if (activeGame === 'bricks') {
              bState = createInitialBricksState({
                mode: 'online',
                teamMode: s.bricksTeamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: s.aiDifficulty,
                wordLength: s.bricksWordLength,
                wordRule: s.bricksWordRule,
                hostName: hostLabel,
                guestName: guestLabel,
              });
              if (bState.guestReady) setBricksTeamBSecret(createAISecretSetup(s.bricksWordLength));
              if (bState.hostReady) setBricksTeamASecret(createAISecretSetup(s.bricksWordLength));
              setBricksMatch(bState);
            } else if (activeGame === 'ludo') {
              lState = createInitialLudoState({
                mode: 'online',
                ludoMode: s.ludoMode,
                teamSlots: cricketSlotsRef.current,
                hostName: hostLabel,
                aiDifficulty: s.aiDifficulty,
                playerCount: s.ludoPlayerCount,
                tokensPerPlayer: s.ludoTokensPerPlayer,
                roster: roomRoster,
              });
              setLudoMatch(lState);
            } else if (activeGame === 'sniper3d') {
              snState = createInitialSniper3DState({
                mode: 'online',
                teamMode: s.sniper3dTeamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: s.aiDifficulty,
                hostName: hostLabel,
                guestName: guestLabel,
                guestPeerId,
              });
              const pMap: Record<string, { x: number; z: number; yaw: number }> = {};
              snState.soldiers.forEach((sol) => {
                pMap[sol.id] = { x: sol.x, z: sol.z, yaw: sol.yaw };
              });
              sniper3dPositionsRef.current = pMap;
              setSniper3dMatch(snState);
            }

            sendMessageRef.current({
              type: 'SWITCH_GAME',
              game: activeGame,
              cricketState: cState,
              soccerState: sState,
              dotsState: dState,
              bricksState: bState,
              ludoState: lState,
              sniper3dState: snState,
            });
          }}
          aiDifficulty={aiDifficulty}
          onChangeAiDifficulty={setAiDifficulty}
          onStartSoloMatch={() => {
            clearAllGameTimers();
            createMatchForGame(activeGame, 'solo');
          }}
          onMeasureLiveRoomPings={peer.measureLiveRoomPings}
        />
      )}

      {/* Live Match Chat Drawer */}
      <ChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        messages={messages}
        localSide={localSide}
        localPlayerId={localPlayerId}
        activeGame={activeGame}
        onSendMessage={handleSendChat}
      />

      {/* Universal 2v2 Turn Handover Request Modal */}
      <TurnHandoverModal
        request={pendingHandoverRequest}
        onRespond={handleRespondHandover}
      />
    </>
  );
}

export default App;
