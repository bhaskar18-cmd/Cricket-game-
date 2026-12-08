import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatDrawer } from './components/ChatDrawer';
import { DotsBoxesArena } from './components/DotsBoxesArena';
import { FlickSoccerArena, IncomingSoccerShot } from './components/FlickSoccerArena';
import { LobbyScreen } from './components/LobbyScreen';
import { LudoArena } from './components/LudoArena';
import { MatchArena } from './components/MatchArena';
import { PostMatchModal } from './components/PostMatchModal';
import { TossScreen } from './components/TossScreen';
import { TurnHandoverModal } from './components/TeamTurnBanner';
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
  SoccerBall,
  SoccerMatchState,
  SoccerPhase,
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
  TOTAL_BRICKS,
} from './utils/bricksEngine';
import { applyDotsMove, createInitialDotsState } from './utils/dotsEngine';
import {
  assign2v2InningsPlayers,
  createDefaultCricketSlots,
  createInitialMatchState,
  createRematchState,
  getEffectiveLimits,
  getLocalCricketSide,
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
import { createInitialSoccerState, createKickoffFormation } from './utils/soccerPhysics';
import { soundEngine } from './utils/sound';
import {
  advanceTurnSlotToSide,
  getLocalTeamSide,
  getPlayerAtTurnSlot,
  getTurnSideForSlot,
  hasHumanOnTeam,
} from './utils/teamUtils';

const NAME_STORAGE_KEY = 'hcp_player_name';

function getStoredPlayerName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export default function App() {
  const [playerName, setPlayerName] = useState<string>(() => getStoredPlayerName());
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());

  // Shared 5-in-1 Active Game & Lobby setup state
  const [activeGame, setActiveGame] = useState<ActiveGame>('cricket');
  const [onlineMode, setOnlineMode] = useState<'none' | 'create' | 'join'>('none');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [cricketTeamMode, setCricketTeamMode] = useState<CricketTeamMode>('1v1');
  const [soccerTeamMode, setSoccerTeamMode] = useState<GameTeamMode>('1v1');
  const [dotsTeamMode, setDotsTeamMode] = useState<GameTeamMode>('1v1');
  const [bricksTeamMode, setBricksTeamMode] = useState<GameTeamMode>('1v1');
  const [ludoMode, setLudoMode] = useState<LudoMode>('ffa');
  const [cricketSlots, setCricketSlots] = useState<CricketLobbySlot[]>(() =>
    createDefaultCricketSlots(getStoredPlayerName() || 'Host')
  );
  const [pendingSwapRequest, setPendingSwapRequest] = useState<CricketSwapRequest | null>(null);
  const [swapStatusBanner, setSwapStatusBanner] = useState<string | null>(null);
  const [pendingHandoverRequest, setPendingHandoverRequest] =
    useState<TurnHandoverRequest | null>(null);
  const [askTurnPending, setAskTurnPending] = useState<boolean>(false);
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('unlimited');
  const [maxWickets, setMaxWickets] = useState<WicketOption>(3);
  const [maxOvers, setMaxOvers] = useState<OversOption>(5);
  const [soccerTargetGoals, setSoccerTargetGoals] = useState<SoccerTargetGoals>(3);
  const [dotsGridSize, setDotsGridSize] = useState<DotsGridSize>(5);
  const [bricksWordLength, setBricksWordLength] = useState<WordLength>(5);
  const [bricksWordRule, setBricksWordRule] = useState<WordRuleMode>('dictionary');
  const [ludoPlayerCount, setLudoPlayerCount] = useState<LudoPlayerCount>(4);
  const [ludoTokensPerPlayer, setLudoTokensPerPlayer] = useState<LudoTokensPerPlayer>(4);
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('pro');
  const [opponentName, setOpponentName] = useState<string | null>(null);
  const [roomRoster, setRoomRoster] = useState<RoomPlayer[]>([]);

  // Active Match & Interaction State (Hand Cricket + Flick Soccer + Dots & Boxes + Word Bricks + Ludo)
  const [match, setMatch] = useState<MatchState | null>(null);
  const [localPick, setLocalPick] = useState<HandNumber | null>(null);
  const [soccerMatch, setSoccerMatch] = useState<SoccerMatchState | null>(null);
  const [incomingSoccerShot, setIncomingSoccerShot] = useState<IncomingSoccerShot | null>(null);
  const [dotsMatch, setDotsMatch] = useState<DotsMatchState | null>(null);
  const [bricksMatch, setBricksMatch] = useState<BricksMatchState | null>(null);
  const [localBricksSecret, setLocalBricksSecret] = useState<BricksSecretSetup | null>(null);
  const [ludoMatch, setLudoMatch] = useState<LudoMatchState | null>(null);

  // Live Chat State (shared seamlessly across all 5 games)
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [chatDrawerOpen, setChatDrawerOpen] = useState<boolean>(false);
  const [floatingBubble, setFloatingBubble] = useState<ChatMessage | null>(null);

  // Refs for async timers, stable callbacks, & authoritative Host pick storage
  const activeGameRef = useRef<ActiveGame>(activeGame);
  const cricketTeamModeRef = useRef<CricketTeamMode>(cricketTeamMode);
  const soccerTeamModeRef = useRef<GameTeamMode>(soccerTeamMode);
  const dotsTeamModeRef = useRef<GameTeamMode>(dotsTeamMode);
  const bricksTeamModeRef = useRef<GameTeamMode>(bricksTeamMode);
  const ludoModeRef = useRef<LudoMode>(ludoMode);
  const cricketSlotsRef = useRef<CricketLobbySlot[]>(cricketSlots);
  const pendingHostSwapsRef = useRef<Map<string, CricketSwapRequest>>(new Map());
  const pendingHostHandoversRef = useRef<Map<string, TurnHandoverRequest>>(new Map());
  const matchRef = useRef<MatchState | null>(null);
  const soccerMatchRef = useRef<SoccerMatchState | null>(null);
  const dotsMatchRef = useRef<DotsMatchState | null>(null);
  const bricksMatchRef = useRef<BricksMatchState | null>(null);
  const ludoMatchRef = useRef<LudoMatchState | null>(null);
  const lastLudoSoundSeqRef = useRef<number>(0);
  const localBricksSecretRef = useRef<BricksSecretSetup | null>(null);
  const aiTeamASecretRef = useRef<BricksSecretSetup | null>(null);
  const aiTeamBSecretRef = useRef<BricksSecretSetup | null>(null);
  const bricksSeqRef = useRef<number>(0);
  const playerNameRef = useRef<string>(playerName);
  const opponentNameRef = useRef<string | null>(opponentName);
  const humanGuestsRef = useRef<{ id: string; name: string }[]>([]);
  const roomRosterRef = useRef<RoomPlayer[]>([]);
  const matchFormatRef = useRef<MatchFormat>(matchFormat);
  const maxWicketsRef = useRef<WicketOption>(maxWickets);
  const maxOversRef = useRef<OversOption>(maxOvers);
  const soccerTargetGoalsRef = useRef<SoccerTargetGoals>(soccerTargetGoals);
  const dotsGridSizeRef = useRef<DotsGridSize>(dotsGridSize);
  const bricksWordLengthRef = useRef<WordLength>(bricksWordLength);
  const bricksWordRuleRef = useRef<WordRuleMode>(bricksWordRule);
  const ludoPlayerCountRef = useRef<LudoPlayerCount>(ludoPlayerCount);
  const ludoTokensPerPlayerRef = useRef<LudoTokensPerPlayer>(ludoTokensPerPlayer);
  const aiDifficultyRef = useRef<AIDifficulty>(aiDifficulty);
  const onlineModeRef = useRef<'none' | 'create' | 'join'>(onlineMode);
  const chatDrawerOpenRef = useRef<boolean>(chatDrawerOpen);
  const hostPickRef = useRef<{ ballNumber: number; value: HandNumber } | null>(null);
  const guestPickRef = useRef<{ ballNumber: number; value: HandNumber } | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    activeGameRef.current = activeGame;
  }, [activeGame]);

  useEffect(() => {
    cricketTeamModeRef.current = cricketTeamMode;
  }, [cricketTeamMode]);

  useEffect(() => {
    soccerTeamModeRef.current = soccerTeamMode;
  }, [soccerTeamMode]);

  useEffect(() => {
    dotsTeamModeRef.current = dotsTeamMode;
  }, [dotsTeamMode]);

  useEffect(() => {
    bricksTeamModeRef.current = bricksTeamMode;
  }, [bricksTeamMode]);

  useEffect(() => {
    ludoModeRef.current = ludoMode;
  }, [ludoMode]);

  useEffect(() => {
    cricketSlotsRef.current = cricketSlots;
  }, [cricketSlots]);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  useEffect(() => {
    soccerMatchRef.current = soccerMatch;
  }, [soccerMatch]);

  useEffect(() => {
    dotsMatchRef.current = dotsMatch;
  }, [dotsMatch]);

  useEffect(() => {
    bricksMatchRef.current = bricksMatch;
  }, [bricksMatch]);

  useEffect(() => {
    ludoMatchRef.current = ludoMatch;
  }, [ludoMatch]);

  useEffect(() => {
    localBricksSecretRef.current = localBricksSecret;
  }, [localBricksSecret]);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    opponentNameRef.current = opponentName;
  }, [opponentName]);

  useEffect(() => {
    roomRosterRef.current = roomRoster;
  }, [roomRoster]);

  useEffect(() => {
    matchFormatRef.current = matchFormat;
  }, [matchFormat]);

  useEffect(() => {
    maxWicketsRef.current = maxWickets;
  }, [maxWickets]);

  useEffect(() => {
    maxOversRef.current = maxOvers;
  }, [maxOvers]);

  useEffect(() => {
    soccerTargetGoalsRef.current = soccerTargetGoals;
  }, [soccerTargetGoals]);

  useEffect(() => {
    dotsGridSizeRef.current = dotsGridSize;
  }, [dotsGridSize]);

  useEffect(() => {
    bricksWordLengthRef.current = bricksWordLength;
  }, [bricksWordLength]);

  useEffect(() => {
    bricksWordRuleRef.current = bricksWordRule;
  }, [bricksWordRule]);

  useEffect(() => {
    ludoPlayerCountRef.current = ludoPlayerCount;
  }, [ludoPlayerCount]);

  useEffect(() => {
    ludoTokensPerPlayerRef.current = ludoTokensPerPlayer;
  }, [ludoTokensPerPlayer]);

  useEffect(() => {
    aiDifficultyRef.current = aiDifficulty;
  }, [aiDifficulty]);

  useEffect(() => {
    onlineModeRef.current = onlineMode;
  }, [onlineMode]);

  useEffect(() => {
    chatDrawerOpenRef.current = chatDrawerOpen;
    if (chatDrawerOpen) {
      setUnreadCount(0);
    }
  }, [chatDrawerOpen]);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const playBallOutcomeSound = useCallback(
    (
      nextState: MatchState,
      runsScored: number,
      isWicket: boolean,
      isDot: boolean,
      localSide: PlayerSide
    ) => {
      if (isWicket) {
        soundEngine.playWicket();
      } else if (isDot) {
        soundEngine.playDot();
      } else {
        soundEngine.playRun(runsScored);
      }

      if (nextState.phase === 'MATCH_OVER') {
        scheduleTimer(() => {
          if (nextState.winnerSide === localSide) {
            soundEngine.playVictory();
          } else if (nextState.winnerSide !== 'TIE') {
            soundEngine.playDefeat();
          } else {
            soundEngine.playFour();
          }
        }, 420);
      }
    },
    [scheduleTimer]
  );

  // Ref for sendMessage so callbacks inside handlePeerMessage can access latest function
  const sendMessageRef = useRef<(msg: PeerMessage, targetPeerId?: string) => boolean>(() => false);
  const broadcastExceptRef = useRef<(msg: PeerMessage, excludePeerId: string) => void>(() => {});
  const peerRoleRef = useRef<'host' | 'guest' | null>(null);
  const myPeerIdRef = useRef<string>('');

  const playLudoEventSound = useCallback(
    (state: LudoMatchState, myId: string) => {
      const ev = state.lastEvent;
      if (!ev || ev.seq <= lastLudoSoundSeqRef.current) return;
      lastLudoSoundSeqRef.current = ev.seq;

      switch (ev.type) {
        case 'DICE':
        case 'NO_MOVE':
        case 'FORFEIT_SIXES':
          soundEngine.playDiceRattle();
          break;
        case 'MOVE':
          soundEngine.playLudoHop();
          break;
        case 'SAFE_STAR':
          soundEngine.playLudoSafeStar();
          break;
        case 'CAPTURE':
          soundEngine.playLudoCapture();
          break;
        case 'HOME':
          soundEngine.playLudoHome();
          break;
      }

      if (state.phase === 'MATCH_OVER') {
        const mySeat = state.seats.find((s) => s.playerId === myId);
        scheduleTimer(() => {
          if (state.ludoMode === '2v2' && state.winningTeam) {
            if (mySeat?.team === state.winningTeam) {
              soundEngine.playVictory();
            } else {
              soundEngine.playDefeat();
            }
          } else if (mySeat && state.finishOrder[0] === mySeat.color) {
            soundEngine.playVictory();
          } else {
            soundEngine.playDefeat();
          }
        }, 420);
      }
    },
    [scheduleTimer]
  );

  const rebuildHostRoster = useCallback(
    (requestedCountOverride?: LudoPlayerCount): RoomPlayer[] => {
      const humanPlayers = [
        { id: 'host', name: playerNameRef.current || 'Host', isHost: true },
        ...humanGuestsRef.current.map((g) => ({
          id: g.id,
          name: g.name,
          isHost: false,
        })),
      ];
      const baseCount = requestedCountOverride ?? ludoPlayerCountRef.current;
      const effectiveCount = Math.max(
        baseCount,
        Math.min(4, humanPlayers.length)
      ) as LudoPlayerCount;
      if (effectiveCount !== ludoPlayerCountRef.current) {
        setLudoPlayerCount(effectiveCount);
      }
      const roster = buildRoomRoster(humanPlayers, effectiveCount);
      roomRosterRef.current = roster;
      setRoomRoster(roster);
      setOpponentName(humanGuestsRef.current[0]?.name || null);

      const nextCricketSlots = syncCricketSlotsWithPlayers(
        cricketSlotsRef.current,
        humanPlayers
      );
      cricketSlotsRef.current = nextCricketSlots;
      setCricketSlots(nextCricketSlots);
      return roster;
    },
    []
  );

  const triggerShakeAndCommit = useCallback(
    (
      ballNumber: number,
      hostPick: HandNumber,
      guestPick: HandNumber,
      nextState: MatchState,
      localSide: PlayerSide
    ) => {
      const current = matchRef.current;
      if (!current) return;

      const isWicket = hostPick === guestPick;
      const batterPick = current.battingSide === 'host' ? hostPick : guestPick;
      const bowlerPick = current.battingSide === 'host' ? guestPick : hostPick;
      const isDot = false;
      const runsScored = isWicket ? 0 : batterPick === 0 ? bowlerPick : batterPick;

      // Step 1: Enter 0.6s Shake Animation
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              hostLocked: true,
              guestLocked: true,
              reveal: {
                ballNumber,
                hostPick,
                guestPick,
                batterSide: prev.battingSide,
                runsScored,
                isWicket,
                isDot,
                stage: 'SHAKING',
              },
            }
          : prev
      );

      // Step 2: Reveal & Commit Authoritative Next State after 600ms
      scheduleTimer(() => {
        hostPickRef.current = null;
        guestPickRef.current = null;
        setLocalPick(null);
        setMatch(nextState);
        playBallOutcomeSound(nextState, runsScored, isWicket, isDot, localSide);
      }, 600);
    },
    [playBallOutcomeSound, scheduleTimer]
  );

  const handlePeerMessage = useCallback(
    (msg: PeerMessage, fromPeerId: string) => {
      const role = peerRoleRef.current;
      const localSide: PlayerSide = role === 'guest' ? 'guest' : 'host';
      const myId =
        role === 'host'
          ? 'host'
          : myPeerIdRef.current || fromPeerId || 'guest';

      switch (msg.type) {
        case 'HELLO': {
          const cleanOpp = msg.name.trim() || (role === 'host' ? 'Guest' : 'Host');

          if (role === 'host') {
            const guestId = msg.peerId || fromPeerId;
            const existingIdx = humanGuestsRef.current.findIndex(
              (g) => g.id === guestId
            );
            if (existingIdx >= 0) {
              humanGuestsRef.current[existingIdx] = { id: guestId, name: cleanOpp };
            } else {
              humanGuestsRef.current = [
                ...humanGuestsRef.current,
                { id: guestId, name: cleanOpp },
              ];
            }
            const roster = rebuildHostRoster();
            sendMessageRef.current({ type: 'ROSTER_UPDATE', players: roster });
            sendMessageRef.current({
              type: 'CRICKET_SLOTS_UPDATE',
              slots: cricketSlotsRef.current,
            });

            const activeCricket = matchRef.current;
            const activeSoccer = soccerMatchRef.current;
            const activeDots = dotsMatchRef.current;
            const activeBricks = bricksMatchRef.current;
            const activeLudo = ludoMatchRef.current;
            const hasActiveCricket = activeCricket !== null && activeCricket.phase !== 'LOBBY';
            const hasActiveSoccer = activeSoccer !== null;
            const hasActiveDots = activeDots !== null;
            const hasActiveBricks = activeBricks !== null;
            const hasActiveLudo = activeLudo !== null;

            if (
              hasActiveCricket ||
              hasActiveSoccer ||
              hasActiveDots ||
              hasActiveBricks ||
              hasActiveLudo
            ) {
              const firstGuestName = humanGuestsRef.current[0]?.name || cleanOpp;
              const syncedCricket = hasActiveCricket
                ? {
                    ...activeCricket,
                    guestName:
                      activeCricket.teamMode === '2v2' ? 'Team B' : firstGuestName,
                  }
                : null;
              const syncedSoccer = hasActiveSoccer
                ? {
                    ...activeSoccer,
                    guestName:
                      activeSoccer.teamMode === '2v2' ? 'Team B' : firstGuestName,
                  }
                : null;
              const syncedDots = hasActiveDots
                ? {
                    ...activeDots,
                    guestName:
                      activeDots.teamMode === '2v2' ? 'Team B' : firstGuestName,
                  }
                : null;
              const syncedBricks = hasActiveBricks
                ? {
                    ...activeBricks,
                    guestName:
                      activeBricks.teamMode === '2v2' ? 'Team B' : firstGuestName,
                  }
                : null;
              if (syncedCricket) setMatch(syncedCricket);
              if (syncedSoccer) setSoccerMatch(syncedSoccer);
              if (syncedDots) setDotsMatch(syncedDots);
              if (syncedBricks) setBricksMatch(syncedBricks);
              sendMessageRef.current(
                {
                  type: 'FULL_STATE_SYNC',
                  activeGame: activeGameRef.current,
                  players: roster,
                  cricketTeamMode: cricketTeamModeRef.current,
                  soccerTeamMode: soccerTeamModeRef.current,
                  dotsTeamMode: dotsTeamModeRef.current,
                  bricksTeamMode: bricksTeamModeRef.current,
                  ludoMode: ludoModeRef.current,
                  cricketSlots: cricketSlotsRef.current,
                  cricketState: syncedCricket,
                  soccerState: syncedSoccer,
                  dotsState: syncedDots,
                  bricksState: syncedBricks,
                  ludoState: activeLudo,
                },
                fromPeerId
              );
            } else {
              sendMessageRef.current(
                {
                  type: 'SETTINGS_UPDATE',
                  activeGame: activeGameRef.current,
                  cricketTeamMode: cricketTeamModeRef.current,
                  soccerTeamMode: soccerTeamModeRef.current,
                  dotsTeamMode: dotsTeamModeRef.current,
                  bricksTeamMode: bricksTeamModeRef.current,
                  ludoMode: ludoModeRef.current,
                  cricketSlots: cricketSlotsRef.current,
                  format: matchFormatRef.current,
                  maxWickets: maxWicketsRef.current,
                  maxOvers: maxOversRef.current,
                  soccerTargetGoals: soccerTargetGoalsRef.current,
                  dotsGridSize: dotsGridSizeRef.current,
                  bricksWordLength: bricksWordLengthRef.current,
                  bricksWordRule: bricksWordRuleRef.current,
                  ludoPlayerCount: ludoPlayerCountRef.current,
                  ludoTokensPerPlayer: ludoTokensPerPlayerRef.current,
                },
                fromPeerId
              );
            }
          } else {
            setOpponentName(cleanOpp);
          }
          break;
        }

        case 'ROSTER_UPDATE': {
          roomRosterRef.current = msg.players;
          setRoomRoster(msg.players);
          const hostEntry = msg.players.find((p) => p.isHost);
          if (hostEntry) {
            setOpponentName(hostEntry.name);
          }
          break;
        }

        case 'SETTINGS_UPDATE': {
          setActiveGame(msg.activeGame);
          setCricketTeamMode(msg.cricketTeamMode);
          if (msg.soccerTeamMode) setSoccerTeamMode(msg.soccerTeamMode);
          if (msg.dotsTeamMode) setDotsTeamMode(msg.dotsTeamMode);
          if (msg.bricksTeamMode) setBricksTeamMode(msg.bricksTeamMode);
          if (msg.ludoMode) setLudoMode(msg.ludoMode);
          if (msg.cricketSlots) {
            cricketSlotsRef.current = msg.cricketSlots;
            setCricketSlots(msg.cricketSlots);
          }
          setMatchFormat(msg.format);
          setMaxWickets(msg.maxWickets);
          setMaxOvers(msg.maxOvers);
          setSoccerTargetGoals(msg.soccerTargetGoals);
          setDotsGridSize(msg.dotsGridSize);
          setBricksWordLength(msg.bricksWordLength);
          setBricksWordRule(msg.bricksWordRule);
          setLudoPlayerCount(msg.ludoPlayerCount);
          setLudoTokensPerPlayer(msg.ludoTokensPerPlayer);
          break;
        }

        case 'CRICKET_SLOTS_UPDATE': {
          cricketSlotsRef.current = msg.slots;
          setCricketSlots(msg.slots);
          break;
        }

        case 'CRICKET_MOVE_SLOT': {
          if (role !== 'host') break;
          const currSlots = cricketSlotsRef.current.map((s) => ({ ...s }));
          const srcIdx = currSlots.findIndex((s) => s.playerId === msg.playerId);
          const dstIdx = currSlots.findIndex(
            (s) => s.team === msg.toTeam && s.slotIndex === msg.toSlot
          );
          if (srcIdx < 0 || dstIdx < 0 || currSlots[dstIdx].playerId !== null) {
            break;
          }
          currSlots[dstIdx] = {
            ...currSlots[dstIdx],
            playerId: currSlots[srcIdx].playerId,
            playerName: currSlots[srcIdx].playerName,
            isHost: currSlots[srcIdx].isHost,
          };
          currSlots[srcIdx] = {
            ...currSlots[srcIdx],
            playerId: null,
            playerName: null,
            isHost: false,
          };
          cricketSlotsRef.current = currSlots;
          setCricketSlots(currSlots);
          sendMessageRef.current({ type: 'CRICKET_SLOTS_UPDATE', slots: currSlots });
          soundEngine.playTap();
          break;
        }

        case 'CRICKET_SWAP_REQUEST': {
          if (role === 'host') {
            pendingHostSwapsRef.current.set(msg.request.requestId, msg.request);
            if (msg.request.toPlayerId === 'host') {
              setPendingSwapRequest(msg.request);
              soundEngine.playChatPop();
            } else {
              sendMessageRef.current(msg, msg.request.toPlayerId);
            }
          } else {
            setPendingSwapRequest(msg.request);
            soundEngine.playChatPop();
          }
          break;
        }

        case 'CRICKET_SWAP_RESPONSE': {
          if (role === 'host') {
            const req = pendingHostSwapsRef.current.get(msg.requestId);
            pendingHostSwapsRef.current.delete(msg.requestId);
            if (req) {
              if (msg.accepted) {
                const currSlots = cricketSlotsRef.current.map((s) => ({ ...s }));
                const idxA = currSlots.findIndex((s) => s.playerId === req.fromPlayerId);
                const idxB = currSlots.findIndex((s) => s.playerId === req.toPlayerId);
                if (idxA >= 0 && idxB >= 0) {
                  const aCopy = { ...currSlots[idxA] };
                  currSlots[idxA] = {
                    ...currSlots[idxA],
                    playerId: currSlots[idxB].playerId,
                    playerName: currSlots[idxB].playerName,
                    isHost: currSlots[idxB].isHost,
                  };
                  currSlots[idxB] = {
                    ...currSlots[idxB],
                    playerId: aCopy.playerId,
                    playerName: aCopy.playerName,
                    isHost: aCopy.isHost,
                  };
                  cricketSlotsRef.current = currSlots;
                  setCricketSlots(currSlots);
                  sendMessageRef.current({
                    type: 'CRICKET_SLOTS_UPDATE',
                    slots: currSlots,
                  });
                }
              }
              if (req.fromPlayerId === 'host') {
                setSwapStatusBanner(
                  msg.accepted
                    ? `Swapped teams with ${req.toPlayerName}!`
                    : `${req.toPlayerName} declined the team swap.`
                );
                scheduleTimer(() => setSwapStatusBanner(null), 3200);
              } else {
                sendMessageRef.current(msg, req.fromPlayerId);
              }
            }
          } else {
            setSwapStatusBanner(
              msg.accepted ? 'Team swap accepted!' : 'Team swap declined.'
            );
            scheduleTimer(() => setSwapStatusBanner(null), 3200);
          }
          soundEngine.playTap();
          break;
        }

        case 'CRICKET_BAT_FOR_AI': {
          if (role === 'host') {
            const curr = matchRef.current;
            if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2') break;
            const batSide = curr.battingSide;
            const senderSide = getLocalCricketSide(curr, msg.playerId, 'guest');
            const activeStriker = curr.teamPlayers?.find(
              (p) => p.id === curr.strikerId
            );
            const batLocked =
              batSide === 'host' ? curr.hostLocked : curr.guestLocked;
            if (senderSide !== batSide || !activeStriker?.isAI || batLocked) break;

            setMatch((prev) =>
              prev ? { ...prev, batForAITakeover: msg.enabled } : prev
            );
            sendMessageRef.current({
              type: 'CRICKET_BAT_FOR_AI',
              playerId: msg.playerId,
              enabled: msg.enabled,
            });
            soundEngine.playTap();
          } else {
            setMatch((prev) =>
              prev ? { ...prev, batForAITakeover: msg.enabled } : prev
            );
            soundEngine.playTap();
          }
          break;
        }

        case 'CRICKET_BOWL_FOR_AI': {
          if (role === 'host') {
            const curr = matchRef.current;
            if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2') break;
            const bowlSide: PlayerSide = curr.battingSide === 'host' ? 'guest' : 'host';
            const senderSide = getLocalCricketSide(curr, msg.playerId, 'guest');
            const activeBowler = curr.teamPlayers?.find(
              (p) => p.id === curr.activeBowlerId
            );
            const bowlLocked =
              bowlSide === 'host' ? curr.hostLocked : curr.guestLocked;
            if (senderSide !== bowlSide || !activeBowler?.isAI || bowlLocked) break;

            setMatch((prev) =>
              prev ? { ...prev, bowlForAITakeover: msg.enabled } : prev
            );
            sendMessageRef.current({
              type: 'CRICKET_BOWL_FOR_AI',
              playerId: msg.playerId,
              enabled: msg.enabled,
            });
            soundEngine.playTap();
          } else {
            setMatch((prev) =>
              prev ? { ...prev, bowlForAITakeover: msg.enabled } : prev
            );
            soundEngine.playTap();
          }
          break;
        }

        case 'CRICKET_STATE_SYNC': {
          if (role === 'host') break;
          setMatch(msg.state);
          break;
        }

        case 'SOCCER_STATE_SYNC': {
          if (role === 'host') break;
          setSoccerMatch(msg.state);
          break;
        }

        case 'DOTS_STATE_SYNC': {
          if (role === 'host') break;
          setDotsMatch(msg.state);
          break;
        }

        case 'BRICKS_STATE_SYNC': {
          if (role === 'host') break;
          setBricksMatch(msg.state);
          break;
        }

        case 'TURN_HANDOVER_REQUEST': {
          if (role === 'host') {
            pendingHostHandoversRef.current.set(msg.request.requestId, msg.request);
            if (msg.request.toPlayerId === 'host') {
              setPendingHandoverRequest(msg.request);
              soundEngine.playChatPop();
            } else {
              sendMessageRef.current(msg, msg.request.toPlayerId);
            }
          } else {
            setPendingHandoverRequest(msg.request);
            soundEngine.playChatPop();
          }
          break;
        }

        case 'TURN_HANDOVER_RESPONSE': {
          if (role === 'host') {
            const req = pendingHostHandoversRef.current.get(msg.requestId);
            pendingHostHandoversRef.current.delete(msg.requestId);
            if (!req) break;

            if (msg.accepted) {
              if (req.game === 'cricket') {
                const curr = matchRef.current;
                if (curr && curr.phase === 'PLAYING' && curr.teamMode === '2v2') {
                  const batTeam: TeamId = curr.battingSide === 'host' ? 'A' : 'B';
                  const isReqBatting = req.team === batTeam;
                  const nextState: MatchState = isReqBatting
                    ? {
                        ...curr,
                        strikerId: req.fromPlayerId,
                        nonStrikerId: curr.strikerId,
                      }
                    : {
                        ...curr,
                        activeBowlerId: req.fromPlayerId,
                      };
                  matchRef.current = nextState;
                  setMatch(nextState);
                  sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: nextState });
                }
              } else if (req.game === 'soccer') {
                const curr = soccerMatchRef.current;
                if (curr && curr.phase === 'AIMING' && curr.teamMode === '2v2') {
                  const nextState: SoccerMatchState = {
                    ...curr,
                    activeTurnPlayerId: req.fromPlayerId,
                    aiTakeoverPlayerId: null,
                  };
                  soccerMatchRef.current = nextState;
                  setSoccerMatch(nextState);
                  sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: nextState });
                }
              } else if (req.game === 'dots') {
                const curr = dotsMatchRef.current;
                if (curr && curr.phase === 'PLAYING' && curr.teamMode === '2v2') {
                  const nextState: DotsMatchState = {
                    ...curr,
                    activeTurnPlayerId: req.fromPlayerId,
                    aiTakeoverPlayerId: null,
                  };
                  dotsMatchRef.current = nextState;
                  setDotsMatch(nextState);
                  sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: nextState });
                }
              } else if (req.game === 'bricks') {
                const curr = bricksMatchRef.current;
                if (curr && curr.phase === 'PLAYING' && curr.teamMode === '2v2') {
                  const nextState: BricksMatchState = {
                    ...curr,
                    activeTurnPlayerId: req.fromPlayerId,
                    aiTakeoverPlayerId: null,
                  };
                  bricksMatchRef.current = nextState;
                  setBricksMatch(nextState);
                  sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: nextState });
                }
              } else if (req.game === 'ludo') {
                const curr = ludoMatchRef.current;
                if (curr && curr.phase === 'PLAYING' && curr.ludoMode === '2v2') {
                  const nextState: LudoMatchState = {
                    ...curr,
                    activeTurnOverridePlayerId: req.fromPlayerId,
                    aiTakeoverPlayerId: null,
                  };
                  ludoMatchRef.current = nextState;
                  setLudoMatch(nextState);
                  sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: nextState });
                }
              }
            }

            if (req.fromPlayerId === 'host') {
              setAskTurnPending(false);
            } else {
              sendMessageRef.current(msg, req.fromPlayerId);
            }
          } else {
            setAskTurnPending(false);
          }
          soundEngine.playTap();
          break;
        }

        case 'PLAY_AI_TURN': {
          if (role !== 'host') break;
          soundEngine.playTap();
          if (msg.game === 'soccer') {
            const curr = soccerMatchRef.current;
            if (!curr || curr.phase !== 'AIMING' || curr.teamMode !== '2v2') break;
            const activePlayer = curr.teamPlayers?.find(
              (p) => p.id === (curr.activeTurnPlayerId ?? '')
            ) ?? getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex);
            const requester = curr.teamPlayers?.find((p) => p.id === msg.playerId);
            if (!activePlayer?.isAI || !requester || requester.isAI || requester.team !== activePlayer.team) {
              break;
            }
            const nextState: SoccerMatchState = {
              ...curr,
              aiTakeoverPlayerId: msg.playerId,
            };
            soccerMatchRef.current = nextState;
            setSoccerMatch(nextState);
            sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: nextState });
          } else if (msg.game === 'dots') {
            const curr = dotsMatchRef.current;
            if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2') break;
            const activePlayer = curr.teamPlayers?.find(
              (p) => p.id === (curr.activeTurnPlayerId ?? '')
            ) ?? getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex);
            const requester = curr.teamPlayers?.find((p) => p.id === msg.playerId);
            if (!activePlayer?.isAI || !requester || requester.isAI || requester.team !== activePlayer.team) {
              break;
            }
            const nextState: DotsMatchState = {
              ...curr,
              aiTakeoverPlayerId: msg.playerId,
            };
            dotsMatchRef.current = nextState;
            setDotsMatch(nextState);
            sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: nextState });
          } else if (msg.game === 'bricks') {
            const curr = bricksMatchRef.current;
            if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2') break;
            const activePlayer = curr.teamPlayers?.find(
              (p) => p.id === (curr.activeTurnPlayerId ?? '')
            ) ?? getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex);
            const requester = curr.teamPlayers?.find((p) => p.id === msg.playerId);
            if (!activePlayer?.isAI || !requester || requester.isAI || requester.team !== activePlayer.team) {
              break;
            }
            const nextState: BricksMatchState = {
              ...curr,
              aiTakeoverPlayerId: msg.playerId,
            };
            bricksMatchRef.current = nextState;
            setBricksMatch(nextState);
            sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: nextState });
          } else if (msg.game === 'ludo') {
            const curr = ludoMatchRef.current;
            if (!curr || curr.phase !== 'PLAYING' || curr.ludoMode !== '2v2') break;
            const activeSeat = curr.seats[curr.currentTurnIndex];
            const requesterSeat = curr.seats.find((s) => s.playerId === msg.playerId);
            if (!activeSeat?.isAI || !requesterSeat || requesterSeat.isAI || requesterSeat.team !== activeSeat.team) {
              break;
            }
            const nextState: LudoMatchState = {
              ...curr,
              aiTakeoverPlayerId: msg.playerId,
            };
            ludoMatchRef.current = nextState;
            setLudoMatch(nextState);
            sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: nextState });
          }
          break;
        }

        case 'SWITCH_GAME': {
          clearTimers();
          setIncomingSoccerShot(null);
          setPendingHandoverRequest(null);
          setAskTurnPending(false);

          if (role === 'host') {
            // Relay guest-initiated game switch authoritatively to all peers
            let nextCricket = matchRef.current;
            let nextSoccer = soccerMatchRef.current;
            let nextDots = dotsMatchRef.current;
            let nextBricks = bricksMatchRef.current;
            let nextLudo = ludoMatchRef.current;

            if (msg.game === 'soccer') {
              nextSoccer =
                msg.soccerState ??
                nextSoccer ??
                createInitialSoccerState({
                  mode: 'online',
                  teamMode: soccerTeamModeRef.current,
                  teamSlots: cricketSlotsRef.current,
                  aiDifficulty: aiDifficultyRef.current,
                  targetGoals: soccerTargetGoalsRef.current,
                  hostName: playerNameRef.current || 'Host',
                  guestName: opponentNameRef.current || 'Guest',
                  firstTurnSide: 'host',
                });
              setSoccerMatch(nextSoccer);
              soundEngine.playWhistle();
            } else if (msg.game === 'dots') {
              nextDots =
                msg.dotsState ??
                nextDots ??
                createInitialDotsState({
                  mode: 'online',
                  teamMode: dotsTeamModeRef.current,
                  teamSlots: cricketSlotsRef.current,
                  aiDifficulty: aiDifficultyRef.current,
                  gridSize: dotsGridSizeRef.current,
                  hostName: playerNameRef.current || 'Host',
                  guestName: opponentNameRef.current || 'Guest',
                  firstTurnSide: 'host',
                });
              setDotsMatch(nextDots);
              soundEngine.playTap();
            } else if (msg.game === 'bricks') {
              nextBricks =
                msg.bricksState ??
                nextBricks ??
                createInitialBricksState({
                  mode: 'online',
                  teamMode: bricksTeamModeRef.current,
                  teamSlots: cricketSlotsRef.current,
                  aiDifficulty: aiDifficultyRef.current,
                  wordLength: bricksWordLengthRef.current,
                  wordRule: bricksWordRuleRef.current,
                  hostName: playerNameRef.current || 'Host',
                  guestName: opponentNameRef.current || 'Guest',
                  firstTurnSide: 'host',
                });
              if (nextBricks.teamMode === '2v2') {
                if (!hasHumanOnTeam(nextBricks.teamPlayers, 'A') && !aiTeamASecretRef.current) {
                  aiTeamASecretRef.current = createAISecretSetup(nextBricks.wordLength);
                }
                if (!hasHumanOnTeam(nextBricks.teamPlayers, 'B') && !aiTeamBSecretRef.current) {
                  aiTeamBSecretRef.current = createAISecretSetup(nextBricks.wordLength);
                }
              }
              setBricksMatch(nextBricks);
              const myBricksSide = getLocalTeamSide(
                nextBricks.teamMode,
                nextBricks.teamPlayers,
                myId,
                localSide
              );
              const myTeamReady =
                myBricksSide === 'host' ? nextBricks.hostReady : nextBricks.guestReady;
              if (!myTeamReady) {
                localBricksSecretRef.current = null;
                setLocalBricksSecret(null);
              }
              soundEngine.playTap();
            } else if (msg.game === 'ludo') {
              if (!nextLudo) {
                const roster = rebuildHostRoster();
                lastLudoSoundSeqRef.current = 0;
                nextLudo = createInitialLudoState({
                  mode: 'online',
                  ludoMode: ludoModeRef.current,
                  teamSlots: cricketSlotsRef.current,
                  aiDifficulty: aiDifficultyRef.current,
                  playerCount: ludoPlayerCountRef.current,
                  tokensPerPlayer: ludoTokensPerPlayerRef.current,
                  roster,
                });
              }
              setLudoMatch(nextLudo);
              soundEngine.playDiceRattle();
            } else {
              nextCricket =
                msg.cricketState ??
                (nextCricket && nextCricket.phase !== 'LOBBY'
                  ? nextCricket
                  : createInitialMatchState({
                      mode: 'online',
                      teamMode: cricketTeamModeRef.current,
                      cricketSlots: cricketSlotsRef.current,
                      format: matchFormatRef.current,
                      maxWickets: maxWicketsRef.current,
                      maxOvers: maxOversRef.current,
                      aiDifficulty: aiDifficultyRef.current,
                      hostName: playerNameRef.current || 'Host',
                      guestName: opponentNameRef.current || 'Guest',
                      phase: 'TOSS',
                    }));
              setMatch(nextCricket);
              soundEngine.playTap();
            }

            setActiveGame(msg.game);
            sendMessageRef.current({
              type: 'SWITCH_GAME',
              game: msg.game,
              cricketState: nextCricket,
              soccerState: nextSoccer,
              dotsState: nextDots,
              bricksState: nextBricks,
              ludoState: nextLudo,
            });
            break;
          }

          setActiveGame(msg.game);
          if (msg.game === 'soccer') {
            if (msg.soccerState !== undefined) {
              setSoccerMatch(msg.soccerState ?? null);
            }
            soundEngine.playWhistle();
          } else if (msg.game === 'dots') {
            if (msg.dotsState !== undefined) {
              setDotsMatch(msg.dotsState ?? null);
            }
            soundEngine.playTap();
          } else if (msg.game === 'bricks') {
            if (msg.bricksState !== undefined) {
              const incomingBricks = msg.bricksState ?? null;
              setBricksMatch(incomingBricks);
              if (!incomingBricks) {
                localBricksSecretRef.current = null;
                setLocalBricksSecret(null);
              } else {
                const myBricksSide = getLocalTeamSide(
                  incomingBricks.teamMode,
                  incomingBricks.teamPlayers,
                  myId,
                  localSide
                );
                if (myBricksSide === 'host' ? !incomingBricks.hostReady : !incomingBricks.guestReady) {
                  localBricksSecretRef.current = null;
                  setLocalBricksSecret(null);
                }
              }
            }
            soundEngine.playTap();
          } else if (msg.game === 'ludo') {
            if (msg.ludoState !== undefined) {
              const nextLudo = msg.ludoState ?? null;
              if (nextLudo) {
                lastLudoSoundSeqRef.current = nextLudo.lastEvent?.seq ?? 0;
              }
              setLudoMatch(nextLudo);
            }
            soundEngine.playDiceRattle();
          } else {
            if (msg.cricketState !== undefined) {
              setMatch(msg.cricketState ?? null);
            }
            soundEngine.playTap();
          }
          break;
        }

        case 'START_TOSS': {
          if (role === 'guest') {
            soundEngine.playTap();
            const fresh = createInitialMatchState({
              mode: 'online',
              teamMode: cricketTeamModeRef.current,
              cricketSlots: cricketSlotsRef.current,
              format: matchFormatRef.current,
              maxWickets: maxWicketsRef.current,
              maxOvers: maxOversRef.current,
              aiDifficulty: 'pro',
              hostName: opponentNameRef.current || 'Host',
              guestName: playerNameRef.current || 'Player 2',
              phase: 'TOSS',
            });
            setActiveGame('cricket');
            setMatch(fresh);
            setLocalPick(null);
          }
          break;
        }

        case 'TOSS_CALL': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  toss: {
                    ...prev.toss,
                    stage: 'READY_TO_FLIP',
                    guestCall: msg.call,
                  },
                }
              : prev
          );
          soundEngine.playTap();
          break;
        }

        case 'TOSS_FLIP_START': {
          soundEngine.playCoinFlip();
          setMatch((prev) =>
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
          scheduleTimer(() => {
            setMatch((prev) =>
              prev
                ? {
                    ...prev,
                    toss: {
                      ...prev.toss,
                      stage: 'CHOOSE_INNINGS',
                    },
                  }
                : prev
            );
          }, 1150);
          break;
        }

        case 'TOSS_DECISION': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          soundEngine.playLock();
          setMatch((prev) => {
            if (!prev) return prev;
            const assigned =
              prev.teamMode === '2v2' && prev.teamPlayers
                ? assign2v2InningsPlayers(prev.teamPlayers, msg.firstBatterSide)
                : {};
            return {
              ...prev,
              ...assigned,
              phase: 'PLAYING',
              battingSide: msg.firstBatterSide,
              hostLocked: false,
              guestLocked: false,
              batForAITakeover: false,
              bowlForAITakeover: false,
              toss: {
                ...prev.toss,
                firstBatterSide: msg.firstBatterSide,
              },
            };
          });
          break;
        }

        case 'PICK_LOCKED': {
          setMatch((prev) => {
            if (!prev || prev.ballLog.length + 1 !== msg.ballNumber) return prev;
            const lockedSide =
              msg.lockedSide ?? (localSide === 'guest' ? 'host' : 'guest');
            return {
              ...prev,
              hostLocked: lockedSide === 'host' ? true : prev.hostLocked,
              guestLocked: lockedSide === 'guest' ? true : prev.guestLocked,
            };
          });
          break;
        }

        case 'PICK_SUBMIT': {
          if (role !== 'host') break;
          const current = matchRef.current;
          if (!current || current.phase !== 'PLAYING') break;
          if (current.reveal?.stage === 'SHAKING') break;
          const expectedBall = current.ballLog.length + 1;
          if (msg.ballNumber !== expectedBall) break;

          const submitterSide: PlayerSide = msg.playerId
            ? getLocalCricketSide(current, msg.playerId, 'guest')
            : 'guest';
          const myCricketSide = getLocalCricketSide(current, myId, 'host');

          if (submitterSide === 'host') {
            hostPickRef.current = { ballNumber: msg.ballNumber, value: msg.value };
          } else {
            guestPickRef.current = { ballNumber: msg.ballNumber, value: msg.value };
          }

          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  hostLocked: submitterSide === 'host' ? true : prev.hostLocked,
                  guestLocked: submitterSide === 'guest' ? true : prev.guestLocked,
                }
              : prev
          );
          sendMessageRef.current({
            type: 'PICK_LOCKED',
            ballNumber: expectedBall,
            lockedSide: submitterSide,
          });

          if (
            hostPickRef.current &&
            hostPickRef.current.ballNumber === expectedBall &&
            guestPickRef.current &&
            guestPickRef.current.ballNumber === expectedBall
          ) {
            const hPick = hostPickRef.current.value;
            const gPick = guestPickRef.current.value;
            const { nextState } = resolveBallOutcome(current, hPick, gPick);
            sendMessageRef.current({
              type: 'BALL_RESOLVED',
              ballNumber: expectedBall,
              hostPick: hPick,
              guestPick: gPick,
              nextState,
            });
            triggerShakeAndCommit(
              expectedBall,
              hPick,
              gPick,
              nextState,
              myCricketSide
            );
          }
          break;
        }

        case 'BALL_RESOLVED': {
          if (role !== 'guest') break;
          const curr = matchRef.current;
          const myCricketSide = curr
            ? getLocalCricketSide(curr, myId, 'guest')
            : 'guest';
          triggerShakeAndCommit(
            msg.ballNumber,
            msg.hostPick,
            msg.guestPick,
            msg.nextState,
            myCricketSide
          );
          break;
        }

        case 'START_NEXT_INNINGS': {
          soundEngine.playTap();
          setMatch((prev) => (prev ? transitionToNextInnings(prev) : prev));
          setLocalPick(null);
          break;
        }

        case 'CHAT_MESSAGE': {
          soundEngine.playChatPop();
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setMessages((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev, msg.message];
          });
          if (!chatDrawerOpenRef.current) {
            setUnreadCount((c) => c + 1);
          }
          setFloatingBubble(msg.message);
          scheduleTimer(() => {
            setFloatingBubble((curr) =>
              curr?.id === msg.message.id ? null : curr
            );
          }, 3200);
          break;
        }

        case 'REMATCH_READY': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setMatch((prev) => {
            if (!prev) return prev;
            const readySet = new Set(prev.rematchReadyIds ?? []);
            const senderId = msg.playerId || (msg.side === 'host' ? 'host' : 'guest');
            readySet.add(senderId);

            const updated: MatchState = {
              ...prev,
              hostRematchReady: msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady: msg.side === 'guest' ? true : prev.guestRematchReady,
              rematchReadyIds: Array.from(readySet),
            };

            const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
            const allHumansReady = is2v2
              ? updated.teamPlayers!
                  .filter((p) => !p.isAI)
                  .every((p) => readySet.has(p.id))
              : updated.hostRematchReady && updated.guestRematchReady;

            if (role === 'host' && allHumansReady) {
              const reset = createRematchState(updated);
              scheduleTimer(() => {
                hostPickRef.current = null;
                guestPickRef.current = null;
                setLocalPick(null);
                setMatch(reset);
                sendMessageRef.current({ type: 'REMATCH_START', state: reset });
              }, 120);
            }
            return updated;
          });
          break;
        }

        case 'REMATCH_START': {
          soundEngine.playTap();
          hostPickRef.current = null;
          guestPickRef.current = null;
          setLocalPick(null);
          setMatch(msg.state);
          break;
        }

        case 'FULL_STATE_SYNC': {
          clearTimers();
          hostPickRef.current = null;
          guestPickRef.current = null;
          setLocalPick(null);
          setIncomingSoccerShot(null);
          setPendingHandoverRequest(null);
          setAskTurnPending(false);
          setActiveGame(msg.activeGame);
          if (msg.players) {
            roomRosterRef.current = msg.players;
            setRoomRoster(msg.players);
          }
          if (msg.cricketTeamMode) {
            cricketTeamModeRef.current = msg.cricketTeamMode;
            setCricketTeamMode(msg.cricketTeamMode);
          }
          if (msg.soccerTeamMode) {
            soccerTeamModeRef.current = msg.soccerTeamMode;
            setSoccerTeamMode(msg.soccerTeamMode);
          }
          if (msg.dotsTeamMode) {
            dotsTeamModeRef.current = msg.dotsTeamMode;
            setDotsTeamMode(msg.dotsTeamMode);
          }
          if (msg.bricksTeamMode) {
            bricksTeamModeRef.current = msg.bricksTeamMode;
            setBricksTeamMode(msg.bricksTeamMode);
          }
          if (msg.ludoMode) {
            ludoModeRef.current = msg.ludoMode;
            setLudoMode(msg.ludoMode);
          }
          if (msg.cricketSlots) {
            cricketSlotsRef.current = msg.cricketSlots;
            setCricketSlots(msg.cricketSlots);
          }
          setMatch(msg.cricketState);
          setSoccerMatch(msg.soccerState);
          setDotsMatch(msg.dotsState);
          setBricksMatch(msg.bricksState);
          setLudoMatch(msg.ludoState ?? null);
          if (msg.ludoState) {
            lastLudoSoundSeqRef.current = msg.ludoState.lastEvent?.seq ?? 0;
            setLudoMode(msg.ludoState.ludoMode);
            setLudoPlayerCount(msg.ludoState.playerCount);
            setLudoTokensPerPlayer(msg.ludoState.tokensPerPlayer);
          }

          if (!msg.bricksState) {
            localBricksSecretRef.current = null;
            setLocalBricksSecret(null);
          } else {
            const myBricksSide = getLocalTeamSide(
              msg.bricksState.teamMode,
              msg.bricksState.teamPlayers,
              myId,
              localSide
            );
            if (myBricksSide === 'host' ? !msg.bricksState.hostReady : !msg.bricksState.guestReady) {
              localBricksSecretRef.current = null;
              setLocalBricksSecret(null);
            }
          }

          if (msg.cricketState) {
            setCricketTeamMode(msg.cricketState.teamMode);
            setMatchFormat(msg.cricketState.format);
            setMaxWickets(msg.cricketState.maxWickets);
            setMaxOvers(msg.cricketState.maxOvers);
            if (msg.cricketState.teamMode !== '2v2') {
              setOpponentName(
                localSide === 'host'
                  ? msg.cricketState.guestName
                  : msg.cricketState.hostName
              );
            }
          }
          if (msg.soccerState) {
            setSoccerTeamMode(msg.soccerState.teamMode);
            setSoccerTargetGoals(msg.soccerState.targetGoals);
            if (msg.soccerState.teamMode !== '2v2') {
              setOpponentName(
                localSide === 'host'
                  ? msg.soccerState.guestName
                  : msg.soccerState.hostName
              );
            }
          }
          if (msg.dotsState) {
            setDotsTeamMode(msg.dotsState.teamMode);
            setDotsGridSize(msg.dotsState.gridSize);
            if (msg.dotsState.teamMode !== '2v2') {
              setOpponentName(
                localSide === 'host'
                  ? msg.dotsState.guestName
                  : msg.dotsState.hostName
              );
            }
          }
          if (msg.bricksState) {
            setBricksTeamMode(msg.bricksState.teamMode);
            setBricksWordLength(msg.bricksState.wordLength);
            setBricksWordRule(msg.bricksState.wordRule);
            if (msg.bricksState.teamMode !== '2v2') {
              setOpponentName(
                localSide === 'host'
                  ? msg.bricksState.guestName
                  : msg.bricksState.hostName
              );
            }
          }
          break;
        }

        // Flick Soccer P2P Sync Handlers
        case 'SOCCER_SHOT': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  phase: 'SIMULATING',
                  shotCount: Math.max(prev.shotCount, msg.shotId),
                }
              : prev
          );
          setIncomingSoccerShot({
            shotId: msg.shotId,
            shooterSide: msg.shooterSide,
            puckIndex: msg.puckIndex,
            vx: msg.vx,
            vy: msg.vy,
          });
          break;
        }

        case 'SOCCER_SNAPSHOT': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setIncomingSoccerShot(null);
          const currSoccer = soccerMatchRef.current;
          const myEffSide = currSoccer
            ? getLocalTeamSide(currSoccer.teamMode, currSoccer.teamPlayers, myId, localSide)
            : localSide;
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  pucks: msg.pucks,
                  ball: msg.ball,
                  hostScore: msg.hostScore,
                  guestScore: msg.guestScore,
                  turnSide: msg.turnSide,
                  turnSlotIndex: msg.turnSlotIndex ?? prev.turnSlotIndex,
                  activeTurnPlayerId:
                    msg.activeTurnPlayerId !== undefined
                      ? msg.activeTurnPlayerId
                      : prev.activeTurnPlayerId,
                  aiTakeoverPlayerId: null,
                  phase: msg.phase,
                  shotCount: Math.max(prev.shotCount, msg.shotId),
                  lastGoalBy: msg.lastGoalBy,
                  winnerSide: msg.winnerSide,
                }
              : prev
          );
          if (msg.winnerSide) {
            scheduleTimer(() => {
              if (msg.winnerSide === myEffSide) {
                soundEngine.playVictory();
              } else {
                soundEngine.playDefeat();
              }
            }, 350);
          }
          break;
        }

        case 'SOCCER_TURN_TIMEOUT': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          soundEngine.playTap();
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  turnSide: msg.nextTurnSide,
                  turnSlotIndex: msg.nextTurnSlotIndex ?? prev.turnSlotIndex,
                  activeTurnPlayerId:
                    msg.nextActiveTurnPlayerId !== undefined
                      ? msg.nextActiveTurnPlayerId
                      : prev.activeTurnPlayerId,
                  aiTakeoverPlayerId: null,
                }
              : prev
          );
          break;
        }

        case 'SOCCER_KICKOFF_RESET': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          soundEngine.playWhistle();
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  pucks: msg.pucks,
                  ball: msg.ball,
                  turnSide: msg.kickOffSide,
                  turnSlotIndex: msg.turnSlotIndex ?? prev.turnSlotIndex,
                  activeTurnPlayerId:
                    msg.activeTurnPlayerId !== undefined
                      ? msg.activeTurnPlayerId
                      : prev.activeTurnPlayerId,
                  aiTakeoverPlayerId: null,
                  phase: 'AIMING',
                  lastGoalBy: null,
                }
              : prev
          );
          break;
        }

        case 'SOCCER_REMATCH_READY': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setSoccerMatch((prev) => {
            if (!prev) return prev;
            const readySet = new Set(prev.rematchReadyIds ?? []);
            const senderId = msg.playerId || (msg.side === 'host' ? 'host' : 'guest');
            readySet.add(senderId);

            const updated: SoccerMatchState = {
              ...prev,
              hostRematchReady: msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady: msg.side === 'guest' ? true : prev.guestRematchReady,
              rematchReadyIds: Array.from(readySet),
            };
            const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
            const allHumansReady = is2v2
              ? updated.teamPlayers!.filter((p) => !p.isAI).every((p) => readySet.has(p.id))
              : updated.hostRematchReady && updated.guestRematchReady;

            if (role === 'host' && allHumansReady) {
              const reset = createInitialSoccerState({
                mode: updated.mode,
                teamMode: updated.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: updated.aiDifficulty,
                targetGoals: updated.targetGoals,
                hostName: updated.hostName,
                guestName: updated.guestName,
                firstTurnSide: 'host',
              });
              scheduleTimer(() => {
                setIncomingSoccerShot(null);
                setSoccerMatch(reset);
                soundEngine.playWhistle();
                sendMessageRef.current({ type: 'SOCCER_REMATCH_START', state: reset });
              }, 120);
            }
            return updated;
          });
          break;
        }

        case 'SOCCER_REMATCH_START': {
          soundEngine.playWhistle();
          setIncomingSoccerShot(null);
          setSoccerMatch(msg.state);
          break;
        }

        // Dots & Boxes P2P Sync Handlers
        case 'DOTS_MOVE': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setDotsMatch((prev) => {
            if (!prev || prev.phase !== 'PLAYING') return prev;
            if (msg.moveNumber !== prev.totalMoves + 1) return prev;
            const actorName = msg.playerId
              ? prev.teamPlayers?.find((p) => p.id === msg.playerId)?.name
              : undefined;
            const result = applyDotsMove(prev, msg.orientation, msg.index, msg.side, actorName);
            if (!result) return prev;

            if (result.capturedCount > 0) {
              soundEngine.playDotsCapture(
                result.capturedCount,
                result.nextState.bonusStreak || result.capturedCount
              );
            } else {
              soundEngine.playDotsLine();
            }

            if (result.nextState.phase === 'MATCH_OVER') {
              const myEffSide = getLocalTeamSide(
                result.nextState.teamMode,
                result.nextState.teamPlayers,
                myId,
                localSide
              );
              scheduleTimer(() => {
                if (result.nextState.winnerSide === myEffSide) {
                  soundEngine.playVictory();
                } else if (result.nextState.winnerSide !== 'TIE') {
                  soundEngine.playDefeat();
                } else {
                  soundEngine.playFour();
                }
              }, 350);
            }
            return result.nextState;
          });
          break;
        }

        case 'DOTS_REMATCH_READY': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setDotsMatch((prev) => {
            if (!prev) return prev;
            const readySet = new Set(prev.rematchReadyIds ?? []);
            const senderId = msg.playerId || (msg.side === 'host' ? 'host' : 'guest');
            readySet.add(senderId);

            const updated: DotsMatchState = {
              ...prev,
              hostRematchReady: msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady: msg.side === 'guest' ? true : prev.guestRematchReady,
              rematchReadyIds: Array.from(readySet),
            };
            const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
            const allHumansReady = is2v2
              ? updated.teamPlayers!.filter((p) => !p.isAI).every((p) => readySet.has(p.id))
              : updated.hostRematchReady && updated.guestRematchReady;

            if (role === 'host' && allHumansReady) {
              const reset = createInitialDotsState({
                mode: updated.mode,
                teamMode: updated.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: updated.aiDifficulty,
                gridSize: updated.gridSize,
                hostName: updated.hostName,
                guestName: updated.guestName,
                firstTurnSide: 'host',
              });
              scheduleTimer(() => {
                setDotsMatch(reset);
                soundEngine.playTap();
                sendMessageRef.current({ type: 'DOTS_REMATCH_START', state: reset });
              }, 120);
            }
            return updated;
          });
          break;
        }

        case 'DOTS_REMATCH_START': {
          soundEngine.playTap();
          setDotsMatch(msg.state);
          break;
        }

        // Word Bricks P2P Sync Handlers
        case 'BRICKS_LOCKED': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setBricksMatch((prev) => {
            if (!prev || prev.phase !== 'SETUP') return prev;
            const nextHostReady = msg.side === 'host' ? true : prev.hostReady;
            const nextGuestReady = msg.side === 'guest' ? true : prev.guestReady;
            const bothReady = nextHostReady && nextGuestReady;
            if (bothReady) {
              soundEngine.playWhistle();
            } else {
              soundEngine.playLock();
            }
            return {
              ...prev,
              hostReady: nextHostReady,
              guestReady: nextGuestReady,
              teamADefenderId:
                msg.side === 'host' && msg.playerId ? msg.playerId : prev.teamADefenderId,
              teamBDefenderId:
                msg.side === 'guest' && msg.playerId ? msg.playerId : prev.teamBDefenderId,
              phase: bothReady ? 'PLAYING' : 'SETUP',
            };
          });
          break;
        }

        case 'BRICKS_TEAM_SECRET_SYNC': {
          const curr = bricksMatchRef.current;
          if (role === 'host' && curr?.teamPlayers) {
            const isHostOnTeam = curr.teamPlayers.some(
              (p) => p.id === 'host' && p.team === msg.team && !p.isAI
            );
            if (isHostOnTeam) {
              localBricksSecretRef.current = msg.secret;
              setLocalBricksSecret(msg.secret);
            }
            curr.teamPlayers
              .filter(
                (p) =>
                  p.team === msg.team &&
                  !p.isAI &&
                  p.id !== 'host' &&
                  p.id !== fromPeerId
              )
              .forEach((partner) => {
                sendMessageRef.current(msg, partner.id);
              });
          } else if (curr?.teamPlayers) {
            const amIOnTeam = curr.teamPlayers.some(
              (p) => p.id === myId && p.team === msg.team && !p.isAI
            );
            if (amIOnTeam) {
              localBricksSecretRef.current = msg.secret;
              setLocalBricksSecret(msg.secret);
            }
          }
          break;
        }

        case 'BRICKS_SMASH_REQUEST': {
          const curr = bricksMatchRef.current;
          if (!curr || curr.phase !== 'PLAYING') break;

          const defenderTeam: TeamId = msg.attackerSide === 'host' ? 'B' : 'A';
          const myEffSide = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, localSide);
          const defenderSide: PlayerSide = defenderTeam === 'A' ? 'host' : 'guest';

          let evalSecret: BricksSecretSetup | null = null;
          if (myEffSide === defenderSide && localBricksSecretRef.current) {
            evalSecret = localBricksSecretRef.current;
          } else if (role === 'host') {
            if (curr.teamMode === '2v2' && !hasHumanOnTeam(curr.teamPlayers, defenderTeam)) {
              evalSecret =
                defenderTeam === 'A' ? aiTeamASecretRef.current : aiTeamBSecretRef.current;
            } else if (curr.teamMode === '2v2') {
              const defenderPeerId =
                defenderTeam === 'A' ? curr.teamADefenderId : curr.teamBDefenderId;
              if (defenderPeerId && defenderPeerId !== 'host') {
                sendMessageRef.current(msg, defenderPeerId);
                break;
              }
            } else {
              // 1v1 Host forwards if needed (though in 1v1 guest already receives direct send)
              if (defenderSide === 'host' && localBricksSecretRef.current) {
                evalSecret = localBricksSecretRef.current;
              }
            }
          }

          if (!evalSecret) break;

          const alreadyRevealedSlots =
            msg.attackerSide === 'host'
              ? curr.guestRevealedSlots
              : curr.hostRevealedSlots;

          const evalRes = evaluateSmashAgainstSecret(
            evalSecret,
            msg.brickIndex,
            alreadyRevealedSlots
          );

          const attackerName = msg.attackerId
            ? curr.teamPlayers?.find((p) => p.id === msg.attackerId)?.name
            : undefined;

          const resultPayload = {
            type: 'BRICKS_SMASH_RESULT' as const,
            attackerSide: msg.attackerSide,
            attackerName,
            brickIndex: msg.brickIndex,
            hit: evalRes.hit,
            letter: evalRes.letter,
            letterIndex: evalRes.letterIndex,
            isVictory: evalRes.isVictory,
            defenderSecretWord: evalRes.isVictory ? evalSecret.word : undefined,
            defenderPlacements: evalRes.isVictory ? evalSecret.placements : undefined,
            seq: msg.seq,
          };

          if (evalRes.hit) {
            soundEngine.playLetterFound();
          } else {
            soundEngine.playBrickSmash();
          }
          if (evalRes.isVictory) {
            scheduleTimer(() => {
              if (msg.attackerSide === myEffSide) {
                soundEngine.playVictory();
              } else {
                soundEngine.playDefeat();
              }
            }, 350);
          }

          setBricksMatch((prev) =>
            prev ? applyBricksSmashResult(prev, resultPayload) : prev
          );
          sendMessageRef.current(resultPayload);
          break;
        }

        case 'BRICKS_SMASH_RESULT': {
          const curr = bricksMatchRef.current;
          if (!curr || curr.phase !== 'PLAYING') break;
          if (curr.lastAction?.seq === msg.seq) break;

          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }

          const myEffSide = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, localSide);
          if (msg.hit) {
            soundEngine.playLetterFound();
          } else {
            soundEngine.playBrickSmash();
          }
          if (msg.isVictory) {
            scheduleTimer(() => {
              if (msg.attackerSide === myEffSide) {
                soundEngine.playVictory();
              } else {
                soundEngine.playDefeat();
              }
            }, 350);
            if (msg.attackerSide === myEffSide) {
              const mySecret = localBricksSecretRef.current;
              if (mySecret) {
                sendMessageRef.current({
                  type: 'BRICKS_REVEAL_WORD',
                  side: myEffSide,
                  word: mySecret.word,
                  placements: mySecret.placements,
                });
              }
            }
          }
          setBricksMatch((prev) =>
            prev && prev.lastAction?.seq !== msg.seq
              ? applyBricksSmashResult(prev, msg)
              : prev
          );
          break;
        }

        case 'BRICKS_GUESS_REQUEST': {
          const curr = bricksMatchRef.current;
          if (!curr || curr.phase !== 'PLAYING') break;

          const defenderTeam: TeamId = msg.attackerSide === 'host' ? 'B' : 'A';
          const myEffSide = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, localSide);
          const defenderSide: PlayerSide = defenderTeam === 'A' ? 'host' : 'guest';

          let evalSecret: BricksSecretSetup | null = null;
          if (myEffSide === defenderSide && localBricksSecretRef.current) {
            evalSecret = localBricksSecretRef.current;
          } else if (role === 'host') {
            if (curr.teamMode === '2v2' && !hasHumanOnTeam(curr.teamPlayers, defenderTeam)) {
              evalSecret =
                defenderTeam === 'A' ? aiTeamASecretRef.current : aiTeamBSecretRef.current;
            } else if (curr.teamMode === '2v2') {
              const defenderPeerId =
                defenderTeam === 'A' ? curr.teamADefenderId : curr.teamBDefenderId;
              if (defenderPeerId && defenderPeerId !== 'host') {
                sendMessageRef.current(msg, defenderPeerId);
                break;
              }
            } else if (defenderSide === 'host' && localBricksSecretRef.current) {
              evalSecret = localBricksSecretRef.current;
            }
          }

          if (!evalSecret) break;

          const correct =
            msg.guess.trim().toUpperCase() === evalSecret.word.trim().toUpperCase();
          const attackerName = msg.attackerId
            ? curr.teamPlayers?.find((p) => p.id === msg.attackerId)?.name
            : undefined;

          const resultPayload = {
            type: 'BRICKS_GUESS_RESULT' as const,
            attackerSide: msg.attackerSide,
            attackerName,
            guess: msg.guess.toUpperCase(),
            correct,
            defenderSecretWord: correct ? evalSecret.word : undefined,
            defenderPlacements: correct ? evalSecret.placements : undefined,
            seq: msg.seq,
          };

          if (correct) {
            scheduleTimer(() => {
              if (msg.attackerSide === myEffSide) {
                soundEngine.playVictory();
              } else {
                soundEngine.playDefeat();
              }
            }, 350);
          } else {
            soundEngine.playWrongGuess();
          }

          setBricksMatch((prev) =>
            prev ? applyBricksGuessResult(prev, resultPayload) : prev
          );
          sendMessageRef.current(resultPayload);
          break;
        }

        case 'BRICKS_GUESS_RESULT': {
          const curr = bricksMatchRef.current;
          if (!curr || curr.phase !== 'PLAYING') break;
          if (curr.lastAction?.seq === msg.seq) break;

          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }

          const myEffSide = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, localSide);
          if (msg.correct) {
            scheduleTimer(() => {
              if (msg.attackerSide === myEffSide) {
                soundEngine.playVictory();
              } else {
                soundEngine.playDefeat();
              }
            }, 350);
            if (msg.attackerSide === myEffSide) {
              const mySecret = localBricksSecretRef.current;
              if (mySecret) {
                sendMessageRef.current({
                  type: 'BRICKS_REVEAL_WORD',
                  side: myEffSide,
                  word: mySecret.word,
                  placements: mySecret.placements,
                });
              }
            }
          } else {
            soundEngine.playWrongGuess();
          }
          setBricksMatch((prev) =>
            prev && prev.lastAction?.seq !== msg.seq
              ? applyBricksGuessResult(prev, msg)
              : prev
          );
          break;
        }

        case 'BRICKS_REVEAL_WORD': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setBricksMatch((prev) => {
            if (!prev) return prev;
            const nextHits = (
              msg.side === 'host' ? prev.hostWallHits : prev.guestWallHits
            ).slice();
            msg.placements.forEach((brickIdx, letterIndex) => {
              if (
                brickIdx >= 0 &&
                brickIdx < TOTAL_BRICKS &&
                msg.word[letterIndex]
              ) {
                nextHits[brickIdx] = {
                  letterIndex,
                  letter: msg.word[letterIndex],
                };
              }
            });
            if (msg.side === 'host') {
              return {
                ...prev,
                hostWallHits: nextHits,
                hostRevealedSlots: msg.word.split(''),
                hostRevealedSecretWord: msg.word,
              };
            }
            return {
              ...prev,
              guestWallHits: nextHits,
              guestRevealedSlots: msg.word.split(''),
              guestRevealedSecretWord: msg.word,
            };
          });
          break;
        }

        case 'BRICKS_REMATCH_READY': {
          if (role === 'host') {
            broadcastExceptRef.current(msg, fromPeerId);
          }
          setBricksMatch((prev) => {
            if (!prev) return prev;
            const readySet = new Set(prev.rematchReadyIds ?? []);
            const senderId = msg.playerId || (msg.side === 'host' ? 'host' : 'guest');
            readySet.add(senderId);

            const updated: BricksMatchState = {
              ...prev,
              hostRematchReady:
                msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady:
                msg.side === 'guest' ? true : prev.guestRematchReady,
              rematchReadyIds: Array.from(readySet),
            };
            const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
            const allHumansReady = is2v2
              ? updated.teamPlayers!.filter((p) => !p.isAI).every((p) => readySet.has(p.id))
              : updated.hostRematchReady && updated.guestRematchReady;

            if (role === 'host' && allHumansReady) {
              const reset = createInitialBricksState({
                mode: updated.mode,
                teamMode: updated.teamMode,
                teamSlots: cricketSlotsRef.current,
                aiDifficulty: updated.aiDifficulty,
                wordLength: updated.wordLength,
                wordRule: updated.wordRule,
                hostName: updated.hostName,
                guestName: updated.guestName,
                firstTurnSide: 'host',
              });
              aiTeamASecretRef.current =
                reset.teamMode === '2v2' && !hasHumanOnTeam(reset.teamPlayers, 'A')
                  ? createAISecretSetup(reset.wordLength)
                  : null;
              aiTeamBSecretRef.current =
                reset.teamMode === '2v2' && !hasHumanOnTeam(reset.teamPlayers, 'B')
                  ? createAISecretSetup(reset.wordLength)
                  : null;
              scheduleTimer(() => {
                localBricksSecretRef.current = null;
                setLocalBricksSecret(null);
                setBricksMatch(reset);
                soundEngine.playTap();
                sendMessageRef.current({
                  type: 'BRICKS_REMATCH_START',
                  state: reset,
                });
              }, 120);
            }
            return updated;
          });
          break;
        }

        case 'BRICKS_REMATCH_START': {
          soundEngine.playTap();
          localBricksSecretRef.current = null;
          setLocalBricksSecret(null);
          setBricksMatch(msg.state);
          break;
        }

        // Ludo Host-Authoritative Star Topology Handlers
        case 'LUDO_ROLL_REQUEST': {
          if (role !== 'host') break;
          const curr = ludoMatchRef.current;
          if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'ROLL') break;
          const activeSeat = curr.seats[curr.currentTurnIndex];
          const canAct =
            activeSeat &&
            (activeSeat.isAI
              ? curr.aiTakeoverPlayerId === msg.playerId
              : (curr.activeTurnOverridePlayerId ?? activeSeat.playerId) === msg.playerId);
          if (!canAct) {
            break;
          }
          const dice = Math.floor(Math.random() * 6) + 1;
          const next = applyLudoDiceRoll(curr, dice);
          ludoMatchRef.current = next;
          setLudoMatch(next);
          playLudoEventSound(next, myId);
          sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
          break;
        }

        case 'LUDO_MOVE_REQUEST': {
          if (role !== 'host') break;
          const curr = ludoMatchRef.current;
          if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'MOVE') break;
          const activeSeat = curr.seats[curr.currentTurnIndex];
          const canAct =
            activeSeat &&
            (activeSeat.isAI
              ? curr.aiTakeoverPlayerId === msg.playerId
              : (curr.activeTurnOverridePlayerId ?? activeSeat.playerId) === msg.playerId);
          if (!canAct) {
            break;
          }
          const next = applyLudoTokenMove(curr, msg.tokenIndex);
          if (next === curr) break;
          ludoMatchRef.current = next;
          setLudoMatch(next);
          playLudoEventSound(next, myId);
          sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
          break;
        }

        case 'LUDO_STATE_SYNC': {
          if (role === 'host') break;
          ludoMatchRef.current = msg.state;
          setLudoMatch(msg.state);
          playLudoEventSound(msg.state, myId);
          break;
        }

        case 'LUDO_REMATCH_READY': {
          if (role !== 'host') break;
          const curr = ludoMatchRef.current;
          if (!curr) break;
          const readySet = new Set(curr.rematchReadyIds);
          readySet.add(msg.playerId);
          const readyIds = Array.from(readySet);
          const humanSeats = curr.seats.filter((s) => !s.isAI);
          const allReady = humanSeats.every((s) => readySet.has(s.playerId));

          if (allReady) {
            const roster: RoomPlayer[] = curr.seats.map((s) => ({
              id: s.playerId,
              name: s.name,
              color: s.color,
              isHost: s.isHost,
              isAI: s.isAI,
            }));
            const reset = createInitialLudoState({
              mode: curr.mode,
              ludoMode: curr.ludoMode,
              teamSlots: cricketSlotsRef.current,
              aiDifficulty: curr.aiDifficulty,
              playerCount: curr.playerCount,
              tokensPerPlayer: curr.tokensPerPlayer,
              roster,
            });
            lastLudoSoundSeqRef.current = 0;
            ludoMatchRef.current = reset;
            setLudoMatch(reset);
            soundEngine.playTap();
            sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: reset });
          } else {
            const updated: LudoMatchState = {
              ...curr,
              rematchReadyIds: readyIds,
            };
            ludoMatchRef.current = updated;
            setLudoMatch(updated);
            sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: updated });
          }
          break;
        }
      }
    },
    [clearTimers, playLudoEventSound, rebuildHostRoster, scheduleTimer, triggerShakeAndCommit]
  );

  const handlePeerConnected = useCallback(() => {
    if (peerRoleRef.current === 'guest') {
      sendMessageRef.current({
        type: 'HELLO',
        name: playerNameRef.current || 'Player',
        version: 1,
        peerId: myPeerIdRef.current || undefined,
      });
    }
  }, []);

  const handlePeerDisconnected = useCallback(
    (peerId: string) => {
      if (peerRoleRef.current !== 'host') return;
      humanGuestsRef.current = humanGuestsRef.current.filter(
        (g) => g.id !== peerId
      );
      const roster = rebuildHostRoster();
      sendMessageRef.current({ type: 'ROSTER_UPDATE', players: roster });
      sendMessageRef.current({
        type: 'CRICKET_SLOTS_UPDATE',
        slots: cricketSlotsRef.current,
      });

      const currCricket = matchRef.current;
      if (
        currCricket &&
        currCricket.teamMode === '2v2' &&
        currCricket.teamPlayers
      ) {
        const hadPlayer = currCricket.teamPlayers.some(
          (p) => !p.isAI && p.id === peerId
        );
        if (hadPlayer) {
          setMatch((prev) =>
            prev && prev.teamPlayers
              ? {
                  ...prev,
                  teamPlayers: prev.teamPlayers.map((p) =>
                    !p.isAI && p.id === peerId
                      ? { ...p, isAI: true, name: `${p.name} (AI)` }
                      : p
                  ),
                }
              : prev
          );
        }
      }

      const currSoccer = soccerMatchRef.current;
      if (currSoccer && currSoccer.teamMode === '2v2' && currSoccer.teamPlayers) {
        if (currSoccer.teamPlayers.some((p) => !p.isAI && p.id === peerId)) {
          const updated: SoccerMatchState = {
            ...currSoccer,
            teamPlayers: currSoccer.teamPlayers.map((p) =>
              !p.isAI && p.id === peerId ? { ...p, isAI: true, name: `${p.name} (AI)` } : p
            ),
          };
          soccerMatchRef.current = updated;
          setSoccerMatch(updated);
          sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: updated });
        }
      }

      const currDots = dotsMatchRef.current;
      if (currDots && currDots.teamMode === '2v2' && currDots.teamPlayers) {
        if (currDots.teamPlayers.some((p) => !p.isAI && p.id === peerId)) {
          const updated: DotsMatchState = {
            ...currDots,
            teamPlayers: currDots.teamPlayers.map((p) =>
              !p.isAI && p.id === peerId ? { ...p, isAI: true, name: `${p.name} (AI)` } : p
            ),
          };
          dotsMatchRef.current = updated;
          setDotsMatch(updated);
          sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: updated });
        }
      }

      const currBricks = bricksMatchRef.current;
      if (currBricks && currBricks.teamMode === '2v2' && currBricks.teamPlayers) {
        if (currBricks.teamPlayers.some((p) => !p.isAI && p.id === peerId)) {
          const updated: BricksMatchState = {
            ...currBricks,
            teamPlayers: currBricks.teamPlayers.map((p) =>
              !p.isAI && p.id === peerId ? { ...p, isAI: true, name: `${p.name} (AI)` } : p
            ),
          };
          bricksMatchRef.current = updated;
          setBricksMatch(updated);
          sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: updated });
        }
      }

      const currLudo = ludoMatchRef.current;
      if (currLudo && currLudo.phase === 'PLAYING') {
        const hadSeat = currLudo.seats.some(
          (s) => !s.isAI && s.playerId === peerId
        );
        if (hadSeat) {
          const updated: LudoMatchState = {
            ...currLudo,
            seats: currLudo.seats.map((s) =>
              !s.isAI && s.playerId === peerId
                ? { ...s, isAI: true, name: `${s.name} (AI)` }
                : s
            ),
          };
          ludoMatchRef.current = updated;
          setLudoMatch(updated);
          sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: updated });
        }
      }
    },
    [rebuildHostRoster]
  );

  const peer = usePeerConnection({
    onMessage: handlePeerMessage,
    onPeerConnected: handlePeerConnected,
    onPeerDisconnected: handlePeerDisconnected,
  });

  useEffect(() => {
    sendMessageRef.current = peer.sendMessage;
  }, [peer.sendMessage]);

  useEffect(() => {
    broadcastExceptRef.current = peer.broadcastExcept;
  }, [peer.broadcastExcept]);

  useEffect(() => {
    peerRoleRef.current = peer.role;
  }, [peer.role]);

  useEffect(() => {
    myPeerIdRef.current = peer.myPeerId;
  }, [peer.myPeerId]);

  // Auto-open Join Room if URL contains ?room=XXXXX
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get('room');
      if (roomParam) {
        const cleaned = roomParam.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
        if (cleaned.length === 5) {
          setOnlineMode('join');
          setJoinCodeInput(cleaned);
        }
      }
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  const handleSaveName = (name: string) => {
    setPlayerName(name);
    playerNameRef.current = name;
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // Ignore
    }
    if (onlineMode === 'create') {
      const roster = rebuildHostRoster();
      if (peer.status === 'connected') {
        peer.sendMessage({ type: 'ROSTER_UPDATE', players: roster });
        peer.sendMessage({
          type: 'CRICKET_SLOTS_UPDATE',
          slots: cricketSlotsRef.current,
        });
      }
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
    if (!next) soundEngine.playTap();
  };

  // Lobby Actions
  const handleCreateRoom = () => {
    soundEngine.playTap();
    humanGuestsRef.current = [];
    pendingHostSwapsRef.current.clear();
    pendingHostHandoversRef.current.clear();
    setPendingSwapRequest(null);
    setSwapStatusBanner(null);
    setPendingHandoverRequest(null);
    setAskTurnPending(false);
    const freshSlots = createDefaultCricketSlots(playerNameRef.current || 'Host');
    cricketSlotsRef.current = freshSlots;
    setCricketSlots(freshSlots);
    setOpponentName(null);
    setOnlineMode('create');
    rebuildHostRoster();
    peer.createRoom();
  };

  const handleJoinRoom = () => {
    soundEngine.playTap();
    humanGuestsRef.current = [];
    pendingHostSwapsRef.current.clear();
    pendingHostHandoversRef.current.clear();
    setPendingSwapRequest(null);
    setSwapStatusBanner(null);
    setPendingHandoverRequest(null);
    setAskTurnPending(false);
    setRoomRoster([]);
    setOpponentName(null);
    peer.joinRoom(joinCodeInput);
  };

  const handleLeaveRoom = () => {
    soundEngine.playTap();
    clearTimers();
    peer.cleanupPeer();
    humanGuestsRef.current = [];
    pendingHostSwapsRef.current.clear();
    pendingHostHandoversRef.current.clear();
    setPendingSwapRequest(null);
    setSwapStatusBanner(null);
    setPendingHandoverRequest(null);
    setAskTurnPending(false);
    const freshSlots = createDefaultCricketSlots(playerNameRef.current || 'Host');
    cricketSlotsRef.current = freshSlots;
    setCricketSlots(freshSlots);
    roomRosterRef.current = [];
    setRoomRoster([]);
    setOnlineMode('none');
    setOpponentName(null);
    setMatch(null);
    setSoccerMatch(null);
    setIncomingSoccerShot(null);
    setDotsMatch(null);
    setBricksMatch(null);
    setLudoMatch(null);
    lastLudoSoundSeqRef.current = 0;
    localBricksSecretRef.current = null;
    setLocalBricksSecret(null);
    aiTeamASecretRef.current = null;
    aiTeamBSecretRef.current = null;
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    hostPickRef.current = null;
    guestPickRef.current = null;
  };

  const syncLobbySettings = (overrides?: Partial<{
    activeGame: ActiveGame;
    cricketTeamMode: CricketTeamMode;
    soccerTeamMode: GameTeamMode;
    dotsTeamMode: GameTeamMode;
    bricksTeamMode: GameTeamMode;
    ludoMode: LudoMode;
    format: MatchFormat;
    maxWickets: WicketOption;
    maxOvers: OversOption;
    soccerTargetGoals: SoccerTargetGoals;
    dotsGridSize: DotsGridSize;
    bricksWordLength: WordLength;
    bricksWordRule: WordRuleMode;
    ludoPlayerCount: LudoPlayerCount;
    ludoTokensPerPlayer: LudoTokensPerPlayer;
  }>) => {
    if (onlineMode === 'create' && peer.status === 'connected') {
      peer.sendMessage({
        type: 'SETTINGS_UPDATE',
        activeGame: overrides?.activeGame ?? activeGame,
        cricketTeamMode: overrides?.cricketTeamMode ?? cricketTeamMode,
        soccerTeamMode: overrides?.soccerTeamMode ?? soccerTeamMode,
        dotsTeamMode: overrides?.dotsTeamMode ?? dotsTeamMode,
        bricksTeamMode: overrides?.bricksTeamMode ?? bricksTeamMode,
        ludoMode: overrides?.ludoMode ?? ludoMode,
        cricketSlots: cricketSlotsRef.current,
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
    }
  };

  const handleChangeCricketTeamMode = (mode: CricketTeamMode) => {
    soundEngine.playTap();
    setCricketTeamMode(mode);
    cricketTeamModeRef.current = mode;
    syncLobbySettings({ cricketTeamMode: mode });
  };

  const handleChangeSoccerTeamMode = (mode: GameTeamMode) => {
    soundEngine.playTap();
    setSoccerTeamMode(mode);
    soccerTeamModeRef.current = mode;
    syncLobbySettings({ soccerTeamMode: mode });
  };

  const handleChangeDotsTeamMode = (mode: GameTeamMode) => {
    soundEngine.playTap();
    setDotsTeamMode(mode);
    dotsTeamModeRef.current = mode;
    syncLobbySettings({ dotsTeamMode: mode });
  };

  const handleChangeBricksTeamMode = (mode: GameTeamMode) => {
    soundEngine.playTap();
    setBricksTeamMode(mode);
    bricksTeamModeRef.current = mode;
    syncLobbySettings({ bricksTeamMode: mode });
  };

  const handleChangeLudoMode = (mode: LudoMode) => {
    soundEngine.playTap();
    setLudoMode(mode);
    ludoModeRef.current = mode;
    syncLobbySettings({ ludoMode: mode });
  };

  const handleTapCricketSlot = (team: CricketTeamId, slotIndex: 0 | 1) => {
    if (onlineMode === 'none') return;
    const myId = peer.role === 'guest' ? peer.myPeerId || 'guest' : 'host';
    const targetSlot = cricketSlotsRef.current.find(
      (s) => s.team === team && s.slotIndex === slotIndex
    );
    const mySlot = cricketSlotsRef.current.find((s) => s.playerId === myId);
    if (!targetSlot || !mySlot) return;
    if (targetSlot.playerId === myId) return;

    soundEngine.playTap();

    if (targetSlot.playerId === null) {
      if (peer.role === 'host') {
        const currSlots = cricketSlotsRef.current.map((s) => ({ ...s }));
        const srcIdx = currSlots.findIndex((s) => s.playerId === myId);
        const dstIdx = currSlots.findIndex(
          (s) => s.team === team && s.slotIndex === slotIndex
        );
        if (srcIdx >= 0 && dstIdx >= 0) {
          currSlots[dstIdx] = {
            ...currSlots[dstIdx],
            playerId: currSlots[srcIdx].playerId,
            playerName: currSlots[srcIdx].playerName,
            isHost: currSlots[srcIdx].isHost,
          };
          currSlots[srcIdx] = {
            ...currSlots[srcIdx],
            playerId: null,
            playerName: null,
            isHost: false,
          };
          cricketSlotsRef.current = currSlots;
          setCricketSlots(currSlots);
          peer.sendMessage({ type: 'CRICKET_SLOTS_UPDATE', slots: currSlots });
        }
      } else {
        peer.sendMessage({
          type: 'CRICKET_MOVE_SLOT',
          playerId: myId,
          toTeam: team,
          toSlot: slotIndex,
        });
      }
      return;
    }

    const request: CricketSwapRequest = {
      requestId: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromPlayerId: myId,
      fromPlayerName: mySlot.playerName || playerName || 'Player',
      fromTeam: mySlot.team,
      fromSlot: mySlot.slotIndex,
      toPlayerId: targetSlot.playerId,
      toPlayerName: targetSlot.playerName || 'Player',
      toTeam: targetSlot.team,
      toSlot: targetSlot.slotIndex,
    };

    setSwapStatusBanner(`Swap request sent to ${request.toPlayerName}...`);
    scheduleTimer(() => setSwapStatusBanner(null), 3500);

    if (peer.role === 'host') {
      pendingHostSwapsRef.current.set(request.requestId, request);
      peer.sendMessage({ type: 'CRICKET_SWAP_REQUEST', request }, request.toPlayerId);
    } else {
      peer.sendMessage({ type: 'CRICKET_SWAP_REQUEST', request });
    }
  };

  const handleRespondSwapRequest = (accepted: boolean) => {
    if (!pendingSwapRequest) return;
    const req = pendingSwapRequest;
    setPendingSwapRequest(null);
    soundEngine.playTap();

    if (peer.role === 'host') {
      pendingHostSwapsRef.current.delete(req.requestId);
      if (accepted) {
        const currSlots = cricketSlotsRef.current.map((s) => ({ ...s }));
        const idxA = currSlots.findIndex((s) => s.playerId === req.fromPlayerId);
        const idxB = currSlots.findIndex((s) => s.playerId === req.toPlayerId);
        if (idxA >= 0 && idxB >= 0) {
          const aCopy = { ...currSlots[idxA] };
          currSlots[idxA] = {
            ...currSlots[idxA],
            playerId: currSlots[idxB].playerId,
            playerName: currSlots[idxB].playerName,
            isHost: currSlots[idxB].isHost,
          };
          currSlots[idxB] = {
            ...currSlots[idxB],
            playerId: aCopy.playerId,
            playerName: aCopy.playerName,
            isHost: aCopy.isHost,
          };
          cricketSlotsRef.current = currSlots;
          setCricketSlots(currSlots);
          peer.sendMessage({ type: 'CRICKET_SLOTS_UPDATE', slots: currSlots });
        }
      }
      peer.sendMessage(
        { type: 'CRICKET_SWAP_RESPONSE', requestId: req.requestId, accepted },
        req.fromPlayerId
      );
    } else {
      peer.sendMessage({
        type: 'CRICKET_SWAP_RESPONSE',
        requestId: req.requestId,
        accepted,
      });
    }
  };

  const handleChangeFormat = (f: MatchFormat) => {
    soundEngine.playTap();
    setMatchFormat(f);
    const clampedWickets: WicketOption =
      f === 'unlimited' && maxWickets === 7 ? 5 : maxWickets;
    if (clampedWickets !== maxWickets) {
      setMaxWickets(clampedWickets);
    }
    syncLobbySettings({ format: f, maxWickets: clampedWickets });
  };

  const handleChangeWickets = (w: WicketOption) => {
    soundEngine.playTap();
    setMaxWickets(w);
    syncLobbySettings({ maxWickets: w });
  };

  const handleChangeOvers = (o: OversOption) => {
    soundEngine.playTap();
    setMaxOvers(o);
    syncLobbySettings({ maxOvers: o });
  };

  const handleChangeSoccerGoals = (g: SoccerTargetGoals) => {
    soundEngine.playTap();
    setSoccerTargetGoals(g);
    syncLobbySettings({ soccerTargetGoals: g });
  };

  const handleChangeDotsGridSize = (g: DotsGridSize) => {
    soundEngine.playTap();
    setDotsGridSize(g);
    syncLobbySettings({ dotsGridSize: g });
  };

  const handleChangeBricksWordLength = (len: WordLength) => {
    soundEngine.playTap();
    setBricksWordLength(len);
    syncLobbySettings({ bricksWordLength: len });
  };

  const handleChangeBricksWordRule = (rule: WordRuleMode) => {
    soundEngine.playTap();
    setBricksWordRule(rule);
    syncLobbySettings({ bricksWordRule: rule });
  };

  const handleChangeLudoPlayerCount = (count: LudoPlayerCount) => {
    soundEngine.playTap();
    setLudoPlayerCount(count);
    ludoPlayerCountRef.current = count;
    if (onlineMode === 'create') {
      const roster = rebuildHostRoster(count);
      if (peer.status === 'connected') {
        peer.sendMessage({ type: 'ROSTER_UPDATE', players: roster });
      }
    }
    syncLobbySettings({ ludoPlayerCount: count });
  };

  const handleChangeLudoTokensPerPlayer = (count: LudoTokensPerPlayer) => {
    soundEngine.playTap();
    setLudoTokensPerPlayer(count);
    syncLobbySettings({ ludoTokensPerPlayer: count });
  };

  // Seamless 5-in-1 Switcher (Lobby + Active Online/Solo Room without clearing chat)
  const handleSwitchGame = useCallback(
    (targetGame: ActiveGame) => {
      if (targetGame === activeGameRef.current) return;

      const currentCricket = matchRef.current;
      const currentSoccer = soccerMatchRef.current;
      const currentDots = dotsMatchRef.current;
      const currentBricks = bricksMatchRef.current;
      const currentLudo = ludoMatchRef.current;
      const inActiveMatch =
        (currentCricket !== null && currentCricket.phase !== 'LOBBY') ||
        currentSoccer !== null ||
        currentDots !== null ||
        currentBricks !== null ||
        currentLudo !== null;

      if (!inActiveMatch) {
        soundEngine.playTap();
        setActiveGame(targetGame);
        if (onlineModeRef.current === 'create' && peer.status === 'connected') {
          sendMessageRef.current({
            type: 'SETTINGS_UPDATE',
            activeGame: targetGame,
            cricketTeamMode: cricketTeamModeRef.current,
            soccerTeamMode: soccerTeamModeRef.current,
            dotsTeamMode: dotsTeamModeRef.current,
            bricksTeamMode: bricksTeamModeRef.current,
            ludoMode: ludoModeRef.current,
            cricketSlots: cricketSlotsRef.current,
            format: matchFormatRef.current,
            maxWickets: maxWicketsRef.current,
            maxOvers: maxOversRef.current,
            soccerTargetGoals: soccerTargetGoalsRef.current,
            dotsGridSize: dotsGridSizeRef.current,
            bricksWordLength: bricksWordLengthRef.current,
            bricksWordRule: bricksWordRuleRef.current,
            ludoPlayerCount: ludoPlayerCountRef.current,
            ludoTokensPerPlayer: ludoTokensPerPlayerRef.current,
          });
        }
        return;
      }

      // Inside an active Online/Solo room: switch seamlessly & preserve live chat
      clearTimers();
      setIncomingSoccerShot(null);
      setPendingHandoverRequest(null);
      setAskTurnPending(false);

      const roomMode =
        currentCricket?.mode ??
        currentSoccer?.mode ??
        currentDots?.mode ??
        currentBricks?.mode ??
        currentLudo?.mode ??
        (onlineModeRef.current !== 'none' ? 'online' : 'solo');
      const roomAi =
        currentCricket?.aiDifficulty ??
        currentSoccer?.aiDifficulty ??
        currentDots?.aiDifficulty ??
        currentBricks?.aiDifficulty ??
        currentLudo?.aiDifficulty ??
        aiDifficultyRef.current;
      const roomHostName =
        (roomMode === 'solo'
          ? playerNameRef.current || 'You'
          : peerRoleRef.current === 'guest'
            ? opponentNameRef.current || 'Host'
            : playerNameRef.current || 'Host');
      const roomGuestName =
        (roomMode === 'solo'
          ? roomAi === 'pro'
            ? 'Pro AI'
            : 'Casual AI'
          : peerRoleRef.current === 'guest'
            ? playerNameRef.current || 'Player 2'
            : opponentNameRef.current || 'Guest');

      if (targetGame === 'soccer') {
        let nextSoccer: SoccerMatchState;
        if (currentSoccer) {
          if (currentSoccer.phase === 'GOAL_CELEBRATION') {
            const { pucks, ball } = createKickoffFormation();
            const kickOffSide: PlayerSide =
              currentSoccer.lastGoalBy === 'host' ? 'guest' : 'host';
            const kickSlot =
              currentSoccer.teamMode === '2v2'
                ? advanceTurnSlotToSide(currentSoccer.turnSlotIndex, kickOffSide)
                : currentSoccer.turnSlotIndex;
            const kickActor =
              currentSoccer.teamMode === '2v2'
                ? getPlayerAtTurnSlot(currentSoccer.teamPlayers, kickSlot)
                : undefined;
            nextSoccer = {
              ...currentSoccer,
              pucks,
              ball,
              turnSide: kickOffSide,
              turnSlotIndex: kickSlot,
              activeTurnPlayerId: kickActor?.id,
              aiTakeoverPlayerId: null,
              phase: 'AIMING',
              lastGoalBy: null,
            };
          } else if (currentSoccer.phase === 'SIMULATING') {
            nextSoccer = { ...currentSoccer, phase: 'AIMING' };
          } else {
            nextSoccer = currentSoccer;
          }
        } else {
          nextSoccer = createInitialSoccerState({
            mode: roomMode,
            teamMode: soccerTeamModeRef.current,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: roomAi,
            targetGoals: soccerTargetGoalsRef.current,
            hostName: roomHostName,
            guestName: roomGuestName,
            firstTurnSide: 'host',
          });
        }

        setSoccerMatch(nextSoccer);
        setActiveGame('soccer');
        soundEngine.playWhistle();

        if (roomMode === 'online') {
          sendMessageRef.current({
            type: 'SWITCH_GAME',
            game: 'soccer',
            soccerState: nextSoccer,
          });
        }
      } else if (targetGame === 'dots') {
        const nextDots =
          currentDots ??
          createInitialDotsState({
            mode: roomMode,
            teamMode: dotsTeamModeRef.current,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: roomAi,
            gridSize: dotsGridSizeRef.current,
            hostName: roomHostName,
            guestName: roomGuestName,
            firstTurnSide: 'host',
          });

        setDotsMatch(nextDots);
        setActiveGame('dots');
        soundEngine.playTap();

        if (roomMode === 'online') {
          sendMessageRef.current({
            type: 'SWITCH_GAME',
            game: 'dots',
            dotsState: nextDots,
          });
        }
      } else if (targetGame === 'bricks') {
        let nextBricks = currentBricks;
        if (!nextBricks) {
          nextBricks = createInitialBricksState({
            mode: roomMode,
            teamMode: bricksTeamModeRef.current,
            teamSlots: cricketSlotsRef.current,
            aiDifficulty: roomAi,
            wordLength: bricksWordLengthRef.current,
            wordRule: bricksWordRuleRef.current,
            hostName: roomHostName,
            guestName: roomGuestName,
            firstTurnSide: 'host',
          });
          localBricksSecretRef.current = null;
          setLocalBricksSecret(null);
          if (roomMode === 'solo') {
            aiTeamASecretRef.current = null;
            aiTeamBSecretRef.current = createAISecretSetup(
              bricksWordLengthRef.current
            );
          } else if (nextBricks.teamMode === '2v2') {
            aiTeamASecretRef.current = !hasHumanOnTeam(nextBricks.teamPlayers, 'A')
              ? createAISecretSetup(bricksWordLengthRef.current)
              : null;
            aiTeamBSecretRef.current = !hasHumanOnTeam(nextBricks.teamPlayers, 'B')
              ? createAISecretSetup(bricksWordLengthRef.current)
              : null;
          }
        }

        setBricksMatch(nextBricks);
        setActiveGame('bricks');
        soundEngine.playTap();

        if (roomMode === 'online') {
          sendMessageRef.current({
            type: 'SWITCH_GAME',
            game: 'bricks',
            bricksState: nextBricks,
          });
        }
      } else if (targetGame === 'ludo') {
        if (roomMode === 'online' && peerRoleRef.current === 'guest') {
          // Guest requests Host to switch all players cleanly into Ludo
          setActiveGame('ludo');
          soundEngine.playDiceRattle();
          sendMessageRef.current({
            type: 'SWITCH_GAME',
            game: 'ludo',
            ludoState: currentLudo ?? undefined,
          });
        } else {
          let nextLudo = currentLudo;
          if (!nextLudo) {
            const roster =
              roomMode === 'solo'
                ? buildRoomRoster(
                    [{ id: 'host', name: playerNameRef.current || 'You', isHost: true }],
                    ludoPlayerCountRef.current
                  )
                : rebuildHostRoster();
            lastLudoSoundSeqRef.current = 0;
            nextLudo = createInitialLudoState({
              mode: roomMode,
              ludoMode: ludoModeRef.current,
              teamSlots: cricketSlotsRef.current,
              aiDifficulty: roomAi,
              playerCount: ludoPlayerCountRef.current,
              tokensPerPlayer: ludoTokensPerPlayerRef.current,
              roster,
            });
          }
          setLudoMatch(nextLudo);
          setActiveGame('ludo');
          soundEngine.playDiceRattle();

          if (roomMode === 'online') {
            sendMessageRef.current({
              type: 'SWITCH_GAME',
              game: 'ludo',
              ludoState: nextLudo,
            });
          }
        }
      } else {
        const nextCricket =
          currentCricket && currentCricket.phase !== 'LOBBY'
            ? currentCricket
            : createInitialMatchState({
                mode: roomMode,
                teamMode: cricketTeamModeRef.current,
                cricketSlots: cricketSlotsRef.current,
                format: matchFormatRef.current,
                maxWickets: maxWicketsRef.current,
                maxOvers: maxOversRef.current,
                aiDifficulty: roomAi,
                hostName: roomHostName,
                guestName: roomGuestName,
                phase: 'TOSS',
              });

        setMatch(nextCricket);
        setActiveGame('cricket');
        soundEngine.playTap();

        if (roomMode === 'online') {
          sendMessageRef.current({
            type: 'SWITCH_GAME',
            game: 'cricket',
            cricketState: nextCricket,
          });
        }
      }
    },
    [clearTimers, peer.status, rebuildHostRoster]
  );

  const handleStartOnlineMatch = () => {
    clearTimers();
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    hostPickRef.current = null;
    guestPickRef.current = null;
    setIncomingSoccerShot(null);
    setPendingHandoverRequest(null);
    setAskTurnPending(false);
    localBricksSecretRef.current = null;
    setLocalBricksSecret(null);
    aiTeamASecretRef.current = null;
    aiTeamBSecretRef.current = null;

    if (activeGame === 'ludo') {
      soundEngine.playDiceRattle();
      const roster = rebuildHostRoster();
      lastLudoSoundSeqRef.current = 0;
      const initialLudo = createInitialLudoState({
        mode: 'online',
        ludoMode,
        teamSlots: cricketSlotsRef.current,
        aiDifficulty,
        playerCount: ludoPlayerCount,
        tokensPerPlayer: ludoTokensPerPlayer,
        roster,
      });
      setMatch(null);
      setSoccerMatch(null);
      setDotsMatch(null);
      setBricksMatch(null);
      setLudoMatch(initialLudo);
      peer.sendMessage({
        type: 'FULL_STATE_SYNC',
        activeGame: 'ludo',
        players: roster,
        ludoMode,
        cricketSlots: cricketSlotsRef.current,
        cricketState: null,
        soccerState: null,
        dotsState: null,
        bricksState: null,
        ludoState: initialLudo,
      });
      return;
    }

    if (activeGame === 'soccer') {
      soundEngine.playWhistle();
      const initialSoccer = createInitialSoccerState({
        mode: 'online',
        teamMode: soccerTeamMode,
        teamSlots: cricketSlotsRef.current,
        aiDifficulty: 'pro',
        targetGoals: soccerTargetGoals,
        hostName: playerName || 'Host',
        guestName: opponentName || 'Guest',
        firstTurnSide: 'host',
      });
      setMatch(null);
      setDotsMatch(null);
      setBricksMatch(null);
      setLudoMatch(null);
      setSoccerMatch(initialSoccer);
      peer.sendMessage({
        type: 'FULL_STATE_SYNC',
        activeGame: 'soccer',
        soccerTeamMode,
        cricketSlots: cricketSlotsRef.current,
        cricketState: null,
        soccerState: initialSoccer,
        dotsState: null,
        bricksState: null,
        ludoState: null,
      });
      return;
    }

    if (activeGame === 'dots') {
      soundEngine.playTap();
      const initialDots = createInitialDotsState({
        mode: 'online',
        teamMode: dotsTeamMode,
        teamSlots: cricketSlotsRef.current,
        aiDifficulty: 'pro',
        gridSize: dotsGridSize,
        hostName: playerName || 'Host',
        guestName: opponentName || 'Guest',
        firstTurnSide: 'host',
      });
      setMatch(null);
      setSoccerMatch(null);
      setBricksMatch(null);
      setLudoMatch(null);
      setDotsMatch(initialDots);
      peer.sendMessage({
        type: 'FULL_STATE_SYNC',
        activeGame: 'dots',
        dotsTeamMode,
        cricketSlots: cricketSlotsRef.current,
        cricketState: null,
        soccerState: null,
        dotsState: initialDots,
        bricksState: null,
        ludoState: null,
      });
      return;
    }

    if (activeGame === 'bricks') {
      soundEngine.playTap();
      const initialBricks = createInitialBricksState({
        mode: 'online',
        teamMode: bricksTeamMode,
        teamSlots: cricketSlotsRef.current,
        aiDifficulty: 'pro',
        wordLength: bricksWordLength,
        wordRule: bricksWordRule,
        hostName: playerName || 'Host',
        guestName: opponentName || 'Guest',
        firstTurnSide: 'host',
      });
      if (initialBricks.teamMode === '2v2') {
        aiTeamASecretRef.current = !hasHumanOnTeam(initialBricks.teamPlayers, 'A')
          ? createAISecretSetup(bricksWordLength)
          : null;
        aiTeamBSecretRef.current = !hasHumanOnTeam(initialBricks.teamPlayers, 'B')
          ? createAISecretSetup(bricksWordLength)
          : null;
      }
      setMatch(null);
      setSoccerMatch(null);
      setDotsMatch(null);
      setLudoMatch(null);
      setBricksMatch(initialBricks);
      peer.sendMessage({
        type: 'FULL_STATE_SYNC',
        activeGame: 'bricks',
        bricksTeamMode,
        cricketSlots: cricketSlotsRef.current,
        cricketState: null,
        soccerState: null,
        dotsState: null,
        bricksState: initialBricks,
        ludoState: null,
      });
      return;
    }

    soundEngine.playTap();
    const initialCricket = createInitialMatchState({
      mode: 'online',
      teamMode: cricketTeamMode,
      cricketSlots,
      format: matchFormat,
      maxWickets,
      maxOvers,
      aiDifficulty,
      hostName: playerName || 'Host',
      guestName: opponentName || 'Guest',
      phase: 'TOSS',
    });
    setSoccerMatch(null);
    setDotsMatch(null);
    setBricksMatch(null);
    setLudoMatch(null);
    setMatch(initialCricket);
    peer.sendMessage({
      type: 'FULL_STATE_SYNC',
      activeGame: 'cricket',
      cricketTeamMode,
      cricketSlots,
      cricketState: initialCricket,
      soccerState: null,
      dotsState: null,
      bricksState: null,
      ludoState: null,
    });
  };

  const handleStartSoloMatch = () => {
    clearTimers();
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    setIncomingSoccerShot(null);
    setPendingHandoverRequest(null);
    setAskTurnPending(false);
    localBricksSecretRef.current = null;
    setLocalBricksSecret(null);
    aiTeamASecretRef.current = null;
    aiTeamBSecretRef.current = null;

    if (activeGame === 'ludo') {
      soundEngine.playDiceRattle();
      const soloRoster = buildRoomRoster(
        [{ id: 'host', name: playerName || 'You', isHost: true }],
        ludoPlayerCount
      );
      lastLudoSoundSeqRef.current = 0;
      const initialLudo = createInitialLudoState({
        mode: 'solo',
        ludoMode,
        aiDifficulty,
        playerCount: ludoPlayerCount,
        tokensPerPlayer: ludoTokensPerPlayer,
        roster: soloRoster,
      });
      setMatch(null);
      setSoccerMatch(null);
      setDotsMatch(null);
      setBricksMatch(null);
      setLudoMatch(initialLudo);
      return;
    }

    if (activeGame === 'soccer') {
      soundEngine.playWhistle();
      const initialSoccer = createInitialSoccerState({
        mode: 'solo',
        teamMode: soccerTeamMode,
        aiDifficulty,
        targetGoals: soccerTargetGoals,
        hostName: playerName || 'You',
        guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
        firstTurnSide: 'host',
      });
      setMatch(null);
      setDotsMatch(null);
      setBricksMatch(null);
      setLudoMatch(null);
      setSoccerMatch(initialSoccer);
      return;
    }

    if (activeGame === 'dots') {
      soundEngine.playTap();
      const initialDots = createInitialDotsState({
        mode: 'solo',
        teamMode: dotsTeamMode,
        aiDifficulty,
        gridSize: dotsGridSize,
        hostName: playerName || 'You',
        guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
        firstTurnSide: 'host',
      });
      setMatch(null);
      setSoccerMatch(null);
      setBricksMatch(null);
      setLudoMatch(null);
      setDotsMatch(initialDots);
      return;
    }

    if (activeGame === 'bricks') {
      soundEngine.playTap();
      aiTeamBSecretRef.current = createAISecretSetup(bricksWordLength);
      const initialBricks = createInitialBricksState({
        mode: 'solo',
        teamMode: bricksTeamMode,
        aiDifficulty,
        wordLength: bricksWordLength,
        wordRule: bricksWordRule,
        hostName: playerName || 'You',
        guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
        firstTurnSide: 'host',
      });
      setMatch(null);
      setSoccerMatch(null);
      setDotsMatch(null);
      setLudoMatch(null);
      setBricksMatch(initialBricks);
      return;
    }

    soundEngine.playTap();
    const initialCricket = createInitialMatchState({
      mode: 'solo',
      teamMode: cricketTeamMode,
      format: matchFormat,
      maxWickets,
      maxOvers,
      aiDifficulty,
      hostName: playerName || 'You',
      guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
      phase: 'TOSS',
    });
    setSoccerMatch(null);
    setDotsMatch(null);
    setBricksMatch(null);
    setLudoMatch(null);
    setMatch(initialCricket);
  };

  // Derive localSide and localPlayerId across active game
  const activeMode =
    activeGame === 'soccer'
      ? soccerMatch?.mode
      : activeGame === 'dots'
        ? dotsMatch?.mode
        : activeGame === 'bricks'
          ? bricksMatch?.mode
          : activeGame === 'ludo'
            ? ludoMatch?.mode
            : match?.mode;
  const localSide: PlayerSide =
    activeMode === 'online' && peer.role === 'guest' ? 'guest' : 'host';
  const localPlayerId: string =
    activeMode === 'online'
      ? peer.role === 'guest'
        ? peer.myPeerId || 'guest'
        : 'host'
      : 'host';

  // Toss Actions (Hand Cricket)
  const handleGuestCallToss = (call: CoinSide) => {
    if (!match) return;
    soundEngine.playTap();
    setMatch((prev) =>
      prev
        ? {
            ...prev,
            toss: { ...prev.toss, stage: 'READY_TO_FLIP', guestCall: call },
          }
        : prev
    );
    if (match.mode === 'online') {
      peer.sendMessage({ type: 'TOSS_CALL', call, playerId: localPlayerId });
    }
  };

  const handleHostFlipCoin = () => {
    if (!match) return;
    soundEngine.playCoinFlip();
    const coinResult: CoinSide = Math.random() < 0.5 ? 'HEADS' : 'TAILS';
    const callerWon = match.toss.guestCall === coinResult;
    const is2v2 = match.teamMode === '2v2' && Boolean(match.teamPlayers);
    const hasHumanOnTeamB =
      is2v2 && match.teamPlayers
        ? match.teamPlayers.some((p) => p.team === 'B' && !p.isAI)
        : true;
    const callerSide: PlayerSide =
      match.mode === 'online'
        ? hasHumanOnTeamB
          ? 'guest'
          : 'host'
        : 'host';
    const winnerSide: PlayerSide = callerWon
      ? callerSide
      : callerSide === 'host'
        ? 'guest'
        : 'host';

    setMatch((prev) =>
      prev
        ? {
            ...prev,
            toss: {
              ...prev.toss,
              stage: 'FLIPPING',
              coinResult,
              winnerSide,
            },
          }
        : prev
    );

    if (match.mode === 'online') {
      peer.sendMessage({ type: 'TOSS_FLIP_START', coinResult, winnerSide });
    }

    scheduleTimer(() => {
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              toss: { ...prev.toss, stage: 'CHOOSE_INNINGS' },
            }
          : prev
      );

      // If AI-only side won the toss (Solo AI or Online 2v2 where Team B is all AI), auto-choose Bat or Bowl
      const winningSideHasNoHuman =
        match.mode === 'solo'
          ? winnerSide === 'guest'
          : is2v2 && winnerSide === 'guest' && !hasHumanOnTeamB;

      if (winningSideHasNoHuman) {
        scheduleTimer(() => {
          const aiBatter = chooseAITossDecision(match.aiDifficulty);
          soundEngine.playLock();
          setMatch((prev) => {
            if (!prev) return prev;
            const assigned =
              prev.teamMode === '2v2' && prev.teamPlayers
                ? assign2v2InningsPlayers(prev.teamPlayers, aiBatter)
                : {};
            return {
              ...prev,
              ...assigned,
              phase: 'PLAYING',
              battingSide: aiBatter,
              hostLocked: false,
              guestLocked: false,
              batForAITakeover: false,
              bowlForAITakeover: false,
              toss: {
                ...prev.toss,
                firstBatterSide: aiBatter,
              },
            };
          });
          if (match.mode === 'online') {
            peer.sendMessage({ type: 'TOSS_DECISION', firstBatterSide: aiBatter });
          }
        }, 900);
      }
    }, 1150);
  };

  const handleTossWinnerChoose = (firstBatterSide: PlayerSide) => {
    if (!match) return;
    soundEngine.playLock();
    setMatch((prev) => {
      if (!prev) return prev;
      const assigned =
        prev.teamMode === '2v2' && prev.teamPlayers
          ? assign2v2InningsPlayers(prev.teamPlayers, firstBatterSide)
          : {};
      return {
        ...prev,
        ...assigned,
        phase: 'PLAYING',
        battingSide: firstBatterSide,
        hostLocked: false,
        guestLocked: false,
        batForAITakeover: false,
        bowlForAITakeover: false,
        toss: { ...prev.toss, firstBatterSide },
      };
    });
    if (match.mode === 'online') {
      peer.sendMessage({
        type: 'TOSS_DECISION',
        firstBatterSide,
        playerId: localPlayerId,
      });
    }
  };

  const commitCricketAuthorityPick = useCallback(
    (ballNumber: number, teamSide: PlayerSide, value: HandNumber) => {
      const current = matchRef.current;
      if (!current || current.phase !== 'PLAYING') return;
      if (current.reveal?.stage === 'SHAKING') return;
      if (current.ballLog.length + 1 !== ballNumber) return;

      if (teamSide === 'host') {
        hostPickRef.current = { ballNumber, value };
      } else {
        guestPickRef.current = { ballNumber, value };
      }

      setMatch((prev) =>
        prev
          ? {
              ...prev,
              hostLocked: teamSide === 'host' ? true : prev.hostLocked,
              guestLocked: teamSide === 'guest' ? true : prev.guestLocked,
            }
          : prev
      );

      if (current.mode === 'online') {
        sendMessageRef.current({
          type: 'PICK_LOCKED',
          ballNumber,
          lockedSide: teamSide,
        });
      }

      if (
        hostPickRef.current &&
        hostPickRef.current.ballNumber === ballNumber &&
        guestPickRef.current &&
        guestPickRef.current.ballNumber === ballNumber
      ) {
        const hPick = hostPickRef.current.value;
        const gPick = guestPickRef.current.value;
        const { nextState } = resolveBallOutcome(current, hPick, gPick);
        if (current.mode === 'online') {
          sendMessageRef.current({
            type: 'BALL_RESOLVED',
            ballNumber,
            hostPick: hPick,
            guestPick: gPick,
            nextState,
          });
        }
        const myCricketSide = getLocalCricketSide(
          current,
          peerRoleRef.current === 'guest' ? myPeerIdRef.current || 'guest' : 'host',
          peerRoleRef.current === 'guest' ? 'guest' : 'host'
        );
        triggerShakeAndCommit(ballNumber, hPick, gPick, nextState, myCricketSide);
      }
    },
    [triggerShakeAndCommit]
  );

  // 2v2 AI Teammate & AI Opponent Automation (Host-Authoritative / Solo)
  const matchPhaseForAI = match?.phase;
  const matchTeamModeForAI = match?.teamMode;
  const matchBallCountForAI = match?.ballLog.length ?? 0;
  const matchHostLockedForAI = match?.hostLocked ?? false;
  const matchGuestLockedForAI = match?.guestLocked ?? false;
  const matchRevealStageForAI = match?.reveal?.stage;
  const matchBatTakeoverForAI = match?.batForAITakeover ?? false;
  const matchBowlTakeoverForAI = match?.bowlForAITakeover ?? false;
  const matchStrikerIdForAI = match?.strikerId;
  const matchBowlerIdForAI = match?.activeBowlerId;

  useEffect(() => {
    const curr = matchRef.current;
    if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2' || !curr.teamPlayers) {
      return;
    }
    if (curr.reveal?.stage === 'SHAKING') return;
    if (curr.mode === 'online' && peer.role !== 'host') return;

    const ballNumber = curr.ballLog.length + 1;
    const batSide = curr.battingSide;
    const bowlSide: PlayerSide = batSide === 'host' ? 'guest' : 'host';
    const batLocked = batSide === 'host' ? curr.hostLocked : curr.guestLocked;
    const bowlLocked = bowlSide === 'host' ? curr.hostLocked : curr.guestLocked;

    const striker = curr.teamPlayers.find((p) => p.id === curr.strikerId);
    const activeBowler = curr.teamPlayers.find((p) => p.id === curr.activeBowlerId);
    const { maxWickets: effWickets } = getEffectiveLimits(curr);

    const timeouts: number[] = [];

    if (striker?.isAI && !batLocked && !curr.batForAITakeover) {
      const batTeam = striker.team;
      const hasHumanPartner = curr.teamPlayers.some(
        (p) => p.team === batTeam && !p.isAI
      );
      const delayMs = hasHumanPartner ? 2000 : 550;
      const id = window.setTimeout(() => {
        const latest = matchRef.current;
        if (
          !latest ||
          latest.phase !== 'PLAYING' ||
          latest.reveal?.stage === 'SHAKING' ||
          latest.ballLog.length + 1 !== ballNumber ||
          latest.batForAITakeover
        ) {
          return;
        }
        const already =
          batSide === 'host' ? latest.hostLocked : latest.guestLocked;
        if (already) return;
        const aiPick = chooseAINumber({
          difficulty: latest.aiDifficulty,
          aiRole: 'BAT',
          ballLog: latest.ballLog,
          score: latest.score,
          target: latest.target,
          wicketsLeft: effWickets - latest.wickets,
        });
        commitCricketAuthorityPick(ballNumber, batSide, aiPick);
      }, delayMs);
      timeouts.push(id);
    }

    if (activeBowler?.isAI && !bowlLocked && !curr.bowlForAITakeover) {
      const bowlTeam = activeBowler.team;
      const hasHumanPartner = curr.teamPlayers.some(
        (p) => p.team === bowlTeam && !p.isAI
      );
      const delayMs = hasHumanPartner ? 2000 : 520;
      const id = window.setTimeout(() => {
        const latest = matchRef.current;
        if (
          !latest ||
          latest.phase !== 'PLAYING' ||
          latest.reveal?.stage === 'SHAKING' ||
          latest.ballLog.length + 1 !== ballNumber ||
          latest.bowlForAITakeover
        ) {
          return;
        }
        const already =
          bowlSide === 'host' ? latest.hostLocked : latest.guestLocked;
        if (already) return;
        const aiPick = chooseAINumber({
          difficulty: latest.aiDifficulty,
          aiRole: 'BOWL',
          ballLog: latest.ballLog,
          score: latest.score,
          target: latest.target,
          wicketsLeft: effWickets - latest.wickets,
        });
        commitCricketAuthorityPick(ballNumber, bowlSide, aiPick);
      }, delayMs);
      timeouts.push(id);
    }

    return () => {
      timeouts.forEach((id) => window.clearTimeout(id));
    };
  }, [
    matchPhaseForAI,
    matchTeamModeForAI,
    matchBallCountForAI,
    matchHostLockedForAI,
    matchGuestLockedForAI,
    matchRevealStageForAI,
    matchBatTakeoverForAI,
    matchBowlTakeoverForAI,
    matchStrikerIdForAI,
    matchBowlerIdForAI,
    peer.role,
    commitCricketAuthorityPick,
  ]);

  const handleToggleBatForAI = (enabled: boolean) => {
    const current = matchRef.current;
    if (!current || current.phase !== 'PLAYING' || current.teamMode !== '2v2') return;
    if (current.reveal?.stage === 'SHAKING') return;
    const actingSide = getLocalCricketSide(current, localPlayerId, localSide);
    if (actingSide !== current.battingSide) return;
    const batLocked = actingSide === 'host' ? current.hostLocked : current.guestLocked;
    if (batLocked) return;

    soundEngine.playTap();
    if (current.mode === 'solo' || peer.role === 'host') {
      setMatch((prev) =>
        prev ? { ...prev, batForAITakeover: enabled } : prev
      );
      if (current.mode === 'online') {
        peer.sendMessage({
          type: 'CRICKET_BAT_FOR_AI',
          playerId: localPlayerId,
          enabled,
        });
      }
    } else {
      peer.sendMessage({
        type: 'CRICKET_BAT_FOR_AI',
        playerId: localPlayerId,
        enabled,
      });
    }
  };

  const handleToggleBowlForAI = (enabled: boolean) => {
    const current = matchRef.current;
    if (!current || current.phase !== 'PLAYING' || current.teamMode !== '2v2') return;
    if (current.reveal?.stage === 'SHAKING') return;
    const actingSide = getLocalCricketSide(current, localPlayerId, localSide);
    const bowlSide: PlayerSide = current.battingSide === 'host' ? 'guest' : 'host';
    if (actingSide !== bowlSide) return;
    const bowlLocked = bowlSide === 'host' ? current.hostLocked : current.guestLocked;
    if (bowlLocked) return;

    soundEngine.playTap();
    if (current.mode === 'solo' || peer.role === 'host') {
      setMatch((prev) =>
        prev ? { ...prev, bowlForAITakeover: enabled } : prev
      );
      if (current.mode === 'online') {
        peer.sendMessage({
          type: 'CRICKET_BOWL_FOR_AI',
          playerId: localPlayerId,
          enabled,
        });
      }
    } else {
      peer.sendMessage({
        type: 'CRICKET_BOWL_FOR_AI',
        playerId: localPlayerId,
        enabled,
      });
    }
  };

  const handleAskForTurn = useCallback(
    (game: ActiveGame) => {
      if (askTurnPending) return;
      let toPlayerId: string | null = null;
      let toPlayerName = 'Teammate';
      let team: TeamId = 'A';
      let fromPlayerName = playerNameRef.current || 'Teammate';

      if (game === 'cricket') {
        const curr = matchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2' || !curr.teamPlayers) return;
        const me = curr.teamPlayers.find((p) => p.id === localPlayerId);
        if (!me) return;
        team = me.team;
        fromPlayerName = me.name;
        const batTeam: TeamId = curr.battingSide === 'host' ? 'A' : 'B';
        const activeId = me.team === batTeam ? curr.strikerId : curr.activeBowlerId;
        const activeP = curr.teamPlayers.find((p) => p.id === activeId);
        if (!activeP || activeP.isAI || activeP.id === localPlayerId || activeP.team !== me.team) return;
        toPlayerId = activeP.id;
        toPlayerName = activeP.name;
      } else if (game === 'soccer') {
        const curr = soccerMatchRef.current;
        if (!curr || curr.phase !== 'AIMING' || curr.teamMode !== '2v2' || !curr.teamPlayers) return;
        const me = curr.teamPlayers.find((p) => p.id === localPlayerId);
        if (!me) return;
        team = me.team;
        fromPlayerName = me.name;
        const activeP =
          curr.teamPlayers.find((p) => p.id === (curr.activeTurnPlayerId ?? '')) ??
          getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex);
        if (!activeP || activeP.isAI || activeP.id === localPlayerId || activeP.team !== me.team) return;
        toPlayerId = activeP.id;
        toPlayerName = activeP.name;
      } else if (game === 'dots') {
        const curr = dotsMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2' || !curr.teamPlayers) return;
        const me = curr.teamPlayers.find((p) => p.id === localPlayerId);
        if (!me) return;
        team = me.team;
        fromPlayerName = me.name;
        const activeP =
          curr.teamPlayers.find((p) => p.id === (curr.activeTurnPlayerId ?? '')) ??
          getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex);
        if (!activeP || activeP.isAI || activeP.id === localPlayerId || activeP.team !== me.team) return;
        toPlayerId = activeP.id;
        toPlayerName = activeP.name;
      } else if (game === 'bricks') {
        const curr = bricksMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2' || !curr.teamPlayers) return;
        const me = curr.teamPlayers.find((p) => p.id === localPlayerId);
        if (!me) return;
        team = me.team;
        fromPlayerName = me.name;
        const activeP =
          curr.teamPlayers.find((p) => p.id === (curr.activeTurnPlayerId ?? '')) ??
          getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex);
        if (!activeP || activeP.isAI || activeP.id === localPlayerId || activeP.team !== me.team) return;
        toPlayerId = activeP.id;
        toPlayerName = activeP.name;
      } else if (game === 'ludo') {
        const curr = ludoMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.ludoMode !== '2v2') return;
        const me = curr.seats.find((s) => s.playerId === localPlayerId);
        const activeSeat = curr.seats[curr.currentTurnIndex];
        const activeId = curr.activeTurnOverridePlayerId ?? activeSeat?.playerId;
        const activePartner = curr.seats.find((s) => s.playerId === activeId);
        if (!me || !activePartner || activePartner.isAI || activePartner.playerId === localPlayerId || activePartner.team !== me.team) return;
        team = me.team ?? 'A';
        fromPlayerName = me.name;
        toPlayerId = activePartner.playerId;
        toPlayerName = activePartner.name;
      }

      if (!toPlayerId) return;
      soundEngine.playTap();
      setAskTurnPending(true);
      scheduleTimer(() => setAskTurnPending(false), 10000);

      const request: TurnHandoverRequest = {
        requestId: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        game,
        fromPlayerId: localPlayerId,
        fromPlayerName,
        toPlayerId,
        toPlayerName,
        team,
      };

      if (peerRoleRef.current === 'host') {
        pendingHostHandoversRef.current.set(request.requestId, request);
        sendMessageRef.current({ type: 'TURN_HANDOVER_REQUEST', request }, toPlayerId);
      } else {
        sendMessageRef.current({ type: 'TURN_HANDOVER_REQUEST', request });
      }
    },
    [askTurnPending, localPlayerId, scheduleTimer]
  );

  const handleRespondHandover = useCallback((accepted: boolean) => {
    const req = pendingHandoverRequest;
    if (!req) return;
    setPendingHandoverRequest(null);
    soundEngine.playTap();

    if (peerRoleRef.current === 'host') {
      pendingHostHandoversRef.current.delete(req.requestId);
      if (accepted) {
        if (req.game === 'cricket') {
          const curr = matchRef.current;
          if (curr && curr.phase === 'PLAYING' && curr.teamMode === '2v2') {
            const batTeam: TeamId = curr.battingSide === 'host' ? 'A' : 'B';
            const isReqBatting = req.team === batTeam;
            const nextState: MatchState = isReqBatting
              ? {
                  ...curr,
                  strikerId: req.fromPlayerId,
                  nonStrikerId: curr.strikerId,
                }
              : {
                  ...curr,
                  activeBowlerId: req.fromPlayerId,
                };
            matchRef.current = nextState;
            setMatch(nextState);
            sendMessageRef.current({ type: 'CRICKET_STATE_SYNC', state: nextState });
          }
        } else if (req.game === 'soccer') {
          const curr = soccerMatchRef.current;
          if (curr && curr.phase === 'AIMING' && curr.teamMode === '2v2') {
            const nextState: SoccerMatchState = {
              ...curr,
              activeTurnPlayerId: req.fromPlayerId,
              aiTakeoverPlayerId: null,
            };
            soccerMatchRef.current = nextState;
            setSoccerMatch(nextState);
            sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: nextState });
          }
        } else if (req.game === 'dots') {
          const curr = dotsMatchRef.current;
          if (curr && curr.phase === 'PLAYING' && curr.teamMode === '2v2') {
            const nextState: DotsMatchState = {
              ...curr,
              activeTurnPlayerId: req.fromPlayerId,
              aiTakeoverPlayerId: null,
            };
            dotsMatchRef.current = nextState;
            setDotsMatch(nextState);
            sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: nextState });
          }
        } else if (req.game === 'bricks') {
          const curr = bricksMatchRef.current;
          if (curr && curr.phase === 'PLAYING' && curr.teamMode === '2v2') {
            const nextState: BricksMatchState = {
              ...curr,
              activeTurnPlayerId: req.fromPlayerId,
              aiTakeoverPlayerId: null,
            };
            bricksMatchRef.current = nextState;
            setBricksMatch(nextState);
            sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: nextState });
          }
        } else if (req.game === 'ludo') {
          const curr = ludoMatchRef.current;
          if (curr && curr.phase === 'PLAYING' && curr.ludoMode === '2v2') {
            const nextState: LudoMatchState = {
              ...curr,
              activeTurnOverridePlayerId: req.fromPlayerId,
              aiTakeoverPlayerId: null,
            };
            ludoMatchRef.current = nextState;
            setLudoMatch(nextState);
            sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: nextState });
          }
        }
      }
      sendMessageRef.current(
        { type: 'TURN_HANDOVER_RESPONSE', requestId: req.requestId, accepted },
        req.fromPlayerId
      );
    } else {
      sendMessageRef.current({
        type: 'TURN_HANDOVER_RESPONSE',
        requestId: req.requestId,
        accepted,
      });
    }
  }, [pendingHandoverRequest]);

  const handlePlayAITurn = useCallback(
    (game: ActiveGame) => {
      soundEngine.playTap();
      const isAuthority = activeMode !== 'online' || peerRoleRef.current === 'host';
      if (!isAuthority) {
        sendMessageRef.current({
          type: 'PLAY_AI_TURN',
          game,
          playerId: localPlayerId,
        });
        return;
      }

      if (game === 'soccer') {
        const curr = soccerMatchRef.current;
        if (!curr || curr.phase !== 'AIMING' || curr.teamMode !== '2v2') return;
        const nextState: SoccerMatchState = {
          ...curr,
          aiTakeoverPlayerId: localPlayerId,
        };
        soccerMatchRef.current = nextState;
        setSoccerMatch(nextState);
        if (curr.mode === 'online') {
          sendMessageRef.current({ type: 'SOCCER_STATE_SYNC', state: nextState });
        }
      } else if (game === 'dots') {
        const curr = dotsMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2') return;
        const nextState: DotsMatchState = {
          ...curr,
          aiTakeoverPlayerId: localPlayerId,
        };
        dotsMatchRef.current = nextState;
        setDotsMatch(nextState);
        if (curr.mode === 'online') {
          sendMessageRef.current({ type: 'DOTS_STATE_SYNC', state: nextState });
        }
      } else if (game === 'bricks') {
        const curr = bricksMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.teamMode !== '2v2') return;
        const nextState: BricksMatchState = {
          ...curr,
          aiTakeoverPlayerId: localPlayerId,
        };
        bricksMatchRef.current = nextState;
        setBricksMatch(nextState);
        if (curr.mode === 'online') {
          sendMessageRef.current({ type: 'BRICKS_STATE_SYNC', state: nextState });
        }
      } else if (game === 'ludo') {
        const curr = ludoMatchRef.current;
        if (!curr || curr.phase !== 'PLAYING' || curr.ludoMode !== '2v2') return;
        const nextState: LudoMatchState = {
          ...curr,
          aiTakeoverPlayerId: localPlayerId,
        };
        ludoMatchRef.current = nextState;
        setLudoMatch(nextState);
        if (curr.mode === 'online') {
          sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: nextState });
        }
      }
    },
    [activeMode, localPlayerId]
  );

  // Gameplay Pick Action (Hand Cricket 0-6)
  const handlePickNumber = (num: HandNumber) => {
    const current = matchRef.current;
    if (!current || current.phase !== 'PLAYING') return;
    if (current.reveal?.stage === 'SHAKING') return;

    const actingSide = getLocalCricketSide(current, localPlayerId, localSide);

    if (current.teamMode === '2v2' && current.teamPlayers) {
      const isActingBatting = current.battingSide === actingSide;
      const striker = current.teamPlayers.find((p) => p.id === current.strikerId);
      const activeBowler = current.teamPlayers.find(
        (p) => p.id === current.activeBowlerId
      );
      if (
        isActingBatting &&
        striker?.id !== localPlayerId &&
        !(striker?.isAI && current.batForAITakeover)
      ) {
        return;
      }
      if (
        !isActingBatting &&
        activeBowler?.id !== localPlayerId &&
        !(activeBowler?.isAI && current.bowlForAITakeover)
      ) {
        return;
      }
    }

    const alreadyLocked =
      actingSide === 'host' ? current.hostLocked : current.guestLocked;
    if (alreadyLocked) return;

    soundEngine.playLock();
    setLocalPick(num);

    const ballNumber = current.ballLog.length + 1;

    if (current.mode === 'solo') {
      if (current.teamMode === '2v2') {
        commitCricketAuthorityPick(ballNumber, actingSide, num);
        return;
      }

      setMatch((prev) => (prev ? { ...prev, hostLocked: true } : prev));

      const aiPick = chooseAINumber({
        difficulty: current.aiDifficulty,
        aiRole: current.battingSide === 'guest' ? 'BAT' : 'BOWL',
        ballLog: current.ballLog,
        score: current.score,
        target: current.target,
        wicketsLeft: (current.isSuperOver ? 1 : current.maxWickets) - current.wickets,
      });

      scheduleTimer(() => {
        const latest = matchRef.current;
        if (!latest || latest.phase !== 'PLAYING') return;
        const { nextState } = resolveBallOutcome(latest, num, aiPick);
        triggerShakeAndCommit(ballNumber, num, aiPick, nextState, 'host');
      }, 260);
      return;
    }

    // Online PeerJS (1v1 or 2v2)
    if (peer.role === 'host') {
      commitCricketAuthorityPick(ballNumber, actingSide, num);
    } else {
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              hostLocked: actingSide === 'host' ? true : prev.hostLocked,
              guestLocked: actingSide === 'guest' ? true : prev.guestLocked,
            }
          : prev
      );
      peer.sendMessage({
        type: 'PICK_SUBMIT',
        ballNumber,
        value: num,
        playerId: localPlayerId,
      });
    }
  };

  const handleStartNextInnings = () => {
    if (!match) return;
    soundEngine.playTap();
    setMatch((prev) => (prev ? transitionToNextInnings(prev) : prev));
    setLocalPick(null);
    if (match.mode === 'online') {
      peer.sendMessage({ type: 'START_NEXT_INNINGS' });
    }
  };

  // Shared Live Chat Action (works across all 5 games, including 2–4P Ludo group chat)
  const handleSendChat = (text: string, isReaction = false) => {
    const activeRoom =
      activeGameRef.current === 'soccer'
        ? soccerMatchRef.current
        : activeGameRef.current === 'dots'
          ? dotsMatchRef.current
          : activeGameRef.current === 'bricks'
            ? bricksMatchRef.current
            : activeGameRef.current === 'ludo'
              ? ludoMatchRef.current
              : matchRef.current;
    if (!activeRoom || activeRoom.mode !== 'online') return;
    const cleaned = text.trim();
    if (!cleaned) return;
    soundEngine.playChatPop();

    const ludoSeat =
      activeGameRef.current === 'ludo'
        ? ludoMatchRef.current?.seats.find((s) => s.playerId === localPlayerId)
        : undefined;
    const fallbackName =
      activeGameRef.current === 'ludo'
        ? ludoSeat?.name || (localSide === 'host' ? 'Host' : 'Player')
        : localSide === 'host'
          ? (activeRoom as MatchState).hostName
          : (activeRoom as MatchState).guestName;

    const msg: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderId: localPlayerId,
      senderSide: localSide,
      senderName: playerName || fallbackName,
      senderColor: ludoSeat?.color,
      text: cleaned,
      isReaction,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, msg]);
    peer.sendMessage({ type: 'CHAT_MESSAGE', message: msg });
  };

  const handlePlayAgainCricket = () => {
    if (!match) return;
    soundEngine.playTap();

    if (match.mode === 'solo') {
      clearTimers();
      hostPickRef.current = null;
      guestPickRef.current = null;
      setLocalPick(null);
      setMatch(createRematchState(match));
      return;
    }

    const actingSide = getLocalCricketSide(match, localPlayerId, localSide);
    peer.sendMessage({
      type: 'REMATCH_READY',
      side: actingSide,
      playerId: localPlayerId,
    });
    setMatch((prev) => {
      if (!prev) return prev;
      const readySet = new Set(prev.rematchReadyIds ?? []);
      readySet.add(localPlayerId);
      const updated: MatchState = {
        ...prev,
        hostRematchReady: actingSide === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: actingSide === 'guest' ? true : prev.guestRematchReady,
        rematchReadyIds: Array.from(readySet),
      };
      const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
      const allHumansReady = is2v2
        ? updated.teamPlayers!
            .filter((p) => !p.isAI)
            .every((p) => readySet.has(p.id))
        : updated.hostRematchReady && updated.guestRematchReady;

      if (peer.role === 'host' && allHumansReady) {
        const reset = createRematchState(updated);
        scheduleTimer(() => {
          hostPickRef.current = null;
          guestPickRef.current = null;
          setLocalPick(null);
          setMatch(reset);
          peer.sendMessage({ type: 'REMATCH_START', state: reset });
        }, 120);
      }
      return updated;
    });
  };

  // Flick Soccer Handlers (stable callbacks so timers & rAF aren't interrupted)
  const handleClearIncomingShot = useCallback(() => {
    setIncomingSoccerShot(null);
  }, []);

  const handleSoccerLocalShotFired = useCallback(
    (shotId: number, puckIndex: number, vx: number, vy: number) => {
      const curr = soccerMatchRef.current;
      if (!curr) return;

      setSoccerMatch((prev) =>
        prev
          ? {
              ...prev,
              phase: 'SIMULATING',
              shotCount: shotId,
            }
          : prev
      );

      if (curr.mode === 'online') {
        const myId =
          peerRoleRef.current === 'guest' ? myPeerIdRef.current || 'guest' : 'host';
        const fallbackSide: PlayerSide =
          peerRoleRef.current === 'guest' ? 'guest' : 'host';
        const side = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, fallbackSide);
        sendMessageRef.current({
          type: 'SOCCER_SHOT',
          shotId,
          shooterSide: side,
          shooterId: myId,
          puckIndex,
          vx,
          vy,
        });
      }
    },
    []
  );

  const handleSoccerShotResolved = useCallback(
    (payload: {
      shotId: number;
      pucks: SoccerPuck[];
      ball: SoccerBall;
      goalScoredBy: PlayerSide | null;
    }) => {
      const curr = soccerMatchRef.current;
      if (!curr) return;

      const { shotId, pucks, ball, goalScoredBy } = payload;
      const nextHostScore = curr.hostScore + (goalScoredBy === 'host' ? 1 : 0);
      const nextGuestScore = curr.guestScore + (goalScoredBy === 'guest' ? 1 : 0);

      const winnerSide: PlayerSide | null =
        nextHostScore >= curr.targetGoals
          ? 'host'
          : nextGuestScore >= curr.targetGoals
            ? 'guest'
            : null;

      const is2v2 = curr.teamMode === '2v2' && Boolean(curr.teamPlayers);
      let nextPhase: SoccerPhase;
      let nextTurnSide: PlayerSide;
      let nextTurnSlotIndex = curr.turnSlotIndex;
      let nextActiveTurnPlayerId = curr.activeTurnPlayerId;

      if (winnerSide) {
        nextPhase = 'MATCH_OVER';
        nextTurnSide = curr.turnSide;
      } else if (goalScoredBy) {
        nextPhase = 'GOAL_CELEBRATION';
        nextTurnSide = goalScoredBy === 'host' ? 'guest' : 'host';
        if (is2v2) {
          nextTurnSlotIndex = advanceTurnSlotToSide(curr.turnSlotIndex, nextTurnSide);
          nextActiveTurnPlayerId = getPlayerAtTurnSlot(
            curr.teamPlayers,
            nextTurnSlotIndex
          )?.id;
        }
      } else {
        nextPhase = 'AIMING';
        if (is2v2) {
          nextTurnSlotIndex = (curr.turnSlotIndex + 1) % 4;
          nextTurnSide = getTurnSideForSlot(nextTurnSlotIndex);
          nextActiveTurnPlayerId = getPlayerAtTurnSlot(
            curr.teamPlayers,
            nextTurnSlotIndex
          )?.id;
        } else {
          nextTurnSide = curr.turnSide === 'host' ? 'guest' : 'host';
        }
      }

      setSoccerMatch((prev) =>
        prev
          ? {
              ...prev,
              pucks,
              ball,
              hostScore: nextHostScore,
              guestScore: nextGuestScore,
              turnSide: nextTurnSide,
              turnSlotIndex: nextTurnSlotIndex,
              activeTurnPlayerId: nextActiveTurnPlayerId,
              aiTakeoverPlayerId: null,
              phase: nextPhase,
              shotCount: Math.max(prev.shotCount, shotId),
              lastGoalBy: goalScoredBy,
              winnerSide,
            }
          : prev
      );

      if (winnerSide) {
        const myId =
          curr.mode === 'online'
            ? peerRoleRef.current === 'guest'
              ? myPeerIdRef.current || 'guest'
              : 'host'
            : 'host';
        const fallbackSide: PlayerSide =
          curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
        const myEffSide = getLocalTeamSide(
          curr.teamMode,
          curr.teamPlayers,
          myId,
          fallbackSide
        );
        scheduleTimer(() => {
          if (winnerSide === myEffSide) {
            soundEngine.playVictory();
          } else {
            soundEngine.playDefeat();
          }
        }, 350);
      }

      if (curr.mode === 'online') {
        sendMessageRef.current({
          type: 'SOCCER_SNAPSHOT',
          shotId,
          pucks,
          ball,
          hostScore: nextHostScore,
          guestScore: nextGuestScore,
          turnSide: nextTurnSide,
          turnSlotIndex: nextTurnSlotIndex,
          activeTurnPlayerId: nextActiveTurnPlayerId,
          phase: nextPhase,
          lastGoalBy: goalScoredBy,
          winnerSide,
        });
      }

      if (goalScoredBy && !winnerSide) {
        scheduleTimer(() => {
          const latest = soccerMatchRef.current;
          if (!latest || latest.phase !== 'GOAL_CELEBRATION') return;

          const { pucks: resetPucks, ball: resetBall } = createKickoffFormation();
          const kickOffSide: PlayerSide = goalScoredBy === 'host' ? 'guest' : 'host';
          const kickSlot = latest.turnSlotIndex;
          const kickActor = latest.activeTurnPlayerId;

          soundEngine.playWhistle();
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  pucks: resetPucks,
                  ball: resetBall,
                  turnSide: kickOffSide,
                  turnSlotIndex: kickSlot,
                  activeTurnPlayerId: kickActor,
                  aiTakeoverPlayerId: null,
                  phase: 'AIMING',
                  lastGoalBy: null,
                }
              : prev
          );

          if (latest.mode === 'online') {
            sendMessageRef.current({
              type: 'SOCCER_KICKOFF_RESET',
              kickOffSide,
              turnSlotIndex: kickSlot,
              activeTurnPlayerId: kickActor,
              pucks: resetPucks,
              ball: resetBall,
            });
          }
        }, 1800);
      }
    },
    [scheduleTimer]
  );

  const handleSoccerTurnTimeout = useCallback(() => {
    const curr = soccerMatchRef.current;
    if (!curr || curr.phase !== 'AIMING') return;

    const is2v2 = curr.teamMode === '2v2' && Boolean(curr.teamPlayers);
    const nextTurnSlotIndex = is2v2 ? (curr.turnSlotIndex + 1) % 4 : curr.turnSlotIndex;
    const nextTurnSide: PlayerSide = is2v2
      ? getTurnSideForSlot(nextTurnSlotIndex)
      : curr.turnSide === 'host'
        ? 'guest'
        : 'host';
    const nextActiveTurnPlayerId = is2v2
      ? getPlayerAtTurnSlot(curr.teamPlayers, nextTurnSlotIndex)?.id
      : undefined;

    soundEngine.playTap();
    setSoccerMatch((prev) =>
      prev
        ? {
            ...prev,
            turnSide: nextTurnSide,
            turnSlotIndex: nextTurnSlotIndex,
            activeTurnPlayerId: nextActiveTurnPlayerId,
            aiTakeoverPlayerId: null,
          }
        : prev
    );

    if (curr.mode === 'online') {
      sendMessageRef.current({
        type: 'SOCCER_TURN_TIMEOUT',
        nextTurnSide,
        nextTurnSlotIndex,
        nextActiveTurnPlayerId,
      });
    }
  }, []);

  const handleSoccerRematch = useCallback(() => {
    const curr = soccerMatchRef.current;
    if (!curr) return;
    soundEngine.playTap();

    if (curr.mode === 'solo') {
      clearTimers();
      setIncomingSoccerShot(null);
      setSoccerMatch(
        createInitialSoccerState({
          mode: 'solo',
          teamMode: curr.teamMode,
          aiDifficulty: curr.aiDifficulty,
          targetGoals: curr.targetGoals,
          hostName: curr.hostName,
          guestName: curr.guestName,
          firstTurnSide: 'host',
        })
      );
      soundEngine.playWhistle();
      return;
    }

    const myId =
      peerRoleRef.current === 'guest' ? myPeerIdRef.current || 'guest' : 'host';
    const fallbackSide: PlayerSide =
      peerRoleRef.current === 'guest' ? 'guest' : 'host';
    const side = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, fallbackSide);
    sendMessageRef.current({ type: 'SOCCER_REMATCH_READY', side, playerId: myId });

    setSoccerMatch((prev) => {
      if (!prev) return prev;
      const readySet = new Set(prev.rematchReadyIds ?? []);
      readySet.add(myId);
      const updated: SoccerMatchState = {
        ...prev,
        hostRematchReady: side === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: side === 'guest' ? true : prev.guestRematchReady,
        rematchReadyIds: Array.from(readySet),
      };
      const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
      const allHumansReady = is2v2
        ? updated.teamPlayers!.filter((p) => !p.isAI).every((p) => readySet.has(p.id))
        : updated.hostRematchReady && updated.guestRematchReady;

      if (peerRoleRef.current === 'host' && allHumansReady) {
        const reset = createInitialSoccerState({
          mode: updated.mode,
          teamMode: updated.teamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: updated.aiDifficulty,
          targetGoals: updated.targetGoals,
          hostName: updated.hostName,
          guestName: updated.guestName,
          firstTurnSide: 'host',
        });
        scheduleTimer(() => {
          setIncomingSoccerShot(null);
          setSoccerMatch(reset);
          soundEngine.playWhistle();
          sendMessageRef.current({ type: 'SOCCER_REMATCH_START', state: reset });
        }, 120);
      }
      return updated;
    });
  }, [clearTimers, scheduleTimer]);

  // Dots & Boxes Handlers (stable callbacks)
  const handleDotsDrawLine = useCallback(
    (orientation: DotsLineOrientation, index: number, side: PlayerSide) => {
      const curr = dotsMatchRef.current;
      if (!curr || curr.phase !== 'PLAYING' || curr.turnSide !== side) return;

      const myId =
        curr.mode === 'online'
          ? peerRoleRef.current === 'guest'
            ? myPeerIdRef.current || 'guest'
            : 'host'
          : 'host';
      const activeActor =
        curr.teamMode === '2v2' && curr.teamPlayers
          ? curr.teamPlayers.find((p) => p.id === (curr.activeTurnPlayerId ?? '')) ??
            getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex)
          : undefined;
      const actorId =
        curr.teamMode === '2v2'
          ? activeActor?.isAI && curr.aiTakeoverPlayerId
            ? curr.aiTakeoverPlayerId
            : activeActor?.id ?? myId
          : myId;
      const actorName = activeActor?.isAI && curr.aiTakeoverPlayerId
        ? curr.teamPlayers?.find((p) => p.id === curr.aiTakeoverPlayerId)?.name
        : activeActor?.name;

      const result = applyDotsMove(curr, orientation, index, side, actorName);
      if (!result) return;

      if (result.capturedCount > 0) {
        soundEngine.playDotsCapture(
          result.capturedCount,
          result.nextState.bonusStreak || result.capturedCount
        );
      } else {
        soundEngine.playDotsLine();
      }

      if (result.nextState.phase === 'MATCH_OVER') {
        const fallbackSide: PlayerSide =
          curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
        const myEffSide = getLocalTeamSide(
          curr.teamMode,
          curr.teamPlayers,
          myId,
          fallbackSide
        );
        scheduleTimer(() => {
          if (result.nextState.winnerSide === myEffSide) {
            soundEngine.playVictory();
          } else if (result.nextState.winnerSide !== 'TIE') {
            soundEngine.playDefeat();
          } else {
            soundEngine.playFour();
          }
        }, 350);
      }

      setDotsMatch(result.nextState);

      if (curr.mode === 'online') {
        sendMessageRef.current({
          type: 'DOTS_MOVE',
          orientation,
          index,
          side,
          playerId: actorId,
          moveNumber: result.nextState.totalMoves,
        });
      }
    },
    [scheduleTimer]
  );

  const handleDotsRematch = useCallback(() => {
    const curr = dotsMatchRef.current;
    if (!curr) return;
    soundEngine.playTap();

    if (curr.mode === 'solo') {
      clearTimers();
      setDotsMatch(
        createInitialDotsState({
          mode: 'solo',
          teamMode: curr.teamMode,
          aiDifficulty: curr.aiDifficulty,
          gridSize: curr.gridSize,
          hostName: curr.hostName,
          guestName: curr.guestName,
          firstTurnSide: 'host',
        })
      );
      return;
    }

    const myId =
      peerRoleRef.current === 'guest' ? myPeerIdRef.current || 'guest' : 'host';
    const fallbackSide: PlayerSide =
      peerRoleRef.current === 'guest' ? 'guest' : 'host';
    const side = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, fallbackSide);
    sendMessageRef.current({ type: 'DOTS_REMATCH_READY', side, playerId: myId });

    setDotsMatch((prev) => {
      if (!prev) return prev;
      const readySet = new Set(prev.rematchReadyIds ?? []);
      readySet.add(myId);
      const updated: DotsMatchState = {
        ...prev,
        hostRematchReady: side === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: side === 'guest' ? true : prev.guestRematchReady,
        rematchReadyIds: Array.from(readySet),
      };
      const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
      const allHumansReady = is2v2
        ? updated.teamPlayers!.filter((p) => !p.isAI).every((p) => readySet.has(p.id))
        : updated.hostRematchReady && updated.guestRematchReady;

      if (peerRoleRef.current === 'host' && allHumansReady) {
        const reset = createInitialDotsState({
          mode: updated.mode,
          teamMode: updated.teamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: updated.aiDifficulty,
          gridSize: updated.gridSize,
          hostName: updated.hostName,
          guestName: updated.guestName,
          firstTurnSide: 'host',
        });
        scheduleTimer(() => {
          setDotsMatch(reset);
          soundEngine.playTap();
          sendMessageRef.current({ type: 'DOTS_REMATCH_START', state: reset });
        }, 120);
      }
      return updated;
    });
  }, [clearTimers, scheduleTimer]);

  // Word Bricks Handlers (stable callbacks)
  const handleBricksLockSetup = useCallback((setup: BricksSecretSetup) => {
    const curr = bricksMatchRef.current;
    if (!curr || curr.phase !== 'SETUP') return;

    const myId =
      curr.mode === 'online'
        ? peerRoleRef.current === 'guest'
          ? myPeerIdRef.current || 'guest'
          : 'host'
        : 'host';
    const fallbackSide: PlayerSide =
      curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
    const side = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, fallbackSide);

    localBricksSecretRef.current = setup;
    setLocalBricksSecret(setup);

    setBricksMatch((prev) => {
      if (!prev || prev.phase !== 'SETUP') return prev;
      const nextHostReady = side === 'host' ? true : prev.hostReady;
      const nextGuestReady = side === 'guest' ? true : prev.guestReady;
      const bothReady = nextHostReady && nextGuestReady;
      if (bothReady) {
        soundEngine.playWhistle();
      } else {
        soundEngine.playLock();
      }
      return {
        ...prev,
        hostReady: nextHostReady,
        guestReady: nextGuestReady,
        teamADefenderId: side === 'host' ? myId : prev.teamADefenderId,
        teamBDefenderId: side === 'guest' ? myId : prev.teamBDefenderId,
        phase: bothReady ? 'PLAYING' : 'SETUP',
      };
    });

    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'BRICKS_LOCKED', side, playerId: myId });
      if (curr.teamMode === '2v2') {
        sendMessageRef.current({
          type: 'BRICKS_TEAM_SECRET_SYNC',
          team: side === 'host' ? 'A' : 'B',
          secret: setup,
        });
      }
    }
  }, []);

  const handleBricksSmashBrick = useCallback(
    (brickIndex: number, attackerSide: PlayerSide) => {
      const curr = bricksMatchRef.current;
      if (
        !curr ||
        curr.phase !== 'PLAYING' ||
        curr.turnSide !== attackerSide ||
        curr.pendingSmash ||
        curr.pendingGuess
      ) {
        return;
      }

      const wallSmashed =
        attackerSide === 'host' ? curr.guestWallSmashed : curr.hostWallSmashed;
      if (wallSmashed[brickIndex]) return;

      bricksSeqRef.current += 1;
      const seq = bricksSeqRef.current;

      const myId =
        curr.mode === 'online'
          ? peerRoleRef.current === 'guest'
            ? myPeerIdRef.current || 'guest'
            : 'host'
          : 'host';
      const fallbackSide: PlayerSide =
        curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
      const myEffSide = getLocalTeamSide(
        curr.teamMode,
        curr.teamPlayers,
        myId,
        fallbackSide
      );
      const activeActor =
        curr.teamMode === '2v2' && curr.teamPlayers
          ? curr.teamPlayers.find((p) => p.id === (curr.activeTurnPlayerId ?? '')) ??
            getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex)
          : undefined;
      const attackerId =
        curr.teamMode === '2v2'
          ? activeActor?.isAI && curr.aiTakeoverPlayerId
            ? curr.aiTakeoverPlayerId
            : activeActor?.id ?? myId
          : myId;
      const attackerName = activeActor?.isAI && curr.aiTakeoverPlayerId
        ? curr.teamPlayers?.find((p) => p.id === curr.aiTakeoverPlayerId)?.name
        : activeActor?.name;

      const defenderTeam: TeamId = attackerSide === 'host' ? 'B' : 'A';
      const defenderSide: PlayerSide = defenderTeam === 'A' ? 'host' : 'guest';

      const canEvaluateDirectly =
        curr.mode === 'solo' ||
        (curr.teamMode === '2v2' &&
          peerRoleRef.current === 'host' &&
          (!hasHumanOnTeam(curr.teamPlayers, defenderTeam) ||
            (defenderSide === myEffSide && localBricksSecretRef.current !== null)));

      if (canEvaluateDirectly) {
        const defenderSecret =
          defenderSide === 'host'
            ? hasHumanOnTeam(curr.teamPlayers, 'A') || curr.mode === 'solo'
              ? localBricksSecretRef.current
              : aiTeamASecretRef.current
            : curr.mode === 'online' && hasHumanOnTeam(curr.teamPlayers, 'B')
              ? localBricksSecretRef.current
              : aiTeamBSecretRef.current;
        if (!defenderSecret) return;

        const alreadyRevealedSlots =
          attackerSide === 'host'
            ? curr.guestRevealedSlots
            : curr.hostRevealedSlots;

        const evalRes = evaluateSmashAgainstSecret(
          defenderSecret,
          brickIndex,
          alreadyRevealedSlots
        );

        if (evalRes.hit) {
          soundEngine.playLetterFound();
        } else {
          soundEngine.playBrickSmash();
        }

        const resultPayload = {
          type: 'BRICKS_SMASH_RESULT' as const,
          attackerSide,
          attackerName,
          brickIndex,
          hit: evalRes.hit,
          letter: evalRes.letter,
          letterIndex: evalRes.letterIndex,
          isVictory: evalRes.isVictory,
          defenderSecretWord: evalRes.isVictory ? defenderSecret.word : undefined,
          defenderPlacements: evalRes.isVictory ? defenderSecret.placements : undefined,
          seq,
        };

        const next = applyBricksSmashResult(curr, resultPayload);

        const finalNext: BricksMatchState =
          next.phase === 'MATCH_OVER'
            ? {
                ...next,
                hostRevealedSecretWord:
                  (defenderSide === 'host'
                    ? defenderSecret.word
                    : localBricksSecretRef.current?.word ?? aiTeamASecretRef.current?.word) ??
                  next.hostRevealedSecretWord,
                guestRevealedSecretWord:
                  (defenderSide === 'guest'
                    ? defenderSecret.word
                    : aiTeamBSecretRef.current?.word ?? localBricksSecretRef.current?.word) ??
                  next.guestRevealedSecretWord,
              }
            : next;

        if (finalNext.phase === 'MATCH_OVER') {
          scheduleTimer(() => {
            if (finalNext.winnerSide === myEffSide) {
              soundEngine.playVictory();
            } else {
              soundEngine.playDefeat();
            }
          }, 350);
        }

        setBricksMatch(finalNext);
        if (curr.mode === 'online') {
          sendMessageRef.current(resultPayload);
        }
        return;
      }

      // Online PeerJS: optimistic pending lock + request defender evaluation
      setBricksMatch((prev) =>
        prev
          ? { ...prev, pendingSmash: { attackerSide, brickIndex } }
          : prev
      );
      sendMessageRef.current({
        type: 'BRICKS_SMASH_REQUEST',
        attackerSide,
        attackerId,
        brickIndex,
        seq,
      });
    },
    [scheduleTimer]
  );

  const handleBricksGuessWord = useCallback(
    (guess: string, attackerSide: PlayerSide) => {
      const curr = bricksMatchRef.current;
      if (
        !curr ||
        curr.phase !== 'PLAYING' ||
        curr.turnSide !== attackerSide ||
        curr.wordLength < 6 ||
        curr.pendingSmash ||
        curr.pendingGuess
      ) {
        return;
      }

      const alreadyUsed =
        attackerSide === 'host' ? curr.hostGuessUsed : curr.guestGuessUsed;
      if (alreadyUsed) return;

      const cleanedGuess = guess.trim().toUpperCase();
      if (cleanedGuess.length !== curr.wordLength) return;

      bricksSeqRef.current += 1;
      const seq = bricksSeqRef.current;

      const myId =
        curr.mode === 'online'
          ? peerRoleRef.current === 'guest'
            ? myPeerIdRef.current || 'guest'
            : 'host'
          : 'host';
      const fallbackSide: PlayerSide =
        curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
      const myEffSide = getLocalTeamSide(
        curr.teamMode,
        curr.teamPlayers,
        myId,
        fallbackSide
      );
      const activeActor =
        curr.teamMode === '2v2' && curr.teamPlayers
          ? curr.teamPlayers.find((p) => p.id === (curr.activeTurnPlayerId ?? '')) ??
            getPlayerAtTurnSlot(curr.teamPlayers, curr.turnSlotIndex)
          : undefined;
      const attackerId =
        curr.teamMode === '2v2'
          ? activeActor?.isAI && curr.aiTakeoverPlayerId
            ? curr.aiTakeoverPlayerId
            : activeActor?.id ?? myId
          : myId;
      const attackerName = activeActor?.isAI && curr.aiTakeoverPlayerId
        ? curr.teamPlayers?.find((p) => p.id === curr.aiTakeoverPlayerId)?.name
        : activeActor?.name;

      const defenderTeam: TeamId = attackerSide === 'host' ? 'B' : 'A';
      const defenderSide: PlayerSide = defenderTeam === 'A' ? 'host' : 'guest';

      const canEvaluateDirectly =
        curr.mode === 'solo' ||
        (curr.teamMode === '2v2' &&
          peerRoleRef.current === 'host' &&
          (!hasHumanOnTeam(curr.teamPlayers, defenderTeam) ||
            (defenderSide === myEffSide && localBricksSecretRef.current !== null)));

      if (canEvaluateDirectly) {
        const defenderSecret =
          defenderSide === 'host'
            ? hasHumanOnTeam(curr.teamPlayers, 'A') || curr.mode === 'solo'
              ? localBricksSecretRef.current
              : aiTeamASecretRef.current
            : curr.mode === 'online' && hasHumanOnTeam(curr.teamPlayers, 'B')
              ? localBricksSecretRef.current
              : aiTeamBSecretRef.current;
        if (!defenderSecret) return;

        const correct =
          cleanedGuess === defenderSecret.word.trim().toUpperCase();

        if (correct) {
          scheduleTimer(() => {
            if (attackerSide === myEffSide) {
              soundEngine.playVictory();
            } else {
              soundEngine.playDefeat();
            }
          }, 350);
        } else {
          soundEngine.playWrongGuess();
        }

        const resultPayload = {
          type: 'BRICKS_GUESS_RESULT' as const,
          attackerSide,
          attackerName,
          guess: cleanedGuess,
          correct,
          defenderSecretWord: correct ? defenderSecret.word : undefined,
          defenderPlacements: correct ? defenderSecret.placements : undefined,
          seq,
        };

        const next = applyBricksGuessResult(curr, resultPayload);

        const finalNext: BricksMatchState =
          next.phase === 'MATCH_OVER'
            ? {
                ...next,
                hostRevealedSecretWord:
                  (defenderSide === 'host'
                    ? defenderSecret.word
                    : localBricksSecretRef.current?.word ?? aiTeamASecretRef.current?.word) ??
                  next.hostRevealedSecretWord,
                guestRevealedSecretWord:
                  (defenderSide === 'guest'
                    ? defenderSecret.word
                    : aiTeamBSecretRef.current?.word ?? localBricksSecretRef.current?.word) ??
                  next.guestRevealedSecretWord,
              }
            : next;

        setBricksMatch(finalNext);
        if (curr.mode === 'online') {
          sendMessageRef.current(resultPayload);
        }
        return;
      }

      // Online PeerJS: optimistic pending guess + request defender check
      setBricksMatch((prev) =>
        prev
          ? { ...prev, pendingGuess: { attackerSide, guess: cleanedGuess } }
          : prev
      );
      sendMessageRef.current({
        type: 'BRICKS_GUESS_REQUEST',
        attackerSide,
        attackerId,
        guess: cleanedGuess,
        seq,
      });
    },
    [scheduleTimer]
  );

  const handleBricksRematch = useCallback(() => {
    const curr = bricksMatchRef.current;
    if (!curr) return;
    soundEngine.playTap();

    if (curr.mode === 'solo') {
      clearTimers();
      localBricksSecretRef.current = null;
      setLocalBricksSecret(null);
      aiTeamASecretRef.current = null;
      aiTeamBSecretRef.current = createAISecretSetup(curr.wordLength);
      setBricksMatch(
        createInitialBricksState({
          mode: 'solo',
          teamMode: curr.teamMode,
          aiDifficulty: curr.aiDifficulty,
          wordLength: curr.wordLength,
          wordRule: curr.wordRule,
          hostName: curr.hostName,
          guestName: curr.guestName,
          firstTurnSide: 'host',
        })
      );
      return;
    }

    const myId =
      peerRoleRef.current === 'guest' ? myPeerIdRef.current || 'guest' : 'host';
    const fallbackSide: PlayerSide =
      peerRoleRef.current === 'guest' ? 'guest' : 'host';
    const side = getLocalTeamSide(curr.teamMode, curr.teamPlayers, myId, fallbackSide);
    sendMessageRef.current({ type: 'BRICKS_REMATCH_READY', side, playerId: myId });

    setBricksMatch((prev) => {
      if (!prev) return prev;
      const readySet = new Set(prev.rematchReadyIds ?? []);
      readySet.add(myId);
      const updated: BricksMatchState = {
        ...prev,
        hostRematchReady: side === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: side === 'guest' ? true : prev.guestRematchReady,
        rematchReadyIds: Array.from(readySet),
      };
      const is2v2 = updated.teamMode === '2v2' && Boolean(updated.teamPlayers);
      const allHumansReady = is2v2
        ? updated.teamPlayers!.filter((p) => !p.isAI).every((p) => readySet.has(p.id))
        : updated.hostRematchReady && updated.guestRematchReady;

      if (peerRoleRef.current === 'host' && allHumansReady) {
        const reset = createInitialBricksState({
          mode: updated.mode,
          teamMode: updated.teamMode,
          teamSlots: cricketSlotsRef.current,
          aiDifficulty: updated.aiDifficulty,
          wordLength: updated.wordLength,
          wordRule: updated.wordRule,
          hostName: updated.hostName,
          guestName: updated.guestName,
          firstTurnSide: 'host',
        });
        aiTeamASecretRef.current =
          reset.teamMode === '2v2' && !hasHumanOnTeam(reset.teamPlayers, 'A')
            ? createAISecretSetup(reset.wordLength)
            : null;
        aiTeamBSecretRef.current =
          reset.teamMode === '2v2' && !hasHumanOnTeam(reset.teamPlayers, 'B')
            ? createAISecretSetup(reset.wordLength)
            : null;
        scheduleTimer(() => {
          localBricksSecretRef.current = null;
          setLocalBricksSecret(null);
          setBricksMatch(reset);
          soundEngine.playTap();
          sendMessageRef.current({ type: 'BRICKS_REMATCH_START', state: reset });
        }, 120);
      }
      return updated;
    });
  }, [clearTimers, scheduleTimer]);

  // Ludo Handlers (Host-Authoritative Star Topology + Solo AI)
  const handleLudoRollDice = useCallback(() => {
    const curr = ludoMatchRef.current;
    if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'ROLL') return;

    const myId =
      curr.mode === 'online'
        ? peerRoleRef.current === 'guest'
          ? myPeerIdRef.current || 'guest'
          : 'host'
        : 'host';

    if (curr.mode === 'online' && peerRoleRef.current === 'guest') {
      const activeSeat = curr.seats[curr.currentTurnIndex];
      const canAct =
        activeSeat &&
        (activeSeat.isAI
          ? curr.aiTakeoverPlayerId === myId
          : (curr.activeTurnOverridePlayerId ?? activeSeat.playerId) === myId);
      if (!canAct) return;
      sendMessageRef.current({ type: 'LUDO_ROLL_REQUEST', playerId: myId });
      return;
    }

    const dice = Math.floor(Math.random() * 6) + 1;
    const next = applyLudoDiceRoll(curr, dice);
    ludoMatchRef.current = next;
    setLudoMatch(next);
    playLudoEventSound(next, myId);

    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
    }
  }, [playLudoEventSound]);

  const handleLudoMoveToken = useCallback(
    (tokenIndex: number) => {
      const curr = ludoMatchRef.current;
      if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'MOVE') return;

      const myId =
        curr.mode === 'online'
          ? peerRoleRef.current === 'guest'
            ? myPeerIdRef.current || 'guest'
            : 'host'
          : 'host';

      if (curr.mode === 'online' && peerRoleRef.current === 'guest') {
        const activeSeat = curr.seats[curr.currentTurnIndex];
        const canAct =
          activeSeat &&
          (activeSeat.isAI
            ? curr.aiTakeoverPlayerId === myId
            : (curr.activeTurnOverridePlayerId ?? activeSeat.playerId) === myId);
        if (!canAct) return;
        sendMessageRef.current({
          type: 'LUDO_MOVE_REQUEST',
          playerId: myId,
          tokenIndex,
        });
        return;
      }

      const next = applyLudoTokenMove(curr, tokenIndex);
      if (next === curr) return;
      ludoMatchRef.current = next;
      setLudoMatch(next);
      playLudoEventSound(next, myId);

      if (curr.mode === 'online') {
        sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
      }
    },
    [playLudoEventSound]
  );

  const handleLudoAutoAdvanceTurn = useCallback(() => {
    const curr = ludoMatchRef.current;
    if (!curr || curr.phase !== 'PLAYING' || curr.turnStep !== 'ANIMATING') return;
    if (curr.mode === 'online' && peerRoleRef.current === 'guest') return;

    const next = advanceLudoNoMoveTurn(curr);
    ludoMatchRef.current = next;
    setLudoMatch(next);

    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: next });
    }
  }, []);

  const handleLudoRematch = useCallback(() => {
    const curr = ludoMatchRef.current;
    if (!curr) return;
    soundEngine.playTap();

    const roster: RoomPlayer[] = curr.seats.map((s) => ({
      id: s.playerId,
      name: s.name,
      color: s.color,
      isHost: s.isHost,
      isAI: s.isAI,
    }));

    if (curr.mode === 'solo') {
      clearTimers();
      lastLudoSoundSeqRef.current = 0;
      const reset = createInitialLudoState({
        mode: 'solo',
        ludoMode: curr.ludoMode,
        aiDifficulty: curr.aiDifficulty,
        playerCount: curr.playerCount,
        tokensPerPlayer: curr.tokensPerPlayer,
        roster,
      });
      ludoMatchRef.current = reset;
      setLudoMatch(reset);
      return;
    }

    const myId =
      peerRoleRef.current === 'guest'
        ? myPeerIdRef.current || 'guest'
        : 'host';

    if (peerRoleRef.current === 'guest') {
      sendMessageRef.current({ type: 'LUDO_REMATCH_READY', playerId: myId });
      return;
    }

    const readySet = new Set(curr.rematchReadyIds);
    readySet.add('host');
    const readyIds = Array.from(readySet);
    const humanSeats = curr.seats.filter((s) => !s.isAI);
    const allReady = humanSeats.every((s) => readySet.has(s.playerId));

    if (allReady) {
      lastLudoSoundSeqRef.current = 0;
      const reset = createInitialLudoState({
        mode: 'online',
        ludoMode: curr.ludoMode,
        teamSlots: cricketSlotsRef.current,
        aiDifficulty: curr.aiDifficulty,
        playerCount: curr.playerCount,
        tokensPerPlayer: curr.tokensPerPlayer,
        roster,
      });
      ludoMatchRef.current = reset;
      setLudoMatch(reset);
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: reset });
    } else {
      const updated: LudoMatchState = {
        ...curr,
        rematchReadyIds: readyIds,
      };
      ludoMatchRef.current = updated;
      setLudoMatch(updated);
      sendMessageRef.current({ type: 'LUDO_STATE_SYNC', state: updated });
    }
  }, [clearTimers]);

  // Render routing
  const isInSoccer = activeGame === 'soccer' && soccerMatch !== null;
  const isInDots = activeGame === 'dots' && dotsMatch !== null;
  const isInBricks = activeGame === 'bricks' && bricksMatch !== null;
  const isInLudo = activeGame === 'ludo' && ludoMatch !== null;
  const isInCricket = activeGame === 'cricket' && match !== null && match.phase !== 'LOBBY';

  if (!isInSoccer && !isInCricket && !isInDots && !isInBricks && !isInLudo) {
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
        setJoinCodeInput={setJoinCodeInput}
        connectionStatus={peer.status}
        joinStage={peer.joinStage}
        connectionError={peer.error}
        opponentName={opponentName}
        connectedPeersCount={peer.connectedPeersCount}
        roomRoster={roomRoster}
        localPlayerId={
          onlineMode !== 'none' && peer.role === 'guest'
            ? peer.myPeerId || 'guest'
            : 'host'
        }
        cricketTeamMode={cricketTeamMode}
        onChangeCricketTeamMode={handleChangeCricketTeamMode}
        soccerTeamMode={soccerTeamMode}
        onChangeSoccerTeamMode={handleChangeSoccerTeamMode}
        dotsTeamMode={dotsTeamMode}
        onChangeDotsTeamMode={handleChangeDotsTeamMode}
        bricksTeamMode={bricksTeamMode}
        onChangeBricksTeamMode={handleChangeBricksTeamMode}
        ludoMode={ludoMode}
        onChangeLudoMode={handleChangeLudoMode}
        cricketSlots={cricketSlots}
        onTapCricketSlot={handleTapCricketSlot}
        pendingSwapRequest={pendingSwapRequest}
        onRespondSwapRequest={handleRespondSwapRequest}
        swapStatusBanner={swapStatusBanner}
        matchFormat={matchFormat}
        onChangeFormat={handleChangeFormat}
        maxWickets={maxWickets}
        onChangeWickets={handleChangeWickets}
        maxOvers={maxOvers}
        onChangeOvers={handleChangeOvers}
        soccerTargetGoals={soccerTargetGoals}
        onChangeSoccerGoals={handleChangeSoccerGoals}
        dotsGridSize={dotsGridSize}
        onChangeDotsGridSize={handleChangeDotsGridSize}
        bricksWordLength={bricksWordLength}
        onChangeBricksWordLength={handleChangeBricksWordLength}
        bricksWordRule={bricksWordRule}
        onChangeBricksWordRule={handleChangeBricksWordRule}
        ludoPlayerCount={ludoPlayerCount}
        onChangeLudoPlayerCount={handleChangeLudoPlayerCount}
        ludoTokensPerPlayer={ludoTokensPerPlayer}
        onChangeLudoTokensPerPlayer={handleChangeLudoTokensPerPlayer}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onReconnect={peer.reconnect}
        onLeaveRoom={handleLeaveRoom}
        onStartOnlineMatch={handleStartOnlineMatch}
        aiDifficulty={aiDifficulty}
        onChangeAiDifficulty={setAiDifficulty}
        onStartSoloMatch={handleStartSoloMatch}
        onMeasureLiveRoomPings={peer.measureLiveRoomPings}
      />
    );
  }

  if (isInSoccer && soccerMatch) {
    const isRoomHost = soccerMatch.mode === 'solo' || peer.role === 'host';
    return (
      <>
        <FlickSoccerArena
          match={soccerMatch}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askTurnPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveRoom}
          onSwitchGame={handleSwitchGame}
          incomingShot={incomingSoccerShot}
          onClearIncomingShot={handleClearIncomingShot}
          onLocalShotFired={handleSoccerLocalShotFired}
          onShotResolved={handleSoccerShotResolved}
          onTurnTimeout={handleSoccerTurnTimeout}
          onRematch={handleSoccerRematch}
          onAskForTurn={() => handleAskForTurn('soccer')}
          onPlayAITurn={() => handlePlayAITurn('soccer')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => setChatDrawerOpen(true)}
        />

        <ChatDrawer
          open={chatDrawerOpen}
          onClose={() => setChatDrawerOpen(false)}
          messages={messages}
          localSide={localSide}
          localPlayerId={localPlayerId}
          activeGame="soccer"
          onSendMessage={handleSendChat}
        />

        <TurnHandoverModal
          request={pendingHandoverRequest}
          onRespond={handleRespondHandover}
        />
      </>
    );
  }

  if (isInDots && dotsMatch) {
    const isRoomHost = dotsMatch.mode === 'solo' || peer.role === 'host';
    return (
      <>
        <DotsBoxesArena
          match={dotsMatch}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askTurnPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveRoom}
          onSwitchGame={handleSwitchGame}
          onDrawLine={handleDotsDrawLine}
          onRematch={handleDotsRematch}
          onAskForTurn={() => handleAskForTurn('dots')}
          onPlayAITurn={() => handlePlayAITurn('dots')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => setChatDrawerOpen(true)}
        />

        <ChatDrawer
          open={chatDrawerOpen}
          onClose={() => setChatDrawerOpen(false)}
          messages={messages}
          localSide={localSide}
          localPlayerId={localPlayerId}
          activeGame="dots"
          onSendMessage={handleSendChat}
        />

        <TurnHandoverModal
          request={pendingHandoverRequest}
          onRespond={handleRespondHandover}
        />
      </>
    );
  }

  if (isInBricks && bricksMatch) {
    const isRoomHost = bricksMatch.mode === 'solo' || peer.role === 'host';
    return (
      <>
        <WordBricksArena
          match={bricksMatch}
          localSide={localSide}
          localPlayerId={localPlayerId}
          isRoomHost={isRoomHost}
          askPending={askTurnPending}
          localSecret={localBricksSecret}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveRoom}
          onSwitchGame={handleSwitchGame}
          onLockSetup={handleBricksLockSetup}
          onSmashBrick={handleBricksSmashBrick}
          onGuessWord={handleBricksGuessWord}
          onRematch={handleBricksRematch}
          onAskForTurn={() => handleAskForTurn('bricks')}
          onPlayAITurn={() => handlePlayAITurn('bricks')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => setChatDrawerOpen(true)}
        />

        <ChatDrawer
          open={chatDrawerOpen}
          onClose={() => setChatDrawerOpen(false)}
          messages={messages}
          localSide={localSide}
          localPlayerId={localPlayerId}
          activeGame="bricks"
          onSendMessage={handleSendChat}
        />

        <TurnHandoverModal
          request={pendingHandoverRequest}
          onRespond={handleRespondHandover}
        />
      </>
    );
  }

  if (isInLudo && ludoMatch) {
    const isLudoAuthority =
      ludoMatch.mode === 'solo' || peer.role === 'host';
    return (
      <>
        <LudoArena
          match={ludoMatch}
          localPlayerId={localPlayerId}
          isAuthority={isLudoAuthority}
          askPending={askTurnPending}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveRoom}
          onSwitchGame={handleSwitchGame}
          onRollDice={handleLudoRollDice}
          onMoveToken={handleLudoMoveToken}
          onAutoAdvanceTurn={handleLudoAutoAdvanceTurn}
          onRematch={handleLudoRematch}
          onAskForTurn={() => handleAskForTurn('ludo')}
          onPlayAITurn={() => handlePlayAITurn('ludo')}
          messages={messages}
          unreadCount={unreadCount}
          floatingBubble={floatingBubble}
          onSendChat={handleSendChat}
          onOpenChatDrawer={() => setChatDrawerOpen(true)}
        />

        <ChatDrawer
          open={chatDrawerOpen}
          onClose={() => setChatDrawerOpen(false)}
          messages={messages}
          localSide={localSide}
          localPlayerId={localPlayerId}
          activeGame="ludo"
          onSendMessage={handleSendChat}
        />

        <TurnHandoverModal
          request={pendingHandoverRequest}
          onRespond={handleRespondHandover}
        />
      </>
    );
  }

  if (match && match.phase === 'TOSS') {
    return (
      <TossScreen
        match={match}
        localSide={localSide}
        localPlayerId={localPlayerId}
        connectionStatus={peer.status}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReconnect={peer.reconnect}
        onExit={handleLeaveRoom}
        onSwitchGame={handleSwitchGame}
        onGuestCall={handleGuestCallToss}
        onHostFlip={handleHostFlipCoin}
        onWinnerChoose={handleTossWinnerChoose}
      />
    );
  }

  if (!match) return null;

  return (
    <>
      <MatchArena
        match={match}
        localSide={localSide}
        localPlayerId={localPlayerId}
        isRoomHost={match.mode === 'solo' || peer.role === 'host'}
        localPick={localPick}
        connectionStatus={peer.status}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReconnect={peer.reconnect}
        onExit={handleLeaveRoom}
        onSwitchGame={handleSwitchGame}
        onPickNumber={handlePickNumber}
        onToggleBatForAI={handleToggleBatForAI}
        onToggleBowlForAI={handleToggleBowlForAI}
        onAskForTurn={() => handleAskForTurn('cricket')}
        askPending={askTurnPending}
        onStartNextInnings={handleStartNextInnings}
        messages={messages}
        unreadCount={unreadCount}
        floatingBubble={floatingBubble}
        onSendChat={handleSendChat}
        onOpenChatDrawer={() => setChatDrawerOpen(true)}
      />

      <ChatDrawer
        open={chatDrawerOpen}
        onClose={() => setChatDrawerOpen(false)}
        messages={messages}
        localSide={localSide}
        localPlayerId={localPlayerId}
        activeGame="cricket"
        onSendMessage={handleSendChat}
      />

      {match.phase === 'MATCH_OVER' && (
        <PostMatchModal
          match={match}
          localSide={localSide}
          localPlayerId={localPlayerId}
          onPlayAgain={handlePlayAgainCricket}
          onExitLobby={handleLeaveRoom}
        />
      )}

      <TurnHandoverModal
        request={pendingHandoverRequest}
        onRespond={handleRespondHandover}
      />
    </>
  );
}
