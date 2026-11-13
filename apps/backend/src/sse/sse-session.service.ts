import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { jwtVerify } from 'jose';
import { DatabaseService } from '../database/database.service';
import { AUTH_COOKIE_NAME, SessionPayload, UserRole } from '../common/types';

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
    const token = this.extractToken(req);
    if (!token) {
      throw new UnauthorizedException(
        'Autenticação requerida: token de sessão ausente.',
      );
    }

    let session: SessionPayload;
    try {
      const { payload } = await jwtVerify(token, this.getAuthSecretKey(), {
        algorithms: ['HS256'],
      });
      session = payload as unknown as SessionPayload;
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

  private extractToken(req: Request): string | null {
    const authHeader = req.headers['authorization'];
    if (
      authHeader &&
      typeof authHeader === 'string' &&
      authHeader.startsWith('Bearer ')
    ) {
      const token = authHeader.substring(7).trim();
      return token || null;
    }
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
    return typeof cookieToken === 'string' && cookieToken ? cookieToken : null;
  }

  private getAuthSecretKey(): Uint8Array {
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
}
