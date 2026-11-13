/**
 * Teste automatizado (nativo, sem Jest/Vitest) da configuração de intervalo do expurgo:
 * - parsePurgeIntervalMinutes: parsing e validação de PURGE_INTERVAL_MINUTES
 *   (ausente → padrão 15 sem aviso; inválido → padrão 15 com aviso; clamp 1–1440)
 * - PurgeLoop: setTimeout recursivo que agenda o próximo ciclo somente APÓS
 *   o término do anterior (zero sobreposição), tolerante a erros em run(),
 *   interrompível via stop() e com timer.unref().
 *
 * Teste puro: roda SEM banco de dados (importa os módulos compilados do backend).
 * Requer build prévio: npm --workspace=apps/backend run build
 */
import * as assert from 'node:assert';
import {
  parsePurgeIntervalMinutes,
  DEFAULT_PURGE_INTERVAL_MINUTES,
  MIN_PURGE_INTERVAL_MINUTES,
  MAX_PURGE_INTERVAL_MINUTES,
} from '../apps/backend/dist/purge/purge-interval.js';
import { PurgeLoop } from '../apps/backend/dist/purge/purge-loop.js';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assertParses(raw, expectedMinutes, { expectWarning = false } = {}) {
  const { minutes, warning } = parsePurgeIntervalMinutes(raw);
  assert.strictEqual(
    minutes,
    expectedMinutes,
    `PURGE_INTERVAL_MINUTES=${JSON.stringify(raw)} deve resultar em ${expectedMinutes} minuto(s)`,
  );
  if (expectWarning) {
    assert.ok(warning, `esperado warning para ${JSON.stringify(raw)}`);
  } else {
    assert.strictEqual(
      warning,
      undefined,
      `não deveria haver warning para ${JSON.stringify(raw)}${warning ? ` (recebido: "${warning}")` : ''}`,
    );
  }
}

function testParsePurgeInterval() {
  console.log('[Test PURGE-INTERVAL] 1. Validando parsePurgeIntervalMinutes...');

  // Constantes expostas
  assert.strictEqual(DEFAULT_PURGE_INTERVAL_MINUTES, 15);
  assert.strictEqual(MIN_PURGE_INTERVAL_MINUTES, 1);
  assert.strictEqual(MAX_PURGE_INTERVAL_MINUTES, 1440);

  // Ausente → default seguro, SEM warning
  assertParses(undefined, 15, { expectWarning: false });

  // Valores válidos
  assertParses('5', 5);
  assertParses(' 7 ', 7); // tolerante a espaços
  assertParses('1', 1); // limite mínimo aceito
  assertParses('1440', 1440); // limite máximo aceito

  // Inválidos → default 15 COM warning
  assertParses('0', 15, { expectWarning: true });
  assertParses('-1', 15, { expectWarning: true });
  assertParses('-3', 15, { expectWarning: true });
  assertParses('1.5', 15, { expectWarning: true });
  assertParses('abc', 15, { expectWarning: true });
  assertParses('', 15, { expectWarning: true });
  assertParses('10min', 15, { expectWarning: true });

  // Acima do máximo → clamp 1440 COM warning
  assertParses('99999', 1440, { expectWarning: true });

  console.log('[Test PURGE-INTERVAL] ✅ parsePurgeIntervalMinutes aprovado');
}

