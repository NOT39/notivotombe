/**
 * Orquestração da compressão no cliente, com encoder falso.
 * A primeira passagem sempre roda, mesmo quando o original já caberia no teto.
 */
import * as assert from 'node:assert';
import {
  ALLOWED_VIDEO_PRESETS,
  VIDEO_COMPRESSION_LEVELS,
  buildFfmpegTranscodeArgs,
  buildVideoCompressionPasses,
  compressToLimit,
  resolveVideoCompressionConfig,
  scaleFilter,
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

async function testVideoCompressionConfigAndArgs() {
  console.log('[Test COMPRESS] 5. Config, perfis, passes e args FFmpeg...');
  const defaultCfg = resolveVideoCompressionConfig({});
  assert.deepStrictEqual(defaultCfg, VIDEO_COMPRESSION_LEVELS.fast);
  assert.strictEqual(defaultCfg.maxSide, 1920);
  assert.strictEqual(defaultCfg.crf, 28);
  assert.strictEqual(defaultCfg.maxFps, 30);
  assert.ok(ALLOWED_VIDEO_PRESETS.includes(defaultCfg.preset));

  const balancedCfg = resolveVideoCompressionConfig({
    NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL: ' BALANCED ',
  });
  assert.deepStrictEqual(balancedCfg, VIDEO_COMPRESSION_LEVELS.balanced);
  assert.strictEqual(balancedCfg.maxSide, 1920);

  const compactCfg = resolveVideoCompressionConfig({
    NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL: 'compact',
  });
  assert.deepStrictEqual(compactCfg, VIDEO_COMPRESSION_LEVELS.compact);
  assert.strictEqual(compactCfg.maxSide, 1920);

  const overriddenCfg = resolveVideoCompressionConfig({
    NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL: 'balanced',
    NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET: 'superfast',
    NEXT_PUBLIC_VIDEO_COMPRESSION_CRF: '31',
    NEXT_PUBLIC_VIDEO_MAX_SIDE: '2561',
    NEXT_PUBLIC_VIDEO_MAX_FPS: '30',
  });
  assert.deepStrictEqual(overriddenCfg, {
    level: 'balanced',
    preset: 'superfast',
    maxSide: 2560,
    crf: 31,
    maxFps: 30,
    audioBitrate: '128k',
  });

  const invalidFallback = resolveVideoCompressionConfig({
    NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL: 'invalid-level',
    NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET: 'veryslow',
    NEXT_PUBLIC_VIDEO_COMPRESSION_CRF: '99',
    NEXT_PUBLIC_VIDEO_MAX_SIDE: '100',
    NEXT_PUBLIC_VIDEO_MAX_FPS: '120',
  });
  assert.deepStrictEqual(invalidFallback, VIDEO_COMPRESSION_LEVELS.fast);

  const fastPasses = buildVideoCompressionPasses(defaultCfg);
  assert.strictEqual(fastPasses.length, 2);
  assert.strictEqual(fastPasses[0].maxSide, 1920);
  assert.strictEqual(fastPasses[0].crf, 28);
  assert.strictEqual(fastPasses[1].maxSide, 1920);
  assert.strictEqual(fastPasses[1].crf, 35);
  assert.strictEqual(fastPasses[1].maxFps, 24);

  const singlePass = buildVideoCompressionPasses({
    ...compactCfg,
    maxSide: 1920,
    crf: 35,
  });
  assert.strictEqual(singlePass.length, 1);

  const filter = scaleFilter(1920);
  assert.ok(filter.includes('flags=fast_bilinear'));
  assert.ok(filter.includes('min(1920,iw)'));

  const args = buildFfmpegTranscodeArgs({
    inputName: 'input.mp4',
    outputName: 'output.mp4',
    maxSide: defaultCfg.maxSide,
    crf: defaultCfg.crf,
    preset: defaultCfg.preset,
    maxFps: defaultCfg.maxFps,
    audioBitrate: defaultCfg.audioBitrate,
  });
  assert.ok(args.includes('-preset'));
  assert.strictEqual(args[args.indexOf('-preset') + 1], 'ultrafast');
  assert.ok(args.includes('-tune'));
  assert.strictEqual(args[args.indexOf('-tune') + 1], 'zerolatency');
  assert.ok(args.includes('-r'));
  assert.strictEqual(args[args.indexOf('-r') + 1], '30');
  assert.ok(args.includes('-vf'));
  assert.ok(args[args.indexOf('-vf') + 1].includes('flags=fast_bilinear'));
  console.log('[Test COMPRESS] ✅ config, passes e args FFmpeg validados');
}

async function testBypassVideoCompression() {
  console.log('[Test COMPRESS] 6. Bypass imediato para vídeos dentro do limite...');
  const limit = 100 * 1024 * 1024;
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 50 * 1024 * 1024, type: 'video/mp4', name: 'prova.mp4' },
      limit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: limit, type: 'video/webm', name: 'prova.webm' },
      limit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 1024, type: 'application/octet-stream', name: 'clip.MP4' },
      limit,
    ),
    true,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: limit + 1, type: 'video/mp4', name: 'grande.mp4' },
      limit,
    ),
    false,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 1024, type: 'video/quicktime', name: 'video.mov' },
      limit,
    ),
    false,
  );
  assert.strictEqual(
    shouldBypassVideoCompression(
      { size: 0, type: 'video/mp4', name: 'vazio.mp4' },
      limit,
    ),
    false,
  );
  console.log('[Test COMPRESS] ✅ bypass imediato validado');
}

async function run() {
  console.log('[Test COMPRESS] Iniciando testes de orquestração da compressão...');
  await testFirstPassAlwaysRuns();
  await testStopsWhenItFits();
  await testNeverFits();
  await testEncoderFailure();
  await testVideoCompressionConfigAndArgs();
  await testBypassVideoCompression();
  console.log('✅ TESTES DE COMPRESSÃO CONCLUÍDOS COM 100% DE SUCESSO!');
}

run().catch((err) => {
  console.error('❌ FALHA nos testes de compressão:', err);
  process.exit(1);
});
