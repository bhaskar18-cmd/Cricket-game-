import { useCallback, useEffect, useRef, useState } from 'react';
import { ChatDrawer } from './components/ChatDrawer';
import { LobbyScreen } from './components/LobbyScreen';
import { MatchArena } from './components/MatchArena';
import { PostMatchModal } from './components/PostMatchModal';
import { TossScreen } from './components/TossScreen';
import { usePeerConnection } from './hooks/usePeerConnection';
import {
  AIDifficulty,
  ChatMessage,
  CoinSide,
  HandNumber,
  MatchState,
  PeerMessage,
  PlayerSide,
  WicketOption,
} from './types/game';
import { chooseAINumber, chooseAITossDecision } from './utils/ai';
import {
  createInitialMatchState,
  createRematchState,
  resolveBallOutcome,
  transitionToSecondInnings,
} from './utils/gameEngine';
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

  // Lobby setup state
  const [onlineMode, setOnlineMode] = useState<'none' | 'create' | 'join'>('none');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [maxWickets, setMaxWickets] = useState<WicketOption>(3);
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>('pro');
  const [opponentName, setOpponentName] = useState<string | null>(null);

  // Active Match & Interaction State
  const [match, setMatch] = useState<MatchState | null>(null);
  const [localPick, setLocalPick] = useState<HandNumber | null>(null);

  // Live Chat State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [chatDrawerOpen, setChatDrawerOpen] = useState<boolean>(false);
  const [floatingBubble, setFloatingBubble] = useState<ChatMessage | null>(null);

  // Refs for async timers & authoritative Host pick storage
  const matchRef = useRef<MatchState | null>(null);
  const playerNameRef = useRef<string>(playerName);
  const maxWicketsRef = useRef<WicketOption>(maxWickets);
  const chatDrawerOpenRef = useRef<boolean>(chatDrawerOpen);
  const hostPickRef = useRef<{ ballNumber: number; value: HandNumber } | null>(null);
  const guestPickRef = useRef<{ ballNumber: number; value: HandNumber } | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    maxWicketsRef.current = maxWickets;
  }, [maxWickets]);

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
  const sendMessageRef = useRef<(msg: PeerMessage) => boolean>(() => false);
  const peerRoleRef = useRef<'host' | 'guest' | null>(null);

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
      const isDot = !isWicket && batterPick === 0;
      const runsScored = isWicket ? 0 : batterPick;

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
    (msg: PeerMessage) => {
      const role = peerRoleRef.current;
      const localSide: PlayerSide = role === 'guest' ? 'guest' : 'host';

      switch (msg.type) {
        case 'HELLO': {
          const cleanOpp = msg.name.trim() || (role === 'host' ? 'Guest' : 'Host');
          setOpponentName(cleanOpp);

          if (role === 'host') {
            const active = matchRef.current;
            if (active && active.phase !== 'LOBBY') {
              // Guest reconnected mid-match: send full authoritative state
              const synced = { ...active, guestName: cleanOpp };
              setMatch(synced);
              sendMessageRef.current({ type: 'FULL_STATE_SYNC', state: synced });
            } else {
              sendMessageRef.current({
                type: 'SETTINGS_UPDATE',
                maxWickets: maxWicketsRef.current,
              });
            }
          }
          break;
        }

        case 'SETTINGS_UPDATE': {
          setMaxWickets(msg.maxWickets);
          break;
        }

        case 'START_TOSS': {
          // Guest receives start signal
          if (role === 'guest') {
            soundEngine.playTap();
            const fresh = createInitialMatchState({
              mode: 'online',
              maxWickets: maxWicketsRef.current,
              aiDifficulty: 'pro',
              hostName: opponentName || 'Host',
              guestName: playerNameRef.current || 'Player 2',
              phase: 'TOSS',
            });
            setMatch(fresh);
            setLocalPick(null);
          }
          break;
        }

        case 'TOSS_CALL': {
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
            return {
              ...prev,
              hostLocked: localSide === 'guest' ? true : prev.hostLocked,
              guestLocked: localSide === 'host' ? true : prev.guestLocked,
            };
          });
          break;
        }

        case 'PICK_SUBMIT': {
          // Only Host receives PICK_SUBMIT from Guest
          if (role !== 'host') break;
          const current = matchRef.current;
          if (!current || current.phase !== 'PLAYING') break;
          const expectedBall = current.ballLog.length + 1;
          if (msg.ballNumber !== expectedBall) break;

          guestPickRef.current = { ballNumber: msg.ballNumber, value: msg.value };
          setMatch((prev) => (prev ? { ...prev, guestLocked: true } : prev));

          // Check if Host also already locked for this ball
          if (hostPickRef.current && hostPickRef.current.ballNumber === expectedBall) {
            const hPick = hostPickRef.current.value;
            const gPick = msg.value;
            const { nextState } = resolveBallOutcome(current, hPick, gPick);
            sendMessageRef.current({
              type: 'BALL_RESOLVED',
              ballNumber: expectedBall,
              hostPick: hPick,
              guestPick: gPick,
              nextState,
            });
            triggerShakeAndCommit(expectedBall, hPick, gPick, nextState, 'host');
          }
          break;
        }

        case 'BALL_RESOLVED': {
          if (role !== 'guest') break;
          triggerShakeAndCommit(
            msg.ballNumber,
            msg.hostPick,
            msg.guestPick,
            msg.nextState,
            'guest'
          );
          break;
        }

        case 'START_SECOND_INNINGS': {
          soundEngine.playTap();
          setMatch((prev) => (prev ? transitionToSecondInnings(prev) : prev));
          setLocalPick(null);
          break;
        }

        case 'CHAT_MESSAGE': {
          soundEngine.playChatPop();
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
          setMatch((prev) => {
            if (!prev) return prev;
            const updated: MatchState = {
              ...prev,
              hostRematchReady: msg.side === 'host' ? true : prev.hostRematchReady,
              guestRematchReady: msg.side === 'guest' ? true : prev.guestRematchReady,
            };
            if (
              role === 'host' &&
              updated.hostRematchReady &&
              updated.guestRematchReady
            ) {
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
          hostPickRef.current = null;
          guestPickRef.current = null;
          setLocalPick(null);
          setMatch(msg.state);
          setMaxWickets(msg.state.maxWickets);
          setOpponentName(
            localSide === 'host' ? msg.state.guestName : msg.state.hostName
          );
          break;
        }
      }
    },
    [opponentName, scheduleTimer, triggerShakeAndCommit]
  );

  const peer = usePeerConnection({
    onMessage: handlePeerMessage,
    onPeerConnected: () => {
      sendMessageRef.current({
        type: 'HELLO',
        name: playerNameRef.current || 'Player',
        version: 1,
      });
    },
  });

  useEffect(() => {
    sendMessageRef.current = peer.sendMessage;
  }, [peer.sendMessage]);

  useEffect(() => {
    peerRoleRef.current = peer.role;
  }, [peer.role]);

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
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // Ignore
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
    setOpponentName(null);
    setOnlineMode('create');
    peer.createRoom();
  };

  const handleJoinRoom = () => {
    soundEngine.playTap();
    setOpponentName(null);
    peer.joinRoom(joinCodeInput);
  };

  const handleLeaveRoom = () => {
    soundEngine.playTap();
    clearTimers();
    peer.cleanupPeer();
    setOnlineMode('none');
    setOpponentName(null);
    setMatch(null);
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    hostPickRef.current = null;
    guestPickRef.current = null;
  };

  const handleChangeWickets = (w: WicketOption) => {
    soundEngine.playTap();
    setMaxWickets(w);
    if (onlineMode === 'create' && peer.status === 'connected') {
      peer.sendMessage({ type: 'SETTINGS_UPDATE', maxWickets: w });
    }
  };

  const handleStartOnlineMatch = () => {
    soundEngine.playTap();
    const initial = createInitialMatchState({
      mode: 'online',
      maxWickets,
      aiDifficulty: 'pro',
      hostName: playerName || 'Host',
      guestName: opponentName || 'Guest',
      phase: 'TOSS',
    });
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    hostPickRef.current = null;
    guestPickRef.current = null;
    setMatch(initial);
    peer.sendMessage({ type: 'FULL_STATE_SYNC', state: initial });
  };

  const handleStartSoloMatch = () => {
    soundEngine.playTap();
    clearTimers();
    const initial = createInitialMatchState({
      mode: 'solo',
      maxWickets,
      aiDifficulty,
      hostName: playerName || 'You',
      guestName: aiDifficulty === 'pro' ? 'Pro AI' : 'Casual AI',
      phase: 'TOSS',
    });
    setMessages([]);
    setUnreadCount(0);
    setLocalPick(null);
    setMatch(initial);
  };

  // Toss Actions
  const localSide: PlayerSide =
    match?.mode === 'online' && peer.role === 'guest' ? 'guest' : 'host';

  const handleGuestCallToss = (call: CoinSide) => {
    if (!match) return;
    soundEngine.playTap();
    if (match.mode === 'online') {
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              toss: { ...prev.toss, stage: 'READY_TO_FLIP', guestCall: call },
            }
          : prev
      );
      peer.sendMessage({ type: 'TOSS_CALL', call });
    } else {
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              toss: { ...prev.toss, stage: 'READY_TO_FLIP', guestCall: call },
            }
          : prev
      );
    }
  };

  const handleHostFlipCoin = () => {
    if (!match) return;
    soundEngine.playCoinFlip();
    const coinResult: CoinSide = Math.random() < 0.5 ? 'HEADS' : 'TAILS';
    const callerWon = match.toss.guestCall === coinResult;
    const winnerSide: PlayerSide =
      match.mode === 'online'
        ? callerWon
          ? 'guest'
          : 'host'
        : callerWon
          ? 'host'
          : 'guest';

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

      // If Solo AI won the toss, AI chooses Bat or Bowl automatically
      if (match.mode === 'solo' && winnerSide === 'guest') {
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
      peer.sendMessage({ type: 'TOSS_DECISION', firstBatterSide });
    }
  };

  // Gameplay Pick Action (0-6)
  const handlePickNumber = (num: HandNumber) => {
    const current = matchRef.current;
    if (!current || current.phase !== 'PLAYING') return;
    if (current.reveal?.stage === 'SHAKING') return;

    const alreadyLocked =
      localSide === 'host' ? current.hostLocked : current.guestLocked;
    if (alreadyLocked) return;

    soundEngine.playLock();
    setLocalPick(num);

    const ballNumber = current.ballLog.length + 1;

    if (current.mode === 'solo') {
      // Player is 'host', AI is 'guest'
      setMatch((prev) => (prev ? { ...prev, hostLocked: true } : prev));

      const aiPick = chooseAINumber({
        difficulty: current.aiDifficulty,
        aiRole: current.battingSide === 'guest' ? 'BAT' : 'BOWL',
        ballLog: current.ballLog,
        score: current.score,
        target: current.target,
        wicketsLeft: current.maxWickets - current.wickets,
      });

      scheduleTimer(() => {
        const latest = matchRef.current;
        if (!latest || latest.phase !== 'PLAYING') return;
        const { nextState } = resolveBallOutcome(latest, num, aiPick);
        triggerShakeAndCommit(ballNumber, num, aiPick, nextState, 'host');
      }, 260);
      return;
    }

    // Online 1v1 PeerJS
    if (localSide === 'host') {
      hostPickRef.current = { ballNumber, value: num };
      setMatch((prev) => (prev ? { ...prev, hostLocked: true } : prev));
      peer.sendMessage({ type: 'PICK_LOCKED', ballNumber });

      if (guestPickRef.current && guestPickRef.current.ballNumber === ballNumber) {
        const gPick = guestPickRef.current.value;
        const { nextState } = resolveBallOutcome(current, num, gPick);
        peer.sendMessage({
          type: 'BALL_RESOLVED',
          ballNumber,
          hostPick: num,
          guestPick: gPick,
          nextState,
        });
        triggerShakeAndCommit(ballNumber, num, gPick, nextState, 'host');
      }
    } else {
      // Guest locks locally and sends secret pick to Host
      setMatch((prev) => (prev ? { ...prev, guestLocked: true } : prev));
      peer.sendMessage({ type: 'PICK_SUBMIT', ballNumber, value: num });
    }
  };

  const handleStartSecondInnings = () => {
    if (!match) return;
    soundEngine.playTap();
    setMatch((prev) => (prev ? transitionToSecondInnings(prev) : prev));
    setLocalPick(null);
    if (match.mode === 'online') {
      peer.sendMessage({ type: 'START_SECOND_INNINGS' });
    }
  };

  const handleSendChat = (text: string, isReaction = false) => {
    if (!match || match.mode !== 'online') return;
    const cleaned = text.trim();
    if (!cleaned) return;
    soundEngine.playChatPop();

    const msg: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderSide: localSide,
      senderName: playerName || (localSide === 'host' ? match.hostName : match.guestName),
      text: cleaned,
      isReaction,
      timestamp: Date.now(),
    };

    setMessages((prev) => [...prev, msg]);
    peer.sendMessage({ type: 'CHAT_MESSAGE', message: msg });
  };

  const handlePlayAgain = () => {
    if (!match) return;
    soundEngine.playTap();

    if (match.mode === 'solo') {
      clearTimers();
      setLocalPick(null);
      setMatch(createRematchState(match));
      return;
    }

    // Online mutual rematch handshake without changing Room Code
    peer.sendMessage({ type: 'REMATCH_READY', side: localSide });
    setMatch((prev) => {
      if (!prev) return prev;
      const updated: MatchState = {
        ...prev,
        hostRematchReady: localSide === 'host' ? true : prev.hostRematchReady,
        guestRematchReady: localSide === 'guest' ? true : prev.guestRematchReady,
      };
      if (
        localSide === 'host' &&
        updated.hostRematchReady &&
        updated.guestRematchReady
      ) {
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

  // Render routing
  if (!match || match.phase === 'LOBBY') {
    return (
      <LobbyScreen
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
        maxWickets={maxWickets}
        onChangeWickets={handleChangeWickets}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onReconnect={peer.reconnect}
        onLeaveRoom={handleLeaveRoom}
        onStartOnlineMatch={handleStartOnlineMatch}
        aiDifficulty={aiDifficulty}
        onChangeAiDifficulty={setAiDifficulty}
        onStartSoloMatch={handleStartSoloMatch}
      />
    );
  }

  if (match.phase === 'TOSS') {
    return (
      <TossScreen
        match={match}
        localSide={localSide}
        connectionStatus={peer.status}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReconnect={peer.reconnect}
        onExit={handleLeaveRoom}
        onGuestCall={handleGuestCallToss}
        onHostFlip={handleHostFlipCoin}
        onWinnerChoose={handleTossWinnerChoose}
      />
    );
  }

  return (
    <>
      <MatchArena
        match={match}
        localSide={localSide}
        localPick={localPick}
        connectionStatus={peer.status}
        muted={muted}
        onToggleMute={handleToggleMute}
        onReconnect={peer.reconnect}
        onExit={handleLeaveRoom}
        onPickNumber={handlePickNumber}
        onStartSecondInnings={handleStartSecondInnings}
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
        onSendMessage={handleSendChat}
      />

      {match.phase === 'MATCH_OVER' && (
        <PostMatchModal
          match={match}
          localSide={localSide}
          onPlayAgain={handlePlayAgain}
          onExitLobby={handleLeaveRoom}
        />
      )}
    </>
  );
}
