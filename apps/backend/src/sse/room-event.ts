import { UserRole } from '../common/types';

export const ROOM_SSE_EVENT_NAME = 'room';

export const KEEP_ALIVE_INTERVAL_MS = 15_000;

export const ROOM_BROADCAST_EVENT_TYPES = [
  'room:snapshot',
  'room:presence',
  'player:joined',
  'player:left',
  'section:created',
  'section:deleted',
  'challenge:created',
  'challenge:updated',
  'submission:created',
  'submission:reviewed',
  'room:closed',
  'room:purged',
] as const;

export const MEMBER_ROLE_EVENT_TYPES = [
  'member:promoted',
  'member:demoted',
] as const;

export const MODERATION_EVENT_TYPES = ['moderation:alert'] as const;

export type RoomEventType =
  | (typeof ROOM_BROADCAST_EVENT_TYPES)[number]
  | (typeof MEMBER_ROLE_EVENT_TYPES)[number]
  | (typeof MODERATION_EVENT_TYPES)[number];

export interface RoomEventFrame {
  type: RoomEventType;
  roomId: string;
  payload: unknown;
  timestamp?: string;
}

export interface PresenceSnapshot {
  userId: string;
  username: string;
  role: UserRole;
  connectedAt: string;
}

export function encodeRoomEvent(frame: RoomEventFrame): string {
  return `event: ${ROOM_SSE_EVENT_NAME}\ndata: ${JSON.stringify(frame)}\n\n`;
}

export function encodeKeepAlive(): string {
  return ': keep-alive\n\n';
}
