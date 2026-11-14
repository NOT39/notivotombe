/**
 * Teste automatizado de integração para a Tarefa BE-16:
 * - MediaModule:
 *   - Upload multipart seguro com validação de magic bytes (file-type)
 *   - Rejeição de tipos forjados (415) e estouro de limites (413 - padrão 10MB fotos, 100MB vídeos)
 *   - Streaming defensivo (GET /api/media/:roomId/:filename) com Range Requests (HTTP 206)
 *   - Cabeçalhos de segurança (CSP, nosniff, cache private) e isolamento multitenant
 * - SubmissionsModule:
 *   - Submissão de comprovações (POST /challenges/:id/submissions) exclusiva para iniciados (jogadores)
 *   - Trava atômica (BE-12 / D-02) concorrente FOR UPDATE e bloqueio de submissão duplicada (409)
 *   - Restrição RF-18 (apenas uma submissão pendente por jogador)
 *   - Fila de moderação (GET /submissions/pending) restrita a admin/moderator
 *   - Julgamento (POST /submissions/:id/judge):
 *     - Rejeição: liberação da trava atômica, retorno para 'available' e bloqueio D-03/D-07
 *     - Bloqueio de nova tentativa para o jogador rejeitado (403)
 *     - Listagem de rejeições (GET /rejections) exclusiva do Admin (D-03)
 *     - Clemência e desbloqueio pelo Admin (POST /unlock-user)
 *     - Aprovação: status 'approved' e consagração do desafio individual ('completed')
 *     - Desafio coletivo: múltiplos jogadores submetem sem trava exclusiva
 */
import * as assert from 'node:assert';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = 33336;
const baseUrl = `http://127.0.0.1:${testPort}/api`;

// 1x1 pixel PNG válido canônico
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00,
  0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49,
  0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
]);

// Arquivo executável forjado disfarçado de .png
const FAKE_PNG_EXE_BUFFER = Buffer.from(
  'MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00FakeExecutableDataDisguisedAsPNG',
);

// Container WebM válido canônico
const VALID_WEBM_BUFFER = Buffer.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81,
  0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84,
  0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02, 0x42, 0x85, 0x81, 0x02,
]);

// Container QuickTime (.mov) válido canônico
const VALID_MOV_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x14, 0x66, 0x74, 0x79, 0x70,
  0x71, 0x74, 0x20, 0x20, 0x00, 0x00, 0x02, 0x00,
  0x71, 0x74, 0x20, 0x20, 0x00, 0x00, 0x00, 0x08,
  0x6d, 0x64, 0x61, 0x74,
]);

