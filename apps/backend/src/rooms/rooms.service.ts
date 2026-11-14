import {
  Injectable,
  NotFoundException,
  GoneException,
  ForbiddenException,
} from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DatabaseService } from '../database/database.service';
import { getMediaDir } from '../media/media.service';
import { RoomEventBus } from '../sse/room-event.bus';

@Injectable()
export class RoomsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly events: RoomEventBus,
  ) {}

  async getRoom(code: string) {
    const roomCode = (code || '').trim().toUpperCase();

    const roomRes = await this.db.query(
      `SELECT id, code, title, expires_at, created_at FROM rooms WHERE code = $1`,
      [roomCode],
    );

    if (roomRes.rows.length === 0) {
      throw new NotFoundException({
        error: 'Câmara não encontrada ou já purgada das trevas.',
        exists: false,
        closed: true,
        expired: false,
      });
    }

    const room = roomRes.rows[0];
    const isExpired = new Date(room.expires_at).getTime() < Date.now();

    if (isExpired) {
      throw new GoneException({
        error: 'Câmara ritual expirada após ciclo de 24 horas.',
        exists: true,
        closed: true,
        expired: true,
        room: {
          id: room.id,
          code: room.code,
          title: room.title,
          expiresAt: room.expires_at,
        },
      });
    }

    return {
      exists: true,
      closed: false,
      expired: false,
      room: {
        id: room.id,
        code: room.code,
        title: room.title,
        expiresAt: room.expires_at,
        createdAt: room.created_at,
      },
    };
  }

  async deleteRoom(code: string, adminUserId: string, adminRoomId: string) {
    const roomCode = (code || '').trim().toUpperCase();

    const roomRes = await this.db.query(
      `SELECT id, code FROM rooms WHERE code = $1`,
      [roomCode],
    );

    if (roomRes.rows.length === 0) {
      throw new NotFoundException('Câmara não encontrada ou já purgada.');
    }

    const room = roomRes.rows[0];

    if (adminRoomId !== room.id) {
      throw new ForbiddenException(
        'Você não possui autoridade para expurgar esta câmara ritualística.',
      );
    }

    this.events.publish('room:closed', room.id, {
      roomId: room.id,
      reason: 'Câmara ritual encerrada.',
    });

    await this.db.query(`DELETE FROM rooms WHERE id = $1`, [room.id]);

    // Remove pasta física de mídias da câmara se existir
    try {
      const mediaDir = getMediaDir();
      const roomFolder = path.join(mediaDir, 'rooms', room.id);
      if (fs.existsSync(roomFolder)) {
        fs.rmSync(roomFolder, { recursive: true, force: true });
      }
    } catch (err) {
      // Ignora falhas de limpeza física se a pasta não existir
    }

    return {
      message: 'A câmara foi consumida pelas trevas e completamente purgada.',
      closed: true,
    };
  }
}
