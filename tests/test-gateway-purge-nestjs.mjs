/**
 * Teste automatizado de integração para a Tarefa BE-17:
 * - TombeGateway (WebSocket Realtime com Socket.IO no NestJS v12):
 *   - Autenticação rigorosa no handshake via JWT (auth.token ou cookie)
 *   - Recusa de conexão sem token, com token inválido e com usuário bloqueado/expirado
 *   - Associação automática à câmara (socket.join(roomId))
 *   - Canal prioritário para moderação (moderation:roomId) para admin e moderadores
 *   - Gestão de presença em memória (room:presence) e difusão de player:joined e player:left
 *   - Retransmissão segura de room:state_change -> room:state_update isolado por câmara
 *   - Isolamento multitenant estrito (nenhum evento vaza entre salas distintas)
 * - PurgeScheduler / PurgeService (Expurgo agendado):
 *   - Emissão de room:purged antes da exclusão
 *   - Deleção em cascata no PostgreSQL de câmaras com expires_at < NOW()
 *   - Exclusão física de diretórios de mídia de salas expiradas
 *   - Varredura e remoção de pastas de mídia órfãs
 *   - Preservação integral de câmaras ativas e suas mídias
 */
import * as assert from 'node:assert';
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { io as ioClient } from 'socket.io-client';
import pg from 'pg';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = 33337;
const baseUrl = `http://127.0.0.1:${testPort}/api`;
const wsUrl = `http://127.0.0.1:${testPort}`;

const mediaDir =
  process.env.MEDIA_DIR || path.resolve(process.cwd(), 'data', 'media');

