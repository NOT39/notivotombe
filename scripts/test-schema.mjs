/**
 * Teste de validação das regras de integridade e constraints do schema PostgreSQL.
 */
import * as assert from 'node:assert';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

async function testSchemaConstraints() {
  console.log('[Test Schema] Iniciando validação de constraints e integridade...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Criação de Sala com código aleatório para garantir idempotência em múltiplas execuções
    const randomCode = 'T_' + Math.random().toString(36).substring(2, 8).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING *`,
      [randomCode, 'Câmara Ritual da Festa'],
    );
    const room = roomRes.rows[0];
    assert.ok(room.id, 'Sala deve possuir id UUID');
    assert.strictEqual(room.code, randomCode);

    // 2. Unicidade de Usuário por Sala (case-insensitive)
    const userRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, $3) RETURNING *`,
      [room.id, 'IniciadoUm', 'player'],
    );
    assert.ok(userRes.rows[0].id, 'Usuário inserido');

    let duplicateBlocked = false;
    try {
      await client.query(
        `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, $3)`,
        [room.id, 'iniciadoum', 'player'],
      );
    } catch (err) {
      duplicateBlocked = true;
      assert.ok(err.message.includes('uq_room_users_username_lower'), 'Deve violar índice de unicidade case-insensitive');
    }
    assert.strictEqual(duplicateBlocked, true, 'Não deve permitir usernames duplicados na mesma sala');

    // 3. Seção e Desafio
    const secRes = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, $2, $3) RETURNING *`,
      [room.id, 'Provação de Sangue', 1],
    );
    const section = secRes.rows[0];

    const chalRes = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, type, reward) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [room.id, section.id, 'Beber Cálice', 'individual', '1 shot de tequila'],
    );
    const challenge = chalRes.rows[0];

    // 4. Trava Atômica de Desafio Individual (challenge_locks)
    await client.query(
      `INSERT INTO challenge_locks (challenge_id, user_id, room_id) VALUES ($1, $2, $3)`,
      [challenge.id, userRes.rows[0].id, room.id],
    );

    let lockConflict = false;
    try {
      // Outro usuário tenta travar o mesmo desafio
      const user2Res = await client.query(
        `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, $3) RETURNING id`,
        [room.id, 'IniciadoDois', 'player'],
      );
      await client.query(
        `INSERT INTO challenge_locks (challenge_id, user_id, room_id) VALUES ($1, $2, $3)`,
        [challenge.id, user2Res.rows[0].id, room.id],
      );
    } catch (err) {
      lockConflict = true;
      assert.ok(err.message.includes('challenge_locks_pkey'), 'Chave primária deve impedir lock concorrente');
    }
    assert.strictEqual(lockConflict, true, 'Lock atômico deve proteger o desafio contra disputas concorrentes');

    // 5. Validação de constraint chk_submissions_media_required
    let mediaConstraintBlocked = false;
    try {
      await client.query(
        `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path) VALUES ($1, $2, $3, $4, $5)`,
        [room.id, challenge.id, userRes.rows[0].id, 'media', null],
      );
    } catch (err) {
      mediaConstraintBlocked = true;
      assert.ok(err.message.includes('chk_submissions_media_required'), 'Deve exigir media_path quando proof_type for media');
    }
    assert.strictEqual(mediaConstraintBlocked, true, 'Constraint de mídia obrigatória funcionando');

    // Desfaz as alterações do teste para manter o banco limpo e garantir idempotência
    await client.query('ROLLBACK');

    console.log('✅ TODAS AS CONSTRAINTS E REGRAS DO SCHEMA POSTGRESQL FORAM VALIDADAS COM SUCESSO!');
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {}
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

testSchemaConstraints().catch((err) => {
  console.error('[Test Schema] Falha no teste de integridade:', err);
  process.exit(1);
});
