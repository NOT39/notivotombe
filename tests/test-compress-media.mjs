/**
 * Orquestração da compressão no cliente, com encoder falso.
 * A primeira passagem sempre roda, mesmo quando o original já caberia no teto.
 */
import * as assert from 'node:assert';
import {
  DEFAULT_FALLBACK_DURATION_SECONDS,
  DEFAULT_VIDEO_MAX_FPS,
  DEFAULT_VIDEO_MAX_SIDE,
  MAX_VIDEO_BITRATE,
  MIN_VIDEO_BITRATE,
  compressToLimit,
  computeScaledDimensions,
  computeTargetVideoBitrate,
  shouldBypassPhotoCompression,
  shouldBypassVideoCompression,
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
  console.log('[Test COMPRESS] 5. Bypass de foto/vídeo e cálculo de dimensões...');
  assert.strictEqual(DEFAULT_VIDEO_MAX_SIDE, 1920);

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

  const videoLimit = 100 * 1024 * 1024;
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 50 * 1024 * 1024, type: 'video/mp4', name: 'prova.mp4' },
      videoLimit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: videoLimit, type: '', name: 'prova.webm' },
      videoLimit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: videoLimit + 1, type: 'video/mp4', name: 'grande.mp4' },
      videoLimit,
    ),
    false,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 0, type: 'video/mp4', name: 'vazio.mp4' },
      videoLimit,
    ),
    false,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 1024, type: 'video/quicktime', name: 'clip.mov' },
      videoLimit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 1024, type: '', name: 'iphone_video.mov' },
      videoLimit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 1024, type: 'video/x-msvideo', name: 'video.avi' },
      videoLimit,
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
  console.log('[Test COMPRESS] ✅ bypass e dimensões validados');
}

async function testTargetVideoBitrateAndFps() {
  console.log('[Test COMPRESS] 6. Bitrate alvo em passe único e FPS...');
  assert.strictEqual(DEFAULT_VIDEO_MAX_FPS, 24);

  const limit50Mb = 50 * 1024 * 1024;
  const expected60s = Math.floor((limit50Mb * 8 * 0.85) / 60);
  assert.strictEqual(computeTargetVideoBitrate(limit50Mb, 60), expected60s);

  // Fallback de duração inválida usa DEFAULT_FALLBACK_DURATION_SECONDS (60s)
  const expectedFallback = Math.floor(
    (limit50Mb * 8 * 0.85) / DEFAULT_FALLBACK_DURATION_SECONDS,
  );
  assert.strictEqual(computeTargetVideoBitrate(limit50Mb, null), expectedFallback);
  assert.strictEqual(computeTargetVideoBitrate(limit50Mb, 0), expectedFallback);
  assert.strictEqual(computeTargetVideoBitrate(limit50Mb, -5), expectedFallback);

  // Limites mínimo e máximo
  assert.strictEqual(
    computeTargetVideoBitrate(100_000, 120),
    MIN_VIDEO_BITRATE,
  );
  assert.strictEqual(
    computeTargetVideoBitrate(500 * 1024 * 1024, 2),
    MAX_VIDEO_BITRATE,
  );
  console.log('[Test COMPRESS] ✅ bitrate alvo e FPS validados');
}

async function run() {
  console.log('[Test COMPRESS] Iniciando testes de orquestração da compressão...');
  await testFirstPassAlwaysRuns();
  await testStopsWhenItFits();
  await testNeverFits();
  await testEncoderFailure();
  await testNativeBypassAndScalingHelpers();
  await testTargetVideoBitrateAndFps();
  console.log('✅ TESTES DE COMPRESSÃO CONCLUÍDOS COM 100% DE SUCESSO!');
}

run().catch((err) => {
  console.error('❌ FALHA nos testes de compressão:', err);
  process.exit(1);
});
