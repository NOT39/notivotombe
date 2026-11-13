/**
 * Orquestração da compressão no cliente, com encoder falso.
 * A primeira passagem sempre roda, mesmo quando o original já caberia no teto.
 */
import * as assert from 'node:assert';
import { compressToLimit } from '../apps/web/lib/compress-media.mjs';

async function testFirstPassAlwaysRuns() {
  console.log('[Test COMPRESS] 1. Primeira passagem roda mesmo abaixo do teto...');
  const original = new Uint8Array([1, 2, 3, 4]);
  const compressed = new Uint8Array([7, 7]);
  let calls = 0;

  const result = await compressToLimit({
    limitBytes: 100,
    passes: [
      async () => {
        calls += 1;
        return { size: compressed.byteLength, bytes: compressed };
      },
    ],
  });

  assert.strictEqual(calls, 1);
  assert.strictEqual(result.ok, true);
  assert.deepStrictEqual(result.file.bytes, compressed);
  assert.notDeepStrictEqual(result.file.bytes, original);
  assert.ok(original.byteLength <= 100);
  console.log('[Test COMPRESS] ✅ arquivo entregue é o comprimido');
}

async function testStopsWhenItFits() {
  console.log('[Test COMPRESS] 2. Para no primeiro resultado que cabe...');
  const oversized = { size: 150, bytes: new Uint8Array([1]) };
  const fitted = { size: 40, bytes: new Uint8Array([9, 9]) };
  let calls = 0;

  const result = await compressToLimit({
    limitBytes: 100,
    passes: [
      async () => {
        calls += 1;
        return oversized;
      },
      async () => {
        calls += 1;
        return fitted;
      },
      async () => {
        calls += 1;
        return { size: 1, bytes: new Uint8Array([0]) };
      },
    ],
  });

  assert.strictEqual(calls, 2);
  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.file, fitted);
  console.log('[Test COMPRESS] ✅ segunda passagem usada e a terceira não');
}

async function testNeverFits() {
  console.log('[Test COMPRESS] 3. Nenhum degrau cabe: sem arquivo...');
  const result = await compressToLimit({
    limitBytes: 10,
    passes: [
      async () => ({ size: 20, bytes: new Uint8Array(20) }),
      async () => ({ size: 15, bytes: new Uint8Array(15) }),
    ],
  });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'too-large');
  assert.strictEqual(result.file, undefined);
  console.log('[Test COMPRESS] ✅ estouro não produz arquivo');
}

async function testEncoderFailure() {
  console.log('[Test COMPRESS] 4. Falha do encoder não produz arquivo...');
  let second = 0;
  const result = await compressToLimit({
    limitBytes: 10,
    passes: [
      async () => {
        throw new Error('wasm indisponível');
      },
      async () => {
        second += 1;
        return { size: 1, bytes: new Uint8Array([1]) };
      },
    ],
  });

  assert.strictEqual(result.ok, false);
  assert.strictEqual(result.reason, 'failed');
  assert.strictEqual(result.file, undefined);
  assert.strictEqual(second, 0);
  assert.strictEqual(result.error, 'wasm indisponível');
  console.log('[Test COMPRESS] ✅ falha interrompe sem arquivo');
}

async function run() {
  console.log('[Test COMPRESS] Iniciando testes de orquestração da compressão...');
  await testFirstPassAlwaysRuns();
  await testStopsWhenItFits();
  await testNeverFits();
  await testEncoderFailure();
  console.log('✅ TESTES DE COMPRESSÃO CONCLUÍDOS COM 100% DE SUCESSO!');
}

run().catch((err) => {
  console.error('❌ FALHA nos testes de compressão:', err);
  process.exit(1);
});
