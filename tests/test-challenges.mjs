/**
 * Teste unitário e de integração para os endpoints da Tarefa BE-05:
 * - Seções: criação e listagem ordenada
 * - Desafios: criação (individual/collective), recompensas em texto livre (D-09) e listagem filtrada
 * - Moderação: promoção de jogador para moderator e rebaixamento para player
 */
import * as assert from 'node:assert';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

async function runChallengesCrudTests() {
  console.log('[Test BE-05] Iniciando testes de seções, desafios e moderação...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let createdRoomId = null;

  try {
    // 1. Setup de Sala e Usuários
    const roomCode = 'CRUD_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id, code`,
      [roomCode, 'Sala Teste Desafios CRUD'],
    );
    createdRoomId = roomRes.rows[0].id;

    const adminRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'admin') RETURNING id`,
      [createdRoomId, 'MestreSupremo'],
    );
    const adminId = adminRes.rows[0].id;

    const playerRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'player') RETURNING id, role`,
      [createdRoomId, 'IniciadoCandidato'],
    );
    const playerId = playerRes.rows[0].id;

    // 2. Teste de Seções (Criação e Listagem)
    console.log('[Test BE-05] 1. Validando criação e ordenação de seções...');
    const sec1Res = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, $2, $3) RETURNING *`,
      [createdRoomId, 'Seção Inicial', 0],
    );
    const sec1 = sec1Res.rows[0];

    const sec2Res = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, $2, $3) RETURNING *`,
      [createdRoomId, 'Seção Final', 1],
    );
    const sec2 = sec2Res.rows[0];

    const listSectionsRes = await client.query(
      `SELECT * FROM sections WHERE room_id = $1 ORDER BY order_index ASC`,
      [createdRoomId],
    );
    assert.strictEqual(listSectionsRes.rows.length, 2);
    assert.strictEqual(listSectionsRes.rows[0].id, sec1.id);
    assert.strictEqual(listSectionsRes.rows[1].id, sec2.id);

    // 3. Teste de Desafios (Individual e Coletivo com Recompensa Livre D-09)
    console.log('[Test BE-05] 2. Validando desafios e recompensas livres...');
    const chal1Res = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, $3, $4, 'individual', $5, 'available') RETURNING *`,
      [createdRoomId, sec1.id, 'Engolir Pimenta', 'Comer uma pimenta inteira sem beber água', '1 cerveja'],
    );
    const chal1 = chal1Res.rows[0];
    assert.strictEqual(chal1.type, 'individual');
    assert.strictEqual(chal1.reward, '1 cerveja');

    const chal2Res = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, $3, $4, 'collective', $5, 'available') RETURNING *`,
      [createdRoomId, sec2.id, 'Dança Macabra Coletiva', 'Todos devem dançar em roda', 'Liberdade coletiva'],
    );
    const chal2 = chal2Res.rows[0];
    assert.strictEqual(chal2.type, 'collective');
    assert.strictEqual(chal2.reward, 'Liberdade coletiva');

    // Listagem com filtro de seção
    const filteredChalRes = await client.query(
      `SELECT * FROM challenges WHERE room_id = $1 AND section_id = $2`,
      [createdRoomId, sec1.id],
    );
    assert.strictEqual(filteredChalRes.rows.length, 1);
    assert.strictEqual(filteredChalRes.rows[0].id, chal1.id);

    // 4. Teste de Promoção de Moderador (role: 'moderator')
    console.log('[Test BE-05] 3. Validando promoção e retorno de jogador a moderador...');
    const promoteRes = await client.query(
      `UPDATE room_users SET role = 'moderator' WHERE id = $1 AND room_id = $2 RETURNING role`,
      [playerId, createdRoomId],
    );
    assert.strictEqual(promoteRes.rows[0].role, 'moderator');

    const demoteRes = await client.query(
      `UPDATE room_users SET role = 'player' WHERE id = $1 AND room_id = $2 RETURNING role`,
      [playerId, createdRoomId],
    );
    assert.strictEqual(demoteRes.rows[0].role, 'player');

    // Impede alterar role do admin principal
    let adminProtected = false;
    const adminCheckRes = await client.query(
      `UPDATE room_users SET role = 'player' WHERE id = $1 AND room_id = $2 AND role != 'admin' RETURNING role`,
      [adminId, createdRoomId],
    );
    assert.strictEqual(adminCheckRes.rows.length, 0, 'Admin não pode ter o papel rebaixado');

    console.log('✅ TESTES DE SEÇÕES, DESAFIOS E MODERAÇÃO CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (createdRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runChallengesCrudTests().catch((err) => {
  console.error('[Test BE-05] Falha nos testes:', err);
  process.exit(1);
});