async function runGatewayPurgeNestJSTests() {
  console.log('[Test BE-17] Iniciando testes de TombeGateway e PurgeService no NestJS v12...');

  const pool = new pg.Pool({ connectionString: testDatabaseUrl });

  // 1. Iniciar processo do backend NestJS
  console.log('[Test BE-17] 1. Subindo instância do backend NestJS na porta 33337...');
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

  try {
    const startTime = Date.now();
    while (!serverStarted && Date.now() - startTime < 10000) {
      await new Promise((r) => setTimeout(r, 200));
    }

    assert.ok(
      serverStarted,
      `Servidor NestJS não inicializou no tempo limite. Logs:\n${serverLogs}`,
    );

    // 2. Setup de Câmaras e Usuários via API REST
    console.log('[Test BE-17] 2. Criando câmaras ritualísticas de teste (Room A e Room B)...');
    
    // Room A (Ativa)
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
    const roomA = (await createResA.json()).room;
    const roomCodeA = roomA.code;
    const roomIdA = roomA.id;

    // Room B (Expirará para teste de expurgo)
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
    const roomB = (await createResB.json()).room;
    const roomCodeB = roomB.code;
    const roomIdB = roomB.id;

    // Usuários da Room A:
    // Player A1
    const joinA1Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoA1' }),
    });
    assert.strictEqual(joinA1Res.status, 200);
    const tokenA1 = (await joinA1Res.json()).token;

    // Player A2
    const joinA2Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoA2' }),
    });
    assert.strictEqual(joinA2Res.status, 200);
    const tokenA2 = (await joinA2Res.json()).token;

    // Moderador A
    const joinModARes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'JuizModeradorA' }),
    });
    const modJoinData = await joinModARes.json();
    const tokenModA = modJoinData.token;
    const modAUserId = modJoinData.user.id;

    // Promove moderador na Room A
    await pool.query(
      `UPDATE room_users SET role = 'moderator' WHERE id = $1`,
      [modAUserId],
    );

    // Usuário da Room B:
    const joinB1Res = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeB, username: 'IniciadoB1' }),
    });
    assert.strictEqual(joinB1Res.status, 200);
    const tokenB1 = (await joinB1Res.json()).token;

    // ========================================================
    // 3. TESTE DE AUTENTICAÇÃO E RECUSA DE WEBSOCKET
    // ========================================================
    console.log('[Test BE-17] 3. Testando recusa de sockets não autenticados e inválidos...');

    // Recusa sem token
    await new Promise((resolve, reject) => {
      const unauthSocket = ioClient(wsUrl, {
        transports: ['websocket'],
        reconnection: false,
      });

      unauthSocket.on('connect_error', (err) => {
        assert.ok(
          err.message.includes('Autenticação requerida'),
          'Deve recusar socket sem token de sessão',
        );
        unauthSocket.close();
        resolve();
      });

      unauthSocket.on('connect', () => {
        unauthSocket.close();
        reject(new Error('Socket não deveria conectar sem autenticação!'));
      });
    });

    // Recusa com token inválido/forjado
    await new Promise((resolve, reject) => {
      const forgedSocket = ioClient(wsUrl, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token: 'token-forjado-invalido-123456' },
      });

      forgedSocket.on('connect_error', (err) => {
        assert.ok(
          err.message.includes('Falha na autenticação'),
          'Deve recusar token com assinatura inválida',
        );
        forgedSocket.close();
        resolve();
      });

      forgedSocket.on('connect', () => {
        forgedSocket.close();
        reject(new Error('Socket forjado não deveria conectar!'));
      });
    });

    // Recusa com usuário bloqueado
    const blockedJoinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: roomCodeA, username: 'IniciadoBloqueado' }),
    });
    const blockedData = await blockedJoinRes.json();
    await pool.query(
      `UPDATE room_users SET status = 'blocked' WHERE id = $1`,
      [blockedData.user.id],
    );

    await new Promise((resolve, reject) => {
      const blockedSocket = ioClient(wsUrl, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token: blockedData.token },
      });

      blockedSocket.on('connect_error', (err) => {
        assert.ok(
          err.message.includes('bloqueado'),
          'Deve recusar usuário com status blocked no banco',
        );
        blockedSocket.close();
        resolve();
      });

      blockedSocket.on('connect', () => {
        blockedSocket.close();
        reject(new Error('Socket bloqueado não deveria conectar!'));
      });
    });

    // ========================================================
    // 4. TESTE DE CONEXÃO AUTENTICADA, PRESENÇA E MODERAÇÃO
    // ========================================================
    console.log('[Test BE-17] 4. Testando conexão válida, lista de presença e moderação...');

    // Conectar Player A1
    const socketA1 = ioClient(wsUrl, {
      transports: ['websocket'],
      auth: { token: tokenA1 },
    });

    const presenceA1 = await new Promise((resolve) => {
      socketA1.once('room:presence', (list) => {
        resolve(list);
      });
    });

    assert.strictEqual(presenceA1.length, 1);
    assert.strictEqual(presenceA1[0].username, 'IniciadoA1');

    // Conectar Player A2 e checar que A1 recebe player:joined
    const joinedPromise = new Promise((resolve) => {
      socketA1.once('player:joined', (player) => {
        resolve(player);
      });
    });

    const socketA2 = ioClient(wsUrl, {
      transports: ['websocket'],
      auth: { token: tokenA2 },
    });

    const joinedPlayer = await joinedPromise;
    assert.strictEqual(joinedPlayer.username, 'IniciadoA2');

    // Conectar Moderador A (com canal de moderação moderation:roomId)
    const socketModA = ioClient(wsUrl, {
      transports: ['websocket'],
      auth: { token: tokenModA },
    });

    await new Promise((resolve) => {
      socketModA.once('room:presence', (list) => {
        assert.strictEqual(list.length, 3);
        resolve();
      });
    });

    // Testar alerta de moderação direcionado
    const modAlertPromise = new Promise((resolve) => {
      socketModA.once('moderation:alert', (alert) => {
        resolve(alert);
      });
    });

    let p1ReceivedModAlert = false;
    socketA1.once('moderation:alert', () => {
      p1ReceivedModAlert = true;
    });

    // Emite alerta via TombeGateway diretamente
    await fetch(`${baseUrl}/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomId: `moderation:${roomIdA}`,
        event: 'moderation:alert',
        payload: { type: 'NEW_SUBMISSION', title: 'Prova enviada' },
      }),
    });

    const receivedAlert = await modAlertPromise;
    assert.strictEqual(receivedAlert.type, 'NEW_SUBMISSION');
    assert.strictEqual(p1ReceivedModAlert, false, 'Jogador comum não deve receber alerta de moderação');

    // ========================================================
    // 5. TESTE DE ISOLAMENTO MULTITENANT E RETRANSMISSÃO
    // ========================================================
    console.log('[Test BE-17] 5. Testando isolamento multitenant entre salas distintas...');

    // Conectar Player B1 na Room B
    const socketB1 = ioClient(wsUrl, {
      transports: ['websocket'],
      auth: { token: tokenB1 },
    });

    await new Promise((resolve) => {
      socketB1.once('room:presence', (list) => {
        assert.strictEqual(list.length, 1);
        assert.strictEqual(list[0].username, 'IniciadoB1');
        resolve();
      });
    });

    // Monitorar que socketB1 NUNCA recebe eventos emitidos na Room A
    let b1ReceivedLeakedEvent = false;
    socketB1.on('room:state_update', (event) => {
      if (event.roomId === roomIdA) {
        b1ReceivedLeakedEvent = true;
      }
    });

    const stateUpdatePromise = new Promise((resolve) => {
      socketA2.once('room:state_update', (event) => {
        resolve(event);
      });
    });

    // Player A1 emite room:state_change
    socketA1.emit('room:state_change', {
      type: 'ritual:flame_lit',
      step: 3,
      message: 'A chama sagrada foi acesa na câmara A!',
    });

    const stateUpdateEvent = await stateUpdatePromise;
    assert.strictEqual(stateUpdateEvent.roomId, roomIdA);
    assert.strictEqual(stateUpdateEvent.actorUsername, 'IniciadoA1');
    assert.strictEqual(stateUpdateEvent.type, 'ritual:flame_lit');
    assert.strictEqual(b1ReceivedLeakedEvent, false, 'Nenhum evento deve vazar entre salas');

    // ========================================================
    // 6. TESTE DE DESCONEXÃO E EVENTO PLAYER:LEFT
    // ========================================================
    console.log('[Test BE-17] 6. Testando desconexão e evento player:left...');

    const leftPromise = new Promise((resolve) => {
      socketA1.once('player:left', (player) => {
        resolve(player);
      });
    });

    socketA2.close();
    const leftPlayer = await leftPromise;
    assert.strictEqual(leftPlayer.username, 'IniciadoA2');

    // ========================================================
    // 7. TESTES DE EXPURGO AGENDADO (PurgeService)
    // ========================================================
    console.log('[Test BE-17] 7. Testando ciclo de expurgo agendado (PurgeService)...');

    // Criar pasta de mídia para Room A
    const roomMediaDirA = path.join(mediaDir, 'rooms', roomIdA);
    fs.mkdirSync(roomMediaDirA, { recursive: true });
    fs.writeFileSync(path.join(roomMediaDirA, 'arquivo_a.png'), 'dados A');

    // Criar pasta de mídia para Room B
    const roomMediaDirB = path.join(mediaDir, 'rooms', roomIdB);
    fs.mkdirSync(roomMediaDirB, { recursive: true });
    fs.writeFileSync(path.join(roomMediaDirB, 'arquivo_b.png'), 'dados B');

    // Criar pasta órfã
    const orphanRoomId = '00000000-0000-4000-a000-000000000000';
    const orphanDir = path.join(mediaDir, 'rooms', orphanRoomId);
    fs.mkdirSync(orphanDir, { recursive: true });
    fs.writeFileSync(path.join(orphanDir, 'orfa.png'), 'dados orfaos');

    // Expira a Room B no PostgreSQL propositalmente
    await pool.query(
      `UPDATE rooms SET expires_at = NOW() - INTERVAL '1 hour' WHERE id = $1`,
      [roomIdB],
    );

    // Socket B1 deve escutar o evento room:purged antes da destruição
    const purgedPromise = new Promise((resolve) => {
      socketB1.once('room:purged', (data) => {
        resolve(data);
      });
    });

    // Dispara o ciclo de expurgo via endpoint REST
    const purgeRes = await fetch(`${baseUrl}/purge`, { method: 'POST' });
    assert.strictEqual(purgeRes.status, 200);
    const purgeData = await purgeRes.json();

    assert.ok(purgeData.expiredCount >= 1, 'Pelo menos 1 sala expirada deve ser expurgada');
    assert.ok(purgeData.purgedOrphansCount >= 1, 'Pelo menos 1 pasta órfã deve ser removida');

    const purgedEvent = await purgedPromise;
    assert.strictEqual(purgedEvent.roomId, roomIdB);

    // Valida no banco que Room B foi excluída e Room A permanece
    const checkRoomB = await pool.query(`SELECT id FROM rooms WHERE id = $1`, [roomIdB]);
    assert.strictEqual(checkRoomB.rows.length, 0, 'Room B deve ter sido expurgada do banco');

    const checkRoomA = await pool.query(`SELECT id FROM rooms WHERE id = $1`, [roomIdA]);
    assert.strictEqual(checkRoomA.rows.length, 1, 'Room A ativa deve permanecer intacta');

    // Valida remoção física da pasta da Room B e da pasta órfã
    assert.strictEqual(fs.existsSync(roomMediaDirB), false, 'Pasta de mídia de Room B deve ser deletada');
    assert.strictEqual(fs.existsSync(orphanDir), false, 'Pasta órfã deve ser deletada');
    assert.strictEqual(fs.existsSync(roomMediaDirA), true, 'Pasta de mídia da Room A ativa deve permanecer');

    // Limpeza de sockets de teste
    socketA1.close();
    socketModA.close();
    socketB1.close();

    console.log('[Test BE-17] ✓ Todos os testes de TombeGateway e PurgeService passaram com 100% de sucesso!');
  } finally {
    backendProcess.kill('SIGTERM');
    await pool.end();
  }
}

runGatewayPurgeNestJSTests().catch((err) => {
  console.error('[Test BE-17 Failed]:', err);
  process.exit(1);
});
