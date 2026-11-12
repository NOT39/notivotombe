import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private pool: Pool;

  constructor() {
    const connectionString =
      process.env.DATABASE_URL ||
      'postgres://notivotombe:altere_esta_senha_para_algo_seguro_e_longo@db:5432/notivotombe';

    this.pool = new Pool({
      connectionString,
      max: Number(process.env.DB_MAX_CONNECTIONS) || 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    this.pool.on('error', (err) => {
      this.logger.error('Erro inesperado no cliente do pool PostgreSQL', err);
    });
  }

  async onModuleInit() {
    try {
      this.logger.log('Conectando ao PostgreSQL e validando conectividade...');
      const client = await this.pool.connect();
      try {
        const timeRes = await client.query('SELECT NOW() AS current_time');
        this.logger.log(
          `Conexão com PostgreSQL ativa. Horário do banco: ${timeRes.rows[0].current_time}`,
        );

        // Validação da existência das tabelas essenciais (rooms, challenges)
        const tablesRes = await client.query(
          `SELECT table_name FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name IN ('rooms', 'challenges', 'room_users', 'submissions')`,
        );
        const foundTables = tablesRes.rows.map((r) => r.table_name);
        this.logger.log(
          `Tabelas verificadas no schema: ${foundTables.join(', ') || 'nenhuma (aguardando migrations)'}`,
        );
      } finally {
        client.release();
      }
    } catch (err: any) {
      this.logger.error('Falha ao conectar ao PostgreSQL durante bootstrap', err.message);
      // Não trava bootstrap imediatamente para permitir healthcheck reportar status
    }
  }

  async onModuleDestroy() {
    this.logger.log('Encerrando pool de conexões do PostgreSQL...');
    await this.pool.end();
  }

  getPool(): Pool {
    return this.pool;
  }

  async query<T extends QueryResultRow = any>(
    text: string,
    params?: any[],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params);
  }

  async getClient(): Promise<PoolClient> {
    return this.pool.connect();
  }
}
