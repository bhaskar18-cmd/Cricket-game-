import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { DataConnection } from 'peerjs';
import { ConnectionStatus, PeerMessage } from '../types/game';

const ROOM_PREFIX = 'hc-';
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

interface UsePeerConnectionOptions {
  onMessage: (msg: PeerMessage) => void;
  onPeerConnected?: () => void;
}

export function usePeerConnection({ onMessage, onPeerConnected }: UsePeerConnectionOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [roomCode, setRoomCode] = useState<string>('');
  const [role, setRole] = useState<'host' | 'guest' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const peerRef = useRef<Peer | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const roleRef = useRef<'host' | 'guest' | null>(null);
  const roomCodeRef = useRef<string>('');
  const lastPongRef = useRef<number>(Date.now());
  const onMessageRef = useRef(onMessage);
  const onPeerConnectedRef = useRef(onPeerConnected);
  const manualClosingRef = useRef(false);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    onPeerConnectedRef.current = onPeerConnected;
  }, [onPeerConnected]);

  const sendMessage = useCallback((msg: PeerMessage): boolean => {
    const conn = connRef.current;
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

  const attachConnection = useCallback((conn: DataConnection) => {
    if (connRef.current && connRef.current !== conn) {
      try {
        connRef.current.close();
      } catch {
        // Ignore old connection close errors
      }
    }

    connRef.current = conn;
    lastPongRef.current = Date.now();

    const handleOpen = () => {
      lastPongRef.current = Date.now();
      setStatus('connected');
      setError(null);
      onPeerConnectedRef.current?.();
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

      onMessageRef.current(msg);
    });

    conn.on('close', () => {
      if (!manualClosingRef.current) {
        setStatus('disconnected');
      }
    });

    conn.on('error', () => {
      if (!manualClosingRef.current) {
        setStatus('disconnected');
      }
    });
  }, []);

  const cleanupPeer = useCallback(() => {
    manualClosingRef.current = true;
    if (connRef.current) {
      try {
        connRef.current.close();
      } catch {
        // Ignore
      }
      connRef.current = null;
    }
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
    setError(null);
  }, []);

  const createRoom = useCallback(
    (customCode?: string): string => {
      cleanupPeer();
      manualClosingRef.current = false;

      const code = (customCode || generateRoomCode()).toUpperCase();
      setRoomCode(code);
      roomCodeRef.current = code;
      setRole('host');
      roleRef.current = 'host';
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
        // Host signaling ready; waiting for guest DataConnection
        if (!connRef.current || !connRef.current.open) {
          setStatus('connecting');
        }
      });

      peer.on('connection', (incomingConn) => {
        attachConnection(incomingConn);
      });

      peer.on('disconnected', () => {
        if (!manualClosingRef.current) {
          setStatus((prev) => (prev === 'connected' ? 'connected' : 'reconnecting'));
          try {
            peer.reconnect();
          } catch {
            // Ignore
          }
        }
      });

      peer.on('error', (err) => {
        if (manualClosingRef.current) return;
        const type = (err as { type?: string })?.type;
        if (type === 'unavailable-id') {
          // Retry once with a fresh code
          const retryCode = generateRoomCode();
          setTimeout(() => createRoom(retryCode), 50);
          return;
        }
        setError('Network connection interrupted. Tap Reconnect to retry.');
        setStatus('disconnected');
      });

      return code;
    },
    [attachConnection, cleanupPeer]
  );

  const connectToHost = useCallback(
    (peer: Peer, targetCode: string) => {
      setStatus('connecting');
      setError(null);
      const conn = peer.connect(`${ROOM_PREFIX}${targetCode}`, {
        reliable: true,
        serialization: 'json',
      });
      attachConnection(conn);

      // Timeout safeguard if opponent does not answer within 14s
      const timeoutId = window.setTimeout(() => {
        if (connRef.current === conn && !conn.open && !manualClosingRef.current) {
          setError('Could not reach room. Verify the 5-letter code or ask host to tap Reconnect.');
          setStatus('disconnected');
        }
      }, 14000);

      conn.on('open', () => {
        window.clearTimeout(timeoutId);
      });
    },
    [attachConnection]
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

      peer.on('open', () => {
        connectToHost(peer, code);
      });

      peer.on('disconnected', () => {
        if (!manualClosingRef.current) {
          setStatus('reconnecting');
          try {
            peer.reconnect();
          } catch {
            // Ignore
          }
        }
      });

      peer.on('error', (err) => {
        if (manualClosingRef.current) return;
        const type = (err as { type?: string })?.type;
        if (type === 'peer-not-found') {
          setError(`Room "${code}" was not found. Check the code and try again.`);
        } else {
          setError('Connection error on mobile network. Tap Reconnect.');
        }
        setStatus('disconnected');
      });
    },
    [cleanupPeer, connectToHost]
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
      try {
        peer.reconnect();
      } catch {
        // Recreate if reconnect throws
        if (activeRole === 'host') createRoom(code);
        else joinRoom(code);
        return;
      }
    }

    if (activeRole === 'guest') {
      connectToHost(peer, code);
    } else {
      // Host waits for incoming guest reconnection or stays open
      if (connRef.current && connRef.current.open) {
        setStatus('connected');
        onPeerConnectedRef.current?.();
      } else {
        setStatus('connecting');
      }
    }
  }, [connectToHost, createRoom, joinRoom]);

  // Heartbeat loop to detect silent 4G/5G drops
  useEffect(() => {
    const interval = window.setInterval(() => {
      const conn = connRef.current;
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
    error,
    createRoom,
    joinRoom,
    reconnect,
    cleanupPeer,
    sendMessage,
  };
}
