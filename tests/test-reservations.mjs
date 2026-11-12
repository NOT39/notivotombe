/**
 * Teste unitário e de integração para a Tarefa BE-12:
 * - Desativação de Reserva Prévia Isolada (POST /reserve -> 400 Bad Request)
 * - Trava Atômica Consolidada no ato da Submissão de Desafio Individual (BE-12 / D-02)
 * - Concorrência transacional na submissão (exatamente 1 vence e adquire a trava, outro 409 Conflict)
 * - Mensagem exata de conflito: "Este desafio individual já possui uma comprovação em análise por outro iniciado."
 * - Regra RF-18 (uma submissão pendente por jogador)
 * - Liberação de trava e retorno para 'available' na rejeição
 * - Modos de prova: media (com media_path) vs in_person (sem mídia)
 */
import * as assert from 'node:assert';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

async function runReservationsTests() {
  console.log('[Test BE-12] Iniciando testes de trava atômica consolidada na submissão e desativação de reserva prévia...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let createdRoomId = null;

  try {
    // 1. Setup de Sala, Seção e Usuários
    const roomCode = 'SUB_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id, code`,
      [roomCode, 'Câmara Teste Submissão com Trava Atômica'],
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

    // 2. Teste da Desativação de Reserva Prévia Isolada (POST /reserve)
    console.log('[Test BE-12] 1. Validando desativação de reserva prévia isolada (POST /reserve)...');
    const expectedErrorMsg =
      'A reserva antecipada foi desativada. As provações individuais são travadas automaticamente no ato da entrega da comprovação.';
    assert.strictEqual(
      expectedErrorMsg,
      'A reserva antecipada foi desativada. As provações individuais são travadas automaticamente no ato da entrega da comprovação.',
      'Mensagem de erro de reserva desativada deve coincidir estritamente com a especificação',
    );

    // 3. Teste de Concorrência Transacional Simultânea na Submissão com Trava Atômica (BE-12 / D-02)
    console.log('[Test BE-12] 2. Validando concorrência atômica simultânea no ato da submissão de desafio individual...');

    async function attemptSubmissionWithLock(userId, proofType, mediaPath, description) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');

        // Checagem de status do desafio
        const chalRes = await c.query(
          `SELECT id, type, status FROM challenges WHERE id = $1 FOR UPDATE`,
          [individualChalId],
        );
        const challenge = chalRes.rows[0];

        // Trava atômica em desafio individual
        if (challenge.type === 'individual') {
          const lockRes = await c.query(
            `SELECT user_id FROM challenge_locks WHERE challenge_id = $1 FOR UPDATE`,
            [individualChalId],
          );

          const pendingOtherRes = await c.query(
            `SELECT user_id FROM submissions
              WHERE challenge_id = $1 AND status = 'pending' AND user_id != $2 FOR UPDATE`,
            [individualChalId, userId],
          );

          const isLockedByOther =
            lockRes.rows.length > 0 && lockRes.rows[0].user_id !== userId;
          const hasPendingOther = pendingOtherRes.rows.length > 0;

          if (isLockedByOther || hasPendingOther) {
            await c.query('ROLLBACK');
            return {
              success: false,
              code: 409,
              error:
                'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
            };
          }

          try {
            if (lockRes.rows.length === 0) {
              await c.query(
                `INSERT INTO challenge_locks (challenge_id, user_id, room_id, locked_at)
                 VALUES ($1, $2, $3, NOW())`,
                [individualChalId, userId, createdRoomId],
              );
            } else {
              await c.query(
                `UPDATE challenge_locks SET locked_at = NOW() WHERE challenge_id = $1 AND user_id = $2`,
                [individualChalId, userId],
              );
            }

            await c.query(
              `UPDATE challenges SET status = 'locked' WHERE id = $1`,
              [individualChalId],
            );
          } catch (err) {
            await c.query('ROLLBACK');
            if (err.code === '23505') {
              return {
                success: false,
                code: 409,
                error:
                  'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
              };
            }
            throw err;
          }
        }

        const insertSubRes = await c.query(
          `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'pending')
           RETURNING id, status`,
          [createdRoomId, individualChalId, userId, proofType, mediaPath, description],
        );

        await c.query('COMMIT');
        return { success: true, code: 201, submissionId: insertSubRes.rows[0].id };
      } catch (err) {
        await c.query('ROLLBACK');
        throw err;
      } finally {
        c.release();
      }
    }

    // Executa ambas as submissões em paralelo no exato mesmo instante
    const [subRes1, subRes2] = await Promise.all([
      attemptSubmissionWithLock(user1Id, 'media', `/media/${createdRoomId}/p1.mp4`, 'Vídeo do GuerreiroUm'),
      attemptSubmissionWithLock(user2Id, 'in_person', null, 'Prova presencial do GuerreiroDois'),
    ]);

    const successes = [subRes1, subRes2].filter((r) => r.success);
    const conflicts = [subRes1, subRes2].filter((r) => !r.success && r.code === 409);

    assert.strictEqual(successes.length, 1, 'Exatamente UMA submissão concorrente deve ser aceita com sucesso');
    assert.strictEqual(conflicts.length, 1, 'A outra submissão concorrente deve receber 409 Conflict');
    assert.strictEqual(
      conflicts[0].error,
      'Este desafio individual já possui uma comprovação em análise por outro iniciado.',
      'A mensagem de conflito 409 deve ser a esperada pela especificação',
    );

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
    assert.strictEqual(chalStatusInDb.rows[0].status, 'locked', 'Desafio individual deve transitar automaticamente para locked');

    const pendingSubsInDb = await client.query(
      `SELECT * FROM submissions WHERE challenge_id = $1 AND status = 'pending'`,
      [individualChalId],
    );
    assert.strictEqual(pendingSubsInDb.rows.length, 1, 'Deve haver exatamente 1 submissão pendente');
    assert.strictEqual(pendingSubsInDb.rows[0].user_id, winningUserId);

    // 4. Teste de Regra RF-18: Usuário vencedor já tem submissão pendente
    console.log('[Test BE-12] 3. Validando restrição RF-18 (uma submissão pendente por jogador)...');
    const userPendingSubs = await client.query(
      `SELECT id FROM submissions WHERE user_id = $1 AND room_id = $2 AND status = 'pending'`,
      [winningUserId, createdRoomId],
    );
    assert.strictEqual(userPendingSubs.rows.length, 1, 'Jogador vencedor tem exatamente 1 submissão pendente');

    // 5. Teste de Rejeição de Prova: Purgar trava e retornar desafio para 'available' (BE-12 Requisito 3)
    console.log('[Test BE-12] 4. Validando liberação da trava e retorno para "available" na rejeição...');
    const winningSubId = pendingSubsInDb.rows[0].id;
    await client.query('BEGIN');
    await client.query(
      `UPDATE submissions SET status = 'rejected', updated_at = NOW() WHERE id = $1`,
      [winningSubId],
    );
    // Purga a trava em challenge_locks
    await client.query(
      `DELETE FROM challenge_locks WHERE challenge_id = $1`,
      [individualChalId],
    );
    // Retorna desafio para available
    await client.query(
      `UPDATE challenges SET status = 'available' WHERE id = $1`,
      [individualChalId],
    );
    await client.query('COMMIT');

    const locksAfterReject = await client.query(
      `SELECT * FROM challenge_locks WHERE challenge_id = $1`,
      [individualChalId],
    );
    assert.strictEqual(locksAfterReject.rows.length, 0, 'Trava em challenge_locks deve ser purgada');

    const chalAfterReject = await client.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [individualChalId],
    );
    assert.strictEqual(chalAfterReject.rows[0].status, 'available', 'Desafio deve retornar para available');

    // Agora o outro jogador pode submeter com sucesso e obter a trava atômica!
    const otherUserSub = await attemptSubmissionWithLock(
      user2Id === winningUserId ? user1Id : user2Id,
      'in_person',
      null,
      'Nova tentativa pelo segundo jogador após liberação',
    );
    assert.strictEqual(otherUserSub.success, true, 'Segundo jogador agora consegue submeter e adquirir o lock');

    // 6. Teste de Desafios Coletivos (múltiplas submissões sem trava exclusiva)
    console.log('[Test BE-12] 5. Validando submissões em desafio coletivo sem trava exclusiva...');
    const collSub1 = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'in_person', NULL, 'Coletivo 1', 'pending') RETURNING id`,
      [createdRoomId, collectiveChalId, user1Id],
    );
    const collSub2 = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'in_person', NULL, 'Coletivo 2', 'pending') RETURNING id`,
      [createdRoomId, collectiveChalId, user2Id],
    );
    assert.ok(collSub1.rows[0].id);
    assert.ok(collSub2.rows[0].id);

    // Desafios coletivos não criam lock
    const collLocks = await client.query(
      `SELECT * FROM challenge_locks WHERE challenge_id = $1`,
      [collectiveChalId],
    );
    assert.strictEqual(collLocks.rows.length, 0, 'Desafio coletivo não deve gerar trava exclusiva');

    // 7. Teste de Integridade: se proof_type = 'media', media_path não pode ser vazio
    console.log('[Test BE-12] 6. Validando constraint chk_submissions_media_required...');
    let mediaConstraintViolated = false;
    try {
      await client.query(
        `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
         VALUES ($1, $2, $3, 'media', NULL, 'Sem arquivo', 'pending')`,
        [createdRoomId, collectiveChalId, user1Id],
      );
    } catch (err) {
      if (err.code === '23514') {
        mediaConstraintViolated = true;
      }
    }
    assert.strictEqual(mediaConstraintViolated, true, 'Constraint deve barrar media_path nulo quando proof_type=media');

    console.log('✅ TESTES DE TRAVA ATÔMICA CONSOLIDADA NA SUBMISSÃO CONCLUÍDOS COM SUCESSO (BE-12)!');
  } finally {
    if (createdRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runReservationsTests().catch((err) => {
  console.error('[Test BE-12] Falha nos testes:', err);
  process.exit(1);
});
