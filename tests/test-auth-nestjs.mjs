/**
 * Teste automatizado de integração para a Tarefa BE-14:
 * - Autenticação com Argon2id
 * - Emissão e validação de JWT (cookie e bearer)
 * - Módulos AuthModule, RoomsModule e UsersModule em NestJS v12
 * - Controle de Acesso baseado em papéis via RolesGuard
 * - Teste de recusa de acesso para tokens inválidos/expirados e não autorizados
 */
import * as assert from 'node:assert';
import { spawn } from 'node:child_process';
import pg from 'pg';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = 33334;
const baseUrl = `http://127.0.0.1:${testPort}/api`;

async function runAuthNestJSTests() {
  console.log('[Test BE-14] Iniciando testes de AuthModule, RoomsModule e UsersModule no NestJS v12...');

  const pool = new pg.Pool({ connectionString: testDatabaseUrl });

  // 1. Iniciar processo do backend NestJS
  console.log('[Test BE-14] 1. Subindo instância do backend NestJS na porta 33334...');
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
    if (text.includes('Serviço Notivotombe NestJS operando') || text.includes('Nest application successfully started')) {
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

    // 2. Teste de Criação de Câmara (POST /api/auth/rooms/create)
    console.log('[Test BE-14] 2. Validando criação de câmara com hash Argon2id (POST /api/auth/rooms/create)...');
    const masterPassword = 'senha_mestre_ritual';
    const createRes = await fetch(`${baseUrl}/auth/rooms/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'MestreSupremo',
        title: 'Câmara do Vazio Abissal',
        password: masterPassword,
      }),
    });

    if (createRes.status !== 201) {
      const errText = await createRes.text();
      console.error('[Test BE-14 Error]', createRes.status, errText);
      console.error('[Server Logs]', serverLogs);
    }
    assert.strictEqual(createRes.status, 201, 'Criação deve responder 201 Created');
    const createData = await createRes.json();
    assert.ok(createData.success);
    assert.ok(createData.room.code);
    assert.strictEqual(createData.room.code.length, 6, 'Código da sala deve ter 6 caracteres');
    assert.strictEqual(createData.user.role, 'admin', 'Criador deve receber role admin');
    assert.ok(createData.token, 'Token JWT deve ser emitido');

    // 2.1 Teste de Criação de Câmara direto no endpoint da UI (POST /api/rooms)
    console.log('[Test BE-14] 2.1. Validando criação de câmara via payload da UI (POST /api/rooms)...');
    const createUiRes = await fetch(`${baseUrl}/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Câmara da Penumbra Ritual',
        hostUsername: 'MestreDaPenumbra',
        hostPassword: 'senha_mestre_ui',
      }),
    });
    assert.strictEqual(createUiRes.status, 201, 'POST /api/rooms deve responder 201 Created');
    const createUiData = await createUiRes.json();
    assert.ok(createUiData.success);
    assert.ok(createUiData.room?.code);
    assert.ok(createUiRes.headers.get('set-cookie')?.includes('notivotombe_session'), 'Deve definir cookie notivotombe_session');

    // 2.2 Teste de Entrada na Câmara direto no endpoint da UI (POST /api/rooms/join)
    console.log('[Test BE-14] 2.2. Validando entrada na câmara via payload da UI (POST /api/rooms/join)...');
    const joinUiRes = await fetch(`${baseUrl}/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        roomCode: createUiData.room.code,
        username: 'IniciadoUi',
        password: '',
      }),
    });
    assert.strictEqual(joinUiRes.status, 200, 'POST /api/rooms/join deve responder 200 OK');
    const joinUiData = await joinUiRes.json();
    assert.ok(joinUiData.success);
    assert.strictEqual(joinUiData.user.role, 'player');
    assert.ok(joinUiRes.headers.get('set-cookie')?.includes('notivotombe_session'), 'Deve definir cookie notivotombe_session');

    const adminToken = createData.token;
    const roomCode = createData.room.code;
    const roomId = createData.room.id;
    const adminUserId = createData.user.id;

    // Confere no banco se o hash é Argon2id em room_users
    const dbUser = await pool.query(
      'SELECT password_hash FROM room_users WHERE room_id = $1 AND role = $2',
      [roomId, 'admin'],
    );
    assert.ok(
      dbUser.rows[0].password_hash.startsWith('$argon2id$'),
      'Senha deve ser armazenada com hash Argon2id',
    );

    // 3. Teste de Entrada de Jogador (POST /api/auth/rooms/join)
    console.log('[Test BE-14] 3. Validando entrada de participante jogador e validação de senhas...');
    
    // 3.1 Jogador entra sem senha
    const joinPlayerRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: roomCode,
        username: 'IniciadoCorajoso',
        role: 'player',
      }),
    });
    assert.strictEqual(joinPlayerRes.status, 200);
    const joinPlayerData = await joinPlayerRes.json();
    assert.strictEqual(joinPlayerData.user.role, 'player');
    const playerToken = joinPlayerData.token;
    const playerUserId = joinPlayerData.user.id;

    // 3.2 Tentativa de entrada como admin sem senha (deve falhar 401)
    const joinAdminNoPassRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: roomCode,
        username: 'FalsoAdmin',
        role: 'admin',
      }),
    });
    assert.strictEqual(joinAdminNoPassRes.status, 401, 'Entrada como admin sem senha deve ser 401');

    // 3.3 Tentativa de entrada como admin com senha incorreta (deve falhar 401)
    const joinAdminWrongPassRes = await fetch(`${baseUrl}/auth/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: roomCode,
        username: 'FalsoAdmin',
        role: 'admin',
        password: 'senha_errada_total',
      }),
    });
    assert.strictEqual(joinAdminWrongPassRes.status, 401, 'Entrada como admin com senha errada deve ser 401');

    // 4. Teste de Verificação de Sessão (GET /api/auth/me)
    console.log('[Test BE-14] 4. Validando GET /api/auth/me com token e rejeição sem credenciais...');
    
    const meRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(meRes.status, 200);
    const meData = await meRes.json();
    assert.strictEqual(meData.user.username, 'MestreSupremo');
    assert.strictEqual(meData.user.role, 'admin');
    assert.strictEqual(meData.room.code, roomCode);

    // Sem token -> 401
    const meNoTokenRes = await fetch(`${baseUrl}/auth/me`);
    assert.strictEqual(meNoTokenRes.status, 401);

    // Token forjado / adulterado -> 401
    const meForgedTokenRes = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.forjado.assinaturaInvalida' },
    });
    assert.strictEqual(meForgedTokenRes.status, 401);

    // 5. Teste de Listagem de Membros (GET /api/rooms/:code/users)
    console.log('[Test BE-14] 5. Validando listagem de usuários da câmara...');
    const usersRes = await fetch(`${baseUrl}/rooms/${roomCode}/users`);
    assert.strictEqual(usersRes.status, 200);
    const usersData = await usersRes.json();
    assert.strictEqual(usersData.users.length, 2, 'Deve listar o Mestre e o Iniciado');

    // 6. Teste de Controle de Acesso RolesGuard (PATCH /api/rooms/:code/users/:userId/role)
    console.log('[Test BE-14] 6. Validando RolesGuard e promoção de papéis...');

    // Jogador comum tentando promover alguém -> 403 Forbidden
    const playerPromoteRes = await fetch(`${baseUrl}/rooms/${roomCode}/users/${playerUserId}/role`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({ role: 'moderator' }),
    });
    assert.strictEqual(playerPromoteRes.status, 403, 'Jogador comum não pode promover');

    // Admin promovendo jogador a moderador -> 200 OK
    const adminPromoteRes = await fetch(`${baseUrl}/rooms/${roomCode}/users/${playerUserId}/role`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ role: 'moderator' }),
    });
    assert.strictEqual(adminPromoteRes.status, 200);
    const promotedData = await adminPromoteRes.json();
    assert.strictEqual(promotedData.user.role, 'moderator');

    // 7. Teste de Consulta e Encerramento da Câmara
    console.log('[Test BE-14] 7. Validando consulta pública e encerramento exclusivo por Admin...');
    
    // Consulta pública da câmara
    const roomCheckRes = await fetch(`${baseUrl}/rooms/${roomCode}`);
    assert.strictEqual(roomCheckRes.status, 200);
    const roomCheckData = await roomCheckRes.json();
    assert.strictEqual(roomCheckData.room.code, roomCode);
    assert.strictEqual(roomCheckData.closed, false);

    // Jogador tentando expurgar -> 403 Forbidden
    const playerDeleteRes = await fetch(`${baseUrl}/rooms/${roomCode}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${playerToken}` },
    });
    assert.strictEqual(playerDeleteRes.status, 403);

    // Admin expurgando a câmara -> 200 OK
    const adminDeleteRes = await fetch(`${baseUrl}/rooms/${roomCode}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(adminDeleteRes.status, 200);

    // Consulta após expurgo -> 404 Not Found
    const roomAfterPurgeRes = await fetch(`${baseUrl}/rooms/${roomCode}`);
    assert.strictEqual(roomAfterPurgeRes.status, 404, 'Câmara expurgada deve responder 404');

    // 8. Teste de Logout (POST /api/auth/logout)
    console.log('[Test BE-14] 8. Validando logout e limpeza de cookies...');
    const logoutRes = await fetch(`${baseUrl}/auth/logout`, { method: 'POST' });
    assert.strictEqual(logoutRes.status, 200);
    const setCookieHeader = logoutRes.headers.get('set-cookie');
    assert.ok(setCookieHeader, 'Deve emitir Set-Cookie para expirar o cookie de sessão');

    console.log('✅ TESTES DE AUTENTICAÇÃO, CÂMARAS E USUÁRIOS NO NESTJS V12 CONCLUÍDOS COM 100% DE SUCESSO (BE-14)!');
  } finally {
    await pool.end();
    if (!backendProcess.killed) {
      backendProcess.kill('SIGKILL');
    }
  }
}

runAuthNestJSTests().catch((err) => {
  console.error('[Test BE-14] Falha nos testes:', err);
  process.exit(1);
});
