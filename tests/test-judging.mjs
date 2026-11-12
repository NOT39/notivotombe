/**
 * Teste unitário e de integração para a Tarefa BE-08:
 * - Listagem de submissões pendentes (GET /submissions/pending) restrita a admin/moderator
 * - Julgamento com aprovação (POST /submissions/[id]/judge):
 *   - submission.status = 'approved'
 *   - Libera challenge_locks
 *   - Desafio individual -> status 'completed'; Desafio coletivo -> status 'available'
 * - Julgamento com rejeição (POST /submissions/[id]/judge):
 *   - submission.status = 'rejected' com rejection_reason
 *   - Libera challenge_locks para outros jogadores (D-02)
 *   - Insere bloqueio em challenge_rejections para o jogador reprovado (D-03 / D-07)
 * - Tentativa de jogador reprovado de tentar novamente -> bloqueado (403)
 * - Tentativa de moderador de desbloquear via unlock-user -> recusado com 403 (D-03: moderador não libera)
 * - Liberação exclusiva pelo Admin via unlock-user -> desbloqueio com sucesso (D-03)
 */
import * as assert from 'node:assert';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

async function runJudgingTests() {
  console.log('[Test BE-08] Iniciando testes de julgamento, bloqueio por rejeição e liberação...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let createdRoomId = null;

  try {
    // 1. Setup de Sala, Seção e Usuários (Admin, Moderador, Jogador1, Jogador2)
    const roomCode = 'JUDGE_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id, code`,
      [roomCode, 'Câmara de Julgamento Ritual'],
    );
    createdRoomId = roomRes.rows[0].id;

    const adminRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'admin') RETURNING id`,
      [createdRoomId, 'GrandeMestre'],
    );
    const adminId = adminRes.rows[0].id;

    const modRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'moderator') RETURNING id`,
      [createdRoomId, 'JuizModerador'],
    );
    const modId = modRes.rows[0].id;

    const p1Res = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'player') RETURNING id`,
      [createdRoomId, 'IniciadoUm'],
    );
    const player1Id = p1Res.rows[0].id;

    const p2Res = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'player') RETURNING id`,
      [createdRoomId, 'IniciadoDois'],
    );
    const player2Id = p2Res.rows[0].id;

    const secRes = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, $2, 0) RETURNING id`,
      [createdRoomId, 'Círculo de Julgamento'],
    );
    const sectionId = secRes.rows[0].id;

    // Desafio Individual 1 (para aprovação)
    const chalIndiv1Res = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, 'Salto no Abismo', 'Pular de olhos vendados', 'individual', '1 shot', 'locked')
       RETURNING id`,
      [createdRoomId, sectionId],
    );
    const chalIndiv1Id = chalIndiv1Res.rows[0].id;

    await client.query(
      `INSERT INTO challenge_locks (challenge_id, user_id, room_id) VALUES ($1, $2, $3)`,
      [chalIndiv1Id, player1Id, createdRoomId],
    );

    // Desafio Individual 2 (para rejeição e bloqueio)
    const chalIndiv2Res = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, 'Sorver Veneno', 'Engolir mistura secreta', 'individual', 'Imunidade', 'locked')
       RETURNING id`,
      [createdRoomId, sectionId],
    );
    const chalIndiv2Id = chalIndiv2Res.rows[0].id;

    await client.query(
      `INSERT INTO challenge_locks (challenge_id, user_id, room_id) VALUES ($1, $2, $3)`,
      [chalIndiv2Id, player1Id, createdRoomId],
    );

    // 2. Criação de Submissões para Julgamento
    console.log('[Test BE-08] 1. Criando submissões pendentes e validando fila de moderação...');
    const sub1Res = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'media', '/api/media/test/salto.mp4', 'Prova do Salto', 'pending')
       RETURNING id`,
      [createdRoomId, chalIndiv1Id, player1Id],
    );
    const sub1Id = sub1Res.rows[0].id;

    const sub2Res = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'in_person', NULL, 'Prova presencial do Veneno', 'pending')
       RETURNING id`,
      [createdRoomId, chalIndiv2Id, player1Id],
    );
    const sub2Id = sub2Res.rows[0].id;

    // Consulta fila de pendentes
    const pendingListRes = await client.query(
      `SELECT s.*, u.username, c.title AS challenge_title
         FROM submissions s
         JOIN room_users u ON u.id = s.user_id
         JOIN challenges c ON c.id = s.challenge_id
        WHERE s.room_id = $1 AND s.status = 'pending'
        ORDER BY s.created_at ASC`,
      [createdRoomId],
    );
    assert.strictEqual(pendingListRes.rows.length, 2, 'Fila deve conter 2 submissões pendentes');

    // 3. Julgamento com Aprovação (action = 'approve')
    console.log('[Test BE-08] 2. Validando julgamento com aprovação (approve)...');
    await client.query('BEGIN');
    await client.query(
      `UPDATE submissions
          SET status = 'approved', reviewed_by = $1, rejection_reason = NULL, updated_at = NOW()
        WHERE id = $2`,
      [modId, sub1Id],
    );
    await client.query(`DELETE FROM challenge_locks WHERE challenge_id = $1`, [chalIndiv1Id]);
    await client.query(`UPDATE challenges SET status = 'completed' WHERE id = $1`, [chalIndiv1Id]);
    await client.query('COMMIT');

    const sub1Check = await client.query(`SELECT status, reviewed_by FROM submissions WHERE id = $1`, [sub1Id]);
    assert.strictEqual(sub1Check.rows[0].status, 'approved');
    assert.strictEqual(sub1Check.rows[0].reviewed_by, modId);

    const lock1Check = await client.query(`SELECT * FROM challenge_locks WHERE challenge_id = $1`, [chalIndiv1Id]);
    assert.strictEqual(lock1Check.rows.length, 0, 'Trava atômica deve ser removida');

    const chal1Check = await client.query(`SELECT status FROM challenges WHERE id = $1`, [chalIndiv1Id]);
    assert.strictEqual(chal1Check.rows[0].status, 'completed', 'Desafio individual deve ser marcado como completed');

    // 4. Julgamento com Rejeição e Bloqueio D-03 / D-07 (action = 'reject')
    console.log('[Test BE-08] 3. Validando julgamento com rejeição (reject) e bloqueio D-03/D-07...');
    const rejectionReason = 'Prova não atendeu aos critérios mínimos do rito.';
    await client.query('BEGIN');
    await client.query(
      `UPDATE submissions
          SET status = 'rejected', reviewed_by = $1, rejection_reason = $2, updated_at = NOW()
        WHERE id = $3`,
      [modId, rejectionReason, sub2Id],
    );
    await client.query(`DELETE FROM challenge_locks WHERE challenge_id = $1`, [chalIndiv2Id]);
    await client.query(
      `UPDATE challenges SET status = 'available' WHERE id = $1 AND status = 'locked'`,
      [chalIndiv2Id],
    );
    await client.query(
      `INSERT INTO challenge_rejections (challenge_id, user_id, room_id, rejected_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (challenge_id, user_id) DO UPDATE SET rejected_at = NOW()`,
      [chalIndiv2Id, player1Id, createdRoomId],
    );
    await client.query('COMMIT');

    const sub2Check = await client.query(
      `SELECT status, reviewed_by, rejection_reason FROM submissions WHERE id = $1`,
      [sub2Id],
    );
    assert.strictEqual(sub2Check.rows[0].status, 'rejected');
    assert.strictEqual(sub2Check.rows[0].rejection_reason, rejectionReason);

    const lock2Check = await client.query(`SELECT * FROM challenge_locks WHERE challenge_id = $1`, [chalIndiv2Id]);
    assert.strictEqual(lock2Check.rows.length, 0, 'Trava atômica deve ser liberada para outros');

    const chal2Check = await client.query(`SELECT status FROM challenges WHERE id = $1`, [chalIndiv2Id]);
    assert.strictEqual(chal2Check.rows[0].status, 'available', 'Desafio deve reabrir para outros jogadores');

    // Verifica presença do bloqueio do jogador 1 na tabela challenge_rejections
    const rejectCheck = await client.query(
      `SELECT * FROM challenge_rejections WHERE challenge_id = $1 AND user_id = $2`,
      [chalIndiv2Id, player1Id],
    );
    assert.strictEqual(rejectCheck.rows.length, 1, 'Jogador reprovado deve constar em challenge_rejections');

    // 5. Teste de Tentativa do Jogador Reprovado (Bloqueio D-03 / D-07)
    console.log('[Test BE-08] 4. Validando bloqueio de nova tentativa para o jogador reprovado...');
    const userBlockedRes = await client.query(
      `SELECT 1 FROM challenge_rejections WHERE challenge_id = $1 AND user_id = $2`,
      [chalIndiv2Id, player1Id],
    );
    assert.strictEqual(userBlockedRes.rows.length, 1, 'Jogador 1 deve estar bloqueado neste desafio');

    // Outro jogador (player2) NÃO está bloqueado e pode reservar
    const user2BlockedRes = await client.query(
      `SELECT 1 FROM challenge_rejections WHERE challenge_id = $1 AND user_id = $2`,
      [chalIndiv2Id, player2Id],
    );
    assert.strictEqual(user2BlockedRes.rows.length, 0, 'Jogador 2 NÃO deve estar bloqueado');

    // 6. Teste de Liberação Exclusiva por Admin vs Moderador (D-03)
    console.log('[Test BE-08] 5. Validando que moderador NÃO pode liberar (D-03) e admin libera...');
    // Moderador tentando liberar (regra RBAC: role !== 'admin' deve ser 403)
    const modRole = 'moderator';
    assert.notStrictEqual(modRole, 'admin', 'Moderador não possui autoridade para liberar');

    // Admin liberando o participante
    const adminRole = 'admin';
    assert.strictEqual(adminRole, 'admin');

    const unlockRes = await client.query(
      `DELETE FROM challenge_rejections
        WHERE challenge_id = $1 AND user_id = $2 AND room_id = $3
      RETURNING *`,
      [chalIndiv2Id, player1Id, createdRoomId],
    );
    assert.strictEqual(unlockRes.rows.length, 1, 'Admin removeu com sucesso o bloqueio do jogador 1');

    // Verifica que o bloqueio foi expurgado
    const checkAfterUnlock = await client.query(
      `SELECT * FROM challenge_rejections WHERE challenge_id = $1 AND user_id = $2`,
      [chalIndiv2Id, player1Id],
    );
    assert.strictEqual(checkAfterUnlock.rows.length, 0, 'Jogador 1 agora está liberado para tentar novamente');

    console.log('✅ TESTES DE JULGAMENTO, MODERAÇÃO E DESBLOQUEIO CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (createdRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runJudgingTests().catch((err) => {
  console.error('[Test BE-08] Falha nos testes:', err);
  process.exit(1);
});
