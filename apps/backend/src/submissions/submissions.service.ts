import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  GoneException,
  ConflictException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { SessionPayload } from '../common/types';
import { RoomEventBus } from '../sse/room-event.bus';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class SubmissionsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly events: RoomEventBus,
  ) {}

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

  async getChallengeSubmissions(
    roomCode: string,
    challengeId: string,
    session: SessionPayload,
  ) {
    if (!challengeId || !UUID_REGEX.test(challengeId)) {
      throw new BadRequestException('Identificador de desafio inválido.');
    }

    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const { rows } = await this.db.query(
      `SELECT s.id, s.room_id, s.challenge_id, s.user_id, s.proof_type, s.media_path,
              s.description, s.status, s.rejection_reason, s.created_at, s.updated_at,
              u.username, u.role AS user_role,
              reviewer.username AS reviewer_username
         FROM submissions s
         JOIN room_users u ON u.id = s.user_id
    LEFT JOIN room_users reviewer ON reviewer.id = s.reviewed_by
        WHERE s.challenge_id = $1 AND s.room_id = $2
        ORDER BY s.created_at DESC`,
      [challengeId, room.id],
    );

    return { submissions: rows };
  }

  async createSubmission(params: {
    roomCode: string;
    challengeId: string;
    proofType?: 'media' | 'in_person';
    mediaPath?: string;
    description?: string;
    session: SessionPayload;
  }) {
    const { roomCode, challengeId, proofType, mediaPath, description, session } =
      params;

    if (!challengeId || !UUID_REGEX.test(challengeId)) {
      throw new BadRequestException('Identificador de desafio inválido.');
    }

    const validProofType = proofType === 'in_person' ? 'in_person' : 'media';
    const trimmedMedia = typeof mediaPath === 'string' ? mediaPath.trim() : '';
    const trimmedDesc =
      typeof description === 'string' ? description.trim().slice(0, 500) : null;

    if (validProofType === 'media' && trimmedMedia.length === 0) {
      throw new BadRequestException(
        'O envio do caminho da mídia é obrigatório para comprovações do tipo "media".',
      );
    }

    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    // Apenas jogadores normais podem submeter comprovações (FE-09)
    const userRes = await this.db.query(
      `SELECT role, status FROM room_users WHERE id = $1 AND room_id = $2`,
      [session.userId, room.id],
    );

    if (userRes.rows.length === 0) {
      throw new ForbiddenException('Membro não encontrado nesta câmara ritual.');
    }

    const liveRole = userRes.rows[0].role;
    if (liveRole !== 'player') {
      throw new ForbiddenException(
        'Apenas iniciados (jogadores) podem submeter comprovações de provações. Moderadores e Mestres atuam exclusivamente na avaliação.',
      );
    }

    // Regra D-03 / D-07: Usuário rejeitado fica bloqueado até liberação pelo Admin
    const rejectionCheck = await this.db.query(
      `SELECT 1 FROM challenge_rejections WHERE challenge_id = $1 AND user_id = $2`,
      [challengeId, session.userId],
    );

    if (rejectionCheck.rows.length > 0) {
      throw new ForbiddenException(
        'Você foi rejeitado neste desafio e seu acesso está bloqueado nesta câmara até liberação pelo Administrador (D-03/D-07).',
      );
    }

    // Regra RF-18: Jogador só pode ter uma submissão pendente de moderação por vez
    const pendingSubRes = await this.db.query(
      `SELECT id FROM submissions
        WHERE user_id = $1 AND room_id = $2 AND status = 'pending'`,
      [session.userId, room.id],
    );

    if (pendingSubRes.rows.length > 0) {
      throw new ConflictException(
        'Você já possui uma submissão pendente aguardando julgamento (RF-18).',
      );
    }

    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      const chalRes = await client.query(
        `SELECT id, room_id, type, status FROM challenges
          WHERE id = $1 AND room_id = $2 FOR UPDATE`,
        [challengeId, room.id],
      );

      if (chalRes.rows.length === 0) {
        await client.query('ROLLBACK');
        throw new NotFoundException('Desafio não encontrado nesta câmara.');
      }

      const challenge = chalRes.rows[0];

      if (challenge.status === 'completed') {
        await client.query('ROLLBACK');
        throw new BadRequestException('Desafio já foi consagrado e concluído.');
      }

      // Validação da trava atômica em desafios individuais (BE-12 / D-02)
      if (challenge.type === 'individual') {
        const lockRes = await client.query(
          `SELECT user_id FROM challenge_locks WHERE challenge_id = $1 FOR UPDATE`,
          [challengeId],
        );

        const pendingOtherRes = await client.query(
          `SELECT user_id FROM submissions
            WHERE challenge_id = $1 AND status = 'pending' AND user_id != $2 FOR UPDATE`,
          [challengeId, session.userId],
        );

        const isLockedByOther =
          lockRes.rows.length > 0 && lockRes.rows[0].user_id !== session.userId;
        const hasPendingOther = pendingOtherRes.rows.length > 0;

        if (isLockedByOther || hasPendingOther) {
          await client.query('ROLLBACK');
          throw new ConflictException(
            'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
          );
        }

        try {
          if (lockRes.rows.length === 0) {
            await client.query(
              `INSERT INTO challenge_locks (challenge_id, user_id, room_id, locked_at)
               VALUES ($1, $2, $3, NOW())`,
              [challengeId, session.userId, room.id],
            );
          } else {
            await client.query(
              `UPDATE challenge_locks SET locked_at = NOW()
                WHERE challenge_id = $1 AND user_id = $2`,
              [challengeId, session.userId],
            );
          }

          await client.query(
            `UPDATE challenges SET status = 'locked' WHERE id = $1`,
            [challengeId],
          );
        } catch (err: any) {
          await client.query('ROLLBACK');
          if (err.code === '23505') {
            throw new ConflictException(
              'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
            );
          }
          throw err;
        }
      }

      const insertSubRes = await client.query(
        `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending')
         RETURNING id, room_id, challenge_id, user_id, proof_type, media_path, description, status, created_at, updated_at`,
        [
          room.id,
          challengeId,
          session.userId,
          validProofType,
          validProofType === 'media' ? trimmedMedia : null,
          trimmedDesc,
        ],
      );

      await client.query('COMMIT');

      const submission = insertSubRes.rows[0];
      this.events.publish('submission:created', room.id, {
        submissionId: submission.id,
      });
      this.events.publish('moderation:alert', room.id, {
        type: 'NEW_SUBMISSION',
        soundTrigger: 'HEARTBEAT',
        submission,
      });

      return {
        message: 'Comprovação submetida com sucesso à moderação.',
        submission,
      };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async getPendingSubmissions(roomCode: string, session: SessionPayload) {
    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const userRes = await this.db.query(
      `SELECT role FROM room_users WHERE id = $1 AND room_id = $2`,
      [session.userId, room.id],
    );

    if (userRes.rows.length === 0) {
      throw new ForbiddenException('Membro não encontrado nesta câmara.');
    }

    const liveRole = userRes.rows[0].role;
    if (liveRole !== 'admin' && liveRole !== 'moderator') {
      throw new ForbiddenException(
        'Apenas Administradores e Moderadores podem visualizar a fila de moderação.',
      );
    }

    const { rows } = await this.db.query(
      `SELECT s.id, s.room_id, s.challenge_id, s.user_id, s.proof_type, s.media_path,
              s.description, s.status, s.created_at, s.updated_at,
              u.username, u.role AS user_role,
              c.title AS challenge_title, c.type AS challenge_type, c.reward AS challenge_reward,
              sec.title AS section_title
         FROM submissions s
         JOIN room_users u ON u.id = s.user_id
         JOIN challenges c ON c.id = s.challenge_id
         JOIN sections sec ON sec.id = c.section_id
        WHERE s.room_id = $1 AND s.status = 'pending'
        ORDER BY s.created_at ASC`,
      [room.id],
    );

    return { submissions: rows };
  }

  async judgeSubmission(params: {
    roomCode: string;
    submissionId: string;
    action: 'approve' | 'reject';
    rejectionReason?: string;
    session: SessionPayload;
  }) {
    const { roomCode, submissionId, action, rejectionReason, session } = params;

    if (!submissionId || !UUID_REGEX.test(submissionId)) {
      throw new BadRequestException('Identificador de submissão inválido.');
    }

    if (action !== 'approve' && action !== 'reject') {
      throw new BadRequestException(
        'Ação inválida. Escolha "approve" ou "reject".',
      );
    }

    const trimmedReason =
      typeof rejectionReason === 'string'
        ? rejectionReason.trim().slice(0, 300)
        : null;

    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    const userRes = await this.db.query(
      `SELECT role FROM room_users WHERE id = $1 AND room_id = $2`,
      [session.userId, room.id],
    );

    if (userRes.rows.length === 0) {
      throw new ForbiddenException('Membro não encontrado nesta câmara.');
    }

    const liveRole = userRes.rows[0].role;
    if (liveRole !== 'admin' && liveRole !== 'moderator') {
      throw new ForbiddenException(
        'Apenas Administradores e Moderadores têm autoridade para julgar submissões.',
      );
    }

    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      const subRes = await client.query(
        `SELECT id, room_id, challenge_id, user_id, status FROM submissions
          WHERE id = $1 AND room_id = $2 FOR UPDATE`,
        [submissionId, room.id],
      );

      if (subRes.rows.length === 0) {
        await client.query('ROLLBACK');
        throw new NotFoundException('Submissão não encontrada nesta câmara.');
      }

      const submission = subRes.rows[0];
      if (submission.status !== 'pending') {
        await client.query('ROLLBACK');
        throw new BadRequestException(
          `Esta submissão já foi julgada anteriormente com status "${submission.status}".`,
        );
      }

      const chalRes = await client.query(
        `SELECT id, type, status FROM challenges WHERE id = $1 AND room_id = $2 FOR UPDATE`,
        [submission.challenge_id, room.id],
      );

      if (chalRes.rows.length === 0) {
        await client.query('ROLLBACK');
        throw new NotFoundException('Desafio associado não encontrado.');
      }

      const challenge = chalRes.rows[0];

      if (action === 'approve') {
        await client.query(
          `UPDATE submissions
              SET status = 'approved', reviewed_by = $1, rejection_reason = NULL, updated_at = NOW()
            WHERE id = $2`,
          [session.userId, submission.id],
        );

        await client.query(
          `DELETE FROM challenge_locks WHERE challenge_id = $1`,
          [challenge.id],
        );

        if (challenge.type === 'individual') {
          await client.query(
            `UPDATE challenges SET status = 'completed' WHERE id = $1`,
            [challenge.id],
          );
        } else {
          await client.query(
            `UPDATE challenges SET status = 'available' WHERE id = $1`,
            [challenge.id],
          );
        }

        await client.query('COMMIT');

        this.events.publish('submission:reviewed', room.id, {
          submissionId: submission.id,
          action: 'approve',
          status: 'approved',
        });

        return {
          message: 'Submissão aprovada com sucesso.',
          status: 'approved',
          challengeStatus: challenge.type === 'individual' ? 'completed' : 'available',
        };
      } else {
        await client.query(
          `UPDATE submissions
              SET status = 'rejected', reviewed_by = $1, rejection_reason = $2, updated_at = NOW()
            WHERE id = $3`,
          [session.userId, trimmedReason, submission.id],
        );

        await client.query(
          `DELETE FROM challenge_locks WHERE challenge_id = $1`,
          [challenge.id],
        );

        if (challenge.type === 'individual') {
          await client.query(
            `UPDATE challenges SET status = 'available' WHERE id = $1`,
            [challenge.id],
          );
        }

        await client.query(
          `INSERT INTO challenge_rejections (challenge_id, user_id, room_id, rejected_at)
           VALUES ($1, $2, $3, NOW())
           ON CONFLICT (challenge_id, user_id) DO UPDATE SET rejected_at = NOW()`,
          [challenge.id, submission.user_id, room.id],
        );

        await client.query('COMMIT');

        this.events.publish('submission:reviewed', room.id, {
          submissionId: submission.id,
          action: 'reject',
          status: 'rejected',
        });

        return {
          message:
            'Submissão rejeitada. O participante foi bloqueado neste desafio até liberação pelo Administrador.',
          status: 'rejected',
          blockedUserId: submission.user_id,
        };
      }
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  async getRejections(roomCode: string, session: SessionPayload) {
    const room = await this.getValidRoom(roomCode);

    if (session.roomId !== room.id) {
      throw new ForbiddenException('Não tens autoridade nesta câmara.');
    }

    if (session.role !== 'admin') {
      throw new ForbiddenException(
        'Apenas o Administrador/Mestre da câmara possui autoridade para visualizar e gerenciar bloqueios (D-03).',
      );
    }

    const { rows } = await this.db.query(
      `SELECT r.challenge_id, r.user_id, r.room_id, r.rejected_at,
              u.username, u.role AS user_role,
              c.title AS challenge_title, c.type AS challenge_type,
              sec.title AS section_title
         FROM challenge_rejections r
         JOIN room_users u ON u.id = r.user_id
         JOIN challenges c ON c.id = r.challenge_id
         JOIN sections sec ON sec.id = c.section_id
        WHERE r.room_id = $1
        ORDER BY r.rejected_at DESC`,
      [room.id],
    );

    return { rejections: rows };
  }
}
