/**
 * Teste de integração do stream SSE da sala e do expurgo agendado:
 * - Recusa sem sessão, com token inválido, usuário bloqueado, câmara expirada
 *   e sessão de outra câmara
 * - Headers de keep-alive e comentário `: keep-alive`
 * - Presença em memória, player:joined e player:left só na última aba
 * - moderation:alert apenas para admin e moderador
 * - Isolamento entre câmaras quando uma seção é criada
 * - room:purged antes da exclusão da câmara expirada
 */
import * as assert from 'node:assert';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import pg from 'pg';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = 33337;
const baseUrl = `http://127.0.0.1:${testPort}/api`;

const mediaDir =
  process.env.MEDIA_DIR || path.resolve(process.cwd(), 'data', 'media');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function headerValue(rawHeaders, name) {
  const lower = name.toLowerCase();
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (String(rawHeaders[i]).toLowerCase() === lower) {
      return rawHeaders[i + 1];
    }
  }
  return undefined;
}

function connectSse(roomCode, token) {
  const events = [];
  let keepAliveCount = 0;
  let statusCode = 0;
  let rawHeaders = [];
  let bodyError = '';
  let headersReady = false;
  let bodyReady = false;
  const waiters = [];

  const notify = () => {
    const pending = waiters.splice(0);
    for (const waiter of pending) waiter();
  };

  const req = http.request(
    {
      hostname: '127.0.0.1',
      port: testPort,
      path: `/api/rooms/${encodeURIComponent(roomCode)}/events`,
      method: 'GET',
      headers: token
        ? {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          }
        : { Accept: 'text/event-stream' },
    },
    (res) => {
      statusCode = res.statusCode || 0;
      rawHeaders = res.rawHeaders || [];
      headersReady = true;
      res.setEncoding('utf8');

      if (statusCode !== 200) {
        res.on('data', (chunk) => {
          bodyError += chunk;
        });
        res.on('end', () => {
          bodyReady = true;
          notify();
        });
        notify();
        return;
      }

      let buffer = '';
      res.on('data', (chunk) => {
        buffer += chunk;
        let splitAt = buffer.indexOf('\n\n');
        while (splitAt >= 0) {
          const raw = buffer.slice(0, splitAt);
          buffer = buffer.slice(splitAt + 2);
          consumeFrame(raw);
          splitAt = buffer.indexOf('\n\n');
        }
      });
      notify();
    },
  );

  req.on('error', () => {
    headersReady = true;
    bodyReady = true;
    notify();
  });
  req.end();

  function consumeFrame(raw) {
    const lines = raw.split('\n').filter((line) => line.length > 0);
    if (lines.length === 0) return;
    if (lines.every((line) => line.startsWith(':'))) {
      if (raw.includes('keep-alive')) keepAliveCount += 1;
      notify();
      return;
    }

    let eventName = 'message';
    const dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (eventName === 'room' && dataLines.length > 0) {
      events.push(JSON.parse(dataLines.join('\n')));
      notify();
    }
  }

  async function whenReady(ms = 5000) {
    const start = Date.now();
    while (Date.now() - start < ms) {
      if (headersReady && (statusCode === 200 || bodyReady)) return statusCode;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 30);
        waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    throw new Error(`Timeout aguardando headers SSE (status ${statusCode})`);
  }

  async function waitFor(predicate, ms = 5000) {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const found = events.find(predicate);
      if (found) return found;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 40);
        waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    throw new Error(
      `Timeout aguardando evento SSE. Vistos: ${events.map((event) => event.type).join(', ')}`,
    );
  }

  return {
    events,
    whenReady,
    waitFor,
    close: () => req.destroy(),
    header: (name) => headerValue(rawHeaders, name),
    get statusCode() {
      return statusCode;
    },
    get keepAliveCount() {
      return keepAliveCount;
    },
    get bodyError() {
      return bodyError;
    },
  };
}

