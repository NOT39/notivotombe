/**
 * Teste automatizado de integração para download individual e em lote (.zip) de mídias:
 * - Tarefa A: GET /api/media/:roomId/:filename?download=1|true
 *   - 401 sem autenticação
 *   - 403 para player da mesma sala e usuários de outra sala
 *   - 400 para path traversal / nome inválido
 *   - 200 para moderator e admin com Content-Disposition: attachment e integridade binária
 *   - Leitura inline sem ?download mantida intacta para membros da sala
 * - Tarefa B: GET /api/rooms/:code/media/summary e GET /api/rooms/:code/media/download-all
 *   - 401 sem autenticação, 403 para player, moderator e admin de outra sala
 *   - Sala sem mídias (e apenas com prova in_person): summary hasMedia=false, download-all=404
 *   - Sala com foto PNG aprovada + vídeo WebM pendente: summary preciso e ZIP íntegro sem Zip Slip
 *   - Remoção parcial no disco: ZIP retorna 200 apenas com arquivos existentes
 *   - Remoção total no disco: download-all retorna 404 graciosamente
 */
import * as assert from 'node:assert';
import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import pg from 'pg';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = Number(process.env.TEST_MEDIA_DOWNLOAD_PORT) || 33339;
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

// Container WebM válido canônico
const VALID_WEBM_BUFFER = Buffer.from([
  0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81,
  0x01, 0x42, 0xf2, 0x81, 0x04, 0x42, 0xf3, 0x81, 0x08, 0x42, 0x82, 0x84,
  0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x02, 0x42, 0x85, 0x81, 0x02,
]);

function inspectZipBuffer(zipBuffer, tempDir) {
  const zipPath = path.join(tempDir, `archive-${Date.now()}.zip`);
  fs.writeFileSync(zipPath, zipBuffer);

  const pythonScript = `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'r') as zf:
    bad = zf.testzip()
    if bad is not None:
        raise RuntimeError(f"Corrupted entry: {bad}")
    entries = []
    for info in zf.infolist():
        entries.append({
            "filename": info.filename,
            "size": info.file_size,
            "data_hex": zf.read(info.filename).hex(),
        })
    print(json.dumps(entries))
`;

  const output = execFileSync('python3', ['-c', pythonScript, zipPath], {
    encoding: 'utf8',
  });
  return JSON.parse(output);
}

