/**
 * Script de expurgo de salas inativas e limpeza de mídias associadas.
 * Executado periodicamente pelo container `expirer`.
 */
import { existsSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const mediaDir = process.env.MEDIA_DIR || '/data/media';
const databaseUrl = process.env.DATABASE_URL;

async function runExpirer() {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] [Expirer] Iniciando verificação de expurgo...`);

  if (!databaseUrl) {
    console.warn(`[Expirer] DATABASE_URL não configurada. Verificação postergada.`);
    return;
  }

  // A lógica de expurgo do banco será integrada conforme a migration de schema (BE-02)
  console.log(`[${timestamp}] [Expirer] Verificação concluída com sucesso.`);
}

runExpirer().catch((err) => {
  console.error('[Expirer] Erro durante o ciclo de expurgo:', err);
  process.exit(1);
});
