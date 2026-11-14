'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { createRoomEventReceiver } from './dispatchers';
import {
  PresenceUser,
  RoomConnectionStatus,
  RoomRefreshActions,
  RoomSseEvent,
} from './types';

export function useRoomEvents(
  roomCode: string | undefined,
  options: {
    snapshotReady: boolean;
    actionsRef: MutableRefObject<RoomRefreshActions>;
  },
) {
  const [status, setStatus] = useState<RoomConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [presenceList, setPresenceList] = useState<PresenceUser[]>([]);

  const snapshotReadyRef = useRef(options.snapshotReady);
  snapshotReadyRef.current = options.snapshotReady;
  const bufferingRef = useRef(false);
  const bufferRef = useRef<RoomSseEvent[]>([]);
  const actionsRef = options.actionsRef;
  const receiverRef = useRef(createRoomEventReceiver());

  const dispatch = useCallback(
    (event: RoomSseEvent) => {
      receiverRef.current.receive(event, {
        ...actionsRef.current,
        setPresenceList,
      });
    },
    [actionsRef],
  );

  useEffect(() => {
    if (!options.snapshotReady) return;
    const pending = bufferRef.current.splice(0);
    for (const event of pending) {
      dispatch(event);
    }
  }, [options.snapshotReady, dispatch]);

  useEffect(() => {
    if (!roomCode) return;

    const source = new EventSource(
      `/api/rooms/${encodeURIComponent(roomCode)}/events`,
      { withCredentials: true },
    );
    let opens = 0;
    setStatus('connecting');
    setError(null);

    const onRoom = (ev: Event) => {
      const message = ev as MessageEvent<string>;
      let parsed: RoomSseEvent;
      try {
        parsed = JSON.parse(message.data) as RoomSseEvent;
      } catch {
        return;
      }
      if (!parsed || typeof parsed.type !== 'string') return;
      if (parsed.type === 'room:snapshot') {
        snapshotReadyRef.current = true;
        dispatch(parsed);
        if (!bufferingRef.current && bufferRef.current.length > 0) {
          const pending = bufferRef.current.splice(0);
          for (const event of pending) {
            dispatch(event);
          }
        }
        return;
      }
      if (parsed.type === 'room:presence') {
        dispatch(parsed);
        return;
      }
      if (!snapshotReadyRef.current || bufferingRef.current) {
        bufferRef.current.push(parsed);
        return;
      }
      dispatch(parsed);
    };

    source.addEventListener('room', onRoom);
    source.onopen = () => {
      opens += 1;
      setStatus('connected');
      setError(null);
      if (opens > 1) {
        bufferingRef.current = true;
        Promise.resolve(actionsRef.current.catchUp()).finally(() => {
          bufferingRef.current = false;
          const pending = bufferRef.current.splice(0);
          for (const event of pending) {
            dispatch(event);
          }
        });
      }
    };
    source.onerror = () => {
      if (source.readyState === EventSource.CLOSED) {
        setStatus('error');
        setError('Falha ao conectar ao servidor em tempo real.');
        return;
      }
      if (opens > 0) {
        setStatus('disconnected');
        return;
      }
      setStatus('connecting');
    };

    return () => {
      source.removeEventListener('room', onRoom);
      source.close();
    };
  }, [roomCode, actionsRef, dispatch]);

  return { status, error, presenceList };
}