async function runMediaDownloadTests() {
  console.log(
    '[Test Media Download] Iniciando testes de download individual e ZIP em lote...',
  );

  const pool = new pg.Pool({ connectionString: testDatabaseUrl });
  const tempMediaDir = fs.mkdtempSync(
    path.join(os.tmpdir(), 'notivotombe-media-download-test-'),
  );
  const createdRoomIds = [];

  const backendProcess = spawn('node', ['apps/backend/dist/main.js'], {
    env: {
      ...process.env,
      PORT: String(testPort),
      DATABASE_URL: testDatabaseUrl,
      MEDIA_DIR: tempMediaDir,
      NODE_ENV: 'test',
      AUTH_SECRET: 'chave-super-secreta-para-testes-notivotombe-32chars',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let serverStarted = false;
  let serverLogs = '';

  backendProcess.stdout.on('data', (data) => {
    const text = data.toString();
    serverLogs += text;
    if (text.includes('Serviço Notivotombe NestJS operando')) {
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

    // 1. Setup de Câmaras e Participantes
    console.log('[Test Media Download] 1. Criando câmaras e usuários...');
    const createRes = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreDownload',
        title: 'Câmara de Provas ZIP',
        password: 'senha_mestre_download',
      }),
    });
    assert.strictEqual(createRes.status, 201);
    const createData = await createRes.json();
    const adminToken = createData.token;
    const roomCode = createData.room.code;
    const roomId = createData.room.id;
    createdRoomIds.push(roomId);

    const otherRoomRes = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'OutroMestre',
        title: 'Outra Câmara',
        password: 'senha_outra_camara',
      }),
    });
    assert.strictEqual(otherRoomRes.status, 201);
    const otherRoomData = await otherRoomRes.json();
    const otherAdminToken = otherRoomData.token;
    createdRoomIds.push(otherRoomData.room.id);

    const modJoinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode,
        username: 'ModeradorProva',
        password: 'senha_mod_download',
      }),
    });
    assert.strictEqual(modJoinRes.status, 200);
    const modData = await modJoinRes.json();
    const modToken = modData.token;

    const promoteRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/users/${modData.user.id}/role`,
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

    const playerJoinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode,
        username: 'Iniciado Prova',
        password: 'senha_player_download',
      }),
    });
    assert.strictEqual(playerJoinRes.status, 200);
    const playerData = await playerJoinRes.json();
    const playerToken = playerData.token;

    // Criar seção e desafios
    const secRes = await fetch(`${baseUrl}/rooms/${roomCode}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ title: 'Provas de Arquivo' }),
    });
    assert.strictEqual(secRes.status, 201);
    const secId = (await secRes.json()).section.id;

    const createChallenge = async (title, type = 'individual') => {
      const res = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title,
          description: 'Desafio para validar download',
          type,
          reward: '10 pontos',
          section_id: secId,
        }),
      });
      assert.strictEqual(res.status, 201);
      return (await res.json()).challenge.id;
    };

    const chInPersonId = await createChallenge('Prova Presencial');
    const chPngId = await createChallenge('Foto Sagrada: Ação!');
    const chWebmId = await createChallenge('Vídeo Ritualístico', 'collective');

    // 2. Sala sem mídias (e apenas com prova in_person)
    console.log(
      '[Test Media Download] 2. Testando summary e download-all sem mídias...',
    );
    const inPersonSubRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${chInPersonId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({
          proofType: 'in_person',
          description: 'Comprovado ao vivo',
        }),
      },
    );
    assert.strictEqual(inPersonSubRes.status, 201);
    const inPersonSubId = (await inPersonSubRes.json()).submission.id;

    // Aprovar prova presencial para liberar jogador (RF-18)
    const approveInPersonRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/submissions/${inPersonSubId}/judge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ action: 'approve' }),
      },
    );
    assert.strictEqual(approveInPersonRes.status, 200);

    const emptySummaryRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/summary`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(emptySummaryRes.status, 200);
    const emptySummary = await emptySummaryRes.json();
    assert.deepStrictEqual(emptySummary, {
      hasMedia: false,
      fileCount: 0,
      totalBytes: 0,
      missingFilesCount: 0,
    });

    const emptyZipRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/download-all`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(emptyZipRes.status, 404);

    // 3. Upload de PNG (aprovado) e WebM (pendente)
    console.log(
      '[Test Media Download] 3. Enviando foto PNG (aprovada) e vídeo WebM (pendente)...',
    );
    const uploadFile = async (buf, filename, mime) => {
      const form = new FormData();
      form.append('file', new Blob([buf], { type: mime }), filename);
      const res = await fetch(`${baseUrl}/rooms/${roomCode}/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${playerToken}` },
        body: form,
      });
      assert.strictEqual(res.status, 201);
      return await res.json();
    };

    const pngUpload = await uploadFile(VALID_PNG_BUFFER, 'foto.png', 'image/png');
    const pngSubRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${chPngId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: pngUpload.media_path,
        }),
      },
    );
    assert.strictEqual(pngSubRes.status, 201);
    const pngSubId = (await pngSubRes.json()).submission.id;

    // Aprovar PNG para liberar nova submissão (RF-18)
    const approvePngRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/submissions/${pngSubId}/judge`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${modToken}`,
        },
        body: JSON.stringify({ action: 'approve' }),
      },
    );
    assert.strictEqual(approvePngRes.status, 200);

    const webmUpload = await uploadFile(
      VALID_WEBM_BUFFER,
      'video.webm',
      'video/webm',
    );
    const webmSubRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${chWebmId}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({
          proofType: 'media',
          mediaPath: webmUpload.media_path,
        }),
      },
    );
    assert.strictEqual(webmSubRes.status, 201);

    // 4. Testes de Download Individual (?download=1 / ?download=true)
    console.log(
      '[Test Media Download] 4. Testando download individual e controle de acesso...',
    );
    const pngUrl = `http://127.0.0.1:${testPort}${pngUpload.media_path}`;

    // 401 sem auth
    const noAuthInd = await fetch(`${pngUrl}?download=1`);
    assert.strictEqual(noAuthInd.status, 401);

    // 403 para player da mesma sala no download forçado
    const playerDownloadRes = await fetch(`${pngUrl}?download=1`, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    assert.strictEqual(playerDownloadRes.status, 403);

    // Leitura inline sem ?download continua 200 para player
    const playerInlineRes = await fetch(pngUrl, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    assert.strictEqual(playerInlineRes.status, 200);
    assert.deepStrictEqual(
      Buffer.from(await playerInlineRes.arrayBuffer()),
      VALID_PNG_BUFFER,
    );

    // 403 para usuário de outra sala
    const otherIndRes = await fetch(`${pngUrl}?download=true`, {
      headers: { Authorization: `Bearer ${otherAdminToken}` },
    });
    assert.strictEqual(otherIndRes.status, 403);

    // 400 para path traversal
    const traversalRes = await fetch(
      `${baseUrl}/media/${roomId}/..%2F..%2Fetc%2Fpasswd?download=1`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(traversalRes.status, 400);

    // 200 para moderator (?download=1)
    const modDownloadRes = await fetch(`${pngUrl}?download=1`, {
      headers: { Authorization: `Bearer ${modToken}` },
    });
    assert.strictEqual(modDownloadRes.status, 200);
    assert.strictEqual(
      modDownloadRes.headers.get('content-disposition'),
      `attachment; filename="prova-${pngUpload.filename}"`,
    );
    assert.strictEqual(
      modDownloadRes.headers.get('x-content-type-options'),
      'nosniff',
    );
    assert.strictEqual(
      modDownloadRes.headers.get('content-security-policy'),
      "default-src 'none'",
    );
    assert.strictEqual(
      modDownloadRes.headers.get('cache-control'),
      'private, no-store',
    );
    assert.deepStrictEqual(
      Buffer.from(await modDownloadRes.arrayBuffer()),
      VALID_PNG_BUFFER,
    );

    // 200 para admin (?download=true)
    const adminDownloadRes = await fetch(`${pngUrl}?download=true`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(adminDownloadRes.status, 200);
    assert.strictEqual(
      adminDownloadRes.headers.get('content-disposition'),
      `attachment; filename="prova-${pngUpload.filename}"`,
    );
    assert.deepStrictEqual(
      Buffer.from(await adminDownloadRes.arrayBuffer()),
      VALID_PNG_BUFFER,
    );

    // 5. Controle de acesso em summary e download-all
    console.log(
      '[Test Media Download] 5. Testando RBAC em /summary e /download-all...',
    );
    for (const endpoint of ['summary', 'download-all']) {
      const noAuth = await fetch(`${baseUrl}/rooms/${roomCode}/media/${endpoint}`);
      assert.strictEqual(noAuth.status, 401);

      const asPlayer = await fetch(
        `${baseUrl}/rooms/${roomCode}/media/${endpoint}`,
        { headers: { Authorization: `Bearer ${playerToken}` } },
      );
      assert.strictEqual(asPlayer.status, 403);

      const asMod = await fetch(
        `${baseUrl}/rooms/${roomCode}/media/${endpoint}`,
        { headers: { Authorization: `Bearer ${modToken}` } },
      );
      assert.strictEqual(asMod.status, 403);

      const asOtherAdmin = await fetch(
        `${baseUrl}/rooms/${roomCode}/media/${endpoint}`,
        { headers: { Authorization: `Bearer ${otherAdminToken}` } },
      );
      assert.strictEqual(asOtherAdmin.status, 403);
    }

    // 6. Summary e ZIP em lote com 2 arquivos (PNG aprovado + WebM pendente)
    console.log(
      '[Test Media Download] 6. Validando summary e integridade byte-a-byte do ZIP...',
    );
    const fullSummaryRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/summary`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(fullSummaryRes.status, 200);
    assert.deepStrictEqual(await fullSummaryRes.json(), {
      hasMedia: true,
      fileCount: 2,
      totalBytes: VALID_PNG_BUFFER.length + VALID_WEBM_BUFFER.length,
      missingFilesCount: 0,
    });

    const fullZipRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/download-all`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    if (fullZipRes.status !== 200) {
      console.error('fullZipRes body:', await fullZipRes.text());
    }
    assert.strictEqual(fullZipRes.status, 200);
    assert.strictEqual(fullZipRes.headers.get('content-type'), 'application/zip');
    assert.strictEqual(
      fullZipRes.headers.get('content-disposition'),
      `attachment; filename="notivotombe-${roomCode}-midias.zip"`,
    );
    assert.strictEqual(
      fullZipRes.headers.get('x-content-type-options'),
      'nosniff',
    );
    assert.strictEqual(
      fullZipRes.headers.get('content-security-policy'),
      "default-src 'none'",
    );
    assert.strictEqual(
      fullZipRes.headers.get('cache-control'),
      'private, no-store',
    );

    const zipBytes = Buffer.from(await fullZipRes.arrayBuffer());
    const entries = inspectZipBuffer(zipBytes, tempMediaDir);
    assert.strictEqual(entries.length, 2);

    for (const entry of entries) {
      assert.ok(!entry.filename.includes('..'), 'Zip Slip detectado');
      assert.ok(!entry.filename.includes('/'), 'Barra inesperada no ZIP');
      assert.match(entry.filename, /^[a-zA-Z0-9._-]+$/);
    }

    const pngEntry = entries.find((e) => e.filename.endsWith('.png'));
    const webmEntry = entries.find((e) => e.filename.endsWith('.webm'));
    assert.ok(pngEntry, 'Entrada PNG deve existir no ZIP');
    assert.ok(webmEntry, 'Entrada WEBM deve existir no ZIP');
    assert.ok(pngEntry.filename.includes('approved'));
    assert.deepStrictEqual(
      Buffer.from(pngEntry.data_hex, 'hex'),
      VALID_PNG_BUFFER,
    );

    assert.ok(webmEntry.filename.includes('pending'));
    assert.deepStrictEqual(
      Buffer.from(webmEntry.data_hex, 'hex'),
      VALID_WEBM_BUFFER,
    );

    // 7. Remoção parcial e total de arquivos no disco
    console.log(
      '[Test Media Download] 7. Testando remoção parcial e total de arquivos no disco...',
    );
    const pngDiskPath = path.join(tempMediaDir, 'rooms', roomId, pngUpload.filename);
    const webmDiskPath = path.join(tempMediaDir, 'rooms', roomId, webmUpload.filename);
    fs.unlinkSync(pngDiskPath);

    const partialSummaryRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/summary`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(partialSummaryRes.status, 200);
    assert.deepStrictEqual(await partialSummaryRes.json(), {
      hasMedia: true,
      fileCount: 1,
      totalBytes: VALID_WEBM_BUFFER.length,
      missingFilesCount: 1,
    });

    const partialZipRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/download-all`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(partialZipRes.status, 200);
    const partialEntries = inspectZipBuffer(
      Buffer.from(await partialZipRes.arrayBuffer()),
      tempMediaDir,
    );
    assert.strictEqual(partialEntries.length, 1);
    assert.deepStrictEqual(
      Buffer.from(partialEntries[0].data_hex, 'hex'),
      VALID_WEBM_BUFFER,
    );

    // Remoção total no disco
    fs.unlinkSync(webmDiskPath);

    const depletedSummaryRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/summary`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(depletedSummaryRes.status, 200);
    assert.deepStrictEqual(await depletedSummaryRes.json(), {
      hasMedia: false,
      fileCount: 0,
      totalBytes: 0,
      missingFilesCount: 2,
    });

    const depletedZipRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/media/download-all`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );
    assert.strictEqual(depletedZipRes.status, 404);

    console.log(
      '✅ TODOS OS TESTES DE DOWNLOAD INDIVIDUAL E ZIP EM LOTE PASSARAM COM SUCESSO!',
    );
  } catch (err) {
    console.error('[Test Media Download] Server logs:\n' + serverLogs);
    throw err;
  } finally {
    backendProcess.kill('SIGTERM');
    if (createdRoomIds.length > 0) {
      await pool
        .query('DELETE FROM rooms WHERE id = ANY($1::uuid[])', [createdRoomIds])
        .catch(() => {});
    }
    await pool.end().catch(() => {});
    fs.rmSync(tempMediaDir, { recursive: true, force: true });
  }
}

runMediaDownloadTests().catch((err) => {
  console.error('[Test Media Download Failed]:', err);
  process.exit(1);
});
