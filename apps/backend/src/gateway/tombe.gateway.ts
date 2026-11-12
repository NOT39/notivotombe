import { Logger, Injectable } from '@nestjs/common';
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { jwtVerify } from 'jose';
import * as cookie from 'cookie';
import { DatabaseService } from '../database/database.service';
import { SessionPayload, AUTH_COOKIE_NAME, UserRole } from '../common/types';

export interface PresenceUser {
  userId: string;
  username: string;
  role: UserRole;
  connectedAt: string;
  socketIds: Set<string>;
}

function getAuthSecretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'AUTH_SECRET deve conter pelo menos 32 caracteres em produção.',
      );
    }
    return new TextEncoder().encode(
      'chave-padrao-de-desenvolvimento-notivotombe-32chars',
    );
  }
  return new TextEncoder().encode(secret);
}

@Injectable()
@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: '/',
})
export class TombeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(TombeGateway.name);

  @WebSocketServer()
  server!: Server;

  // Mapa de presença em memória por câmara: roomId -> Map<userId, PresenceUser>
  private readonly roomPresence = new Map<string, Map<string, PresenceUser>>();

  constructor(private readonly db: DatabaseService) {}

  afterInit(server: Server) {
    this.logger.log('Inicializando middleware de autenticação do WebSocket Altar...');

    server.use(async (socket: Socket, next) => {
      try {
        let token = socket.handshake.auth?.token;

        // Se não fornecido em auth.token, busca nos cookies HttpOnly do handshake
        if (!token && socket.handshake.headers?.cookie) {
          const parsedCookies = cookie.parse(socket.handshake.headers.cookie);
          token = parsedCookies[AUTH_COOKIE_NAME];
        }

        if (!token) {
          return next(
            new Error('Autenticação requerida: token de sessão ausente.'),
          );
        }

        const key = getAuthSecretKey();
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
        });

        const session = payload as unknown as SessionPayload;
        const { userId, roomId } = session;

        if (!userId || !roomId) {
          return next(
            new Error('Token de sessão inválido: dados incompletos.'),
          );
        }

        // Validação de segurança no PostgreSQL: usuário existe, ativo e sala válida
        const { rows } = await this.db.query(
          `SELECT u.id, u.username, u.role, u.status, r.expires_at
             FROM room_users u
             JOIN rooms r ON r.id = u.room_id
            WHERE u.id = $1 AND r.id = $2`,
          [userId, roomId],
        );

        if (rows.length === 0) {
          return next(new Error('Usuário ou sala não encontrados no banco.'));
        }

        const userRow = rows[0];
        if (userRow.status === 'blocked') {
          return next(new Error('Acesso recusado: usuário bloqueado na câmara.'));
        }

        if (new Date(userRow.expires_at).getTime() < Date.now()) {
          return next(new Error('Acesso recusado: câmara ritual expirada.'));
        }

        socket.data.user = {
          userId: userRow.id,
          roomId,
          username: userRow.username,
          role: userRow.role as UserRole,
        };

        // Atualiza last_seen_at no banco
        await this.db.query(
          `UPDATE room_users SET last_seen_at = NOW() WHERE id = $1`,
          [userId],
        );

        next();
      } catch (err: any) {
        this.logger.error(`Falha na autenticação do socket: ${err.message}`);
        next(new Error(`Falha na autenticação: ${err.message}`));
      }
    });
  }

  async handleConnection(client: Socket) {
    const user = client.data?.user as SessionPayload | undefined;
    if (!user) {
      client.disconnect(true);
      return;
    }

    const { userId, roomId, username, role } = user;
    this.logger.log(
      `Jogador ${username} (${role}) conectado na sala ${roomId} [Socket: ${client.id}]`,
    );

    // Associação estrita do socket à sala autenticada
    await client.join(roomId);

    // Canal prioritário para Mesa de Moderação (admin e moderator)
    if (role === 'admin' || role === 'moderator') {
      await client.join(`moderation:${roomId}`);
    }

    // Gestão de presença em memória
    if (!this.roomPresence.has(roomId)) {
      this.roomPresence.set(roomId, new Map());
    }
    const currentRoom = this.roomPresence.get(roomId)!;

    const isNewUser = !currentRoom.has(userId);
    if (isNewUser) {
      currentRoom.set(userId, {
        userId,
        username,
        role,
        connectedAt: new Date().toISOString(),
        socketIds: new Set([client.id]),
      });
    } else {
      currentRoom.get(userId)!.socketIds.add(client.id);
    }

    const presenceList = this.getPresenceList(roomId);

    // Emite lista de presença atualizada para a sala
    this.server.to(roomId).emit('room:presence', presenceList);

    if (isNewUser) {
      client.to(roomId).emit('player:joined', {
        userId,
        username,
        role,
      });
    }
  }

  handleDisconnect(client: Socket) {
    const user = client.data?.user as SessionPayload | undefined;
    if (!user) return;

    const { userId, roomId, username, role } = user;
    this.logger.log(`Socket desconectado: ${client.id} (Jogador ${username})`);

    if (this.roomPresence.has(roomId)) {
      const roomUsers = this.roomPresence.get(roomId)!;
      if (roomUsers.has(userId)) {
        const userRecord = roomUsers.get(userId)!;
        userRecord.socketIds.delete(client.id);

        if (userRecord.socketIds.size === 0) {
          roomUsers.delete(userId);
          this.server.to(roomId).emit('player:left', {
            userId,
            username,
            role,
          });
        }
      }

      this.server.to(roomId).emit('room:presence', this.getPresenceList(roomId));

      if (roomUsers.size === 0) {
        this.roomPresence.delete(roomId);
      }
    }
  }

  /**
   * Broadcast seguro de alterações de estado da sala (BE-11).
   * Força o roomId autenticado da sessão, prevenindo spoofing de ID.
   */
  @SubscribeMessage('room:state_change')
  handleStateChange(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: any,
  ) {
    const user = client.data?.user as SessionPayload | undefined;
    if (!user) return;

    const { roomId, userId, username, role } = user;
    if (payload && typeof payload === 'object') {
      const eventType =
        typeof payload.type === 'string' ? payload.type : 'state:updated';

      const data = {
        ...payload,
        type: eventType,
        roomId,
        timestamp: new Date().toISOString(),
        actorId: userId,
        actorUsername: username,
        actorRole: role,
      };

      this.server.to(roomId).emit('room:state_update', data);
      if (eventType !== 'state:updated') {
        this.server.to(roomId).emit(eventType, data);
      }
    }
  }

  // ==========================================
  // HELPERS PÚBLICOS DE BROADCAST
  // ==========================================

  getPresenceList(roomId: string) {
    const roomUsers = this.roomPresence.get(roomId);
    if (!roomUsers) return [];

    return Array.from(roomUsers.values()).map((u) => ({
      userId: u.userId,
      username: u.username,
      role: u.role,
      connectedAt: u.connectedAt,
    }));
  }

  emitBroadcast(roomId: string, event: string, payload: any) {
    if (event && event !== 'room:state_update') {
      this.server.to(roomId).emit(event, payload || {});
    }
    this.server.to(roomId).emit('room:state_update', {
      type: event || 'room:state_update',
      roomId,
      payload: payload || {},
      timestamp: new Date().toISOString(),
    });
  }

  emitChallengeUpdated(roomId: string, challenge: any) {
    this.server.to(roomId).emit('challenge:updated', challenge);
    this.emitBroadcast(roomId, 'challenge:updated', challenge);
  }

  emitSubmissionCreated(roomId: string, submission: any) {
    this.server.to(`moderation:${roomId}`).emit('moderation:alert', {
      type: 'NEW_SUBMISSION',
      soundTrigger: 'HEARTBEAT',
      submission,
    });
    this.server.to(roomId).emit('submission:created', submission);
    this.emitBroadcast(roomId, 'submission:created', submission);
  }

  emitSubmissionReviewed(roomId: string, submission: any) {
    this.server.to(roomId).emit('submission:reviewed', submission);
    this.emitBroadcast(roomId, 'submission:reviewed', submission);
  }

  emitRoomPurged(roomId: string) {
    this.server.to(roomId).emit('room:purged', {
      roomId,
      reason:
        'A câmara ritual expirou após o ciclo de 24 horas e foi purgada.',
    });
  }
}
