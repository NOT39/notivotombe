/**
 * Runner nativo de migrations SQL para o Notivotombe.
 * Executa todos os arquivos .sql do diretório /migrations de forma idempotente e ordenada.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://notivotombe:altere_esta_senha_para_algo_seguro_e_longo@localhost:54322/postgres';

async function runMigrations() {
  console.log('[Migration] Conectando ao PostgreSQL...');
  const pool = new pg.Pool({ connectionString: databaseUrl });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Tabela de controle de histórico de migrations
    await client.query(`
      CREATE TABLE IF NOT EXISTS _migrations_history (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = join(__dirname, '..', 'migrations');
    const files = readdirSync(migrationsDir)
      .filter((file) => file.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const { rows } = await client.query(
        'SELECT id FROM _migrations_history WHERE name = $1',
        [file],
      );

      if (rows.length === 0) {
        console.log(`[Migration] Aplicando: ${file}...`);
        const sql = readFileSync(join(migrationsDir, file), 'utf8');
        await client.query(sql);
        await client.query(
          'INSERT INTO _migrations_history (name) VALUES ($1)',
          [file],
        );
        console.log(`[Migration] Sucesso: ${file}`);
      } else {
        console.log(`[Migration] Já aplicada anteriormente: ${file}`);
      }
    }

    await client.query('COMMIT');
    console.log('[Migration] Todas as migrations foram executadas com sucesso!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Migration] Falha ao executar migrations:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch(() => process.exit(1));
