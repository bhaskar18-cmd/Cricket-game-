import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import { ConnectionStatus, JoinStage, PeerMessage, PeerPingResult } from '../types/game';

const ROOM_PREFIX = 'bhaskar-arcade-v5-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_GUEST_CONNECTIONS = 3; // 1 Host + 3 Guests = 4 Human Players max
const METERED_OPENRELAY_URL =
  'https://openrelay.metered.ca/api/v1/turn/credentials?apiKey=openrelayproject';
const CONNECT_TIMEOUT_MS = 12000;

export const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  {
    urls: 'turn:standard.relay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:standard.relay.metered.ca:80?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:standard.relay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:standard.relay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:standard.relay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

export const ICE_SERVERS: RTCIceServer[] = FALLBACK_ICE_SERVERS;

export async function getIceServers(): Promise<RTCIceServer[]> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 2800);

  try {
    const res = await fetch(METERED_OPENRELAY_URL, {
      cache: 'no-store',
      signal: controller.signal,
    });
    window.clearTimeout(timeoutId);

    if (!res.ok) {
      return FALLBACK_ICE_SERVERS;
    }

    const data: unknown = await res.json();
    if (!Array.isArray(data) || data.length === 0) {
      return FALLBACK_ICE_SERVERS;
    }

    const validServers = data.filter(
      (entry): entry is RTCIceServer =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        'urls' in entry &&
        Boolean((entry as RTCIceServer).urls)
    );

    if (validServers.length === 0) {
      return FALLBACK_ICE_SERVERS;
    }

    // Always include fast Google STUN alongside fresh Metered TURN credentials
    return [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      ...validServers,
    ];
  } catch {
    window.clearTimeout(timeoutId);
    return FALLBACK_ICE_SERVERS;
  }
}

export function normalizeRoomCode(rawCode: string): string {
  return rawCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 5);
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

interface UsePeerConnectionOptions {
  onMessage: (msg: PeerMessage, fromPeerId: string) => void;
  onPeerConnected?: (peerId: string) => void;
  onPeerDisconnected?: (peerId: string) => void;
}

