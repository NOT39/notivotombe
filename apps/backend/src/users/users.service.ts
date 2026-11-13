import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { UserRole } from '../common/types';
import { RoomEventBus } from '../sse/room-event.bus';

@Injectable()
export class UsersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly events: RoomEventBus,
  ) {}

  async getRoomUsers(roomCode: string) {
    const code = (roomCode || '').trim().toUpperCase();

    const roomRes = await this.db.query(
      `SELECT id, expires_at FROM rooms WHERE code = $1`,
      [code],
    );

    if (roomRes.rows.length === 0) {
      throw new NotFoundException('Câmara não encontrada.');
    }

    const room = roomRes.rows[0];

    const { rows } = await this.db.query(
      `SELECT id, username, role, status, created_at, last_seen_at
         FROM room_users
        WHERE room_id = $1
        ORDER BY
          CASE role
            WHEN 'admin' THEN 1
            WHEN 'moderator' THEN 2
            WHEN 'player' THEN 3
            ELSE 4
          END,
          created_at ASC`,
      [room.id],
    );

    return { users: rows };
  }

  async updateUserRole(params: {
    roomCode: string;
    targetUserId: string;
    newRole: UserRole;
    adminRoomId: string;
  }) {
    const { roomCode, targetUserId, newRole, adminRoomId } = params;

    if (newRole !== 'moderator' && newRole !== 'player') {
      throw new BadRequestException(
        'Papel inválido. Permitido apenas promover para "moderator" ou retornar a "player".',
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
    if (adminRoomId !== room.id) {
      throw new ForbiddenException(
        'Você não possui autoridade para gerenciar membros nesta câmara.',
      );
    }

    const client = await this.db.getClient();
    try {
      await client.query('BEGIN');

      // Atualiza o papel do usuário na sala (não permite alterar o admin da sala)
      const userRes = await client.query(
        `UPDATE room_users
            SET role = $1
          WHERE id = $2 AND room_id = $3 AND role != 'admin'
          RETURNING id, room_id, username, role, status`,
        [newRole, targetUserId, room.id],
      );

      if (userRes.rows.length === 0) {
        await client.query('ROLLBACK');
        throw new NotFoundException(
          'Usuário não encontrado na câmara ou não elegível para alteração.',
        );
      }

      // Se promovido a moderador, revoga quaisquer travas atômicas ou submissões de jogador ativas
      if (newRole === 'moderator') {
        const locksRes = await client.query(
          `DELETE FROM challenge_locks WHERE user_id = $1 AND room_id = $2 RETURNING challenge_id`,
          [targetUserId, room.id],
        );
        for (const lock of locksRes.rows) {
          await client.query(
            `UPDATE challenges SET status = 'available' WHERE id = $1 AND status = 'locked'`,
            [lock.challenge_id],
          );
        }

        await client.query(
          `UPDATE submissions
              SET status = 'rejected',
                  rejection_reason = 'Promovido a Moderador/Carrasco - não participa de provações'
            WHERE user_id = $1 AND room_id = $2 AND status = 'pending'`,
          [targetUserId, room.id],
        );
      }

      await client.query('COMMIT');

      const updated = userRes.rows[0];
      this.events.publish(
        newRole === 'moderator' ? 'member:promoted' : 'member:demoted',
        room.id,
        {
          userId: updated.id,
          username: updated.username,
          role: updated.role,
        },
      );

      return {
        success: true,
        user: updated,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
