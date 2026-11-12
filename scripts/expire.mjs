/**
 * Script de expurgo de salas inativas e limpeza de mídias associadas (D-06 e RNF-13).
 * Executado periodicamente pelo container `expirer` ou via `npm run expire`.
 */
import { existsSync, rmSync, readdirSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function resolveMediaDir(customMediaDir) {
  if (customMediaDir) return customMediaDir;
  if (process.env.MEDIA_DIR) {
    try {
      if (!existsSync(process.env.MEDIA_DIR)) {
        mkdirSync(process.env.MEDIA_DIR, { recursive: true });
      }
      return process.env.MEDIA_DIR;
    } catch {
      // Fallback para desenvolvimento local
    }
  }
  const fallback = resolve(process.cwd(), 'data', 'media');
  if (!existsSync(fallback)) {
    mkdirSync(fallback, { recursive: true });
  }
  return fallback;
}

/**
 * Executa o ciclo de expurgo de salas vencidas e pastas de mídias órfãs.
 */
export async function expireRooms({
  databaseUrl = process.env.DATABASE_URL ||
    'postgres://postgres:postgres@localhost:54322/notivotombe_test',
  mediaDir = resolveMediaDir(),
} = {}) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [Expirer] Iniciando ciclo de expurgo...`);

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let expiredCount = 0;
  let purgedOrphansCount = 0;

  try {
    // 1. Identifica e expurga salas cujo expires_at já foi ultrapassado (D-06)
    const expiredRes = await client.query(
      `SELECT id, code, expires_at FROM rooms WHERE expires_at < NOW()`,
    );

    const expiredRooms = expiredRes.rows;
    console.log(
      `[${timestamp}] [Expirer] Encontradas ${expiredRooms.length} câmara(s) expirada(s) para remoção.`,
    );

    for (const room of expiredRooms) {
      console.log(
        `[${timestamp}] [Expirer] Expurgando câmara ${room.code} (ID: ${room.id}, expirada em ${room.expires_at})...`,
      );

      // Deleção em cascata no banco de dados (ON DELETE CASCADE)
      await client.query(`DELETE FROM rooms WHERE id = $1`, [room.id]);

      // Remoção da pasta física de mídias da câmara
      const roomMediaDir = join(mediaDir, 'rooms', room.id);
      if (existsSync(roomMediaDir)) {
        rmSync(roomMediaDir, { recursive: true, force: true });
        console.log(`[${timestamp}] [Expirer] Mídias físicas removidas: ${roomMediaDir}`);
      }
      expiredCount++;
    }

    // 2. Varredor de Mídias Órfãs (Garantia de Não-Persistência de Mídia)
    const roomsBaseDir = join(mediaDir, 'rooms');
    if (existsSync(roomsBaseDir)) {
      const entries = readdirSync(roomsBaseDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const dirName = entry.name;
          if (UUID_REGEX.test(dirName)) {
            const roomCheck = await client.query(
              `SELECT id FROM rooms WHERE id = $1`,
              [dirName],
            );
            if (roomCheck.rows.length === 0) {
              const orphanDir = join(roomsBaseDir, dirName);
              rmSync(orphanDir, { recursive: true, force: true });
              console.log(
                `[${timestamp}] [Expirer] Pasta de mídia órfã removida: ${orphanDir}`,
              );
              purgedOrphansCount++;
            }
          }
        }
      }
    }

    console.log(
      `[${timestamp}] [Expirer] Ciclo concluído: ${expiredCount} sala(s) deletada(s), ${purgedOrphansCount} pasta(s) órfã(s) expurgada(s).`,
    );

    return { expiredCount, purgedOrphansCount };
  } finally {
    client.release();
    await pool.end();
  }
}

// Se invocado diretamente via linha de comando (CLI)
const isMain =
  process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);

if (isMain) {
  expireRooms().catch((err) => {
    console.error('[Expirer] Erro crítico durante ciclo de expurgo:', err);
    process.exit(1);
  });
}
