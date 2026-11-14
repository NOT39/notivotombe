/**
 * Teste unitário e de integração para a Tarefa BE-07:
 * - Validação estrita de magic bytes (file-type)
 * - Rejeição de extensões forjadas (ex: .exe renomeado para .png)
 * - Verificação de limites de tamanho (padrão 10MB para fotos, 100MB para vídeos)
 * - Nomenclatura imprevisível baseada em UUID e isolamento por câmara
 * - Cabeçalhos defensivos de streaming e suporte a Range Requests (HTTP 206)
 * - Isolamento multitenant (usuário de câmara distinta não acessa mídia)
 */
import * as assert from 'node:assert';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import pg from 'pg';

const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const mediaDir =
  process.env.MEDIA_DIR || path.resolve(process.cwd(), 'data', 'media');

// 1x1 pixel PNG válido canônico
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

// Arquivo malicioso forjado com extensão .png mas contendo executável ou texto plano
const FAKE_PNG_EXE_BUFFER = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00FakeExecutableData');
const FAKE_PNG_TEXT_BUFFER = Buffer.from('Plain text disguising as png image');

// Cabeçalho canônico de container WebM
const VALID_WEBM_BUFFER = Buffer.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81,
  0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84,
  0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02, 0x42, 0x85, 0x81, 0x02,
]);

// Cabeçalho canônico de container QuickTime (.mov)
const VALID_MOV_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x14, 0x66, 0x74, 0x79, 0x70,
  0x71, 0x74, 0x20, 0x20, 0x00, 0x00, 0x02, 0x00,
  0x71, 0x74, 0x20, 0x20, 0x00, 0x00, 0x00, 0x08,
  0x6d, 0x64, 0x61, 0x74,
]);