async function runGatewayPurgeNestJSTests() {
  console.log('[Test SSE] Iniciando testes de stream SSE e PurgeService...');

  const pool = new pg.Pool({ connectionString: testDatabaseUrl });

  console.log('[Test SSE] 1. Subindo instância do backend NestJS na porta 33337...');
  const backendProcess = spawn('node', ['apps/backend/dist/main.js'], {
    env: {
      ...process.env,
      PORT: String(testPort),
      DATABASE_URL: testDatabaseUrl,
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

  const streams = [];

  try {
    const startTime = Date.now();
    while (!serverStarted && Date.now() - startTime < 10000) {
      await sleep(200);
    }

    assert.ok(
      serverStarted,
      `Servidor NestJS não inicializou no tempo limite. Logs:\n${serverLogs}`,
    );

    console.log('[Test SSE] 2. Criando câmaras ritualísticas de teste...');

    const createResA = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreSalaA',
        title: 'Câmara Alfa do Templo',
        password: 'senha_mestre_alfa',
      }),
    });
    assert.strictEqual(createResA.status, 201);
    const createdA = await createResA.json();
    const roomA = createdA.room;
    const roomCodeA = roomA.code;
    const roomIdA = roomA.id;
    const tokenAdminA = createdA.token;

    const createResB = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreSalaB',
        title: 'Câmara Beta Condenada',
        password: 'senha_mestre_beta',
      }),
    });
    assert.strictEqual(createResB.status, 201);
    const createdB = await createResB.json();
    const roomB = createdB.room;
    const roomCodeB = roomB.code;
    const roomIdB = roomB.id;

    const joinA1Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoA1' }),
    });
    assert.strictEqual(joinA1Res.status, 200);
    const tokenA1 = (await joinA1Res.json()).token;

    const joinA2Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoA2' }),
    });
    assert.strictEqual(joinA2Res.status, 200);
    const tokenA2 = (await joinA2Res.json()).token;

    const joinModARes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'JuizModeradorA' }),
    });
    const modJoinData = await joinModARes.json();
    const tokenModA = modJoinData.token;
    const modAUserId = modJoinData.user.id;

    await pool.query(`UPDATE room_users SET role = 'moderator' WHERE id = $1`, [
      modAUserId,
    ]);

    const joinB1Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeB, username: 'IniciadoB1' }),
    });
    assert.strictEqual(joinB1Res.status, 200);
    const tokenB1 = (await joinB1Res.json()).token;

    const createResC = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreSalaC',
        title: 'Câmara Expirada',
        password: 'senha_mestre_gama',
      }),
    });
    assert.strictEqual(createResC.status, 201);
    const createdC = await createResC.json();
    await pool.query(
      `UPDATE rooms SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`,
      [createdC.room.id],
    );

    console.log('[Test SSE] 3. Recusando conexões sem sessão válida...');

    const missing = connectSse(roomCodeA);
    streams.push(missing);
    assert.strictEqual(await missing.whenReady(), 401);
    assert.ok(
      missing.bodyError.includes('Autenticação requerida'),
      missing.bodyError,
    );

    const forged = connectSse(roomCodeA, 'token-forjado-invalido-123456');
    streams.push(forged);
    assert.strictEqual(await forged.whenReady(), 401);
    assert.ok(
      forged.bodyError.includes('Falha na autenticação'),
      forged.bodyError,
    );

    const blockedJoinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoBloqueado' }),
    });
    const blockedData = await blockedJoinRes.json();
    await pool.query(`UPDATE room_users SET status = 'blocked' WHERE id = $1`, [
      blockedData.user.id,
    ]);

    const blocked = connectSse(roomCodeA, blockedData.token);
    streams.push(blocked);
    assert.strictEqual(await blocked.whenReady(), 403);
    assert.ok(blocked.bodyError.includes('bloqueado'), blocked.bodyError);

    const expired = connectSse(createdC.room.code, createdC.token);
    streams.push(expired);
    assert.strictEqual(await expired.whenReady(), 403);
    assert.ok(expired.bodyError.includes('expirada'), expired.bodyError);

    const foreign = connectSse(roomCodeB, tokenA1);
    streams.push(foreign);
    assert.strictEqual(await foreign.whenReady(), 403);
    assert.ok(foreign.bodyError.includes('não pertence'), foreign.bodyError);

    const broadcastRes = await fetch(`${baseUrl}/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId: roomIdA, event: 'room:presence', payload: {} }),
    });
    assert.strictEqual(broadcastRes.status, 404);

    console.log('[Test SSE] 4. Conectando presença, keep-alive e moderação...');

    const streamA1 = connectSse(roomCodeA, tokenA1);
    streams.push(streamA1);
    assert.strictEqual(await streamA1.whenReady(), 200);
    assert.ok(
      String(streamA1.header('content-type')).includes('text/event-stream'),
    );
    assert.ok(String(streamA1.header('cache-control')).includes('no-cache'));
    assert.ok(String(streamA1.header('cache-control')).includes('no-transform'));
    assert.strictEqual(
      String(streamA1.header('connection')).toLowerCase(),
      'keep-alive',
    );
    assert.ok(String(streamA1.header('keep-alive')).includes('timeout=60'));
    assert.strictEqual(streamA1.header('x-accel-buffering'), 'no');

    const snapshotA1 = await streamA1.waitFor(
      (event) => event.type === 'room:snapshot',
    );
    assert.strictEqual(snapshotA1.payload?.user?.username, 'IniciadoA1');
    assert.ok(Array.isArray(snapshotA1.payload?.users));
    assert.ok(Array.isArray(snapshotA1.payload?.sections));
    assert.ok(Array.isArray(snapshotA1.payload?.challenges));
    assert.strictEqual(typeof snapshotA1.payload?.userStatus, 'object');
    assert.ok(snapshotA1.payload?.userStatus !== null);
    assert.ok('hasPendingSubmission' in snapshotA1.payload.userStatus);
    assert.ok(Array.isArray(snapshotA1.payload?.myApprovedSubmissions));
    assert.ok(Array.isArray(snapshotA1.payload?.pendingSubmissions));
    assert.ok(Array.isArray(snapshotA1.payload?.presence));

    const presenceA1 = await streamA1.waitFor(
      (event) => event.type === 'room:presence',
    );
    assert.ok(streamA1.keepAliveCount >= 1, 'Deve receber comentário : keep-alive');
    assert.strictEqual(presenceA1.payload.length, 1);
    assert.strictEqual(presenceA1.payload[0].username, 'IniciadoA1');

    const streamA2 = connectSse(roomCodeA, tokenA2);
    streams.push(streamA2);
    const joined = await streamA1.waitFor(
      (event) =>
        event.type === 'player:joined' && event.payload?.username === 'IniciadoA2',
    );
    assert.strictEqual(joined.payload.username, 'IniciadoA2');
    assert.strictEqual(await streamA2.whenReady(), 200);
    const snapshotA2 = await streamA2.waitFor(
      (event) => event.type === 'room:snapshot',
    );
    assert.strictEqual(snapshotA2.payload?.user?.username, 'IniciadoA2');
    assert.ok(Array.isArray(snapshotA2.payload?.users));
    assert.ok(Array.isArray(snapshotA2.payload?.sections));
    assert.ok(Array.isArray(snapshotA2.payload?.challenges));
    assert.strictEqual(typeof snapshotA2.payload?.userStatus, 'object');
    assert.ok(snapshotA2.payload?.userStatus !== null);
    assert.ok('hasPendingSubmission' in snapshotA2.payload.userStatus);
    assert.ok(Array.isArray(snapshotA2.payload?.myApprovedSubmissions));
    assert.ok(Array.isArray(snapshotA2.payload?.pendingSubmissions));
    assert.ok(Array.isArray(snapshotA2.payload?.presence));

    const streamMod = connectSse(roomCodeA, tokenModA);
    streams.push(streamMod);
    const snapshotMod = await streamMod.waitFor(
      (event) => event.type === 'room:snapshot',
    );
    assert.strictEqual(snapshotMod.payload?.user?.username, 'JuizModeradorA');
    assert.ok(Array.isArray(snapshotMod.payload?.users));
    assert.ok(Array.isArray(snapshotMod.payload?.sections));
    assert.ok(Array.isArray(snapshotMod.payload?.challenges));
    assert.strictEqual(typeof snapshotMod.payload?.userStatus, 'object');
    assert.ok(snapshotMod.payload?.userStatus !== null);
    assert.ok('hasPendingSubmission' in snapshotMod.payload.userStatus);
    assert.ok(Array.isArray(snapshotMod.payload?.myApprovedSubmissions));
    assert.ok(Array.isArray(snapshotMod.payload?.pendingSubmissions));
    assert.ok(Array.isArray(snapshotMod.payload?.presence));

    const presenceMod = await streamMod.waitFor(
      (event) =>
        event.type === 'room:presence' &&
        Array.isArray(event.payload) &&
        event.payload.length === 3,
    );
    assert.strictEqual(presenceMod.payload.length, 3);

    const lateJoinPromise = streamA1.waitFor(
      (event) =>
        event.type === 'player:joined' &&
        event.payload?.username === 'IniciadoTardio',
    );
    const lateJoinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoTardio' }),
    });
    assert.strictEqual(lateJoinRes.status, 200);
    const lateJoined = await lateJoinPromise;
    assert.strictEqual(lateJoined.payload.username, 'IniciadoTardio');
    assert.strictEqual(lateJoined.payload.role, 'player');

    const streamB1 = connectSse(roomCodeB, tokenB1);
    streams.push(streamB1);
    const presenceB1 = await streamB1.waitFor(
      (event) => event.type === 'room:presence',
    );
    assert.strictEqual(presenceB1.payload.length, 1);
    assert.strictEqual(presenceB1.payload[0].username, 'IniciadoB1');

    console.log('[Test SSE] 5. Isolando eventos de seção entre câmaras...');

    const sectionSeen = streamA2.waitFor(
      (event) => event.type === 'section:created',
    );
    const sectionRes = await fetch(`${baseUrl}/rooms/${roomCodeA}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenAdminA}`,
      },
      body: JSON.stringify({ title: 'Provações de Sangue', orderIndex: 0 }),
    });
    assert.strictEqual(sectionRes.status, 201);
    const sectionBody = await sectionRes.json();
    const createdSection = await sectionSeen;
    assert.strictEqual(createdSection.roomId, roomIdA);
    assert.strictEqual(createdSection.payload.sectionId, sectionBody.section.id);
    await sleep(200);
    assert.strictEqual(
      streamB1.events.some((event) => event.roomId === roomIdA),
      false,
      'Nenhum evento da câmara A deve chegar na câmara B',
    );

    console.log('[Test SSE] 6. Alerta de moderação só para quem julga...');

    const challengeRes = await fetch(`${baseUrl}/rooms/${roomCodeA}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenAdminA}`,
      },
      body: JSON.stringify({
        sectionId: sectionBody.section.id,
        title: 'Beber o cálice',
        description: 'Uma prova coletiva',
        type: 'collective',
        reward: 'Glória',
      }),
    });
    const challengeText = await challengeRes.text();
    assert.strictEqual(challengeRes.status, 201, challengeText);
    const challengeBody = JSON.parse(challengeText);

    const modAlert = streamMod.waitFor(
      (event) => event.type === 'moderation:alert',
    );
    const playerCreated = streamA1.waitFor(
      (event) => event.type === 'submission:created',
    );
    const submissionRes = await fetch(
      `${baseUrl}/rooms/${roomCodeA}/challenges/${challengeBody.challenge.id}/submissions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({
          proofType: 'in_person',
          description: 'Cumprido diante do altar',
        }),
      },
    );
    const submissionText = await submissionRes.text();
    assert.strictEqual(submissionRes.status, 201, submissionText);
    const alert = await modAlert;
    assert.strictEqual(alert.payload.type, 'NEW_SUBMISSION');
    await playerCreated;
    assert.strictEqual(
      streamA1.events.some((event) => event.type === 'moderation:alert'),
      false,
      'Jogador comum não deve receber alerta de moderação',
    );

    console.log('[Test SSE] 7. player:left apenas na última aba...');

    const streamA2Second = connectSse(roomCodeA, tokenA2);
    streams.push(streamA2Second);
    await streamA2Second.whenReady();
    await streamA2Second.waitFor((event) => event.type === 'room:presence');

    streamA2.close();
    await sleep(400);
    assert.strictEqual(
      streamA1.events.some((event) => event.type === 'player:left'),
      false,
      'Fechar uma aba não remove o jogador que ainda tem outra conexão',
    );

    const leftPromise = streamA1.waitFor((event) => event.type === 'player:left');
    streamA2Second.close();
    const left = await leftPromise;
    assert.strictEqual(left.payload.username, 'IniciadoA2');

    console.log('[Test SSE] 8. Expurgo avisa a câmara antes de apagar...');

    const roomMediaDirA = path.join(mediaDir, 'rooms', roomIdA);
    fs.mkdirSync(roomMediaDirA, { recursive: true });
    fs.writeFileSync(path.join(roomMediaDirA, 'arquivo_a.png'), 'dados A');

    const roomMediaDirB = path.join(mediaDir, 'rooms', roomIdB);
    fs.mkdirSync(roomMediaDirB, { recursive: true });
    fs.writeFileSync(path.join(roomMediaDirB, 'arquivo_b.png'), 'dados B');

    const orphanRoomId = '00000000-0000-4000-a000-000000000000';
    const orphanDir = path.join(mediaDir, 'rooms', orphanRoomId);
    fs.mkdirSync(orphanDir, { recursive: true });
    fs.writeFileSync(path.join(orphanDir, 'orfa.png'), 'dados orfaos');

    await pool.query(
      `UPDATE rooms SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`,
      [roomIdB],
    );

    const purgedPromise = streamB1.waitFor((event) => event.type === 'room:purged');
    const purgeRes = await fetch(`${baseUrl}/purge`, { method: 'POST' });
    assert.strictEqual(purgeRes.status, 200);
    const purgeData = await purgeRes.json();
    assert.ok(purgeData.expiredCount >= 1, 'Pelo menos 1 sala expirada deve ser expurgada');
    assert.ok(
      purgeData.purgedOrphansCount >= 1,
      'Pelo menos 1 pasta órfã deve ser removida',
    );

    const purgedEvent = await purgedPromise;
    assert.strictEqual(purgedEvent.roomId, roomIdB);
    assert.strictEqual(purgedEvent.payload.roomId, roomIdB);

    const checkRoomB = await pool.query(`SELECT id FROM rooms WHERE id = $1`, [roomIdB]);
    assert.strictEqual(checkRoomB.rows.length, 0, 'Room B deve ter sido expurgada do banco');

    const checkRoomA = await pool.query(`SELECT id FROM rooms WHERE id = $1`, [roomIdA]);
    assert.strictEqual(checkRoomA.rows.length, 1, 'Room A ativa deve permanecer intacta');

    assert.strictEqual(fs.existsSync(roomMediaDirB), false, 'Pasta de mídia de Room B deve ser deletada');
    assert.strictEqual(fs.existsSync(orphanDir), false, 'Pasta órfã deve ser deletada');
    assert.strictEqual(fs.existsSync(roomMediaDirA), true, 'Pasta de mídia da Room A ativa deve permanecer');

    console.log('[Test SSE] ✓ Stream SSE e PurgeService passaram.');
  } finally {
    for (const stream of streams) stream.close();
    backendProcess.kill('SIGTERM');
    await pool.end();
  }
}

runGatewayPurgeNestJSTests().catch((err) => {
  console.error('[Test SSE Failed]:', err);
  process.exit(1);
});
