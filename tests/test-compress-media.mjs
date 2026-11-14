/**
 * Orquestração da compressão no cliente, com encoder falso.
 * A primeira passagem sempre roda, mesmo quando o original já caberia no teto.
 */
import * as assert from 'node:assert';
import {
  compressToLimit,
  computeScaledDimensions,
  shouldBypassPhotoCompression,
  validateVideoFileSize,
} from '../apps/web/lib/compress-media.mjs';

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

async function testNativeBypassAndScalingHelpers() {
  console.log('[Test COMPRESS] 5. Bypass de foto e cálculo de dimensões...');

  const photoLimit = 10 * 1024 * 1024;
  assert.strictEqual(
    shouldBypassPhotoCompression(
      { size: 2 * 1024 * 1024, type: 'image/jpeg', name: 'foto.jpg' },
      photoLimit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassPhotoCompression(
      { size: photoLimit, type: '', name: 'foto.webp' },
      photoLimit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassPhotoCompression(
      { size: photoLimit + 1, type: 'image/png', name: 'grande.png' },
      photoLimit,
    ),
    false,
  );
  assert.strictEqual(
    shouldBypassPhotoCompression(
      { size: 0, type: 'image/jpeg', name: 'vazia.jpg' },
      photoLimit,
    ),
    false,
  );
  assert.strictEqual(
    shouldBypassPhotoCompression(
      { size: 1024, type: 'image/gif', name: 'anim.gif' },
      photoLimit,
    ),
    false,
  );

  assert.deepStrictEqual(computeScaledDimensions(1920, 1080, 1920, true), {
    width: 1920,
    height: 1080,
  });
  assert.deepStrictEqual(computeScaledDimensions(3840, 2160, 1920, true), {
    width: 1920,
    height: 1080,
  });
  assert.deepStrictEqual(computeScaledDimensions(1001, 501, 1920, true), {
    width: 1002,
    height: 502,
  });
  assert.deepStrictEqual(computeScaledDimensions(800, 600, 1920, false), {
    width: 800,
    height: 600,
  });
  assert.deepStrictEqual(computeScaledDimensions(1001, 501, 1920, false), {
    width: 1001,
    height: 501,
  });
  console.log('[Test COMPRESS] ✅ bypass de foto e dimensões validados');
}

async function testValidateVideoFileSize() {
  console.log('[Test COMPRESS] 6. Validação direta de tamanho máximo de vídeo...');

  const limit50Mb = 50 * 1024 * 1024;
  const smallVideo = { size: 12 * 1024 * 1024, type: 'video/mp4', name: 'ok.mp4' };
  const exactVideo = { size: limit50Mb, type: 'video/quicktime', name: 'exato.mov' };

  const okSmall = validateVideoFileSize(smallVideo, limit50Mb, 50);
  assert.strictEqual(okSmall.ok, true);
  assert.strictEqual(okSmall.file, smallVideo);

  const okExact = validateVideoFileSize(exactVideo, limit50Mb, 50);
  assert.strictEqual(okExact.ok, true);
  assert.strictEqual(okExact.file, exactVideo);

  const oversized50 = {
    size: Math.round(65.4 * 1024 * 1024),
    type: 'video/mp4',
    name: 'grande.mp4',
  };
  const err50 = validateVideoFileSize(oversized50, limit50Mb, 50);
  assert.strictEqual(err50.ok, false);
  assert.strictEqual(err50.reason, 'too-large');
  assert.ok(err50.error.includes('65.4 MB'));
  assert.ok(err50.error.includes('50 MB'));
  assert.ok(
    err50.error.includes(
      'ultrapassa o tamanho máximo permitido de 50 MB. Por favor, grave ou selecione um vídeo menor.',
    ),
  );

  const limit100Mb = 100 * 1024 * 1024;
  const err100 = validateVideoFileSize(
    { size: limit100Mb + 1, type: 'video/webm', name: 'enorme.webm' },
    limit100Mb,
    100,
  );
  assert.strictEqual(err100.ok, false);
  assert.strictEqual(err100.reason, 'too-large');
  assert.ok(err100.error.includes('ultrapassa o tamanho máximo permitido de 100 MB'));

  const errEmpty = validateVideoFileSize(
    { size: 0, type: 'video/mp4', name: 'vazio.mp4' },
    limit50Mb,
    50,
  );
  assert.strictEqual(errEmpty.ok, false);
  assert.strictEqual(errEmpty.reason, 'failed');

  const errNull = validateVideoFileSize(null, limit50Mb, 50);
  assert.strictEqual(errNull.ok, false);
  assert.strictEqual(errNull.reason, 'failed');

  const errBadLimit = validateVideoFileSize(smallVideo, 0, 0);
  assert.strictEqual(errBadLimit.ok, false);
  assert.strictEqual(errBadLimit.reason, 'failed');

  console.log('[Test COMPRESS] ✅ validação direta de vídeo validada');
}

async function run() {
  console.log('[Test COMPRESS] Iniciando testes de orquestração da compressão...');
  await testFirstPassAlwaysRuns();
  await testStopsWhenItFits();
  await testNeverFits();
  await testEncoderFailure();
  await testNativeBypassAndScalingHelpers();
  await testValidateVideoFileSize();
  console.log('✅ TESTES DE COMPRESSÃO CONCLUÍDOS COM 100% DE SUCESSO!');
}

run().catch((err) => {
  console.error('❌ FALHA nos testes de compressão:', err);
  process.exit(1);
});
