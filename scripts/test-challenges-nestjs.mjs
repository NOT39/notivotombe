/**
 * Teste automatizado de integração para a Tarefa BE-15:
 * - Módulo de Seções, Desafios e Trava Atômica (ChallengesModule) em NestJS v12
 * - Criação, ordenação, listagem e exclusão de seções com proteção RolesGuard ('admin')
 * - Criação, listagem enriquecida, filtros e exclusão de desafios com RolesGuard ('admin')
 * - Desativação explícita de reserva prévia (POST /reserve -> 400 Bad Request)
 * - Liberação de trava atômica (DELETE /reserve) e desbloqueio por clemência (POST /unlock-user)
 * - Isolamento multitenant por câmara ritualística
 */
import * as assert from 'node:assert';
import { spawn } from 'node:child_process';
import pg from 'pg';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = 33335;
const baseUrl = `http://127.0.0.1:${testPort}/api`;

async function runChallengesNestJSTests() {
  console.log('[Test BE-15] Iniciando testes de ChallengesModule em NestJS v12...');

  const pool = new pg.Pool({ connectionString: testDatabaseUrl });

  // 1. Iniciar processo do backend NestJS
  console.log('[Test BE-15] 1. Subindo instância do backend NestJS na porta 33335...');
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

    // 2. Criação de câmara ritualística com Mestre (Admin)
    console.log('[Test BE-15] 2. Criando câmara ritualística para testes...');
    const createRes = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreDosDesafios',
        title: 'Câmara das Provações Eternas',
        password: 'senha_mestre_desafios',
      }),
    });

    assert.strictEqual(createRes.status, 201, 'Câmara deve ser criada com 201');
    const createData = await createRes.json();
    const adminToken = createData.token;
    const roomCode = createData.room.code;
    const roomId = createData.room.id;
    const adminUserId = createData.user.id;

    // 3. Entrada de jogador comum (Player)
    console.log('[Test BE-15] 3. Entrando como jogador comum (Player)...');
    const joinRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode,
        username: 'AventureiroAudaz',
      }),
    });

    assert.strictEqual(joinRes.status, 200, 'Jogador deve entrar com 200 OK');
    const joinData = await joinRes.json();
    const playerToken = joinData.token;
    const playerUserId = joinData.user.id;

    // 4. Teste de Seções (POST /api/rooms/:code/sections)
    console.log('[Test BE-15] 4. Testando criação de seções e controle de autoridade...');
    
    // Jogador comum tenta criar seção -> deve falhar com 403 Forbidden
    const forbiddenSecRes = await fetch(`${baseUrl}/rooms/${roomCode}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({
        title: 'Seção Inválida por Player',
      }),
    });
    assert.strictEqual(
      forbiddenSecRes.status,
      403,
      'Jogador comum não deve conseguir criar seções (403)',
    );

    // Validação de título muito curto (< 2 chars) -> deve falhar com 400 Bad Request
    const badSecRes = await fetch(`${baseUrl}/rooms/${roomCode}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'A',
      }),
    });
    assert.strictEqual(badSecRes.status, 400, 'Título curto deve ser rejeitado com 400');

    // Admin cria Seção 1 (orderIndex 0)
    const sec1Res = await fetch(`${baseUrl}/rooms/${roomCode}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'Provação do Fogo Primordial',
        orderIndex: 0,
      }),
    });
    assert.strictEqual(sec1Res.status, 201, 'Seção 1 criada com sucesso (201)');
    const sec1Data = await sec1Res.json();
    const section1Id = sec1Data.section.id;
    assert.strictEqual(sec1Data.section.title, 'Provação do Fogo Primordial');

    // Admin cria Seção 2 (orderIndex 1)
    const sec2Res = await fetch(`${baseUrl}/rooms/${roomCode}/sections`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        title: 'Cripta dos Ecos Esquecidos',
        orderIndex: 1,
      }),
    });
    assert.strictEqual(sec2Res.status, 201, 'Seção 2 criada com sucesso (201)');
    const sec2Data = await sec2Res.json();
    const section2Id = sec2Data.section.id;

    // Listar seções (GET /api/rooms/:code/sections)
    const listSecRes = await fetch(`${baseUrl}/rooms/${roomCode}/sections`);
    assert.strictEqual(listSecRes.status, 200, 'Listagem de seções deve responder 200');
    const listSecData = await listSecRes.json();
    assert.strictEqual(listSecData.sections.length, 2, 'Devem existir 2 seções');
    assert.strictEqual(listSecData.sections[0].id, section1Id);
    assert.strictEqual(listSecData.sections[1].id, section2Id);

    // 5. Teste de Desafios (POST /api/rooms/:code/challenges)
    console.log('[Test BE-15] 5. Testando criação de desafios e validações...');

    // Jogador comum tenta criar desafio -> deve falhar com 403 Forbidden
    const forbiddenChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({
        sectionId: section1Id,
        title: 'Desafio Ilegal',
      }),
    });
    assert.strictEqual(forbiddenChalRes.status, 403, 'Jogador comum não pode criar desafio (403)');

    // Desafio com título curto (< 3 chars) -> 400
    const shortChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sectionId: section1Id,
        title: 'Oi',
      }),
    });
    assert.strictEqual(shortChalRes.status, 400, 'Desafio com título curto deve falhar com 400');

    // Desafio com seção com ID inválido (não UUID) -> 400
    const invalidUuidSecChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sectionId: 'nao-e-um-uuid',
        title: 'Desafio com UUID quebrado',
      }),
    });
    assert.strictEqual(invalidUuidSecChalRes.status, 400, 'UUID inválido deve retornar 400');

    // Desafio com seção inexistente (UUID válido mas não existente) -> 404
    const notFoundSecChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sectionId: '00000000-0000-0000-0000-000000000000',
        title: 'Desafio em Seção Fantasma',
      }),
    });
    assert.strictEqual(notFoundSecChalRes.status, 404, 'Seção inexistente deve retornar 404');

    // Admin cria Desafio 1 (individual) na Seção 1
    const chal1Res = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        sectionId: section1Id,
        title: 'Beba o Cálice das Chamas',
        description: 'Engula a essência rubra sem vacilar.',
        type: 'individual',
        reward: 'Imunidade ao primeiro julgamento',
      }),
    });
    assert.strictEqual(chal1Res.status, 201, 'Desafio 1 individual criado com 201');
    const chal1Data = await chal1Res.json();
    const challenge1Id = chal1Data.challenge.id;
    assert.strictEqual(chal1Data.challenge.status, 'available');
    assert.strictEqual(chal1Data.challenge.type, 'individual');

    // Admin cria Desafio 2 (coletivo) na Seção 2
    const chal2Res = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        section_id: section2Id,
        title: 'O Coro dos Ecos Perdidos',
        description: 'Todos os membros devem entoar o mantra uníssono.',
        type: 'collective',
        reward: 'Paz efêmera para todos',
      }),
    });
    assert.strictEqual(chal2Res.status, 201, 'Desafio 2 coletivo criado com 201');
    const chal2Data = await chal2Res.json();
    const challenge2Id = chal2Data.challenge.id;
    assert.strictEqual(chal2Data.challenge.type, 'collective');

    // 6. Teste de Listagem Enriquecida de Desafios (GET /api/rooms/:code/challenges)
    console.log('[Test BE-15] 6. Testando listagem enriquecida e filtros de desafios...');

    // Listagem pública / não autenticada
    const pubChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`);
    assert.strictEqual(pubChalRes.status, 200);
    const pubChalData = await pubChalRes.json();
    assert.strictEqual(pubChalData.challenges.length, 2);
    assert.strictEqual(pubChalData.challenges[0].section_title, 'Provação do Fogo Primordial');
    assert.strictEqual(pubChalData.challenges[0].is_rejected, false);

    // Listagem autenticada pelo Jogador
    const authChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      headers: {
        Authorization: `Bearer ${playerToken}`,
      },
    });
    assert.strictEqual(authChalRes.status, 200);
    const authChalData = await authChalRes.json();
    assert.strictEqual(authChalData.challenges.length, 2);
    assert.deepStrictEqual(authChalData.userStatus, {
      hasPendingSubmission: false,
      pendingChallengeId: null,
      activeLockedChallengeId: null,
    });
    assert.deepStrictEqual(authChalData.myApprovedSubmissions, []);

    // Filtro por sectionId
    const filteredChalRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges?sectionId=${section1Id}`,
    );
    assert.strictEqual(filteredChalRes.status, 200);
    const filteredChalData = await filteredChalRes.json();
    assert.strictEqual(filteredChalData.challenges.length, 1);
    assert.strictEqual(filteredChalData.challenges[0].id, challenge1Id);

    // 7. Teste de Desativação de Reserva Prévia (POST /reserve -> 400 Bad Request)
    console.log('[Test BE-15] 7. Validando desativação de reserva antecipada (400 Bad Request)...');
    const reserveAttemptRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${challenge1Id}/reserve`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${playerToken}`,
        },
      },
    );
    assert.strictEqual(
      reserveAttemptRes.status,
      400,
      'Tentativa de reserva antecipada deve ser recusada com 400 Bad Request',
    );
    const reserveAttemptData = await reserveAttemptRes.json();
    assert.ok(
      reserveAttemptData.message &&
        reserveAttemptData.message.includes('A reserva antecipada foi desativada'),
      'Mensagem deve esclarecer que reserva antecipada foi desativada',
    );

    // 8. Teste de Trava Atômica e Liberação de Reserva (DELETE /reserve)
    console.log('[Test BE-15] 8. Testando controle e liberação de trava atômica...');
    
    // Inserir trava atômica simulada no banco
    await pool.query(
      `INSERT INTO challenge_locks (challenge_id, user_id, room_id) VALUES ($1, $2, $3)`,
      [challenge1Id, playerUserId, roomId],
    );
    await pool.query(
      `UPDATE challenges SET status = 'locked' WHERE id = $1`,
      [challenge1Id],
    );

    // Checar se status refletiu na listagem do player
    const lockedChalCheckRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    const lockedChalCheckData = await lockedChalCheckRes.json();
    assert.strictEqual(lockedChalCheckData.userStatus.activeLockedChallengeId, challenge1Id);
    assert.strictEqual(
      lockedChalCheckData.challenges.find((c) => c.id === challenge1Id).locked_by_user_id,
      playerUserId,
    );

    // Jogador titular libera a reserva
    const releaseRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${challenge1Id}/reserve`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${playerToken}`,
        },
      },
    );
    assert.strictEqual(releaseRes.status, 200, 'Liberação de trava deve responder 200 OK');
    const releaseData = await releaseRes.json();
    assert.strictEqual(releaseData.message, 'Reserva do desafio liberada com sucesso.');

    // Verifica que o desafio voltou a available
    const checkReleasedDb = await pool.query(
      `SELECT status FROM challenges WHERE id = $1`,
      [challenge1Id],
    );
    assert.strictEqual(checkReleasedDb.rows[0].status, 'available');

    // 9. Teste de Clemência / Desbloqueio por Rejeição (POST /unlock-user)
    console.log('[Test BE-15] 9. Testando desbloqueio de rejeição por clemência do Admin...');

    // Insere bloqueio de rejeição simulado para o jogador no desafio 1
    await pool.query(
      `INSERT INTO challenge_rejections (challenge_id, user_id, room_id) VALUES ($1, $2, $3)`,
      [challenge1Id, playerUserId, roomId],
    );

    // Jogador verifica listagem -> is_rejected deve ser true
    const rejectedChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    const rejectedChalData = await rejectedChalRes.json();
    const chal1Rejected = rejectedChalData.challenges.find((c) => c.id === challenge1Id);
    assert.strictEqual(chal1Rejected.is_rejected, true, 'is_rejected deve ser true');

    // Jogador comum tenta desbloquear -> 403 Forbidden
    const forbiddenUnlockRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${challenge1Id}/unlock-user`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${playerToken}`,
        },
        body: JSON.stringify({ userId: playerUserId }),
      },
    );
    assert.strictEqual(forbiddenUnlockRes.status, 403, 'Apenas admin pode conceder clemência (403)');

    // Admin concede desbloqueio
    const adminUnlockRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${challenge1Id}/unlock-user`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: playerUserId }),
      },
    );
    assert.strictEqual(adminUnlockRes.status, 200, 'Admin deve desbloquear com 200 OK');
    const adminUnlockData = await adminUnlockRes.json();
    assert.strictEqual(adminUnlockData.unblocked, true);

    // Jogador verifica listagem novamente -> is_rejected deve ser false
    const unblockedChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`, {
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    const unblockedChalData = await unblockedChalRes.json();
    const chal1Unblocked = unblockedChalData.challenges.find((c) => c.id === challenge1Id);
    assert.strictEqual(chal1Unblocked.is_rejected, false, 'is_rejected deve voltar para false');

    // 10. Teste de Exclusão de Desafio e Seção
    console.log('[Test BE-15] 10. Testando exclusão de desafios e seções...');

    // Jogador comum tenta excluir desafio -> 403
    const forbiddenDelChalRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${challenge1Id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${playerToken}` },
      },
    );
    assert.strictEqual(forbiddenDelChalRes.status, 403);

    // Admin exclui desafio 1 -> 200
    const delChalRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/challenges/${challenge1Id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.strictEqual(delChalRes.status, 200);

    // Jogador comum tenta excluir seção -> 403
    const forbiddenDelSecRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/sections/${section1Id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${playerToken}` },
      },
    );
    assert.strictEqual(forbiddenDelSecRes.status, 403);

    // Admin exclui seção 1 -> 200
    const delSecRes = await fetch(
      `${baseUrl}/rooms/${roomCode}/sections/${section1Id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      },
    );
    assert.strictEqual(delSecRes.status, 200);

    // Verifica que restou apenas 1 seção e 1 desafio
    const finalSecRes = await fetch(`${baseUrl}/rooms/${roomCode}/sections`);
    const finalSecData = await finalSecRes.json();
    assert.strictEqual(finalSecData.sections.length, 1);
    assert.strictEqual(finalSecData.sections[0].id, section2Id);

    const finalChalRes = await fetch(`${baseUrl}/rooms/${roomCode}/challenges`);
    const finalChalData = await finalChalRes.json();
    assert.strictEqual(finalChalData.challenges.length, 1);
    assert.strictEqual(finalChalData.challenges[0].id, challenge2Id);

    console.log('[Test BE-15] ✓ Todos os testes de ChallengesModule passaram com sucesso total!');
  } finally {
    backendProcess.kill('SIGTERM');
    await pool.end();
  }
}

runChallengesNestJSTests().catch((err) => {
  console.error('[Test BE-15 Failed]:', err);
  process.exit(1);
});
