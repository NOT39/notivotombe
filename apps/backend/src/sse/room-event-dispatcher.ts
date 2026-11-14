import { Injectable } from '@nestjs/common';
import { UserRole } from '../common/types';
import {
  MEMBER_ROLE_EVENT_TYPES,
  MODERATION_EVENT_TYPES,
  ROOM_BROADCAST_EVENT_TYPES,
  RoomEventType,
} from './room-event';
import { SseConnectionRegistry } from './sse-connection.registry';

export interface RoomEventDispatcher {
  readonly types: readonly RoomEventType[];
  dispatch(type: RoomEventType, roomId: string, payload: unknown): void;
}

@Injectable()
export class RoomBroadcastDispatcher implements RoomEventDispatcher {
  readonly types = ROOM_BROADCAST_EVENT_TYPES;

  constructor(private readonly registry: SseConnectionRegistry) {}

  dispatch(type: RoomEventType, roomId: string, payload: unknown) {
    this.registry.writeToRoom(roomId, {
      type,
      roomId,
      payload: payload ?? {},
    });
  }
}

@Injectable()
export class ModerationChannelDispatcher implements RoomEventDispatcher {
  readonly types = MODERATION_EVENT_TYPES;

  constructor(private readonly registry: SseConnectionRegistry) {}

  dispatch(type: RoomEventType, roomId: string, payload: unknown) {
    this.registry.writeToRoom(
      roomId,
      { type, roomId, payload: payload ?? {} },
      (client) => client.role === 'admin' || client.role === 'moderator',
    );
  }
}

@Injectable()
export class MemberRoleDispatcher implements RoomEventDispatcher {
  readonly types = MEMBER_ROLE_EVENT_TYPES;

  constructor(private readonly registry: SseConnectionRegistry) {}

  dispatch(type: RoomEventType, roomId: string, payload: unknown) {
    const body = payload as { userId?: string; role?: UserRole } | null;
    if (body?.userId && body.role) {
      this.registry.updateRole(roomId, body.userId, body.role);
    }
    this.registry.writeToRoom(roomId, {
      type,
      roomId,
      payload: payload ?? {},
    });
  }
}