async function testPurgeLoopNoOverlapAndRespectsInterval() {
  console.log(
    '[Test PURGE-INTERVAL] 2. Validando PurgeLoop: zero sobreposição e intervalo entre inícios...',
  );
  const RUN_DURATION_MS = 120;
  const INTERVAL_MS = 40;
  const JITTER_TOLERANCE_MS = 15;

  let concurrent = 0;
  let maxConcurrent = 0;
  const starts = [];
  const ends = [];

  const loop = new PurgeLoop(async () => {
    starts.push(Date.now());
    concurrent += 1;
    maxConcurrent = Math.max(maxConcurrent, concurrent);
    await sleep(RUN_DURATION_MS);
    concurrent -= 1;
    ends.push(Date.now());
  }, INTERVAL_MS);

  loop.start();
  // Suficiente para ~3 execuções completas (cada uma dura ~120ms + 40ms de intervalo)
  await sleep(700);
  loop.stop();

  assert.ok(
    starts.length >= 2,
    `o loop deveria ter executado ao menos 2 ciclos no período (executou ${starts.length})`,
  );
  assert.strictEqual(
    maxConcurrent,
    1,
    'nunca deve haver mais de 1 execução simultânea',
  );

  for (let i = 0; i < ends.length; i++) {
    if (i + 1 < starts.length) {
      const gapBetweenStarts = starts[i + 1] - starts[i];
      assert.ok(
        gapBetweenStarts >= RUN_DURATION_MS + INTERVAL_MS - JITTER_TOLERANCE_MS,
        `intervalo entre INÍCIOS (${gapBetweenStarts}ms) deve ser >= duração+intervalo (${RUN_DURATION_MS + INTERVAL_MS}ms)`,
      );
      const gapAfterEnd = starts[i + 1] - ends[i];
      assert.ok(
        gapAfterEnd >= INTERVAL_MS - JITTER_TOLERANCE_MS,
        `próximo início deve ocorrer >= intervalo (${INTERVAL_MS}ms) após o fim do ciclo anterior (gap: ${gapAfterEnd}ms)`,
      );
    }
  }

  console.log(
    `[Test PURGE-INTERVAL] ✅ PurgeLoop sem sobreposição (${starts.length} ciclos, maxConcurrent=1)`,
  );
}

async function testPurgeLoopStopPreventsNewRuns() {
  console.log('[Test PURGE-INTERVAL] 3. Validando PurgeLoop.stop()...');
  let count = 0;
  const loop = new PurgeLoop(async () => {
    count += 1;
  }, 30);

  loop.start();
  await sleep(150);
  loop.stop();
  const countAtStop = count;
  await sleep(150);
  assert.strictEqual(
    count,
    countAtStop,
    'stop() deve impedir novas execuções',
  );

  console.log('[Test PURGE-INTERVAL] ✅ stop() interrompe novos ciclos');
}

async function testPurgeLoopSurvivesRunErrors() {
  console.log(
    '[Test PURGE-INTERVAL] 4. Validando que erro em run() não mata o loop...',
  );
  let attempts = 0;
  let successes = 0;
  const loop = new PurgeLoop(async () => {
    attempts += 1;
    if (attempts === 1) {
      throw new Error('falha proposital do primeiro ciclo');
    }
    successes += 1;
  }, 30);

  loop.start();
  await sleep(250);
  loop.stop();

  assert.ok(
    attempts >= 2,
    `o loop deve continuar após o erro (executou ${attempts} ciclo(s))`,
  );
  assert.ok(
    successes >= 1,
    'o ciclo seguinte ao erro deve executar normalmente',
  );

  console.log('[Test PURGE-INTERVAL] ✅ loop resiliente a erros em run()');
}

function testPurgeLoopRejectsInvalidInterval() {
  console.log(
    '[Test PURGE-INTERVAL] 5. Validando rejeição de intervalMs inválido...',
  );
  assert.throws(() => new PurgeLoop(async () => {}, 0), /intervalMs/);
  assert.throws(() => new PurgeLoop(async () => {}, -5), /intervalMs/);
  assert.throws(() => new PurgeLoop(async () => {}, Number.NaN), /intervalMs/);
  console.log('[Test PURGE-INTERVAL] ✅ intervalMs inválido é rejeitado no construtor');
}

async function runPurgeIntervalTests() {
  console.log('[Test PURGE-INTERVAL] Iniciando testes de intervalo do expurgo (sem DB)...');

  testParsePurgeInterval();
  await testPurgeLoopNoOverlapAndRespectsInterval();
  await testPurgeLoopStopPreventsNewRuns();
  await testPurgeLoopSurvivesRunErrors();
  testPurgeLoopRejectsInvalidInterval();

  console.log('✅ TESTES DE PURGE-INTERVAL CONCLUÍDOS COM 100% DE SUCESSO!');
}

runPurgeIntervalTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ FALHA nos testes de purge-interval:', err);
    process.exit(1);
  });
