import { Injectable } from '@nestjs/common';
import { UserRole } from '../common/types';
import {
  PresenceSnapshot,
  RoomEventFrame,
  encodeRoomEvent,
} from './room-event';

export interface SseClient {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  role: UserRole;
  connectedAt: string;
  write: (chunk: string) => void;
}

/**
 * Único registro em memória das conexões SSE do processo.
 * O endpoint de stream e os dispatchers de evento escrevem aqui.
 */
@Injectable()
export class SseConnectionRegistry {
  private readonly rooms = new Map<string, Map<string, SseClient>>();

  add(client: SseClient): { isNewUser: boolean } {
    let room = this.rooms.get(client.roomId);
    if (!room) {
      room = new Map();
      this.rooms.set(client.roomId, room);
    }

    let existingConnectedAt: string | undefined;
    let isNewUser = true;
    for (const entry of room.values()) {
      if (entry.userId === client.userId) {
        isNewUser = false;
        existingConnectedAt = entry.connectedAt;
        entry.role = client.role;
        entry.username = client.username;
      }
    }
    if (existingConnectedAt) {
      client.connectedAt = existingConnectedAt;
    }
    room.set(client.id, client);
    return { isNewUser };
  }

  remove(
    roomId: string,
    connectionId: string,
  ): { userLeft: PresenceSnapshot | null } {
    const room = this.rooms.get(roomId);
    if (!room) return { userLeft: null };

    const client = room.get(connectionId);
    if (!client) return { userLeft: null };

    room.delete(connectionId);
    const stillConnected = this.findUser(room, client.userId);
    if (room.size === 0) {
      this.rooms.delete(roomId);
    }

    if (stillConnected) return { userLeft: null };

    return {
      userLeft: {
        userId: client.userId,
        username: client.username,
        role: client.role,
        connectedAt: client.connectedAt,
      },
    };
  }

  updateRole(roomId: string, userId: string, role: UserRole) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    for (const client of room.values()) {
      if (client.userId === userId) {
        client.role = role;
      }
    }
  }

  listPresence(roomId: string): PresenceSnapshot[] {
    const room = this.rooms.get(roomId);
    if (!room) return [];

    const byUser = new Map<string, SseClient>();
    for (const client of room.values()) {
      if (!byUser.has(client.userId)) {
        byUser.set(client.userId, client);
      }
    }

    return Array.from(byUser.values()).map((client) => ({
      userId: client.userId,
      username: client.username,
      role: client.role,
      connectedAt: client.connectedAt,
    }));
  }

  writeToRoom(
    roomId: string,
    frame: RoomEventFrame,
    audience?: (client: SseClient) => boolean,
  ) {
    const room = this.rooms.get(roomId);
    if (!room) return;

    const chunk = encodeRoomEvent(frame);
    for (const client of room.values()) {
      if (audience && !audience(client)) continue;
      try {
        client.write(chunk);
      } catch {
        // A queda do socket remove a conexão no fechamento do request.
      }
    }
  }

  private findUser(room: Map<string, SseClient>, userId: string) {
    for (const client of room.values()) {
      if (client.userId === userId) return client;
    }
    return undefined;
  }
}
