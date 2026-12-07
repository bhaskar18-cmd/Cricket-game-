import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import { ConnectionStatus, PeerMessage, PeerPingResult } from '../types/game';

const ROOM_PREFIX = 'hc-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_GUEST_CONNECTIONS = 3; // 1 Host + 3 Guests = 4 Human Players max

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
  {
    urls: 'turns:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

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
  const lastPongRef = useRef<number>(Date.now());
  const guestLastPongRef = useRef<Map<string, number>>(new Map());
  const onMessageRef = useRef(onMessage);
  const onPeerConnectedRef = useRef(onPeerConnected);
  const onPeerDisconnectedRef = useRef(onPeerDisconnected);
  const manualClosingRef = useRef(false);
  const signalingRetryRef = useRef<number | null>(null);
  const connectTimeoutRef = useRef<number | null>(null);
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

  // Guest-side single connection to Host
  const attachGuestToHostConnection = useCallback(
    (conn: DataConnection) => {
      if (hostConnRef.current && hostConnRef.current !== conn) {
        try {
          hostConnRef.current.close();
        } catch {
          // Ignore old connection close errors
        }
      }

      hostConnRef.current = conn;
      lastPongRef.current = Date.now();

      const handleOpen = () => {
        clearConnectTimeout();
        lastPongRef.current = Date.now();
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
        if (!manualClosingRef.current && hostConnRef.current === conn) {
          setStatus('disconnected');
          setConnectedPeersCount(0);
        }
      });

      conn.on('error', () => {
        if (!manualClosingRef.current && hostConnRef.current === conn) {
          setStatus('disconnected');
          setConnectedPeersCount(0);
        }
      });
    },
    [clearConnectTimeout]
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
    manualClosingRef.current = true;
    clearSignalingRetry();
    clearConnectTimeout();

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
    setRole(null);
    roleRef.current = null;
    setRoomCode('');
    roomCodeRef.current = '';
    setMyPeerId('');
    setConnectedPeersCount(0);
    setError(null);
  }, [clearConnectTimeout, clearSignalingRetry]);

  const createRoom = useCallback(
    (customCode?: string): string => {
      cleanupPeer();
      manualClosingRef.current = false;

      const code = (customCode || generateRoomCode()).toUpperCase();
      setRoomCode(code);
      roomCodeRef.current = code;
      setRole('host');
      roleRef.current = 'host';
      setMyPeerId('host');
      setStatus('connecting');
      setError(null);

      const peer = new Peer(`${ROOM_PREFIX}${code}`, {
        debug: 0,
        config: {
          iceServers: ICE_SERVERS,
          iceCandidatePoolSize: 10,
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
          setTimeout(() => createRoom(retryCode), 50);
          return;
        }
        setError('Network connection interrupted. Tap Retry Connection to try again.');
        setStatus('disconnected');
      });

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
    (peer: Peer, targetCode: string, attempt = 1) => {
      clearConnectTimeout();
      setStatus(attempt > 1 ? 'reconnecting' : 'connecting');
      if (attempt === 1) {
        setError(null);
      }

      const conn = peer.connect(`${ROOM_PREFIX}${targetCode}`, {
        reliable: true,
        serialization: 'json',
      });
      attachGuestToHostConnection(conn);

      // 10-second timeout fallback: auto-retry once, then expose Retry Connection
      connectTimeoutRef.current = window.setTimeout(() => {
        if (hostConnRef.current === conn && !conn.open && !manualClosingRef.current) {
          if (attempt === 1 && !peer.destroyed) {
            setError('Connection taking longer than 10s — retrying handshake...');
            connectToHost(peer, targetCode, 2);
          } else {
            setError('Could not reach room over mobile network. Tap Retry Connection.');
            setStatus('disconnected');
          }
        }
      }, 10000);
    },
    [attachGuestToHostConnection, clearConnectTimeout]
  );

  const joinRoom = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
      if (code.length !== 5) {
        setError('Enter a valid 5-character room code.');
        return;
      }

      cleanupPeer();
      manualClosingRef.current = false;

      setRoomCode(code);
      roomCodeRef.current = code;
      setRole('guest');
      roleRef.current = 'guest';
      setStatus('connecting');
      setError(null);

      const peer = new Peer({
        debug: 0,
        config: {
          iceServers: ICE_SERVERS,
          iceCandidatePoolSize: 10,
        },
      });
      peerRef.current = peer;

      peer.on('open', (id) => {
        clearSignalingRetry();
        setMyPeerId(id);
        if (!hostConnRef.current || !hostConnRef.current.open) {
          connectToHost(peer, code, 1);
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
        const type = (err as { type?: string })?.type;
        if (type === 'peer-not-found') {
          clearConnectTimeout();
          setError(`Room "${code}" was not found. Check the code and tap Retry Connection.`);
        } else {
          setError('Connection error on mobile network. Tap Retry Connection.');
        }
        setStatus('disconnected');
      });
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
      connectToHost(peer, code, 1);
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
