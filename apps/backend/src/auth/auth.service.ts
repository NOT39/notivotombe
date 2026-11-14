import {
  Injectable,
  UnauthorizedException,
  NotFoundException,
  ForbiddenException,
  GoneException,
  BadRequestException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { SignJWT } from 'jose';
import { DatabaseService } from '../database/database.service';
import { SessionPayload, UserRole } from '../common/types';
import { decodeSessionToken, getAuthSecretKey } from '../common/session-token';
import { RoomEventBus } from '../sse/room-event.bus';
import { SseConnectionRegistry } from '../sse/sse-connection.registry';

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly events: RoomEventBus,
    private readonly registry: SseConnectionRegistry,
  ) {}

  async hashPassword(plainText: string): Promise<string> {
    return argon2.hash(plainText, {
      type: argon2.argon2id,
      memoryCost: 19456, // 19 MiB
      timeCost: 2,
      parallelism: 1,
    });
  }

  async verifyPassword(hash: string, plainText: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plainText);
    } catch {
      return false;
    }
  }

  async signSessionToken(payload: SessionPayload): Promise<string> {
    const key = getAuthSecretKey();
    return new SignJWT({ ...payload })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('24h')
      .sign(key);
  }

  async verifySessionToken(token: string): Promise<SessionPayload | null> {
    try {
      return await decodeSessionToken(token);
    } catch {
      return null;
    }
  }

  private generateRoomCode(length = 6): string {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < length; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  async createRoom(params: {
    username?: string;
    adminUsername?: string;
    hostUsername?: string;
    name?: string;
    title?: string;
    password?: string;
    adminPassword?: string;
    hostPassword?: string;
  }): Promise<{ room: any; user: any; token: string }> {
    const name = params.username || params.adminUsername || params.hostUsername;
    const trimmedUsername = (name || '').trim().slice(0, 50);
    if (!trimmedUsername) {
      throw new BadRequestException('O nome do Mestre da Câmara é obrigatório.');
    }

    const roomTitle = (params.title || params.name || 'Câmara Ritualística').trim().slice(0, 100);
    const pass = params.password || params.adminPassword || params.hostPassword;
    const plainPassword = (pass || '').trim();
    if (plainPassword.length < 4) {
      throw new BadRequestException(
        'A senha mestre da câmara deve conter ao menos 4 caracteres.',
      );
    }

    const passwordHash = await this.hashPassword(plainPassword);

    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      // Gera código exclusivo de 6 caracteres
      let code = this.generateRoomCode();
      let attempts = 0;
      while (attempts < 10) {
        const check = await client.query('SELECT 1 FROM rooms WHERE code = $1', [
          code,
        ]);
        if (check.rows.length === 0) break;
        code = this.generateRoomCode();
        attempts++;
      }

      // Expiração em 24h
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

      const roomRes = await client.query(
        `INSERT INTO rooms (code, title, expires_at)
         VALUES ($1, $2, $3)
         RETURNING id, code, title, expires_at, created_at`,
        [code, roomTitle, expiresAt.toISOString()],
      );
      const room = roomRes.rows[0];

      // Cadastra o criador como Admin da câmara com o password_hash
      const userRes = await client.query(
        `INSERT INTO room_users (room_id, username, password_hash, role, status)
         VALUES ($1, $2, $3, 'admin', 'active')
         RETURNING id, room_id, username, role, status, created_at`,
        [room.id, trimmedUsername, passwordHash],
      );
      const user = userRes.rows[0];

      await client.query('COMMIT');

      const token = await this.signSessionToken({
        userId: user.id,
        roomId: room.id,
        username: user.username,
        role: user.role,
      });

      return { room, user, token };
    } catch (err: any) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async joinRoom(params: {
    code?: string;
    roomCode?: string;
    username: string;
    role?: UserRole;
    password?: string;
  }): Promise<{ room: any; user: any; token: string }> {
    const rawCode = params.code || params.roomCode;
    const roomCode = (rawCode || '').trim().toUpperCase();
    const trimmedUsername = (params.username || '').trim().slice(0, 50);

    if (!roomCode || roomCode.length !== 6) {
      throw new BadRequestException('Código de câmara inválido. Deve conter 6 caracteres.');
    }
    if (!trimmedUsername) {
      throw new BadRequestException('O nome do iniciado é obrigatório.');
    }

    const roomRes = await this.db.query(
      `SELECT id, code, title, expires_at, created_at
         FROM rooms
        WHERE code = $1`,
      [roomCode],
    );

    if (roomRes.rows.length === 0) {
      throw new NotFoundException('Câmara não encontrada ou já purgada das trevas.');
    }

    const room = roomRes.rows[0];

    // Verifica expiração da câmara (24h)
    if (new Date(room.expires_at).getTime() < Date.now()) {
      throw new GoneException('Esta câmara ritualística já expirou e foi encerrada.');
    }

    // Se tentar entrar como admin ou moderator, valida contra a senha do admin
    const requestedRole: UserRole =
      params.role === 'admin' || params.role === 'moderator'
        ? params.role
        : 'player';

    if (requestedRole === 'admin' || requestedRole === 'moderator') {
      const adminUserRes = await this.db.query(
        `SELECT password_hash FROM room_users WHERE room_id = $1 AND role = 'admin' LIMIT 1`,
        [room.id],
      );

      if (adminUserRes.rows.length === 0 || !adminUserRes.rows[0].password_hash) {
        throw new UnauthorizedException('Câmara sem credencial de administração válida.');
      }

      const adminPasswordHash = adminUserRes.rows[0].password_hash;
      const plainPassword = (params.password || '').trim();

      const isPasswordValid = await this.verifyPassword(
        adminPasswordHash,
        plainPassword,
      );

      if (!isPasswordValid) {
        throw new UnauthorizedException(
          'Senha ritual incorreta para acesso como Autoridade/Mestre.',
        );
      }
    }

    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      // Verifica se já existe um usuário com o mesmo nome na sala (case-insensitive)
      const existingUserRes = await client.query(
        `SELECT id, room_id, username, password_hash, role, status
           FROM room_users
          WHERE room_id = $1 AND LOWER(username) = LOWER($2)`,
        [room.id, trimmedUsername],
      );

      let user: any;

      if (existingUserRes.rows.length > 0) {
        const existing = existingUserRes.rows[0];
        if (existing.status === 'blocked') {
          throw new ForbiddenException('Seu acesso a esta câmara está bloqueado.');
        }

        // Se o usuário existente tinha senha e o acesso não for admin/mod já validado
        if (existing.password_hash && requestedRole === 'player' && params.password) {
          const isUserPassValid = await this.verifyPassword(
            existing.password_hash,
            params.password.trim(),
          );
          if (!isUserPassValid) {
            throw new UnauthorizedException('Credenciais inválidas para este iniciado.');
          }
        }

        // Se for admin/moderator reconectando com senha correta, mantém ou atualiza papel
        if (requestedRole === 'admin' || requestedRole === 'moderator') {
          const updateRes = await client.query(
            `UPDATE room_users SET role = $1, last_seen_at = NOW() WHERE id = $2 RETURNING *`,
            [requestedRole, existing.id],
          );
          user = updateRes.rows[0];
        } else {
          // Jogador reconectando
          const updateRes = await client.query(
            `UPDATE room_users SET last_seen_at = NOW() WHERE id = $1 RETURNING *`,
            [existing.id],
          );
          user = updateRes.rows[0];
        }
      } else {
        // Novo membro
        let playerPasswordHash: string | null = null;
        if (params.password && params.password.trim().length >= 4) {
          playerPasswordHash = await this.hashPassword(params.password.trim());
        }

        const insertUserRes = await client.query(
          `INSERT INTO room_users (room_id, username, password_hash, role, status)
           VALUES ($1, $2, $3, $4, 'active')
           RETURNING id, room_id, username, role, status, created_at`,
          [room.id, trimmedUsername, playerPasswordHash, requestedRole],
        );
        user = insertUserRes.rows[0];
      }

      await client.query('COMMIT');

      this.registry.updateRole(room.id, user.id, user.role);
      this.events.publish('player:joined', room.id, {
        userId: user.id,
        username: user.username,
        role: user.role,
      });
      if (
        existingUserRes.rows.length > 0 &&
        existingUserRes.rows[0].role !== user.role
      ) {
        this.events.publish(
          'room:presence',
          room.id,
          this.registry.listPresence(room.id),
        );
      }

      const token = await this.signSessionToken({
        userId: user.id,
        roomId: room.id,
        username: user.username,
        role: user.role,
      });

      return {
        room: {
          id: room.id,
          code: room.code,
          title: room.title,
          expiresAt: room.expires_at,
        },
        user,
        token,
      };
    } catch (err: any) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getMe(
    userId: string,
    roomId: string,
  ): Promise<{ user: any; room: any }> {
    const userRes = await this.db.query(
      `SELECT u.id, u.room_id, u.username, u.role, u.status, u.created_at, u.last_seen_at,
              r.code AS room_code, r.title AS room_title, r.expires_at AS room_expires_at
         FROM room_users u
         JOIN rooms r ON r.id = u.room_id
        WHERE u.id = $1 AND u.room_id = $2`,
      [userId, roomId],
    );

    if (userRes.rows.length === 0) {
      throw new UnauthorizedException('Sessão inválida ou câmara expirada.');
    }

    const row = userRes.rows[0];
    if (row.status === 'blocked') {
      throw new ForbiddenException('Acesso bloqueado nesta câmara.');
    }

    return {
      user: {
        id: row.id,
        roomId: row.room_id,
        username: row.username,
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
      },
      room: {
        id: row.room_id,
        code: row.room_code,
        title: row.room_title,
        expiresAt: row.room_expires_at,
      },
    };
  }
}
