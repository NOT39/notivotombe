import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { DatabaseService } from '../database/database.service';
import { TombeGateway } from '../gateway/tombe.gateway';
import { getMediaDir } from '../media/media.service';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PurgeService {
  private readonly logger = new Logger(PurgeService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly gateway: TombeGateway,
  ) {}

  @Cron(process.env.PURGE_CRON_INTERVAL || CronExpression.EVERY_MINUTE)
  async handleScheduledPurge() {
    this.logger.log('Executando ciclo agendado de expurgo de câmaras e mídias...');
    return this.purgeExpiredRooms();
  }

  async purgeExpiredRooms() {
    const timestamp = new Date().toISOString();
    const mediaDir = getMediaDir();
    let expiredCount = 0;
    let purgedOrphansCount = 0;

    try {
      // 1. Identifica e expurga câmaras com expires_at ultrapassado (D-06)
      const expiredRes = await this.db.query(
        `SELECT id, code, expires_at FROM rooms WHERE expires_at < NOW()`,
      );

      const expiredRooms = expiredRes.rows;
      if (expiredRooms.length > 0) {
        this.logger.log(
          `Encontradas ${expiredRooms.length} câmara(s) expirada(s) para remoção.`,
        );
      }

      for (const room of expiredRooms) {
        this.logger.log(
          `Expurgando câmara ${room.code} (ID: ${room.id}, expirada em ${room.expires_at})...`,
        );

        // Notifica clientes conectados antes de fechar o ciclo
        this.gateway.emitRoomPurged(room.id);

        // Deleção em cascata no banco de dados (ON DELETE CASCADE)
        await this.db.query(`DELETE FROM rooms WHERE id = $1`, [room.id]);

        // Remoção da pasta física de mídias da câmara
        const roomMediaDir = path.join(mediaDir, 'rooms', room.id);
        if (fs.existsSync(roomMediaDir)) {
          fs.rmSync(roomMediaDir, { recursive: true, force: true });
          this.logger.log(`Mídias físicas removidas: ${roomMediaDir}`);
        }
        expiredCount++;
      }

      // 2. Varredura de Mídias Órfãs (Garantia de Não-Persistência de Mídia)
      const roomsBaseDir = path.join(mediaDir, 'rooms');
      if (fs.existsSync(roomsBaseDir)) {
        const entries = fs.readdirSync(roomsBaseDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const dirName = entry.name;
            if (UUID_REGEX.test(dirName)) {
              const roomCheck = await this.db.query(
                `SELECT id FROM rooms WHERE id = $1`,
                [dirName],
              );
              if (roomCheck.rows.length === 0) {
                const orphanDir = path.join(roomsBaseDir, dirName);
                fs.rmSync(orphanDir, { recursive: true, force: true });
                this.logger.log(`Pasta de mídia órfã removida: ${orphanDir}`);
                purgedOrphansCount++;
              }
            }
          }
        }
      }

      const result = {
        timestamp,
        expiredCount,
        purgedOrphansCount,
        status: 'success',
      };

      if (expiredCount > 0 || purgedOrphansCount > 0) {
        this.logger.log(
          `Ciclo de expurgo concluído: ${expiredCount} sala(s) deletada(s), ${purgedOrphansCount} pasta(s) órfã(s) expurgada(s).`,
        );
      }

      return result;
    } catch (err: any) {
      this.logger.error(`Erro ao executar ciclo de expurgo: ${err.message}`);
      throw err;
    }
  }
}
