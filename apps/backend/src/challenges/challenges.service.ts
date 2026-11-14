import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  GoneException,
} from '@nestjs/common';
import { Request } from 'express';
import { DatabaseService } from '../database/database.service';
import { AuthService } from '../auth/auth.service';
import { SessionPayload, AUTH_COOKIE_NAME } from '../common/types';
import { RoomEventBus } from '../sse/room-event.bus';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ChallengesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly authService: AuthService,
    private readonly events: RoomEventBus,
  ) {}

  /**
   * Extrai sessão opcional do cabeçalho Authorization ou cookie HttpOnly
   */
  async extractOptionalSession(req: Request): Promise<SessionPayload | null> {
    let token: string | null = null;
    const authHeader = req.headers['authorization'];
    if (authHeader && typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
      token = req.cookies[AUTH_COOKIE_NAME];
    }

    if (!token) {
      return null;
    }

    return this.authService.verifySessionToken(token);
  }

  /**
   * Helper para carregar e validar câmara ritualística ativa
   */
  private async getValidRoom(roomCode: string) {
    const code = (roomCode || '').trim().toUpperCase();
    const roomRes = await this.db.query(
      `SELECT id, code, title, expires_at FROM rooms WHERE code = $1`,
      [code],
    );

    if (roomRes.rows.length === 0) {
      throw new NotFoundException('Câmara não encontrada.');
    }

    const room = roomRes.rows[0];
    if (new Date(room.expires_at).getTime() < Date.now()) {
      throw new GoneException('Câmara ritual expirada.');
    }

    return room;
  }

  // ==========================================
  // SEÇÕES (SECTIONS)
  // ==========================================

  async getSections(roomCode: string) {
    const room = await this.getValidRoom(roomCode);

    const { rows } = await this.db.query(
      `SELECT id, room_id, title, order_index, created_at
         FROM sections
        WHERE room_id = $1
        ORDER BY order_index ASC, created_at ASC`,
      [room.id],
    );

    return { sections: rows };
  }

  async createSection(params: {
    roomCode: string;
    title: string;
    orderIndex?: number;
    adminRoomId: string;
  }) {
    const { roomCode, title, orderIndex, adminRoomId } = params;

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    if (!trimmedTitle || trimmedTitle.length < 2 || trimmedTitle.length > 120) {
      throw new BadRequestException(
        'O título da seção deve conter entre 2 e 120 caracteres.',
      );
    }

    const room = await this.getValidRoom(roomCode);

    if (adminRoomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const order = typeof orderIndex === 'number' ? orderIndex : 0;

    const { rows } = await this.db.query(
      `INSERT INTO sections (room_id, title, order_index)
       VALUES ($1, $2, $3)
       RETURNING id, room_id, title, order_index, created_at`,
      [room.id, trimmedTitle, order],
    );

    this.events.publish('section:created', room.id, { sectionId: rows[0].id });

    return { section: rows[0] };
  }

  async deleteSection(params: {
    roomCode: string;
    sectionId: string;
    adminRoomId: string;
  }) {
    const { roomCode, sectionId, adminRoomId } = params;

    if (!sectionId || !UUID_REGEX.test(sectionId)) {
      throw new BadRequestException('Identificador de seção inválido.');
    }

    const room = await this.getValidRoom(roomCode);

    if (adminRoomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const delRes = await this.db.query(
      `DELETE FROM sections WHERE id = $1 AND room_id = $2 RETURNING id`,
      [sectionId, room.id],
    );

    if (delRes.rows.length === 0) {
      throw new NotFoundException('Seção não encontrada para remoção.');
    }

    this.events.publish('section:deleted', room.id, { sectionId });

    return { message: 'Seção removida com sucesso.' };
  }

  // ==========================================
  // DESAFIOS (CHALLENGES)
  // ==========================================

  async getChallenges(
    roomCode: string,
    session?: SessionPayload | null,
    sectionId?: string,
  ) {
    const room = await this.getValidRoom(roomCode);

    let query = `
      SELECT c.id, c.room_id, c.section_id, c.title, c.description, c.type, c.reward, c.status, c.created_at,
             s.title AS section_title,
             l.user_id AS locked_by_user_id
    `;
    const queryParams: any[] = [room.id];

    if (session?.userId) {
      queryParams.push(session.userId);
      query += `, (r.user_id IS NOT NULL) AS is_rejected
        FROM challenges c
        JOIN sections s ON s.id = c.section_id
   LEFT JOIN challenge_locks l ON l.challenge_id = c.id
   LEFT JOIN challenge_rejections r ON r.challenge_id = c.id AND r.user_id = $${queryParams.length}
      `;
    } else {
      query += `, FALSE AS is_rejected
        FROM challenges c
        JOIN sections s ON s.id = c.section_id
   LEFT JOIN challenge_locks l ON l.challenge_id = c.id
      `;
    }

    query += ` WHERE c.room_id = $1`;

    if (sectionId) {
      if (!UUID_REGEX.test(sectionId)) {
        throw new BadRequestException('Identificador de seção inválido no filtro.');
      }
      queryParams.push(sectionId);
      query += ` AND c.section_id = $${queryParams.length}`;
    }

    query += ` ORDER BY s.order_index ASC, c.created_at ASC`;

    const { rows } = await this.db.query(query, queryParams);

    const userStatus = {
      hasPendingSubmission: false,
      pendingChallengeId: null as string | null,
      activeLockedChallengeId: null as string | null,
    };

    let myApprovedSubmissions: any[] = [];

    if (session?.userId && session.roomId === room.id) {
      const userRoleRes = await this.db.query(
        `SELECT role FROM room_users WHERE id = $1 AND room_id = $2`,
        [session.userId, room.id],
      );
      const liveRole = userRoleRes.rows[0]?.role;

      if (liveRole === 'player') {
        const pendingRes = await this.db.query(
          `SELECT challenge_id FROM submissions WHERE user_id = $1 AND room_id = $2 AND status = 'pending' LIMIT 1`,
          [session.userId, room.id],
        );
        if (pendingRes.rows.length > 0) {
          userStatus.hasPendingSubmission = true;
          userStatus.pendingChallengeId = pendingRes.rows[0].challenge_id;
        }

        const lockRes = await this.db.query(
          `SELECT challenge_id FROM challenge_locks WHERE user_id = $1 AND room_id = $2 LIMIT 1`,
          [session.userId, room.id],
        );
        if (lockRes.rows.length > 0) {
          userStatus.activeLockedChallengeId = lockRes.rows[0].challenge_id;
        }

        const approvedRes = await this.db.query(
          `SELECT s.id, s.challenge_id, s.proof_type, s.created_at,
                  c.title AS challenge_title, c.reward AS reward_decree
             FROM submissions s
             JOIN challenges c ON c.id = s.challenge_id
            WHERE s.user_id = $1 AND s.room_id = $2 AND s.status = 'approved'
            ORDER BY s.updated_at DESC`,
          [session.userId, room.id],
        );
        myApprovedSubmissions = approvedRes.rows;
      }
    }

    return {
      challenges: rows,
      userStatus,
      myApprovedSubmissions,
    };
  }

  async createChallenge(params: {
    roomCode: string;
    sectionId: string;
    title: string;
    description?: string;
    type?: 'individual' | 'collective';
    reward?: string;
    adminRoomId: string;
  }) {
    const {
      roomCode,
      sectionId,
      title,
      description,
      type,
      reward,
      adminRoomId,
    } = params;

    if (!sectionId || !UUID_REGEX.test(sectionId)) {
      throw new BadRequestException('A seção de destino é obrigatória e deve ser um UUID válido.');
    }

    const trimmedTitle = typeof title === 'string' ? title.trim() : '';
    if (!trimmedTitle || trimmedTitle.length < 3 || trimmedTitle.length > 150) {
      throw new BadRequestException(
        'O título do desafio deve conter entre 3 e 150 caracteres.',
      );
    }

    const trimmedDesc = typeof description === 'string' ? description.trim() : '';
    const trimmedReward = typeof reward === 'string' ? reward.trim() : '';
    const challengeType = type === 'collective' ? 'collective' : 'individual';

    const room = await this.getValidRoom(roomCode);

    if (adminRoomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    // Valida se a seção existe e pertence à câmara
    const secRes = await this.db.query(
      `SELECT id FROM sections WHERE id = $1 AND room_id = $2`,
      [sectionId, room.id],
    );

    if (secRes.rows.length === 0) {
      throw new NotFoundException('Seção não encontrada nesta câmara.');
    }

    const { rows } = await this.db.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'available')
       RETURNING id, room_id, section_id, title, description, type, reward, status, created_at`,
      [
        room.id,
        sectionId,
        trimmedTitle,
        trimmedDesc,
        challengeType,
        trimmedReward,
      ],
    );

    this.events.publish('challenge:created', room.id, {
      challengeId: rows[0].id,
    });

    return { challenge: rows[0] };
  }

  async deleteChallenge(params: {
    roomCode: string;
    challengeId: string;
    adminRoomId: string;
  }) {
    const { roomCode, challengeId, adminRoomId } = params;

    if (!challengeId || !UUID_REGEX.test(challengeId)) {
      throw new BadRequestException('Identificador de desafio inválido.');
    }

    const room = await this.getValidRoom(roomCode);

    if (adminRoomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const delRes = await this.db.query(
      `DELETE FROM challenges WHERE id = $1 AND room_id = $2 RETURNING id`,
      [challengeId, room.id],
    );

    if (delRes.rows.length === 0) {
      throw new NotFoundException('Desafio não encontrado para remoção.');
    }

    this.events.publish('challenge:updated', room.id, {
      challengeId,
      action: 'deleted',
    });

    return { message: 'Desafio removido com sucesso.' };
  }

  // ==========================================
  // TRAVA ATÔMICA E RESERVAS (RESERVE)
  // ==========================================

  rejectReserve() {
    throw new BadRequestException(
      'A reserva antecipada foi desativada. As provações são travadas automaticamente no ato da entrega da comprovação.',
    );
  }

  async releaseReserve(params: {
    roomCode: string;
    challengeId: string;
    session: SessionPayload;
  }) {
    const { roomCode, challengeId, session } = params;

    if (!challengeId || !UUID_REGEX.test(challengeId)) {
      throw new BadRequestException('Identificador de desafio inválido.');
    }

    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      const lockRes = await client.query(
        `SELECT user_id FROM challenge_locks WHERE challenge_id = $1 AND room_id = $2 FOR UPDATE`,
        [challengeId, room.id],
      );

      if (lockRes.rows.length === 0) {
        await client.query('ROLLBACK');
        throw new NotFoundException(
          'Nenhuma reserva ativa encontrada para este desafio.',
        );
      }

      const userRes = await client.query(
        `SELECT role FROM room_users WHERE id = $1 AND room_id = $2`,
        [session.userId, room.id],
      );
      const isRoomAdmin = userRes.rows[0]?.role === 'admin';
      const lockOwner = lockRes.rows[0].user_id;

      if (!isRoomAdmin && lockOwner !== session.userId) {
        await client.query('ROLLBACK');
        throw new ForbiddenException(
          'Apenas o jogador titular da reserva ou o administrador pode cancelá-la.',
        );
      }

      await client.query(
        `DELETE FROM challenge_locks WHERE challenge_id = $1 AND room_id = $2`,
        [challengeId, room.id],
      );

      await client.query(
        `UPDATE challenges SET status = 'available' WHERE id = $1 AND status = 'locked'`,
        [challengeId],
      );

      await client.query('COMMIT');

      this.events.publish('challenge:updated', room.id, {
        challengeId,
        action: 'released',
      });

      return {
        message: 'Reserva do desafio liberada com sucesso.',
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async unlockUser(params: {
    roomCode: string;
    challengeId: string;
    targetUserId: string;
    adminRoomId: string;
  }) {
    const { roomCode, challengeId, targetUserId, adminRoomId } = params;

    if (!challengeId || !UUID_REGEX.test(challengeId)) {
      throw new BadRequestException('Identificador de desafio inválido.');
    }

    if (!targetUserId || !UUID_REGEX.test(targetUserId)) {
      throw new BadRequestException(
        'Identificador de participante (userId) inválido.',
      );
    }

    const room = await this.getValidRoom(roomCode);

    if (adminRoomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const chalRes = await this.db.query(
      `SELECT id FROM challenges WHERE id = $1 AND room_id = $2`,
      [challengeId, room.id],
    );

    if (chalRes.rows.length === 0) {
      throw new NotFoundException('Desafio não encontrado nesta câmara.');
    }

    const deleteRes = await this.db.query(
      `DELETE FROM challenge_rejections
        WHERE challenge_id = $1 AND user_id = $2 AND room_id = $3
      RETURNING challenge_id, user_id`,
      [challengeId, targetUserId, room.id],
    );

    if (deleteRes.rows.length === 0) {
      return {
        message: 'O participante não possuía bloqueio ativo neste desafio.',
        unblocked: false,
      };
    }

    this.events.publish('challenge:updated', room.id, {
      challengeId,
      action: 'unlocked',
      userId: targetUserId,
    });

    return {
      message:
        'Participante liberado com sucesso pelo Administrador para tentar o desafio novamente.',
      unblocked: true,
      userId: targetUserId,
      challengeId,
    };
  }
}