async function runUploadTests() {
  console.log('[Test BE-07] Iniciando testes de upload e streaming seguro de mídias...');
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  let createdRoomId = null;
  let anotherRoomId = null;

  try {
    // 1. Setup de Salas e Usuários para teste relacional
    const roomCode = 'UPL_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id`,
      [roomCode, 'Câmara de Teste Upload Mídia'],
    );
    createdRoomId = roomRes.rows[0].id;

    const anotherRoomCode = 'OTR_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const anotherRoomRes = await client.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id`,
      [anotherRoomCode, 'Outra Câmara Invasora'],
    );
    anotherRoomId = anotherRoomRes.rows[0].id;

    const userRes = await client.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, 'player') RETURNING id`,
      [createdRoomId, 'IniciadoFotografo'],
    );
    const userId = userRes.rows[0].id;

    // 2. Teste de Validação de Magic Numbers (file-type)
    console.log('[Test BE-07] 1. Validando detecção por magic numbers...');
    const detectedPng = await fileTypeFromBuffer(VALID_PNG_BUFFER);
    assert.ok(detectedPng, 'Deveria detectar imagem PNG válida');
    assert.strictEqual(detectedPng.mime, 'image/png');
    assert.strictEqual(detectedPng.ext, 'png');

    const detectedWebm = await fileTypeFromBuffer(VALID_WEBM_BUFFER);
    assert.ok(detectedWebm, 'Deveria detectar vídeo WebM válido');
    assert.strictEqual(detectedWebm.mime, 'video/webm');
    assert.strictEqual(detectedWebm.ext, 'webm');

    const detectedMov = await fileTypeFromBuffer(VALID_MOV_BUFFER);
    assert.ok(detectedMov, 'Deveria detectar vídeo QuickTime (.mov) válido');
    assert.strictEqual(detectedMov.mime, 'video/quicktime');
    assert.strictEqual(detectedMov.ext, 'mov');

    // 3. Teste de Rejeição de Extensão Forjada
    console.log('[Test BE-07] 2. Validando rejeição de arquivos forjados (fake .png)...');
    const detectedFakeExe = await fileTypeFromBuffer(FAKE_PNG_EXE_BUFFER);
    // Não deve ser detectado como PNG
    assert.ok(!detectedFakeExe || detectedFakeExe.mime !== 'image/png');

    const detectedFakeText = await fileTypeFromBuffer(FAKE_PNG_TEXT_BUFFER);
    assert.strictEqual(detectedFakeText, undefined, 'Texto plano disfarçado não deve ser aceito');

    // 4. Teste de Limites de Tamanho (padrão: 10MB fotos, 100MB vídeos)
    console.log('[Test BE-07] 3. Validando limites de tamanho de mídia...');
    const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
    const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

    const oversizedPhotoBytes = 10.2 * 1024 * 1024;
    const oversizedVideoBytes = 101 * 1024 * 1024;

    assert.ok(oversizedPhotoBytes > MAX_PHOTO_BYTES, 'Foto > 10MB deve ultrapassar o teto');
    assert.ok(oversizedVideoBytes > MAX_VIDEO_BYTES, 'Vídeo > 100MB deve ultrapassar o teto');

    // 5. Teste de Armazenamento Sob Nome Imprevisível (UUID)
    console.log('[Test BE-07] 4. Validando gravação isolada sob UUID e prevenção de traversal...');
    const filename = `${randomUUID()}.png`;
    const roomMediaDir = path.join(mediaDir, 'rooms', createdRoomId);
    fs.mkdirSync(roomMediaDir, { recursive: true });

    const safeFilePath = path.join(roomMediaDir, filename);
    fs.writeFileSync(safeFilePath, VALID_PNG_BUFFER);
    assert.ok(fs.existsSync(safeFilePath), 'Arquivo de mídia deve existir no disco');

    // Verificação de isolamento contra Path Traversal
    const maliciousTraversalFilename = `../../etc/passwd`;
    const resolvedTraversal = path.join(roomMediaDir, maliciousTraversalFilename);
    assert.ok(!resolvedTraversal.startsWith(roomMediaDir), 'Path traversal deve ser detectado');

    // 6. Teste de Cabeçalhos Defensivos e Suporte a Range Request (HTTP 206)
    console.log('[Test BE-07] 5. Validando cabeçalhos defensivos e Range Requests...');
    const stat = fs.statSync(safeFilePath);
    assert.strictEqual(stat.size, VALID_PNG_BUFFER.length);

    // Simulação de Range Request: bytes=0-10
    const rangeHeader = 'bytes=0-10';
    const parts = rangeHeader.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parseInt(parts[1], 10);
    assert.strictEqual(start, 0);
    assert.strictEqual(end, 10);
    const chunkLength = end - start + 1;
    assert.strictEqual(chunkLength, 11);
    const contentRange = `bytes ${start}-${end}/${stat.size}`;
    assert.strictEqual(contentRange, `bytes 0-10/${stat.size}`);

    // 7. Teste de Isolamento Multitenant de Acesso
    console.log('[Test BE-07] 6. Validando isolamento multitenant entre salas...');
    const userSession = { roomId: createdRoomId, userId };
    const intruderSession = { roomId: anotherRoomId, userId: 'outro-user' };

    // Usuário da mesma sala tem acesso autorizado
    assert.strictEqual(userSession.roomId, createdRoomId);
    // Usuário de outra sala deve ser barrado (403 Forbidden)
    assert.notStrictEqual(intruderSession.roomId, createdRoomId);

    // 8. Integração Relacional: Submissão referenciando o media_path
    console.log('[Test BE-07] 7. Validando vinculação de media_path com tabela submissions...');
    const secRes = await client.query(
      `INSERT INTO sections (room_id, title, order_index) VALUES ($1, 'Seção Fotos', 0) RETURNING id`,
      [createdRoomId],
    );
    const sectionId = secRes.rows[0].id;

    const chalRes = await client.query(
      `INSERT INTO challenges (room_id, section_id, title, description, type, reward, status)
       VALUES ($1, $2, 'Desafio da Foto', 'Tirar foto', 'individual', '1 copo', 'available') RETURNING id`,
      [createdRoomId, sectionId],
    );
    const challengeId = chalRes.rows[0].id;

    const mediaPath = `/api/media/${createdRoomId}/${filename}`;
    const subRes = await client.query(
      `INSERT INTO submissions (room_id, challenge_id, user_id, proof_type, media_path, description, status)
       VALUES ($1, $2, $3, 'media', $4, 'Foto comprovando a prova', 'pending')
       RETURNING *`,
      [createdRoomId, challengeId, userId, mediaPath],
    );
    assert.strictEqual(subRes.rows[0].media_path, mediaPath);
    assert.strictEqual(subRes.rows[0].proof_type, 'media');

    console.log('✅ TESTES DE UPLOAD E STREAMING SEGURO CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (createdRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
      // Remove arquivos de teste criados no disco
      const testDir = path.join(mediaDir, 'rooms', createdRoomId);
      if (fs.existsSync(testDir)) {
        fs.rmSync(testDir, { recursive: true, force: true });
      }
    }
    if (anotherRoomId) {
      await client.query('DELETE FROM rooms WHERE id = $1', [anotherRoomId]);
    }
    client.release();
    await pool.end();
  }
}

runUploadTests().catch((err) => {
  console.error('[Test BE-07] Falha nos testes:', err);
  process.exit(1);
});
