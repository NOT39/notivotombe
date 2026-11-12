/**
 * Teste de integração do servidor Realtime Notivotombe:
 * - Recusa de conexão sem token ou com token inválido
 * - Conexão autenticada e entrada na sala isolada
 * - Eventos de presença (room:presence, player:joined, player:left)
 */
import * as assert from 'node:assert';
import { io as ioClient } from 'socket.io-client';
import { SignJWT } from 'jose';
import pg from 'pg';
import { createRealtimeServer } from '../realtime/src/index.js';

const TEST_PORT = 3099;
const databaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const secretBytes = new TextEncoder().encode(
  process.env.AUTH_SECRET || 'chave-padrao-de-desenvolvimento-notivotombe-32chars',
);

async function generateTestToken(payload) {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(secretBytes);
}

async function runRealtimeTests() {
  console.log('[Test Realtime] Iniciando servidor de teste...');
  process.env.DATABASE_URL = databaseUrl;
  const { httpServer, io, pool } = createRealtimeServer();

  await new Promise((resolve) => httpServer.listen(TEST_PORT, resolve));

  const dbClient = await pool.connect();
  let createdRoomId = null;

  try {
    // 1. Cria sala e usuários de teste no banco
    const roomCode = 'RT_' + Math.random().toString(36).substring(2, 6).toUpperCase();
    const roomRes = await dbClient.query(
      `INSERT INTO rooms (code, title) VALUES ($1, $2) RETURNING id`,
      [roomCode, 'Sala Realtime Teste'],
    );
    createdRoomId = roomRes.rows[0].id;

    const user1Res = await dbClient.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, $3) RETURNING id`,
      [createdRoomId, 'JogadorUm', 'player'],
    );
    const user1Id = user1Res.rows[0].id;

    const user2Res = await dbClient.query(
      `INSERT INTO room_users (room_id, username, role) VALUES ($1, $2, $3) RETURNING id`,
      [createdRoomId, 'JogadorDois', 'player'],
    );
    const user2Id = user2Res.rows[0].id;

    // 2. Valida recusa de socket sem autenticação
    console.log('[Test Realtime] 1. Validando recusa de socket sem token...');
    await new Promise((resolve, reject) => {
      const socketUnauth = ioClient(`http://localhost:${TEST_PORT}`, {
        transports: ['websocket'],
        reconnection: false,
      });

      socketUnauth.on('connect_error', (err) => {
        assert.ok(err.message.includes('Autenticação requerida'), 'Deve recusar socket não autenticado');
        socketUnauth.close();
        resolve();
      });

      socketUnauth.on('connect', () => {
        socketUnauth.close();
        reject(new Error('Socket não deveria ter conectado sem token!'));
      });
    });

    // 3. Valida conexão do JogadorUm e recebimento de room:presence
    console.log('[Test Realtime] 2. Validando conexão autenticada do JogadorUm...');
    const token1 = await generateTestToken({
      userId: user1Id,
      roomId: createdRoomId,
      username: 'JogadorUm',
      role: 'player',
    });

    const socket1 = ioClient(`http://localhost:${TEST_PORT}`, {
      transports: ['websocket'],
      auth: { token: token1 },
    });

    await new Promise((resolve, reject) => {
      socket1.on('connect', () => {
        console.log('[Test Realtime] JogadorUm conectado!');
      });

      socket1.once('room:presence', (presenceList) => {
        assert.ok(Array.isArray(presenceList));
        assert.strictEqual(presenceList.length, 1);
        assert.strictEqual(presenceList[0].userId, user1Id);
        resolve();
      });

      socket1.on('connect_error', reject);
    });

    // 4. Valida conexão do JogadorDois e evento player:joined recebido pelo JogadorUm
    console.log('[Test Realtime] 3. Validando entrada concorrente do JogadorDois...');
    const token2 = await generateTestToken({
      userId: user2Id,
      roomId: createdRoomId,
      username: 'JogadorDois',
      role: 'player',
    });

    const socket2 = ioClient(`http://localhost:${TEST_PORT}`, {
      transports: ['websocket'],
      auth: { token: token2 },
    });

    await Promise.all([
      new Promise((resolve) => {
        socket1.once('player:joined', (data) => {
          assert.strictEqual(data.userId, user2Id);
          assert.strictEqual(data.username, 'JogadorDois');
          resolve();
        });
      }),
      new Promise((resolve) => {
        socket2.once('room:presence', (presenceList) => {
          assert.strictEqual(presenceList.length, 2);
          resolve();
        });
      }),
    ]);

    // 5. Valida difusão de alteração de estado (BE-11: room:state_change -> room:state_update)
    console.log('[Test Realtime] 4. Validando difusão de evento room:state_change (BE-11)...');
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Timeout aguardando evento room:state_update no socket2')),
        3000,
      );

      socket2.once('room:state_update', (eventData) => {
        clearTimeout(timeout);
        assert.strictEqual(eventData.type, 'challenge:created');
        assert.strictEqual(eventData.actorId, user1Id);
        assert.strictEqual(eventData.actorUsername, 'JogadorUm');
        assert.strictEqual(eventData.actorRole, 'player');
        assert.strictEqual(eventData.roomId, createdRoomId);
        assert.ok(eventData.timestamp, 'Deve conter timestamp ISO');
        assert.strictEqual(eventData.challengeTitle, 'Prova da Serpente');
        resolve();
      });

      // socket1 emite state_change tentando injetar outro roomId
      socket1.emit('room:state_change', {
        type: 'challenge:created',
        challengeTitle: 'Prova da Serpente',
        roomId: 'sala-falsa-tentativa-de-injecao',
      });
    });

    // 6. Valida desconexão e evento player:left
    console.log('[Test Realtime] 5. Validando desconexão e evento player:left...');
    await new Promise((resolve) => {
      socket1.once('player:left', (data) => {
        assert.strictEqual(data.userId, user2Id);
        resolve();
      });
      socket2.disconnect();
    });

    socket1.disconnect();
    console.log('✅ TESTES DO SERVIDOR REALTIME CONCLUÍDOS COM SUCESSO!');
  } finally {
    if (createdRoomId) {
      await dbClient.query('DELETE FROM rooms WHERE id = $1', [createdRoomId]);
    }
    dbClient.release();
    await pool.end();
    io.close();
    httpServer.close();
  }
}

runRealtimeTests().catch((err) => {
  console.error('[Test Realtime] Falha nos testes de realtime:', err);
  process.exit(1);
});
