'use client';

import { useEffect, useState, useRef } from 'react';
import { io, Socket } from 'socket.io-client';

export type SocketConnectionStatus =
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'error';

export interface PresenceUser {
  userId: string;
  username: string;
  role: 'admin' | 'moderator' | 'player';
  connectedAt?: string;
}

export function getSocketUrl(): string {
  if (typeof window === 'undefined') return '';
  if (process.env.NEXT_PUBLIC_REALTIME_URL) {
    return process.env.NEXT_PUBLIC_REALTIME_URL;
  }
  // No ambiente de desenvolvimento local, o container realtime expõe na porta 3001
  const host = window.location.hostname;
  return `http://${host}:3001`;
}

export function createSocketClient(token?: string): Socket {
  const url = getSocketUrl();
  return io(url, {
    path: '/socket.io/',
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    auth: token ? { token } : undefined,
  });
}

export interface UseSocketOptions {
  token?: string;
  onPlayerJoined?: (player: PresenceUser) => void;
  onPlayerLeft?: (player: { userId: string; username?: string }) => void;
  onRoomClosed?: (reason?: string) => void;
}

export function useSocket(roomId?: string, options?: UseSocketOptions) {
  const [status, setStatus] = useState<SocketConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [presenceList, setPresenceList] = useState<PresenceUser[]>([]);

  const socketRef = useRef<Socket | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!roomId) return;

    const socket = createSocketClient(options?.token);
    socketRef.current = socket;

    setStatus('connecting');
    setError(null);

    socket.on('connect', () => {
      setStatus('connected');
      setError(null);
    });

    socket.on('disconnect', (reason) => {
      setStatus('disconnected');
      if (reason === 'io server disconnect') {
        setError('Desconectado pelo servidor ritualístico.');
      }
    });

    socket.on('connect_error', (err) => {
      setStatus('error');
      const msg = err.message || 'Falha ao conectar ao servidor em tempo real.';
      setError(msg);

      const lower = msg.toLowerCase();
      if (
        lower.includes('expirada') ||
        lower.includes('não encontrados') ||
        lower.includes('recusado') ||
        lower.includes('purged') ||
        lower.includes('closed')
      ) {
        optionsRef.current?.onRoomClosed?.(msg);
      }
    });

    socket.on('room:closed', (data?: { reason?: string }) => {
      optionsRef.current?.onRoomClosed?.(
        data?.reason || 'Câmara ritual encerrada.',
      );
    });

    socket.on('room:expired', (data?: { reason?: string }) => {
      optionsRef.current?.onRoomClosed?.(
        data?.reason || 'Câmara ritual expirada após 24h de efemeridade.',
      );
    });

    socket.io.on('reconnect_attempt', () => {
      setStatus('connecting');
    });

    socket.io.on('reconnect', () => {
      setStatus('connected');
      setError(null);
    });

    socket.on('room:presence', (users: PresenceUser[]) => {
      setPresenceList(users);
    });

    socket.on('player:joined', (player: PresenceUser) => {
      setPresenceList((prev) => {
        if (prev.some((u) => u.userId === player.userId)) return prev;
        return [...prev, player];
      });
      optionsRef.current?.onPlayerJoined?.(player);
    });

    socket.on(
      'player:left',
      (player: { userId: string; username?: string }) => {
        setPresenceList((prev) =>
          prev.filter((u) => u.userId !== player.userId),
        );
        optionsRef.current?.onPlayerLeft?.(player);
      },
    );

    socket.connect();

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId, options?.token]);

  return {
    socket: socketRef.current,
    status,
    isConnected: status === 'connected',
    error,
    presenceList,
  };
}
