/**
 * Parser e decisão de teto de mídia (MAX_PHOTO_MB / MAX_VIDEO_MB).
 * Teste puro: roda SEM banco. Requer build prévio do backend.
 */
import * as assert from 'node:assert';
import {
  resolveMediaLimits,
  photoLimitViolation,
  videoLimitViolation,
  globalLimitViolation,
} from '../apps/backend/dist/media/media-limits.js';

const PHOTO_10_MB = 10485760;
const VIDEO_100_MB = 104857600;
const PHOTO_8_MB = 8388608;
const PHOTO_1024_MB = 1073741824;

function testDefaults() {
  console.log('[Test MEDIA-LIMITS] 1. Ausência das variáveis usa 10 MB e 100 MB...');
  const limits = resolveMediaLimits({});
  assert.strictEqual(limits.photoMb, 10);
  assert.strictEqual(limits.videoMb, 100);
  assert.strictEqual(limits.photoBytes, PHOTO_10_MB);
  assert.strictEqual(limits.videoBytes, VIDEO_100_MB);
  assert.strictEqual(limits.maxBytes, VIDEO_100_MB);
  assert.deepStrictEqual(limits.warnings, []);

  assert.strictEqual(photoLimitViolation(PHOTO_10_MB, limits), null);
  assert.ok(photoLimitViolation(PHOTO_10_MB + 1, limits));
  assert.strictEqual(videoLimitViolation(VIDEO_100_MB, limits), null);
  assert.ok(videoLimitViolation(VIDEO_100_MB + 1, limits));
  assert.strictEqual(globalLimitViolation(VIDEO_100_MB, limits), null);
  assert.ok(globalLimitViolation(VIDEO_100_MB + 1, limits));
  console.log('[Test MEDIA-LIMITS] ✅ padrão 10/100 e comparação estrita (>)');
}

function testValidPhotoOverride() {
  console.log('[Test MEDIA-LIMITS] 2. MAX_PHOTO_MB=8 recusa foto maior que 8 MB...');
  const limits = resolveMediaLimits({ MAX_PHOTO_MB: '8' });
  assert.strictEqual(limits.photoMb, 8);
  assert.strictEqual(limits.photoBytes, PHOTO_8_MB);
  assert.deepStrictEqual(limits.warnings, []);
  assert.strictEqual(photoLimitViolation(PHOTO_8_MB, limits), null);
  const violation = photoLimitViolation(PHOTO_8_MB + 1, limits);
  assert.strictEqual(violation, 'Fotos não podem exceder o teto de 8 MB.');
  console.log('[Test MEDIA-LIMITS] ✅ teto de foto configurado');
}

function testInvalidFallsBack() {
  console.log('[Test MEDIA-LIMITS] 3. Valor inválido volta ao padrão com aviso...');
  for (const raw of ['', '   ', '10.5', '0', '-3', 'oito']) {
    const limits = resolveMediaLimits({ MAX_PHOTO_MB: raw });
    assert.strictEqual(limits.photoMb, 10, `MAX_PHOTO_MB=${JSON.stringify(raw)}`);
    assert.strictEqual(limits.photoBytes, PHOTO_10_MB);
    assert.strictEqual(limits.videoMb, 100);
    assert.ok(limits.warnings.length >= 1, `esperado aviso para ${JSON.stringify(raw)}`);
  }
  console.log('[Test MEDIA-LIMITS] ✅ inválido usa 10 MB e avisa');
}

function testClamp() {
  console.log('[Test MEDIA-LIMITS] 4. Acima de 1024 MB é limitado a 1024...');
  const clamped = resolveMediaLimits({ MAX_PHOTO_MB: '1025' });
  assert.strictEqual(clamped.photoMb, 1024);
  assert.strictEqual(clamped.photoBytes, PHOTO_1024_MB);
  assert.ok(clamped.warnings.length >= 1);

  const exact = resolveMediaLimits({ MAX_VIDEO_MB: '1024' });
  assert.strictEqual(exact.videoMb, 1024);
  assert.strictEqual(exact.videoBytes, PHOTO_1024_MB);
  assert.deepStrictEqual(exact.warnings, []);
  console.log('[Test MEDIA-LIMITS] ✅ teto máximo de 1024 MB');
}

function run() {
  console.log('[Test MEDIA-LIMITS] Iniciando testes de teto de mídia (sem DB)...');
  testDefaults();
  testValidPhotoOverride();
  testInvalidFallsBack();
  testClamp();
  console.log('✅ TESTES DE MEDIA-LIMITS CONCLUÍDOS COM 100% DE SUCESSO!');
}

try {
  run();
} catch (err) {
  console.error('❌ FALHA nos testes de media-limits:', err);
  process.exit(1);
}
