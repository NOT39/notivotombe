import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { DatabaseService } from '../database/database.service';
import { UserRole } from '../common/types';
import { decodeSessionToken, readRequestToken } from '../common/session-token';

export interface SsePrincipal {
  userId: string;
  roomId: string;
  username: string;
  role: UserRole;
}

@Injectable()
export class SseSessionService {
  constructor(private readonly db: DatabaseService) {}

  async authenticate(req: Request, roomCode: string): Promise<SsePrincipal> {
    const token = readRequestToken(req);
    if (!token) {
      throw new UnauthorizedException(
        'Autenticação requerida: token de sessão ausente.',
      );
    }

    let session;
    try {
      session = await decodeSessionToken(token);
    } catch (err: any) {
      throw new UnauthorizedException(
        `Falha na autenticação: ${err?.message || 'token inválido'}`,
      );
    }

    if (!session?.userId || !session?.roomId) {
      throw new UnauthorizedException(
        'Falha na autenticação: token de sessão inválido.',
      );
    }

    const code = (roomCode || '').trim().toUpperCase();
    const roomRes = await this.db.query(
      `SELECT id, expires_at FROM rooms WHERE code = $1`,
      [code],
    );
    if (roomRes.rows.length === 0) {
      throw new NotFoundException('Câmara não encontrada.');
    }

    const room = roomRes.rows[0];
    if (room.id !== session.roomId) {
      throw new ForbiddenException(
        'Acesso recusado: esta sessão não pertence à câmara solicitada.',
      );
    }

    if (new Date(room.expires_at).getTime() < Date.now()) {
      throw new ForbiddenException('Acesso recusado: câmara ritual expirada.');
    }

    const { rows } = await this.db.query(
      `SELECT id, username, role, status
         FROM room_users
        WHERE id = $1 AND room_id = $2`,
      [session.userId, session.roomId],
    );

    if (rows.length === 0) {
      throw new UnauthorizedException(
        'Falha na autenticação: usuário ou sala não encontrados.',
      );
    }

    const userRow = rows[0];
    if (userRow.status === 'blocked') {
      throw new ForbiddenException(
        'Acesso recusado: usuário bloqueado na câmara.',
      );
    }

    await this.db.query(
      `UPDATE room_users SET last_seen_at = NOW() WHERE id = $1`,
      [session.userId],
    );

    return {
      userId: userRow.id,
      roomId: room.id,
      username: userRow.username,
      role: userRow.role as UserRole,
    };
  }
}
