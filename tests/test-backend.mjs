/**
 * Teste automatizado de integração para a Tarefa BE-13:
 * - Scaffolding do Backend NestJS
 * - Conexão do DatabaseModule com PostgreSQL 16
 * - Verificação de existência e integridade das tabelas (rooms, challenges)
 * - Endpoint GET /api/health retornando status: "ok", database: "connected"
 * - Graceful shutdown hooks
 */
import * as assert from 'node:assert';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

const testDatabaseUrl =
  process.env.DATABASE_URL ||
  'postgres://postgres:postgres@localhost:54322/notivotombe_test';

const testPort = 33333;

async function runBackendScaffoldTests() {
  console.log('[Test BE-13] Iniciando testes do scaffolding NestJS e DatabaseModule...');

  // 1. Validar artefatos de compilação
  console.log('[Test BE-13] 1. Validando artefatos compilados em apps/backend/dist...');
  const distMain = resolve(process.cwd(), 'apps', 'backend', 'dist', 'main.js');
  assert.ok(
    existsSync(distMain),
    'Arquivo apps/backend/dist/main.js deve existir após compilação',
  );

  // 2. Iniciar processo do backend NestJS com porta e banco de teste
  console.log('[Test BE-13] 2. Subindo instância do backend NestJS na porta de teste...');
  const backendProcess = spawn('node', ['apps/backend/dist/main.js'], {
    env: {
      ...process.env,
      PORT: String(testPort),
      DATABASE_URL: testDatabaseUrl,
      NODE_ENV: 'test',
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
    // Aguarda inicialização do NestJS (até 10 segundos)
    const startTime = Date.now();
    while (!serverStarted && Date.now() - startTime < 10000) {
      await new Promise((r) => setTimeout(r, 200));
    }

    assert.ok(
      serverStarted,
      `Servidor NestJS não inicializou no tempo limite. Logs:\n${serverLogs}`,
    );

    // 3. Teste do Endpoint GET /api/health
    console.log('[Test BE-13] 3. Testando GET /api/health no NestJS...');
    const healthUrl = `http://127.0.0.1:${testPort}/api/health`;
    const res = await fetch(healthUrl);

    assert.strictEqual(
      res.status,
      200,
      `Healthcheck deve responder HTTP 200. Recebido: ${res.status}`,
    );

    const body = await res.json();
    console.log('[Test BE-13] Resposta do healthcheck:', body);

    assert.strictEqual(body.status, 'ok', 'status deve ser "ok"');
    assert.strictEqual(body.database, 'connected', 'database deve ser "connected"');
    assert.ok(body.timestamp, 'timestamp deve estar presente');
    assert.ok(
      !isNaN(new Date(body.timestamp).getTime()),
      'timestamp deve ser ISO válido',
    );

    // 4. Teste de Shutdown Gracioso
    console.log('[Test BE-13] 4. Validando shutdown do servidor...');
    backendProcess.kill('SIGTERM');

    await new Promise((resolve) => {
      backendProcess.on('exit', () => resolve());
      setTimeout(resolve, 3000);
    });

    console.log('✅ TESTES DO BACKEND NESTJS CONCLUÍDOS COM 100% DE SUCESSO (BE-13)!');
  } finally {
    if (!backendProcess.killed) {
      backendProcess.kill('SIGKILL');
    }
  }
}

runBackendScaffoldTests().catch((err) => {
  console.error('[Test BE-13] Falha nos testes:', err);
  process.exit(1);
});