export function usePeerConnection({
  onMessage,
  onPeerConnected,
  onPeerDisconnected,
}: UsePeerConnectionOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [joinStage, setJoinStage] = useState<JoinStage>('idle');
  const [roomCode, setRoomCode] = useState<string>('');
  const [role, setRole] = useState<'host' | 'guest' | null>(null);
  const [myPeerId, setMyPeerId] = useState<string>('');
  const [connectedPeersCount, setConnectedPeersCount] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const peerRef = useRef<Peer | null>(null);
  const hostConnRef = useRef<DataConnection | null>(null); // Guest -> Host
  const guestConnsRef = useRef<Map<string, DataConnection>>(new Map()); // Host -> Guests (up to 3)
  const roleRef = useRef<'host' | 'guest' | null>(null);
  const roomCodeRef = useRef<string>('');
  const sessionNonceRef = useRef<number>(0);
  const lastPongRef = useRef<number>(Date.now());
  const guestLastPongRef = useRef<Map<string, number>>(new Map());
  const onMessageRef = useRef(onMessage);
  const onPeerConnectedRef = useRef(onPeerConnected);
  const onPeerDisconnectedRef = useRef(onPeerDisconnected);
  const manualClosingRef = useRef(false);
  const signalingRetryRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
  const iceCleanupRef = useRef<(() => void) | null>(null);
  const pendingPingTestsRef = useRef<
    Map<string, { startedAt: number; resolve: (rttMs: number) => void }>
  >(new Map());

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    onPeerConnectedRef.current = onPeerConnected;
  }, [onPeerConnected]);

  useEffect(() => {
    onPeerDisconnectedRef.current = onPeerDisconnected;
  }, [onPeerDisconnected]);

  const clearSignalingRetry = useCallback(() => {
    if (signalingRetryRef.current !== null) {
      window.clearInterval(signalingRetryRef.current);
      signalingRetryRef.current = null;
    }
  }, []);

  const clearConnectTimeout = useCallback(() => {
    if (connectTimeoutRef.current !== null) {
      window.clearTimeout(connectTimeoutRef.current);
      connectTimeoutRef.current = null;
    }
  }, []);

  const clearIceMonitor = useCallback(() => {
    if (iceCleanupRef.current) {
      try {
        iceCleanupRef.current();
      } catch {
        // Ignore cleanup failure
      }
      iceCleanupRef.current = null;
    }
  }, []);

  const syncHostOpenCount = useCallback(() => {
    let openCount = 0;
    guestConnsRef.current.forEach((conn) => {
      if (conn.open) openCount += 1;
    });
    setConnectedPeersCount(openCount);
    return openCount;
  }, []);

  const startSignalingRetry = useCallback(
    (peer: Peer) => {
      clearSignalingRetry();
      const attemptReconnect = () => {
        if (manualClosingRef.current || peer.destroyed || !peer.disconnected) {
          clearSignalingRetry();
          return;
        }
        try {
          peer.reconnect();
        } catch {
          // Will retry on next 2s tick
        }
      };
      attemptReconnect();
      signalingRetryRef.current = window.setInterval(attemptReconnect, 2000);
    },
    [clearSignalingRetry]
  );

  // Send message:
  // - Guest: sends to Host
  // - Host: sends to targetPeerId if provided, else broadcasts to ALL open guests
  const sendMessage = useCallback((msg: PeerMessage, targetPeerId?: string): boolean => {
    if (roleRef.current === 'host') {
      if (targetPeerId) {
        const targetConn = guestConnsRef.current.get(targetPeerId);
        if (targetConn && targetConn.open) {
          try {
            targetConn.send(msg);
            return true;
          } catch {
            return false;
          }
        }
        return false;
      }

      let sentAny = false;
      guestConnsRef.current.forEach((conn) => {
        if (conn.open) {
          try {
            conn.send(msg);
            sentAny = true;
          } catch {
            // Ignore per-peer send failure
          }
        }
      });
      return sentAny;
    }

    const conn = hostConnRef.current;
    if (conn && conn.open) {
      try {
        conn.send(msg);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }, []);

  const broadcastExcept = useCallback((msg: PeerMessage, excludePeerId: string): boolean => {
    if (roleRef.current !== 'host') return false;
    let sentAny = false;
    guestConnsRef.current.forEach((conn, peerId) => {
      if (peerId !== excludePeerId && conn.open) {
        try {
          conn.send(msg);
          sentAny = true;
        } catch {
          // Ignore send failure
        }
      }
    });
    return sentAny;
  }, []);

  // Guest-side single connection to Host with ICE monitoring
  const attachGuestToHostConnection = useCallback(
    (conn: DataConnection) => {
      clearIceMonitor();

      if (hostConnRef.current && hostConnRef.current !== conn) {
        try {
          hostConnRef.current.close();
        } catch {
          // Ignore old connection close errors
        }
      }

      hostConnRef.current = conn;
      lastPongRef.current = Date.now();

      let iceFailTimer: number | null = null;
      let attachedPc: RTCPeerConnection | null = null;

      const handleIceStateChange = () => {
        if (!attachedPc || manualClosingRef.current || hostConnRef.current !== conn) {
          return;
        }
        const iceState = attachedPc.iceConnectionState;
        if (iceState === 'connected' || iceState === 'completed') {
          if (iceFailTimer !== null) {
            window.clearTimeout(iceFailTimer);
            iceFailTimer = null;
          }
        } else if (iceState === 'failed') {
          clearConnectTimeout();
          setJoinStage('error');
          setError('TURN/ICE link failed across networks. Check "Ping / Test" and tap Retry.');
          setStatus('disconnected');
        } else if (iceState === 'disconnected' && !conn.open) {
          if (iceFailTimer === null) {
            iceFailTimer = window.setTimeout(() => {
              if (
                hostConnRef.current === conn &&
                !conn.open &&
                !manualClosingRef.current
              ) {
                setStatus('reconnecting');
              }
            }, 2500);
          }
        }
      };

      const bindIceMonitor = () => {
        const pc = (conn as unknown as { peerConnection?: RTCPeerConnection }).peerConnection;
        if (pc && pc !== attachedPc) {
          attachedPc = pc;
          pc.addEventListener('iceconnectionstatechange', handleIceStateChange);
        }
      };

      bindIceMonitor();
      const bindPollId = window.setInterval(() => {
        if (attachedPc || conn.open || hostConnRef.current !== conn) {
          window.clearInterval(bindPollId);
          return;
        }
        bindIceMonitor();
      }, 150);

      iceCleanupRef.current = () => {
        window.clearInterval(bindPollId);
        if (iceFailTimer !== null) {
          window.clearTimeout(iceFailTimer);
          iceFailTimer = null;
        }
        if (attachedPc) {
          attachedPc.removeEventListener('iceconnectionstatechange', handleIceStateChange);
          attachedPc = null;
        }
      };

      const handleOpen = () => {
        clearConnectTimeout();
        lastPongRef.current = Date.now();
        setJoinStage('syncing');
        setStatus('connected');
        setConnectedPeersCount(1);
        setError(null);
        onPeerConnectedRef.current?.('host');
      };

      if (conn.open) {
        handleOpen();
      }

      conn.on('open', handleOpen);

      conn.on('data', (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return;
        const msg = raw as PeerMessage;
        lastPongRef.current = Date.now();

        if (
          msg.type === 'ROSTER_UPDATE' ||
          msg.type === 'SETTINGS_UPDATE' ||
          msg.type === 'FULL_STATE_SYNC'
        ) {
          setJoinStage('ready');
        }

        if (msg.type === 'PING') {
          try {
            if (conn.open) conn.send({ type: 'PONG', ts: msg.ts });
          } catch {
            // Ignore send failure
          }
          return;
        }
        if (msg.type === 'PONG') {
          return;
        }
        if (msg.type === 'PING_TEST') {
          try {
            if (conn.open) {
              conn.send({ type: 'PONG_TEST', pingId: msg.pingId, ts: msg.ts });
            }
          } catch {
            // Ignore send failure
          }
          return;
        }
        if (msg.type === 'PONG_TEST') {
          const entry = pendingPingTestsRef.current.get(msg.pingId);
          if (entry) {
            pendingPingTestsRef.current.delete(msg.pingId);
            entry.resolve(Math.max(1, Math.round(performance.now() - entry.startedAt)));
          }
          return;
        }
        if (msg.type === 'ROOM_FULL') {
          clearConnectTimeout();
          setJoinStage('error');
          setError('Room is full (maximum 4 human players).');
          setStatus('disconnected');
          setConnectedPeersCount(0);
          try {
            conn.close();
          } catch {
            // Ignore
          }
          return;
        }

        onMessageRef.current(msg, 'host');
      });

      conn.on('close', () => {
        clearIceMonitor();
        if (!manualClosingRef.current && hostConnRef.current === conn) {
          setStatus('disconnected');
          setConnectedPeersCount(0);
        }
      });

      conn.on('error', () => {
        clearIceMonitor();
        if (!manualClosingRef.current && hostConnRef.current === conn) {
          setJoinStage('error');
          setStatus('disconnected');
          setConnectedPeersCount(0);
        }
      });
    },
    [clearConnectTimeout, clearIceMonitor]
  );

  // Host-side incoming guest connection (up to 3 guests)
  const attachHostIncomingGuest = useCallback(
    (conn: DataConnection) => {
      const peerId = conn.peer;
      const existing = guestConnsRef.current.get(peerId);

      // Enforce max 3 guests (4 human players total)
      if (!existing && guestConnsRef.current.size >= MAX_GUEST_CONNECTIONS) {
        const rejectFull = () => {
          try {
            conn.send({ type: 'ROOM_FULL' });
          } catch {
            // Ignore
          }
          window.setTimeout(() => {
            try {
              conn.close();
            } catch {
              // Ignore
            }
          }, 120);
        };
        if (conn.open) {
          rejectFull();
        } else {
          conn.on('open', rejectFull);
        }
        return;
      }

      if (existing && existing !== conn) {
        try {
          existing.close();
        } catch {
          // Ignore
        }
      }

      guestConnsRef.current.set(peerId, conn);
      guestLastPongRef.current.set(peerId, Date.now());

      const handleOpen = () => {
        guestLastPongRef.current.set(peerId, Date.now());
        syncHostOpenCount();
        setStatus('connected');
        setError(null);
        onPeerConnectedRef.current?.(peerId);
      };

      if (conn.open) {
        handleOpen();
      }

      conn.on('open', handleOpen);

      conn.on('data', (raw: unknown) => {
        if (!raw || typeof raw !== 'object') return;
        const msg = raw as PeerMessage;
        guestLastPongRef.current.set(peerId, Date.now());

        if (msg.type === 'PING') {
          try {
            if (conn.open) conn.send({ type: 'PONG', ts: msg.ts });
          } catch {
            // Ignore send failure
          }
          return;
        }
        if (msg.type === 'PONG') {
          return;
        }
        if (msg.type === 'PING_TEST') {
          try {
            if (conn.open) {
              conn.send({ type: 'PONG_TEST', pingId: msg.pingId, ts: msg.ts });
            }
          } catch {
            // Ignore send failure
          }
          return;
        }
        if (msg.type === 'PONG_TEST') {
          const entry = pendingPingTestsRef.current.get(msg.pingId);
          if (entry) {
            pendingPingTestsRef.current.delete(msg.pingId);
            entry.resolve(Math.max(1, Math.round(performance.now() - entry.startedAt)));
          }
          return;
        }

        onMessageRef.current(msg, peerId);
      });

      const handleDrop = () => {
        if (guestConnsRef.current.get(peerId) !== conn) return;
        guestConnsRef.current.delete(peerId);
        guestLastPongRef.current.delete(peerId);
        const remaining = syncHostOpenCount();
        if (!manualClosingRef.current) {
          onPeerDisconnectedRef.current?.(peerId);
          setStatus(remaining > 0 ? 'connected' : 'connecting');
        }
      };

      conn.on('close', handleDrop);
      conn.on('error', handleDrop);
    },
    [syncHostOpenCount]
  );

  const cleanupPeer = useCallback(() => {
    sessionNonceRef.current += 1;
    manualClosingRef.current = true;
    clearSignalingRetry();
    clearConnectTimeout();
    clearIceMonitor();

    if (hostConnRef.current) {
      try {
        hostConnRef.current.close();
      } catch {
        // Ignore
      }
      hostConnRef.current = null;
    }

    guestConnsRef.current.forEach((conn) => {
      try {
        conn.close();
      } catch {
        // Ignore
      }
    });
    guestConnsRef.current.clear();
    guestLastPongRef.current.clear();

    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        // Ignore
      }
      peerRef.current = null;
    }

    setStatus('idle');
    setJoinStage('idle');
    setRole(null);
    roleRef.current = null;
    setRoomCode('');
    roomCodeRef.current = '';
    setMyPeerId('');
    setConnectedPeersCount(0);
    setError(null);
  }, [clearConnectTimeout, clearIceMonitor, clearSignalingRetry]);

  const createRoom = useCallback(
    (customCode?: string): string => {
      cleanupPeer();
      manualClosingRef.current = false;
      const mySession = ++sessionNonceRef.current;

      const code = normalizeRoomCode(customCode || generateRoomCode()) || generateRoomCode();
      setRoomCode(code);
      roomCodeRef.current = code;
      setRole('host');
      roleRef.current = 'host';
      setMyPeerId('host');
      setStatus('connecting');
      setJoinStage('idle');
      setError(null);

      void (async () => {
        const iceServers = await getIceServers();
        if (manualClosingRef.current || sessionNonceRef.current !== mySession) {
          return;
        }

        const peer = new Peer(`${ROOM_PREFIX}${code}`, {
          debug: 0,
          pingInterval: 5000,
          config: {
            iceServers,
            iceCandidatePoolSize: 4,
          },
        });
        peerRef.current = peer;

        peer.on('open', () => {
          clearSignalingRetry();
          if (syncHostOpenCount() === 0) {
            setStatus('connecting');
          }
        });

        peer.on('connection', (incomingConn) => {
          attachHostIncomingGuest(incomingConn);
        });

        peer.on('disconnected', () => {
          if (!manualClosingRef.current) {
            setStatus((prev) => (prev === 'connected' ? 'connected' : 'reconnecting'));
            startSignalingRetry(peer);
          }
        });

        peer.on('error', (err) => {
          if (manualClosingRef.current) return;
          const type = (err as { type?: string })?.type;
          if (type === 'unavailable-id') {
            const retryCode = generateRoomCode();
            window.setTimeout(() => createRoom(retryCode), 60);
            return;
          }
          setError('Network connection interrupted. Tap Retry Connection to try again.');
          setStatus('disconnected');
        });
      })();

      return code;
    },
    [
      attachHostIncomingGuest,
      cleanupPeer,
      clearSignalingRetry,
      startSignalingRetry,
      syncHostOpenCount,
    ]
  );

  const connectToHost = useCallback(
    (peer: Peer, targetCode: string) => {
      clearConnectTimeout();
      setJoinStage('ice');
      setStatus('connecting');
      setError(null);

      const normalizedCode = normalizeRoomCode(targetCode);
      const conn = peer.connect(`${ROOM_PREFIX}${normalizedCode}`, {
        reliable: true,
        serialization: 'json',
      });
      attachGuestToHostConnection(conn);

      // Strict 12-second connection timeout across Wi-Fi / Mobile Data
      connectTimeoutRef.current = window.setTimeout(() => {
        if (hostConnRef.current === conn && !conn.open && !manualClosingRef.current) {
          clearIceMonitor();
          try {
            conn.close();
          } catch {
            // Ignore close errors
          }
          setJoinStage('error');
          setError(
            'Could not connect within 12s across networks. Ask Host to stay in the room or run Ping / Test, then tap Retry.'
          );
          setStatus('disconnected');
        }
      }, CONNECT_TIMEOUT_MS);
    },
    [attachGuestToHostConnection, clearConnectTimeout, clearIceMonitor]
  );

  const joinRoom = useCallback(
    (rawCode: string) => {
      const code = normalizeRoomCode(rawCode);
      if (code.length !== 5) {
        setJoinStage('error');
        setError('Enter a valid 5-character room code.');
        return;
      }

      cleanupPeer();
      manualClosingRef.current = false;
      const mySession = ++sessionNonceRef.current;

      setRoomCode(code);
      roomCodeRef.current = code;
      setRole('guest');
      roleRef.current = 'guest';
      setStatus('connecting');
      setJoinStage('signaling');
      setError(null);

      // Guard if signaling itself hangs beyond 12s before opening
      connectTimeoutRef.current = window.setTimeout(() => {
        if (!hostConnRef.current?.open && !manualClosingRef.current && sessionNonceRef.current === mySession) {
          setJoinStage('error');
          setError('Signaling timed out (12s). Check internet connection and tap Retry.');
          setStatus('disconnected');
        }
      }, CONNECT_TIMEOUT_MS);

      void (async () => {
        const iceServers = await getIceServers();
        if (manualClosingRef.current || sessionNonceRef.current !== mySession) {
          return;
        }

        const peer = new Peer({
          debug: 0,
          pingInterval: 5000,
          config: {
            iceServers,
            iceCandidatePoolSize: 4,
          },
        });
        peerRef.current = peer;

        peer.on('open', (id) => {
          if (manualClosingRef.current || sessionNonceRef.current !== mySession) {
            return;
          }
          clearSignalingRetry();
          setMyPeerId(id);
          if (!hostConnRef.current || !hostConnRef.current.open) {
            connectToHost(peer, code);
          }
        });

        peer.on('disconnected', () => {
          if (!manualClosingRef.current) {
            setStatus((prev) => (prev === 'connected' ? 'connected' : 'reconnecting'));
            startSignalingRetry(peer);
          }
        });

        peer.on('error', (err) => {
          if (manualClosingRef.current) return;
          clearConnectTimeout();
          const type = (err as { type?: string })?.type;
          setJoinStage('error');
          if (type === 'peer-not-found') {
            setError(`Room "${code}" was not found. Verify the 5-letter code and tap Retry.`);
          } else {
            setError('Could not establish network tunnel. Run Ping / Test or tap Retry.');
          }
          setStatus('disconnected');
        });
      })();
    },
    [cleanupPeer, clearConnectTimeout, clearSignalingRetry, connectToHost, startSignalingRetry]
  );

  const reconnect = useCallback(() => {
    const activeRole = roleRef.current;
    const code = roomCodeRef.current;
    if (!activeRole || !code) return;

    setError(null);
    setStatus('reconnecting');

    const peer = peerRef.current;
    if (!peer || peer.destroyed) {
      if (activeRole === 'host') {
        createRoom(code);
      } else {
        joinRoom(code);
      }
      return;
    }

    if (peer.disconnected) {
      startSignalingRetry(peer);
    }

    if (activeRole === 'guest') {
      connectToHost(peer, code);
    } else {
      const openCount = syncHostOpenCount();
      setStatus(openCount > 0 ? 'connected' : 'connecting');
    }
  }, [connectToHost, createRoom, joinRoom, startSignalingRetry, syncHostOpenCount]);

  // Heartbeat loop to detect silent 4G/5G drops across all connections
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (roleRef.current === 'host') {
        const now = Date.now();
        guestConnsRef.current.forEach((conn, peerId) => {
          if (!conn.open) return;
          const lastPong = guestLastPongRef.current.get(peerId) ?? now;
          if (now - lastPong > 18000) {
            try {
              conn.close();
            } catch {
              // Ignore
            }
            guestConnsRef.current.delete(peerId);
            guestLastPongRef.current.delete(peerId);
            const remaining = syncHostOpenCount();
            onPeerDisconnectedRef.current?.(peerId);
            if (remaining === 0 && !manualClosingRef.current) {
              setStatus('connecting');
            }
            return;
          }
          try {
            conn.send({ type: 'PING', ts: now });
          } catch {
            // Will expire on close/timeout
          }
        });
        return;
      }

      const conn = hostConnRef.current;
      if (!conn || !conn.open) return;

      const elapsed = Date.now() - lastPongRef.current;
      if (elapsed > 11000) {
        setStatus('reconnecting');
      }
      if (elapsed > 18000) {
        setStatus('disconnected');
      }

      try {
        conn.send({ type: 'PING', ts: Date.now() });
      } catch {
        setStatus('disconnected');
      }
    }, 3500);

    return () => window.clearInterval(interval);
  }, [syncHostOpenCount]);

  const measureLiveRoomPings = useCallback(async (): Promise<PeerPingResult[]> => {
    const pingSingleConn = (
      conn: DataConnection,
      peerId: string,
      label: string
    ): Promise<PeerPingResult> => {
      if (!conn.open) {
        return Promise.resolve({ peerId, label, rttMs: null, status: 'timeout' });
      }
      const pingId = `pt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const startedAt = performance.now();

      return new Promise((resolve) => {
        const timeoutId = window.setTimeout(() => {
          if (pendingPingTestsRef.current.has(pingId)) {
            pendingPingTestsRef.current.delete(pingId);
            resolve({ peerId, label, rttMs: null, status: 'timeout' });
          }
        }, 2500);

        pendingPingTestsRef.current.set(pingId, {
          startedAt,
          resolve: (rttMs: number) => {
            window.clearTimeout(timeoutId);
            resolve({ peerId, label, rttMs, status: 'ok' });
          },
        });

        try {
          conn.send({ type: 'PING_TEST', pingId, ts: Date.now() });
        } catch {
          window.clearTimeout(timeoutId);
          pendingPingTestsRef.current.delete(pingId);
          resolve({ peerId, label, rttMs: null, status: 'timeout' });
        }
      });
    };

    if (roleRef.current === 'host') {
      const openGuests: Array<{ peerId: string; conn: DataConnection }> = [];
      guestConnsRef.current.forEach((conn, peerId) => {
        if (conn.open) {
          openGuests.push({ peerId, conn });
        }
      });
      if (openGuests.length === 0) return [];
      return Promise.all(
        openGuests.map((entry, idx) =>
          pingSingleConn(entry.conn, entry.peerId, `Peer ${idx + 1}`)
        )
      );
    }

    if (roleRef.current === 'guest' && hostConnRef.current?.open) {
      const res = await pingSingleConn(hostConnRef.current, 'host', 'Host');
      return [res];
    }

    return [];
  }, []);

  useEffect(() => {
    return () => {
      cleanupPeer();
    };
  }, [cleanupPeer]);

  return {
    status,
    joinStage,
    roomCode,
    role,
    myPeerId,
    connectedPeersCount,
    error,
    createRoom,
    joinRoom,
    reconnect,
    cleanupPeer,
    sendMessage,
    broadcastExcept,
    measureLiveRoomPings,
  };
}
