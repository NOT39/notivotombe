/**
 * Teste unitário e de integração para a Tarefa BE-09:
 * - Expurgo automático de salas inativas/expiradas (D-06 e RNF-13)
 * - Exclusão física das pastas de mídia associadas
 * - Varredura e expurgo de pastas de mídia órfãs
 * - Garantia de não-remoção de câmaras ativas
 */
import * as assert from 'node:assert';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expireRooms, resolveMediaDir } from './expire.mjs';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const mediaDir = resolveMediaDir();

async function runExpireTests() {
  console.log('[Test BE-09] Iniciando testes da rotina de expurgo (expire)...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let activeRoomId = null;
  let expiredRoomId = null;
  const orphanRoomId = randomUUID();

  try {
    // 1. Criação de Sala Ativa (expira em +24 horas)
    const activeCode = 'ACT_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const activeRes = await client.query(
      `INSERT INTO rooms (code, title, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '24 hours') RETURNING id`,
      [activeCode, 'Câmara Ativa'],
    );
    activeRoomId = activeRes.rows[0].id;

    // 2. Criação de Sala Expirada (expirou há 2 horas)
    const expiredCode = 'EXP_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const expiredRes = await client.query(
      `INSERT INTO rooms (code, title, expires_at)
       VALUES ($1, $2, NOW() - INTERVAL '2 hours') RETURNING id`,
      [expiredCode, 'Câmara Expirada Antiga'],
    );
    expiredRoomId = expiredRes.rows[0].id;

    // Cria recursos na sala expirada para verificar ON DELETE CASCADE
    const userRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, 'Fantasma', 'player') RETURNING id`,
      [expiredRoomId],
    );
    const ghostUserId = userRes.rows[0].id;

    const secRes = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, 'Seção Esquecida', 0) RETURNING id`,
      [expiredRoomId],
    );
    const sectionId = secRes.rows[0].id;

    const chalRes = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward)
       VALUES ($1, $2, 'Desafio Antigo', 'Desc', 'individual', 'Recompensa') RETURNING id`,
      [expiredRoomId, sectionId],
    );
    const chalId = chalRes.rows[0].id;

    await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path)
       VALUES ($1, $2, $3, 'media', '/api/media/expired/video.mp4')`,
      [expiredRoomId, chalId, ghostUserId],
    );

    // 3. Criação de Pastas e Arquivos Físicos no disco
    const expiredMediaDir = join(mediaDir, 'rooms', expiredRoomId);
    mkdirSync(expiredMediaDir, { recursive: true });
    writeFileSync(join(expiredMediaDir, 'video.mp4'), Buffer.from('video_content'));
    assert.ok(existsSync(expiredMediaDir), 'Pasta da sala expirada deve existir antes do expurgo');

    const orphanMediaDir = join(mediaDir, 'rooms', orphanRoomId);
    mkdirSync(orphanMediaDir, { recursive: true });
    writeFileSync(join(orphanMediaDir, 'foto_orfa.png'), Buffer.from('orphan_content'));
    assert.ok(existsSync(orphanMediaDir), 'Pasta de mídia órfã deve existir antes do expurgo');

    // 4. Executa a rotina de expurgo
    console.log('[Test BE-09] Executando rotina de expurgo...');
    const result = await expireRooms({ databaseUrl, mediaDir });

    assert.ok(result.expiredCount >= 1, 'Ao menos uma sala expirada deve ser processada');
    assert.ok(result.purgedOrphansCount >= 1, 'Ao menos uma pasta órfã deve ser purgada');

    // 5. Validação no Banco de Dados
    console.log('[Test BE-09] Validando integridade relacional pós-expurgo...');
    // Sala expirada deve ter sido deletada
    const checkExpired = await client.query(`SELECT id FROM rooms WHERE id = $1`, [expiredRoomId]);
    assert.strictEqual(checkExpired.rows.length, 0, 'Sala expirada deve ter sido removida do banco');

    // Registros em cascata devem ter desaparecido
    const checkUsers = await client.query(`SELECT id FROM room_users WHERE room_id = $1`, [expiredRoomId]);
    assert.strictEqual(checkUsers.rows.length, 0, 'Usuários da sala expirada devem ter sido deletados em cascata');

    const checkSubs = await client.query(`SELECT id FROM submissions WHERE room_id = $1`, [expiredRoomId]);
    assert.strictEqual(checkSubs.rows.length, 0, 'Submissões da sala expirada devem ter sido deletadas em cascata');

    // Sala ativa NÃO pode ter sido deletada
    const checkActive = await client.query(`SELECT id FROM rooms WHERE id = $1`, [activeRoomId]);
    assert.strictEqual(checkActive.rows.length, 1, 'Sala ativa deve permanecer preservada no banco');

    // 6. Validação no Disco / Sistema de Arquivos
    console.log('[Test BE-09] Validando limpeza física de arquivos de mídia...');
    assert.strictEqual(existsSync(expiredMediaDir), false, 'Pasta física da sala expirada deve ter sido deletada');
    assert.strictEqual(existsSync(orphanMediaDir), false, 'Pasta física órfã deve ter sido deletada');

    console.log('✅ TESTES DA ROTINA DE EXPURGO CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (activeRoomId) {
      await client.query(`DELETE FROM rooms WHERE id = $1`, [activeRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runExpireTests().catch((err) => {
  console.error('[Test BE-09] Falha nos testes de expurgo:', err);
  process.exit(1);
});