async function runSubmissionsMediaNestJSTests() {
  console.log('[Test BE-16] Iniciando testes de MediaModule e SubmissionsModule em NestJS v12...');

  const pool = new pg.Pool({ connectionString: testDatabaseUrl });

  // 1. Iniciar processo do backend NestJS
  console.log('[Test BE-16] 1. Subindo instância do backend NestJS na porta 33336...');
  const childEnv = {
    ...process.env,
    PORT: String(testPort),
    DATABASE_URL: testDatabaseUrl,
    NODE_ENV: 'test',
    AUTH_SECRET: 'chave-super-secreta-para-testes-notivotombe-32chars',
  };
  delete childEnv.MAX_PHOTO_MB;
  delete childEnv.MAX_VIDEO_MB;

  const backendProcess = spawn('node', ['apps/backend/dist/main.js'], {
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverStarted = false;
  let serverLogs = '';

  backendProcess.stdout.on('data', (data) => {
    const text = data.toString();
    serverLogs += text;
    if (
      text.includes('Serviço Notivotombe NestJS operando') ||
      text.includes('Nest application successfully started')
    ) {
      serverStarted = true;
    }
  });

  backendProcess.stderr.on('data', (data) => {
    serverLogs += data.toString();
  });

  try {
    const startTime = Date.now();
    while (!serverStarted && Date.now() - startTime < 10000) {
      await new Promise((r) => setTimeout(r, 200));
    }

    assert.ok(
      serverStarted,
      `Servidor NestJS não inicializou no tempo limite. Logs:\n${serverLogs}`,
    );

    // 2. Setup de Câmara e Usuários
    console.log('[Test BE-16] 2. Criando câmara ritualística e participantes...');
    const createRes = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'GrandeMestreJuiz',
        title: 'Câmara do Julgamento e Provas',
        password: 'senha_mestre_provas',
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createData = await createRes.json();
    const adminToken = createData.token;
    const roomCode = createData.room.code;
    const roomId = createData.room.id;
    const adminUserId = createData.user.id;

    // Criar outra câmara para testar isolamento multitenant
    const otherRoomRes = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreInvasor',
        title: 'Câmara Invasora',
        password: 'senha_mestre_invasor',
      }),
    });
    const otherRoomData = await otherRoomRes.json();
    const otherAdminToken = otherRoomData.token;

    // Jogador 1
    const p1Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, username: 'IniciadoAlfa' }),
    });
    assert.strictEqual(p1Res.status, 200);
    const p1Data = await p1Res.json();
    const p1Token = p1Data.token;
    const p1UserId = p1Data.user.id;

    // Jogador 2
    const p2Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, username: 'IniciadoBeta' }),
    });
    assert.strictEqual(p2Res.status, 200);
    const p2Data = await p2Res.json();
    const p2Token = p2Data.token;
    const p2UserId = p2Data.user.id;

    // Moderador
    const modJoinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode, username: 'ModeradorSevero' }),
    });
    const modJoinData = await modJoinRes.json();
    const modUserId = modJoinData.user.id;

    // Promove moderador via Admin
    const promoteRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/users/${modUserId}/role`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ role: 'moderator' }),
      },
    );
    assert.strictEqual(promoteRes.status, 200);
    const modToken = modJoinData.token; // token continua válido com consulta em tempo real

    // 3. Criar Seção e Desafios (1 individual e 1 coletivo)
    console.log('[Test BE-16] 3. Criando seção e desafios...');
    const secRes = await fetch(`${baseUrl}/rooms/${roomCode}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ title: 'Tribunal das Almas', orderIndex: 0 }),
    });
    assert.strictEqual(secRes.status, 201);
    const secData = await secRes.json();
    const sectionId = secData.section.id;

    // Desafio Individual
    const chalIndivRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sectionId,
        title: 'O Fardo da Solidão',
        type: 'individual',
        reward: 'Bênção do Silêncio',
      }),
    });
    assert.strictEqual(chalIndivRes.status, 201);
    const indivChalId = (await chalIndivRes.json()).challenge.id;

    // Desafio Coletivo
    const chalColRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sectionId,
        title: 'O Círculo Comum',
        type: 'collective',
        reward: 'Harmonia das Trevas',
      }),
    });
    assert.strictEqual(chalColRes.status, 201);
    const colChalId = (await chalColRes.json()).challenge.id;

    // ========================================================
    // 4. TESTES DE UPLOAD DE MÍDIA (MediaModule)
    // ========================================================
    console.log('[Test BE-16] 4. Testando validação e upload multipart de mídia...');

    const limitsRes = await fetch(`${baseUrl}/media/limits`);
    assert.strictEqual(limitsRes.status, 200);
    const limits = await limitsRes.json();
    assert.strictEqual(limits.photoMb, 10);
    assert.strictEqual(limits.videoMb, 100);
    assert.strictEqual(limits.photoBytes, 10 * 1024 * 1024);
    assert.strictEqual(limits.videoBytes, 100 * 1024 * 1024);

    // Tentativa não autenticada -> 401
    const unauthUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
    });
    assert.strictEqual(unauthUploadRes.status, 401);

    // Tentativa sem arquivo -> 400
    const emptyForm = new FormData();
    const noFileUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` },
      body: emptyForm,
    });
    assert.strictEqual(noFileUploadRes.status, 400);

    // Tentativa com arquivo forjado (fake .png com executável) -> 415
    const fakeForm = new FormData();
    fakeForm.append(
      'file',
      new Blob([FAKE_PNG_EXE_BUFFER], { type: 'image/png' }),
      'virus.png',
    );
    const fakeUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` },
      body: fakeForm,
    });
    assert.strictEqual(
      fakeUploadRes.status,
      415,
      'Arquivo com magic bytes forjados deve retornar 415',
    );

    // Tentativa com foto excedendo 10 MB (padrão) -> 413
    const oversizedPhotoBuffer = Buffer.concat([
      VALID_PNG_BUFFER,
      Buffer.alloc(10.5 * 1024 * 1024),
    ]);
    const oversizedPhotoForm = new FormData();
    oversizedPhotoForm.append(
      'file',
      new Blob([oversizedPhotoBuffer], { type: 'image/png' }),
      'huge.png',
    );
    const oversizedUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` },
      body: oversizedPhotoForm,
    });
    assert.strictEqual(
      oversizedUploadRes.status,
      413,
      'Foto acima de 10 MB deve retornar 413 Payload Too Large',
    );

    // Upload de foto válida PNG -> 201 Created
    const validPhotoForm = new FormData();
    validPhotoForm.append(
      'file',
      new Blob([VALID_PNG_BUFFER], { type: 'image/png' }),
      'prova_valida.png',
    );
    const validPhotoUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` },
      body: validPhotoForm,
    });
    assert.strictEqual(validPhotoUploadRes.status, 201);
    const photoData = await validPhotoUploadRes.json();
    assert.ok(photoData.media_path);
    assert.strictEqual(photoData.type, 'photo');
    assert.strictEqual(photoData.mime, 'image/png');
    const uploadedPhotoPath = photoData.media_path;
    const uploadedPhotoFilename = photoData.filename;

    // Upload de vídeo válido WebM -> 201 Created
    const validVideoForm = new FormData();
    validVideoForm.append(
      'file',
      new Blob([VALID_WEBM_BUFFER], { type: 'video/webm' }),
      'video_ritual.webm',
    );
    const validVideoUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` },
      body: validVideoForm,
    });
    assert.strictEqual(validVideoUploadRes.status, 201);
    const videoData = await validVideoUploadRes.json();
    assert.strictEqual(videoData.type, 'video');
    assert.strictEqual(videoData.mime, 'video/webm');

    // Upload de vídeo válido QuickTime (.mov) -> 201 Created
    const validMovForm = new FormData();
    validMovForm.append(
      'file',
      new Blob([VALID_MOV_BUFFER], { type: 'video/quicktime' }),
      'video_ios.mov',
    );
    const validMovUploadRes = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${p1Token}` },
      body: validMovForm,
    });
    assert.strictEqual(validMovUploadRes.status, 201);
    const movData = await validMovUploadRes.json();
    assert.strictEqual(movData.type, 'video');
    assert.strictEqual(movData.mime, 'video/quicktime');
    assert.ok(movData.filename.endsWith('.mov'), 'Filename deve terminar em .mov');

    const streamMovRes = await fetch(
      `${baseUrl}/media/${roomId}/${movData.filename}`,
      {
        headers: { Authorization: `Bearer ${p1Token}` },
      },
    );
    assert.strictEqual(streamMovRes.status, 200);
    assert.strictEqual(streamMovRes.headers.get('content-type'), 'video/quicktime');

    const mediaDir =
      process.env.MEDIA_DIR || path.resolve(process.cwd(), 'data', 'media');
    const movDiskPath = path.join(mediaDir, 'rooms', roomId, movData.filename);
    if (fs.existsSync(movDiskPath)) {
      fs.unlinkSync(movDiskPath);
    }

    // ========================================================
    // 5. TESTES DE STREAMING DE MÍDIA (GET /api/media/:roomId/:filename)
    // ========================================================
    console.log('[Test BE-16] 5. Testando streaming de mídia e cabeçalhos defensivos...');

    // Acesso normal à imagem carregada
    const streamRes = await fetch(
      `${baseUrl}/media/${roomId}/${uploadedPhotoFilename}`,
      {
        headers: { Authorization: `Bearer ${p1Token}` },
      },
    );
    assert.strictEqual(streamRes.status, 200);
    assert.strictEqual(streamRes.headers.get('content-type'), 'image/png');
    assert.strictEqual(streamRes.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(
      streamRes.headers.get('content-security-policy'),
      "default-src 'none'",
    );
    assert.strictEqual(streamRes.headers.get('accept-ranges'), 'bytes');

    // Range Request (HTTP 206)
    const rangeRes = await fetch(
      `${baseUrl}/media/${roomId}/${uploadedPhotoFilename}`,
      {
        headers: {
          Authorization: `Bearer ${p1Token}`,
          Range: 'bytes=0-10',
        },
      },
    );
    assert.strictEqual(rangeRes.status, 206);
    assert.ok(rangeRes.headers.get('content-range').startsWith('bytes 0-10/'));
    assert.strictEqual(rangeRes.headers.get('content-length'), '11');

    // Isolamento Multitenant: usuário de outra câmara tentando acessar a mídia -> 403
    const forbiddenMediaRes = await fetch(
      `${baseUrl}/media/${roomId}/${uploadedPhotoFilename}`,
      {
        headers: { Authorization: `Bearer ${otherAdminToken}` },
      },
    );
    assert.strictEqual(
      forbiddenMediaRes.status,
      403,
      'Usuário de outra sala deve receber 403 ao tentar ver mídia',
    );

    // Path traversal / arquivo com nome inválido -> 400
    const traversalRes = await fetch(
      `${baseUrl}/media/${roomId}/..%2F..%2Fetc%2Fpasswd`,
      {
        headers: { Authorization: `Bearer ${p1Token}` },
      },
    );
    assert.strictEqual(traversalRes.status, 400);

    // ========================================================
    // 6. TESTES DE SUBMISSÃO E TRAVA ATÔMICA (SubmissionsModule)
    // ========================================================
    console.log('[Test BE-16] 6. Testando submissões e travas atômicas...');

    // Moderador tenta submeter -> 403 (FE-09: moderador não submete)
    const modSubmitRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${indivChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${modToken}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: uploadedPhotoPath,
        }),
      },
    );
    assert.strictEqual(
      modSubmitRes.status,
      403,
      'Apenas jogadores normais podem submeter comprovações (FE-09)',
    );

    // Jogador 1 submete individual com sucesso -> 201 Created
    const p1SubRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${indivChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p1Token}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: uploadedPhotoPath,
          description: 'Eis o cálice consagrado com minha essência.',
        }),
      },
    );
    assert.strictEqual(p1SubRes.status, 201);
    const p1SubData = await p1SubRes.json();
    const submission1Id = p1SubData.submission.id;
    assert.strictEqual(p1SubData.submission.status, 'pending');

    // Desafio individual agora está 'locked'
    const indivDbCheck = await pool.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [indivChalId],
    );
    assert.strictEqual(indivDbCheck.rows[0].status, 'locked');

    // Jogador 2 tenta submeter o MESMO desafio individual enquanto travado -> 409 Conflict
    const p2ConflictRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${indivChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p2Token}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: uploadedPhotoPath,
        }),
      },
    );
    assert.strictEqual(
      p2ConflictRes.status,
      409,
      'Submissão concorrente de desafio individual deve retornar 409 Conflict',
    );

    // Jogador 1 tenta submeter outro desafio (coletivo) enquanto tem submissão pendente -> 409 Conflict (RF-18)
    const p1DuplicatePendingRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${colChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p1Token}`,
        },
        body: JSON.stringify({
          proofType: 'in_person',
        }),
      },
    );
    assert.strictEqual(
      p1DuplicatePendingRes.status,
      409,
      'Jogador com submissão pendente deve ser barrado com 409 (RF-18)',
    );

    // ========================================================
    // 7. FILA DE MODERAÇÃO E JULGAMENTO COM REJEIÇÃO
    // ========================================================
    console.log('[Test BE-16] 7. Testando fila de moderação e julgamento com rejeição...');

    // Jogador comum tenta ver fila de moderação -> 403
    const forbiddenPendingRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/submissions/pending`,
      {
        headers: { Authorization: `Bearer ${p1Token}` },
      },
    );
    assert.strictEqual(forbiddenPendingRes.status, 403);

    // Moderador consulta fila de moderação -> 200 OK
    const pendingRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/submissions/pending`,
      {
        headers: { Authorization: `Bearer ${modToken}` },
      },
    );
    assert.strictEqual(pendingRes.status, 200);
    const pendingData = await pendingRes.json();
    assert.strictEqual(pendingData.submissions.length, 1);
    assert.strictEqual(pendingData.submissions[0].id, submission1Id);
    assert.strictEqual(pendingData.submissions[0].username, 'IniciadoAlfa');
    assert.strictEqual(pendingData.submissions[0].challenge_title, 'O Fardo da Solidão');

    // Moderador julga com REJEIÇÃO
    const rejectRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/submissions/${submission1Id}/judge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${modToken}`,
        },
        body: JSON.stringify({
          action: 'reject',
          rejectionReason: 'A comprovação carece de nitidez ritualística.',
        }),
      },
    );
    assert.strictEqual(rejectRes.status, 200);
    const rejectData = await rejectRes.json();
    assert.strictEqual(rejectData.status, 'rejected');

    // Verifica que o desafio voltou a 'available'
    const indivAfterRejectDb = await pool.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [indivChalId],
    );
    assert.strictEqual(indivAfterRejectDb.rows[0].status, 'available');

    // Verifica que o lock foi removido de challenge_locks
    const lockDb = await pool.query(
      `SELECT 1 FROM challenge_locks WHERE challenge_id = $1`,
      [indivChalId],
    );
    assert.strictEqual(lockDb.rows.length, 0);

    // Jogador 1 tenta submeter o desafio 1 novamente -> 403 Forbidden (bloqueado por rejeição D-03/D-07)
    const p1RejectionBlockedRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${indivChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p1Token}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: uploadedPhotoPath,
        }),
      },
    );
    assert.strictEqual(
      p1RejectionBlockedRes.status,
      403,
      'Participante rejeitado deve ser bloqueado de submeter o desafio (D-03)',
    );

    // Consulta de rejeições (GET /rejections)
    // Moderador tenta acessar -> 403 (exclusivo do Admin)
    const modRejectionsRes = await fetch(`${baseUrl}/rooms/${roomCode}/rejections`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.strictEqual(modRejectionsRes.status, 403);

    // Admin acessa -> 200 OK com IniciadoAlfa listado
    const adminRejectionsRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/rejections`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.strictEqual(adminRejectionsRes.status, 200);
    const adminRejectionsData = await adminRejectionsRes.json();
    assert.strictEqual(adminRejectionsData.rejections.length, 1);
    assert.strictEqual(adminRejectionsData.rejections[0].user_id, p1UserId);

    // ========================================================
    // 8. CLEMÊNCIA DO ADMIN, RE-SUBMISSÃO E APROVAÇÃO
    // ========================================================
    console.log('[Test BE-16] 8. Testando clemência do Admin, nova submissão e aprovação...');

    // Admin concede clemência via unlock-user
    const unlockRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${indivChalId}/unlock-user`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: p1UserId }),
      },
    );
    assert.strictEqual(unlockRes.status, 200);
    const unlockData = await unlockRes.json();
    assert.strictEqual(unlockData.unblocked, true);

    // Jogador 1 submete novamente com sucesso
    const p1SecondSubRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${indivChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p1Token}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: uploadedPhotoPath,
          description: 'Segunda tentativa purificada com incenso.',
        }),
      },
    );
    assert.strictEqual(p1SecondSubRes.status, 201);
    const sub2Id = (await p1SecondSubRes.json()).submission.id;

    // Admin julga com APROVAÇÃO
    const approveRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/submissions/${sub2Id}/judge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'approve' }),
      },
    );
    assert.strictEqual(approveRes.status, 200);
    const approveData = await approveRes.json();
    assert.strictEqual(approveData.status, 'approved');
    assert.strictEqual(approveData.challengeStatus, 'completed');

    // Desafio individual agora deve estar 'completed' no banco
    const indivFinalDb = await pool.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [indivChalId],
    );
    assert.strictEqual(indivFinalDb.rows[0].status, 'completed');

    // ========================================================
    // 9. TESTES DE DESAFIO COLETIVO E HISTÓRICO
    // ========================================================
    console.log('[Test BE-16] 9. Testando submissões em desafio coletivo...');

    // Jogador 1 submete desafio coletivo presencial
    const colSub1Res = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${colChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p1Token}`,
        },
        body: JSON.stringify({ proofType: 'in_person' }),
      },
    );
    assert.strictEqual(colSub1Res.status, 201);

    // Jogador 2 também submete o mesmo desafio coletivo (SEM conflito de trava!)
    const colSub2Res = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${colChalId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${p2Token}`,
        },
        body: JSON.stringify({ proofType: 'in_person' }),
      },
    );
    assert.strictEqual(
      colSub2Res.status,
      201,
      'Desafio coletivo permite submissões simultâneas de múltiplos iniciados',
    );

    // Listar histórico de submissões do desafio coletivo
    const colHistoryRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${colChalId}/submissions`,
      {
        headers: { Authorization: `Bearer ${p1Token}` },
      },
    );
    assert.strictEqual(colHistoryRes.status, 200);
    const colHistoryData = await colHistoryRes.json();
    assert.strictEqual(colHistoryData.submissions.length, 2);

    console.log('[Test BE-16] ✓ Todos os testes de MediaModule e SubmissionsModule passaram com 100% de sucesso!');
  } finally {
    backendProcess.kill('SIGTERM');
    await pool.end();
  }
}

runSubmissionsMediaNestJSTests().catch((err) => {
  console.error('[Test BE-16 Failed]:', err);
  process.exit(1);
});
