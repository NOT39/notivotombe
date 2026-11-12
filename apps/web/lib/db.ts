import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://notivotombe:altere_esta_senha_para_algo_seguro_e_longo@db:5432/notivotombe';

// Pool singleton compartilhado para operações de banco
const globalForDb = global as unknown as { dbPool?: pg.Pool };

export const db =
  globalForDb.dbPool ||
  new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30000,
  });

if (process.env.NODE_ENV !== 'production') {
  globalForDb.dbPool = db;
}
