import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { DatabaseService } from '../database/database.service';
import { RoomEventBus } from '../sse/room-event.bus';
import { getMediaDir } from '../media/media.service';
import {
  parsePurgeIntervalMinutes,
  DEFAULT_PURGE_INTERVAL_MINUTES,
} from './purge-interval';
import { PurgeLoop } from './purge-loop';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PurgeService.name);
  private loop: PurgeLoop | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly events: RoomEventBus,
  ) {}

  /**
   * Lê PURGE_INTERVAL_MINUTES em runtime (após o dotenv.config() de main.ts),
   * registra o intervalo efetivo e inicia o loop de expurgo.
   * O primeiro ciclo acontece apenas após um intervalo completo (PurgeLoop),
   * evitando expurgo inesperado no boot e mantendo determinismo nos testes,
   * que disparam ciclos explicitamente via POST /api/purge.
   */
  onModuleInit() {
    const raw = process.env.PURGE_INTERVAL_MINUTES;

    // Compatibilidade: PURGE_CRON_INTERVAL foi descontinuada e é ignorada.
    if (
      (raw === undefined || raw.trim() === '') &&
      process.env.PURGE_CRON_INTERVAL
    ) {
      this.logger.warn(
        'PURGE_CRON_INTERVAL foi descontinuada e será ignorada; use PURGE_INTERVAL_MINUTES (minutos inteiros, 1-1440).',
      );
    }

    const { minutes, warning } = parsePurgeIntervalMinutes(raw);
    if (warning) {
      this.logger.warn(warning);
    }

    this.logger.log(
      `Expurgo agendado ativo com intervalo de ${minutes} minuto(s) (padrão: ${DEFAULT_PURGE_INTERVAL_MINUTES} quando ausente).`,
    );

    this.loop = new PurgeLoop(
      () => this.runScheduledCycle(),
      minutes * 60_000,
      this.logger,
    );
    this.loop.start();
  }

  onModuleDestroy() {
    this.loop?.stop();
    this.loop = null;
  }

  private async runScheduledCycle() {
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

        this.events.publish('room:purged', room.id, {
          roomId: room.id,
          reason:
            'A câmara ritual expirou após o ciclo de 24 horas e foi purgada.',
        });

        // Deleção em cascata no banco de dados (ON DELETE CASCADE)
        await this.db.query(`DELETE FROM rooms WHERE id = $1`, [room.id]);

        // Remoção da pasta física de mídias da câmara
        const roomMediaDir = path.join(mediaDir, 'rooms', room.id);
        if (await this.pathExists(roomMediaDir)) {
          await fs.promises.rm(roomMediaDir, { recursive: true, force: true });
          this.logger.log(`Mídias físicas removidas: ${roomMediaDir}`);
        }
        expiredCount++;
      }

      // 2. Varredura de Mídias Órfãs (Garantia de Não-Persistência de Mídia)
      // Carrega todos os IDs de câmara em UMA única consulta (evita N+1 por pasta).
      const allRoomsRes = await this.db.query(`SELECT id FROM rooms`);
      const existingRoomIds = new Set<string>(
        allRoomsRes.rows.map((row) => String(row.id)),
      );

      const roomsBaseDir = path.join(mediaDir, 'rooms');
      const entries = await this.readdirSafe(roomsBaseDir);
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dirName = entry.name;
        if (!UUID_REGEX.test(dirName)) continue;
        if (existingRoomIds.has(dirName)) continue;

        const orphanDir = path.join(roomsBaseDir, dirName);
        await fs.promises.rm(orphanDir, { recursive: true, force: true });
        this.logger.log(`Pasta de mídia órfã removida: ${orphanDir}`);
        purgedOrphansCount++;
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

  private async pathExists(target: string): Promise<boolean> {
    try {
      await fs.promises.stat(target);
      return true;
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw err;
    }
  }

  private async readdirSafe(dir: string): Promise<fs.Dirent[]> {
    try {
      return await fs.promises.readdir(dir, { withFileTypes: true });
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw err;
    }
  }
}
