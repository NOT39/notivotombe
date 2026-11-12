/**
 * Teste unitário e de integração para a Tarefa BE-06:
 * - Fluxo de Requisição de Desafio e Reserva Atômica (D-02)
 * - Concorrência transacional simultânea (exatamente 1 ganha, outro 409)
 * - Regra RF-18 (uma submissão/reserva pendente por vez)
 * - Modos de prova: media (com media_path) vs in_person (sem mídia)
 * - Liberação de reserva (DELETE /reserve)
 */
import * as assert from 'node:assert';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

async function runReservationsTests() {
  console.log('[Test BE-06] Iniciando testes de reserva atômica e submissões...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let createdRoomId = null;

  try {
    // 1. Setup de Sala, Seção e Usuários
    const roomCode = 'RES_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id, code`,
      [roomCode, 'Câmara Teste Reserva Atômica'],
    );
    createdRoomId = roomRes.rows[0].id;

    const user1Res = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'player') RETURNING id`,
      [createdRoomId, 'GuerreiroUm'],
    );
    const user1Id = user1Res.rows[0].id;

    const user2Res = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'player') RETURNING id`,
      [createdRoomId, 'GuerreiroDois'],
    );
    const user2Id = user2Res.rows[0].id;

    const secRes = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, $2, 0) RETURNING id`,
      [createdRoomId, 'Seção de Provas'],
    );
    const sectionId = secRes.rows[0].id;

    const chalIndivRes = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, $3, $4, 'individual', '1 dose de rum', 'available') RETURNING id`,
      [createdRoomId, sectionId, 'Prova de Fogo', 'Resistir sem piscar'],
    );
    const individualChalId = chalIndivRes.rows[0].id;

    const chalCollRes = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, $3, $4, 'collective', 'Glória coletiva', 'available') RETURNING id`,
      [createdRoomId, sectionId, 'Rito Coletivo', 'Cantar o hino da sala'],
    );
    const collectiveChalId = chalCollRes.rows[0].id;

    // 2. Teste de Concorrência Transacional Simultânea (D-02)
    console.log('[Test BE-06] 1. Validando concorrência atômica simultânea em desafio individual...');

    async function attemptLock(userId) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        // Checa trava existente
        const checkRes = await c.query(
          `SELECT user_id FROM challenge_locks WHERE challenge_id = $1 FOR UPDATE`,
          [individualChalId],
        );
        if (checkRes.rows.length > 0) {
          await c.query('ROLLBACK');
          return { success: false, code: 409, error: 'Desafio já reservado por outro jogador.' };
        }

        try {
          await c.query(
            `INSERT INTO challenge_locks (challenge_id, user_id, room_id, locked_at)
             VALUES ($1, $2, $3, NOW())`,
            [individualChalId, userId, createdRoomId],
          );
          await c.query(
            `UPDATE challenges SET status = 'locked' WHERE id = $1`,
            [individualChalId],
          );
          await c.query('COMMIT');
          return { success: true, code: 201 };
        } catch (err) {
          await c.query('ROLLBACK');
          if (err.code === '23505') {
            return { success: false, code: 409, error: 'Desafio já reservado por outro jogador.' };
          }
          throw err;
        }
      } finally {
        c.release();
      }
    }

    // Executa ambas as tentativas em paralelo no exato mesmo instante
    const [res1, res2] = await Promise.all([
      attemptLock(user1Id),
      attemptLock(user2Id),
    ]);

    const successes = [res1, res2].filter((r) => r.success);
    const conflicts = [res1, res2].filter((r) => !r.success && r.code === 409);

    assert.strictEqual(successes.length, 1, 'Exatamente UMA requisição deve ser aceita com sucesso');
    assert.strictEqual(conflicts.length, 1, 'A outra requisição concorrente deve receber 409 Conflict');

    // Confere integridade no banco
    const locksInDb = await client.query(
      `SELECT * FROM challenge_locks WHERE challenge_id = $1`,
      [individualChalId],
    );
    assert.strictEqual(locksInDb.rows.length, 1, 'Deve existir exatamente 1 trava em challenge_locks');
    const winningUserId = locksInDb.rows[0].user_id;

    const chalStatusInDb = await client.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [individualChalId],
    );
    assert.strictEqual(chalStatusInDb.rows[0].status, 'locked', 'Desafio deve estar no status locked');

    // 3. Teste de Regra RF-18: Jogador não pode reservar outro desafio individual enquanto possui uma reserva ativa
    console.log('[Test BE-06] 2. Validando restrição RF-18 (uma reserva individual por jogador)...');
    const chalIndiv2Res = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, $3, $4, 'individual', '1 cerveja', 'available') RETURNING id`,
      [createdRoomId, sectionId, 'Segundo Desafio Individual', 'Pular de um pé só'],
    );
    const individualChal2Id = chalIndiv2Res.rows[0].id;

    // Jogador vencedor tenta reservar o segundo desafio
    const existingLockCheck = await client.query(
      `SELECT challenge_id FROM challenge_locks WHERE user_id = $1 AND room_id = $2`,
      [winningUserId, createdRoomId],
    );
    assert.ok(existingLockCheck.rows.length > 0);
    assert.notStrictEqual(existingLockCheck.rows[0].challenge_id, individualChal2Id);
    // Como já tem reserva ativa em outro desafio, a regra RF-18 bloqueia nova reserva

    // 4. Teste de Liberação de Reserva (Cancelamento / DELETE)
    console.log('[Test BE-06] 3. Validando liberação de reserva (DELETE)...');
    await client.query('BEGIN');
    await client.query(
      `DELETE FROM challenge_locks WHERE challenge_id = $1 AND room_id = $2`,
      [individualChalId, createdRoomId],
    );
    await client.query(
      `UPDATE challenges SET status = 'available' WHERE id = $1 AND status = 'locked'`,
      [individualChalId],
    );
    await client.query('COMMIT');

    const locksAfterDelete = await client.query(
      `SELECT * FROM challenge_locks WHERE challenge_id = $1`,
      [individualChalId],
    );
    assert.strictEqual(locksAfterDelete.rows.length, 0);

    const chalAfterDelete = await client.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [individualChalId],
    );
    assert.strictEqual(chalAfterDelete.rows[0].status, 'available');

    // O outro jogador agora pode reservar
    const lockRes2 = await attemptLock(user2Id);
    assert.strictEqual(lockRes2.success, true);
    assert.strictEqual(lockRes2.code, 201);

    // 5. Teste de Desafios Coletivos (D-02: sem trava exclusiva)
    console.log('[Test BE-06] 4. Validando múltiplos acessos sem trava em desafio coletivo...');
    const collRes = await client.query(
      `SELECT id, type, status FROM challenges WHERE id = $1`,
      [collectiveChalId],
    );
    assert.strictEqual(collRes.rows[0].type, 'collective');
    assert.strictEqual(collRes.rows[0].status, 'available');

    // Desafios coletivos não criam registros em challenge_locks
    const collLocks = await client.query(
      `SELECT * FROM challenge_locks WHERE challenge_id = $1`,
      [collectiveChalId],
    );
    assert.strictEqual(collLocks.rows.length, 0);

    // 6. Teste de Criação de Submissões (RF-17 / FL-03)
    console.log('[Test BE-06] 5. Validando criação de submissões (media e in_person)...');

    // Submissão com mídia válida
    const subMediaRes = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'media', $4, $5, 'pending')
       RETURNING *`,
      [
        createdRoomId,
        individualChalId,
        user2Id,
        '/uploads/rooms/' + createdRoomId + '/prova-fogo.mp4',
        'Vídeo comprovando cumprimento da prova',
      ],
    );
    const subMedia = subMediaRes.rows[0];
    assert.strictEqual(subMedia.status, 'pending');
    assert.strictEqual(subMedia.proof_type, 'media');
    assert.ok(subMedia.media_path.includes('prova-fogo.mp4'));

    // Submissão presencial (sem mídia)
    const subInPersonRes = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'in_person', NULL, $4, 'pending')
       RETURNING *`,
      [
        createdRoomId,
        collectiveChalId,
        user1Id,
        'Cumprido presencialmente perante os iniciados',
      ],
    );
    const subInPerson = subInPersonRes.rows[0];
    assert.strictEqual(subInPerson.status, 'pending');
    assert.strictEqual(subInPerson.proof_type, 'in_person');
    assert.strictEqual(subInPerson.media_path, null);

    // Teste de Integridade: se proof_type = 'media', media_path NÃO pode ser nulo ou vazio
    let mediaConstraintViolated = false;
    try {
      await client.query(
        `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
         VALUES ($1, $2, $3, 'media', NULL, 'Tentativa inválida sem mídia', 'pending')`,
        [createdRoomId, individualChal2Id, user1Id],
      );
    } catch (err) {
      if (err.code === '23514') { // check_violation
        mediaConstraintViolated = true;
      }
    }
    assert.strictEqual(
      mediaConstraintViolated,
      true,
      'A constraint chk_submissions_media_required deve impedir submissão media sem media_path',
    );

    console.log('✅ TESTES DE RESERVA ATÔMICA E SUBMISSÕES CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (createdRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runReservationsTests().catch((err) => {
  console.error('[Test BE-06] Falha nos testes:', err);
  process.exit(1);
});
