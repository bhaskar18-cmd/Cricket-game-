import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatDrawer } from './components/ChatDrawer';
import { DotsBoxesArena } from './components/DotsBoxesArena';
import { FlickSoccerArena, IncomingSoccerShot } from './components/FlickSoccerArena';
import { LobbyScreen } from './components/LobbyScreen';
import { LudoArena } from './components/LudoArena';
import { MatchArena } from './components/MatchArena';
import { PostMatchModal } from './components/PostMatchModal';
import { TossScreen } from './components/TossScreen';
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
  HandNumber,
  LudoMatchState,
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
  const [cricketSlots, setCricketSlots] = useState<CricketLobbySlot[]>(() =>
    createDefaultCricketSlots(getStoredPlayerName() || 'Host')
  );
  const [pendingSwapRequest, setPendingSwapRequest] = useState<CricketSwapRequest | null>(null);
  const [swapStatusBanner, setSwapStatusBanner] = useState<string | null>(null);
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
  const cricketSlotsRef = useRef<CricketLobbySlot[]>(cricketSlots);
  const pendingHostSwapsRef = useRef<Map<string, CricketSwapRequest>>(new Map());
  const matchRef = useRef<MatchState | null>(null);
  const soccerMatchRef = useRef<SoccerMatchState | null>(null);
  const dotsMatchRef = useRef<DotsMatchState | null>(null);
  const bricksMatchRef = useRef<BricksMatchState | null>(null);
  const ludoMatchRef = useRef<LudoMatchState | null>(null);
  const lastLudoSoundSeqRef = useRef<number>(0);
  const localBricksSecretRef = useRef<BricksSecretSetup | null>(null);
  const aiBricksSecretRef = useRef<BricksSecretSetup | null>(null);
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
          if (mySeat && state.finishOrder[0] === mySeat.color) {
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
                ? { ...activeSoccer, guestName: firstGuestName }
                : null;
              const syncedDots = hasActiveDots
                ? { ...activeDots, guestName: firstGuestName }
                : null;
              const syncedBricks = hasActiveBricks
                ? { ...activeBricks, guestName: firstGuestName }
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

        case 'SWITCH_GAME': {
          clearTimers();
          setIncomingSoccerShot(null);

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
                  aiDifficulty: aiDifficultyRef.current,
                  wordLength: bricksWordLengthRef.current,
                  wordRule: bricksWordRuleRef.current,
                  hostName: playerNameRef.current || 'Host',
                  guestName: opponentNameRef.current || 'Guest',
                  firstTurnSide: 'host',
                });
              setBricksMatch(nextBricks);
              if (!nextBricks.hostReady) {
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
              if (
                !incomingBricks ||
                (localSide === 'host' ? !incomingBricks.hostReady : !incomingBricks.guestReady)
              ) {
                localBricksSecretRef.current = null;
                setLocalBricksSecret(null);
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
          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  phase: 'PLAYING',
                  battingSide: msg.firstBatterSide,
                  toss: {
                    ...prev.toss,
                    firstBatterSide: msg.firstBatterSide,
                  },
                }
              : prev
          );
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
          setActiveGame(msg.activeGame);
          if (msg.players) {
            roomRosterRef.current = msg.players;
            setRoomRoster(msg.players);
          }
          if (msg.cricketTeamMode) {
            cricketTeamModeRef.current = msg.cricketTeamMode;
            setCricketTeamMode(msg.cricketTeamMode);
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
            setLudoPlayerCount(msg.ludoState.playerCount);
            setLudoTokensPerPlayer(msg.ludoState.tokensPerPlayer);
          }

          if (
            !msg.bricksState ||
            (localSide === 'host' ? !msg.bricksState.hostReady : !msg.bricksState.guestReady)
          ) {
            localBricksSecretRef.current = null;
            setLocalBricksSecret(null);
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
            setSoccerTargetGoals(msg.soccerState.targetGoals);
            setOpponentName(
              localSide === 'host'
                ? msg.soccerState.guestName
                : msg.soccerState.hostName
            );
          }
          if (msg.dotsState) {
            setDotsGridSize(msg.dotsState.gridSize);
            setOpponentName(
              localSide === 'host'
                ? msg.dotsState.guestName
                : msg.dotsState.hostName
            );
          }
          if (msg.bricksState) {
            setBricksWordLength(msg.bricksState.wordLength);
            setBricksWordRule(msg.bricksState.wordRule);
            setOpponentName(
              localSide === 'host'
                ? msg.bricksState.guestName
                : msg.bricksState.hostName
            );
          }
          break;
        }

        // Flick Soccer P2P Sync Handlers
        case 'SOCCER_SHOT': {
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
          setIncomingSoccerShot(null);
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  pucks: msg.pucks,
                  ball: msg.ball,
                  hostScore: msg.hostScore,
                  guestScore: msg.guestScore,
                  turnSide: msg.turnSide,
                  phase: msg.phase,
                  shotCount: Math.max(prev.shotCount, msg.shotId),
                  lastGoalBy: msg.lastGoalBy,
                  winnerSide: msg.winnerSide,
                }
              : prev
          );
          if (msg.winnerSide) {
            scheduleTimer(() => {
              if (msg.winnerSide === localSide) {
                soundEngine.playVictory();
              } else {
                soundEngine.playDefeat();
              }
            }, 350);
          }
          break;
        }

        case 'SOCCER_TURN_TIMEOUT': {
          soundEngine.playTap();
          setSoccerMatch((prev) =>
            prev ? { ...prev, turnSide: msg.nextTurnSide } : prev
          );
          break;
        }

        case 'SOCCER_KICKOFF_RESET': {
          soundEngine.playWhistle();
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  pucks: msg.pucks,
                  ball: msg.ball,
                  turnSide: msg.kickOffSide,
                  phase: 'AIMING',
                  lastGoalBy: null,
                }
              : prev
          );
          break;
        }

        case 'SOCCER_REMATCH_READY': {
          setSoccerMatch((prev) => {
            if (!prev) return prev;
            const updated: SoccerMatchState = {
              ...prev,
              hostRematchReady: msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady: msg.side === 'guest' ? true : prev.guestRematchReady,
            };
            if (
              role === 'host' &&
              updated.hostRematchReady &&
              updated.guestRematchReady
            ) {
              const reset = createInitialSoccerState({
                mode: updated.mode,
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
          setDotsMatch((prev) => {
            if (!prev || prev.phase !== 'PLAYING') return prev;
            if (msg.moveNumber !== prev.totalMoves + 1) return prev;
            const result = applyDotsMove(prev, msg.orientation, msg.index, msg.side);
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
              scheduleTimer(() => {
                if (result.nextState.winnerSide === localSide) {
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
          setDotsMatch((prev) => {
            if (!prev) return prev;
            const updated: DotsMatchState = {
              ...prev,
              hostRematchReady: msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady: msg.side === 'guest' ? true : prev.guestRematchReady,
            };
            if (
              role === 'host' &&
              updated.hostRematchReady &&
              updated.guestRematchReady
            ) {
              const reset = createInitialDotsState({
                mode: updated.mode,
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
              phase: bothReady ? 'PLAYING' : 'SETUP',
            };
          });
          break;
        }

        case 'BRICKS_SMASH_REQUEST': {
          const curr = bricksMatchRef.current;
          const secret = localBricksSecretRef.current;
          if (!curr || curr.phase !== 'PLAYING' || !secret) break;
          if (msg.attackerSide === localSide) break;

          const alreadyRevealedSlots =
            msg.attackerSide === 'host'
              ? curr.guestRevealedSlots
              : curr.hostRevealedSlots;

          const evalRes = evaluateSmashAgainstSecret(
            secret,
            msg.brickIndex,
            alreadyRevealedSlots
          );

          const resultPayload = {
            type: 'BRICKS_SMASH_RESULT' as const,
            attackerSide: msg.attackerSide,
            brickIndex: msg.brickIndex,
            hit: evalRes.hit,
            letter: evalRes.letter,
            letterIndex: evalRes.letterIndex,
            isVictory: evalRes.isVictory,
            defenderSecretWord: evalRes.isVictory ? secret.word : undefined,
            defenderPlacements: evalRes.isVictory ? secret.placements : undefined,
            seq: msg.seq,
          };

          if (evalRes.hit) {
            soundEngine.playLetterFound();
          } else {
            soundEngine.playBrickSmash();
          }
          if (evalRes.isVictory) {
            scheduleTimer(() => soundEngine.playDefeat(), 350);
          }

          setBricksMatch((prev) =>
            prev ? applyBricksSmashResult(prev, resultPayload) : prev
          );
          sendMessageRef.current(resultPayload);
          break;
        }

        case 'BRICKS_SMASH_RESULT': {
          if (msg.attackerSide !== localSide) break;
          if (msg.hit) {
            soundEngine.playLetterFound();
          } else {
            soundEngine.playBrickSmash();
          }
          if (msg.isVictory) {
            scheduleTimer(() => soundEngine.playVictory(), 350);
            const mySecret = localBricksSecretRef.current;
            if (mySecret) {
              sendMessageRef.current({
                type: 'BRICKS_REVEAL_WORD',
                side: localSide,
                word: mySecret.word,
                placements: mySecret.placements,
              });
            }
          }
          setBricksMatch((prev) =>
            prev ? applyBricksSmashResult(prev, msg) : prev
          );
          break;
        }

        case 'BRICKS_GUESS_REQUEST': {
          const curr = bricksMatchRef.current;
          const secret = localBricksSecretRef.current;
          if (!curr || curr.phase !== 'PLAYING' || !secret) break;
          if (msg.attackerSide === localSide) break;

          const correct =
            msg.guess.trim().toUpperCase() === secret.word.trim().toUpperCase();

          const resultPayload = {
            type: 'BRICKS_GUESS_RESULT' as const,
            attackerSide: msg.attackerSide,
            guess: msg.guess.toUpperCase(),
            correct,
            defenderSecretWord: correct ? secret.word : undefined,
            defenderPlacements: correct ? secret.placements : undefined,
            seq: msg.seq,
          };

          if (correct) {
            scheduleTimer(() => soundEngine.playDefeat(), 350);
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
          if (msg.attackerSide !== localSide) break;
          if (msg.correct) {
            scheduleTimer(() => soundEngine.playVictory(), 350);
            const mySecret = localBricksSecretRef.current;
            if (mySecret) {
              sendMessageRef.current({
                type: 'BRICKS_REVEAL_WORD',
                side: localSide,
                word: mySecret.word,
                placements: mySecret.placements,
              });
            }
          } else {
            soundEngine.playWrongGuess();
          }
          setBricksMatch((prev) =>
            prev ? applyBricksGuessResult(prev, msg) : prev
          );
          break;
        }

        case 'BRICKS_REVEAL_WORD': {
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
          setBricksMatch((prev) => {
            if (!prev) return prev;
            const updated: BricksMatchState = {
              ...prev,
              hostRematchReady:
                msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady:
                msg.side === 'guest' ? true : prev.guestRematchReady,
            };
            if (
              role === 'host' &&
              updated.hostRematchReady &&
              updated.guestRematchReady
            ) {
              const reset = createInitialBricksState({
                mode: updated.mode,
                aiDifficulty: updated.aiDifficulty,
                wordLength: updated.wordLength,
                wordRule: updated.wordRule,
                hostName: updated.hostName,
                guestName: updated.guestName,
                firstTurnSide: 'host',
              });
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
          if (!activeSeat || activeSeat.isAI || activeSeat.playerId !== msg.playerId) {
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
          if (!activeSeat || activeSeat.isAI || activeSeat.playerId !== msg.playerId) {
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
    setPendingSwapRequest(null);
    setSwapStatusBanner(null);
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
    setPendingSwapRequest(null);
    setSwapStatusBanner(null);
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
    setPendingSwapRequest(null);
    setSwapStatusBanner(null);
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
    aiBricksSecretRef.current = null;
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    hostPickRef.current = null;
    guestPickRef.current = null;
  };

  const syncLobbySettings = (
    nextGame: ActiveGame,
    nextTeamMode: CricketTeamMode,
    nextFormat: MatchFormat,
    nextWickets: WicketOption,
    nextOvers: OversOption,
    nextSoccerGoals: SoccerTargetGoals,
    nextDotsGrid: DotsGridSize,
    nextBricksLength: WordLength,
    nextBricksRule: WordRuleMode,
    nextLudoCount: LudoPlayerCount,
    nextLudoTokens: LudoTokensPerPlayer
  ) => {
    if (onlineMode === 'create' && peer.status === 'connected') {
      peer.sendMessage({
        type: 'SETTINGS_UPDATE',
        activeGame: nextGame,
        cricketTeamMode: nextTeamMode,
        cricketSlots: cricketSlotsRef.current,
        format: nextFormat,
        maxWickets: nextWickets,
        maxOvers: nextOvers,
        soccerTargetGoals: nextSoccerGoals,
        dotsGridSize: nextDotsGrid,
        bricksWordLength: nextBricksLength,
        bricksWordRule: nextBricksRule,
        ludoPlayerCount: nextLudoCount,
        ludoTokensPerPlayer: nextLudoTokens,
      });
    }
  };

  const handleChangeCricketTeamMode = (mode: CricketTeamMode) => {
    soundEngine.playTap();
    setCricketTeamMode(mode);
    cricketTeamModeRef.current = mode;
    syncLobbySettings(
      activeGame,
      mode,
      matchFormat,
      maxWickets,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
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
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      f,
      clampedWickets,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
  };

  const handleChangeWickets = (w: WicketOption) => {
    soundEngine.playTap();
    setMaxWickets(w);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      w,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
  };

  const handleChangeOvers = (o: OversOption) => {
    soundEngine.playTap();
    setMaxOvers(o);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      o,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
  };

  const handleChangeSoccerGoals = (g: SoccerTargetGoals) => {
    soundEngine.playTap();
    setSoccerTargetGoals(g);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      maxOvers,
      g,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
  };

  const handleChangeDotsGridSize = (g: DotsGridSize) => {
    soundEngine.playTap();
    setDotsGridSize(g);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      maxOvers,
      soccerTargetGoals,
      g,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
  };

  const handleChangeBricksWordLength = (len: WordLength) => {
    soundEngine.playTap();
    setBricksWordLength(len);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      len,
      bricksWordRule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
  };

  const handleChangeBricksWordRule = (rule: WordRuleMode) => {
    soundEngine.playTap();
    setBricksWordRule(rule);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      rule,
      ludoPlayerCount,
      ludoTokensPerPlayer
    );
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
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      count,
      ludoTokensPerPlayer
    );
  };

  const handleChangeLudoTokensPerPlayer = (count: LudoTokensPerPlayer) => {
    soundEngine.playTap();
    setLudoTokensPerPlayer(count);
    syncLobbySettings(
      activeGame,
      cricketTeamMode,
      matchFormat,
      maxWickets,
      maxOvers,
      soccerTargetGoals,
      dotsGridSize,
      bricksWordLength,
      bricksWordRule,
      ludoPlayerCount,
      count
    );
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
        currentCricket?.hostName ??
        currentSoccer?.hostName ??
        currentDots?.hostName ??
        currentBricks?.hostName ??
        (roomMode === 'solo'
          ? playerNameRef.current || 'You'
          : peerRoleRef.current === 'guest'
            ? opponentNameRef.current || 'Host'
            : playerNameRef.current || 'Host');
      const roomGuestName =
        currentCricket?.guestName ??
        currentSoccer?.guestName ??
        currentDots?.guestName ??
        currentBricks?.guestName ??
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
            nextSoccer = {
              ...currentSoccer,
              pucks,
              ball,
              turnSide: currentSoccer.lastGoalBy === 'host' ? 'guest' : 'host',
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
            aiBricksSecretRef.current = createAISecretSetup(
              bricksWordLengthRef.current
            );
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
    localBricksSecretRef.current = null;
    setLocalBricksSecret(null);
    aiBricksSecretRef.current = null;

    if (activeGame === 'ludo') {
      soundEngine.playDiceRattle();
      const roster = rebuildHostRoster();
      lastLudoSoundSeqRef.current = 0;
      const initialLudo = createInitialLudoState({
        mode: 'online',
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
        aiDifficulty: 'pro',
        wordLength: bricksWordLength,
        wordRule: bricksWordRule,
        hostName: playerName || 'Host',
        guestName: opponentName || 'Guest',
        firstTurnSide: 'host',
      });
      setMatch(null);
      setSoccerMatch(null);
      setDotsMatch(null);
      setLudoMatch(null);
      setBricksMatch(initialBricks);
      peer.sendMessage({
        type: 'FULL_STATE_SYNC',
        activeGame: 'bricks',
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
    localBricksSecretRef.current = null;
    setLocalBricksSecret(null);

    if (activeGame === 'ludo') {
      soundEngine.playDiceRattle();
      const soloRoster = buildRoomRoster(
        [{ id: 'host', name: playerName || 'You', isHost: true }],
        ludoPlayerCount
      );
      lastLudoSoundSeqRef.current = 0;
      const initialLudo = createInitialLudoState({
        mode: 'solo',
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
      aiBricksSecretRef.current = createAISecretSetup(bricksWordLength);
      const initialBricks = createInitialBricksState({
        mode: 'solo',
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
          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  phase: 'PLAYING',
                  battingSide: aiBatter,
                  toss: {
                    ...prev.toss,
                    firstBatterSide: aiBatter,
                  },
                }
              : prev
          );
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
    setMatch((prev) =>
      prev
        ? {
            ...prev,
            phase: 'PLAYING',
            battingSide: firstBatterSide,
            toss: { ...prev.toss, firstBatterSide },
          }
        : prev
    );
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
  const matchBowlTakeoverForAI = match?.bowlForAITakeover ?? false;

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

    if (striker?.isAI && !batLocked) {
      const id = window.setTimeout(() => {
        const latest = matchRef.current;
        if (
          !latest ||
          latest.phase !== 'PLAYING' ||
          latest.reveal?.stage === 'SHAKING' ||
          latest.ballLog.length + 1 !== ballNumber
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
      }, 550);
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
    matchBowlTakeoverForAI,
    peer.role,
    commitCricketAuthorityPick,
  ]);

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
      if (isActingBatting && striker?.id !== localPlayerId) return;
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
        const side: PlayerSide = peerRoleRef.current === 'guest' ? 'guest' : 'host';
        sendMessageRef.current({
          type: 'SOCCER_SHOT',
          shotId,
          shooterSide: side,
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

      let nextPhase: SoccerPhase;
      let nextTurnSide: PlayerSide;

      if (winnerSide) {
        nextPhase = 'MATCH_OVER';
        nextTurnSide = curr.turnSide;
      } else if (goalScoredBy) {
        nextPhase = 'GOAL_CELEBRATION';
        nextTurnSide = goalScoredBy === 'host' ? 'guest' : 'host';
      } else {
        nextPhase = 'AIMING';
        nextTurnSide = curr.turnSide === 'host' ? 'guest' : 'host';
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
              phase: nextPhase,
              shotCount: Math.max(prev.shotCount, shotId),
              lastGoalBy: goalScoredBy,
              winnerSide,
            }
          : prev
      );

      if (winnerSide) {
        const side: PlayerSide =
          curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
        scheduleTimer(() => {
          if (winnerSide === side) {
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

          soundEngine.playWhistle();
          setSoccerMatch((prev) =>
            prev
              ? {
                  ...prev,
                  pucks: resetPucks,
                  ball: resetBall,
                  turnSide: kickOffSide,
                  phase: 'AIMING',
                  lastGoalBy: null,
                }
              : prev
          );

          if (latest.mode === 'online') {
            sendMessageRef.current({
              type: 'SOCCER_KICKOFF_RESET',
              kickOffSide,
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

    const nextTurnSide: PlayerSide = curr.turnSide === 'host' ? 'guest' : 'host';
    soundEngine.playTap();
    setSoccerMatch((prev) => (prev ? { ...prev, turnSide: nextTurnSide } : prev));

    if (curr.mode === 'online') {
      sendMessageRef.current({
        type: 'SOCCER_TURN_TIMEOUT',
        nextTurnSide,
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

    const side: PlayerSide = peerRoleRef.current === 'guest' ? 'guest' : 'host';
    sendMessageRef.current({ type: 'SOCCER_REMATCH_READY', side });

    setSoccerMatch((prev) => {
      if (!prev) return prev;
      const updated: SoccerMatchState = {
        ...prev,
        hostRematchReady: side === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: side === 'guest' ? true : prev.guestRematchReady,
      };
      if (
        side === 'host' &&
        updated.hostRematchReady &&
        updated.guestRematchReady
      ) {
        const reset = createInitialSoccerState({
          mode: updated.mode,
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

      const result = applyDotsMove(curr, orientation, index, side);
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
        const local: PlayerSide =
          curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';
        scheduleTimer(() => {
          if (result.nextState.winnerSide === local) {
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
          aiDifficulty: curr.aiDifficulty,
          gridSize: curr.gridSize,
          hostName: curr.hostName,
          guestName: curr.guestName,
          firstTurnSide: 'host',
        })
      );
      return;
    }

    const side: PlayerSide = peerRoleRef.current === 'guest' ? 'guest' : 'host';
    sendMessageRef.current({ type: 'DOTS_REMATCH_READY', side });

    setDotsMatch((prev) => {
      if (!prev) return prev;
      const updated: DotsMatchState = {
        ...prev,
        hostRematchReady: side === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: side === 'guest' ? true : prev.guestRematchReady,
      };
      if (
        side === 'host' &&
        updated.hostRematchReady &&
        updated.guestRematchReady
      ) {
        const reset = createInitialDotsState({
          mode: updated.mode,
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

    const side: PlayerSide =
      curr.mode === 'online' && peerRoleRef.current === 'guest' ? 'guest' : 'host';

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
        phase: bothReady ? 'PLAYING' : 'SETUP',
      };
    });

    if (curr.mode === 'online') {
      sendMessageRef.current({ type: 'BRICKS_LOCKED', side });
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

      if (curr.mode === 'solo') {
        const defenderSecret =
          attackerSide === 'host'
            ? aiBricksSecretRef.current
            : localBricksSecretRef.current;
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

        const next = applyBricksSmashResult(curr, {
          attackerSide,
          brickIndex,
          hit: evalRes.hit,
          letter: evalRes.letter,
          letterIndex: evalRes.letterIndex,
          isVictory: evalRes.isVictory,
          defenderSecretWord: evalRes.isVictory
            ? defenderSecret.word
            : undefined,
          defenderPlacements: evalRes.isVictory
            ? defenderSecret.placements
            : undefined,
          seq,
        });

        const finalNext: BricksMatchState =
          next.phase === 'MATCH_OVER'
            ? {
                ...next,
                hostRevealedSecretWord:
                  localBricksSecretRef.current?.word ?? next.hostRevealedSecretWord,
                guestRevealedSecretWord:
                  aiBricksSecretRef.current?.word ?? next.guestRevealedSecretWord,
              }
            : next;

        if (finalNext.phase === 'MATCH_OVER') {
          scheduleTimer(() => {
            if (finalNext.winnerSide === 'host') {
              soundEngine.playVictory();
            } else {
              soundEngine.playDefeat();
            }
          }, 350);
        }

        setBricksMatch(finalNext);
        return;
      }

      // Online 1v1 PeerJS: optimistic pending lock + request defender evaluation
      setBricksMatch((prev) =>
        prev
          ? { ...prev, pendingSmash: { attackerSide, brickIndex } }
          : prev
      );
      sendMessageRef.current({
        type: 'BRICKS_SMASH_REQUEST',
        attackerSide,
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

      if (curr.mode === 'solo') {
        const defenderSecret =
          attackerSide === 'host'
            ? aiBricksSecretRef.current
            : localBricksSecretRef.current;
        if (!defenderSecret) return;

        const correct =
          cleanedGuess === defenderSecret.word.trim().toUpperCase();

        if (correct) {
          scheduleTimer(() => {
            if (attackerSide === 'host') {
              soundEngine.playVictory();
            } else {
              soundEngine.playDefeat();
            }
          }, 350);
        } else {
          soundEngine.playWrongGuess();
        }

        const next = applyBricksGuessResult(curr, {
          attackerSide,
          guess: cleanedGuess,
          correct,
          defenderSecretWord: correct ? defenderSecret.word : undefined,
          defenderPlacements: correct ? defenderSecret.placements : undefined,
          seq,
        });

        const finalNext: BricksMatchState =
          next.phase === 'MATCH_OVER'
            ? {
                ...next,
                hostRevealedSecretWord:
                  localBricksSecretRef.current?.word ?? next.hostRevealedSecretWord,
                guestRevealedSecretWord:
                  aiBricksSecretRef.current?.word ?? next.guestRevealedSecretWord,
              }
            : next;

        setBricksMatch(finalNext);
        return;
      }

      // Online 1v1 PeerJS: optimistic pending guess + request defender check
      setBricksMatch((prev) =>
        prev
          ? { ...prev, pendingGuess: { attackerSide, guess: cleanedGuess } }
          : prev
      );
      sendMessageRef.current({
        type: 'BRICKS_GUESS_REQUEST',
        attackerSide,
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
      aiBricksSecretRef.current = createAISecretSetup(curr.wordLength);
      setBricksMatch(
        createInitialBricksState({
          mode: 'solo',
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

    const side: PlayerSide = peerRoleRef.current === 'guest' ? 'guest' : 'host';
    sendMessageRef.current({ type: 'BRICKS_REMATCH_READY', side });

    setBricksMatch((prev) => {
      if (!prev) return prev;
      const updated: BricksMatchState = {
        ...prev,
        hostRematchReady: side === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: side === 'guest' ? true : prev.guestRematchReady,
      };
      if (
        side === 'host' &&
        updated.hostRematchReady &&
        updated.guestRematchReady
      ) {
        const reset = createInitialBricksState({
          mode: updated.mode,
          aiDifficulty: updated.aiDifficulty,
          wordLength: updated.wordLength,
          wordRule: updated.wordRule,
          hostName: updated.hostName,
          guestName: updated.guestName,
          firstTurnSide: 'host',
        });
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
      if (!activeSeat || activeSeat.playerId !== myId) return;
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
        if (!activeSeat || activeSeat.playerId !== myId) return;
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
    return (
      <>
        <FlickSoccerArena
          match={soccerMatch}
          localSide={localSide}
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
      </>
    );
  }

  if (isInDots && dotsMatch) {
    return (
      <>
        <DotsBoxesArena
          match={dotsMatch}
          localSide={localSide}
          connectionStatus={peer.status}
          muted={muted}
          onToggleMute={handleToggleMute}
          onReconnect={peer.reconnect}
          onExit={handleLeaveRoom}
          onSwitchGame={handleSwitchGame}
          onDrawLine={handleDotsDrawLine}
          onRematch={handleDotsRematch}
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
      </>
    );
  }

  if (isInBricks && bricksMatch) {
    return (
      <>
        <WordBricksArena
          match={bricksMatch}
          localSide={localSide}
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
        onToggleBowlForAI={handleToggleBowlForAI}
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
    </>
  );
}
