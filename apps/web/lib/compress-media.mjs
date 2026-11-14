export const DEFAULT_VIDEO_MAX_SIDE = 1920;
export const DEFAULT_VIDEO_MAX_FPS = 24;
export const MIN_VIDEO_BITRATE = 150_000;
export const MAX_VIDEO_BITRATE = 25_000_000;
export const DEFAULT_FALLBACK_DURATION_SECONDS = 60;

const PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];
const VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.mov'];

/**
 * Calcula o bitrate alvo em bps para passe único:
 * targetBitrate = (limitBytes * 8 * 0.85) / duration
 */
export function computeTargetVideoBitrate(limitBytes, durationSeconds) {
  const safeLimit =
    typeof limitBytes === 'number' && Number.isFinite(limitBytes) && limitBytes > 0
      ? limitBytes
      : 50 * 1024 * 1024;
  const safeDuration =
    typeof durationSeconds === 'number' &&
    Number.isFinite(durationSeconds) &&
    durationSeconds > 0
      ? durationSeconds
      : DEFAULT_FALLBACK_DURATION_SECONDS;
  const raw = Math.floor((safeLimit * 8 * 0.85) / safeDuration);
  return Math.max(MIN_VIDEO_BITRATE, Math.min(MAX_VIDEO_BITRATE, raw));
}

function hasValidSizeAndLimit(file, limitBytes) {
  if (!file || typeof file.size !== 'number' || !Number.isFinite(file.size) || file.size <= 0) {
    return false;
  }
  if (typeof limitBytes !== 'number' || !Number.isFinite(limitBytes) || limitBytes <= 0) {
    return false;
  }
  return file.size <= limitBytes;
}

export function shouldBypassPhotoCompression(file, limitBytes) {
  if (!hasValidSizeAndLimit(file, limitBytes)) return false;
  const mime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (PHOTO_MIME_TYPES.has(mime)) return true;
  if (mime === '') {
    const name = typeof file.name === 'string' ? file.name.trim().toLowerCase() : '';
    return PHOTO_EXTENSIONS.some((ext) => name.endsWith(ext));
  }
  return false;
}

export function shouldBypassVideoCompression(file, limitBytes) {
  if (!hasValidSizeAndLimit(file, limitBytes)) return false;
  const mime = typeof file.type === 'string' ? file.type.trim().toLowerCase() : '';
  if (VIDEO_MIME_TYPES.has(mime)) return true;
  if (mime === '') {
    const name = typeof file.name === 'string' ? file.name.trim().toLowerCase() : '';
    return VIDEO_EXTENSIONS.some((ext) => name.endsWith(ext));
  }
  return false;
}

export function computeScaledDimensions(
  width,
  height,
  maxSide = DEFAULT_VIDEO_MAX_SIDE,
  forceEven = false,
) {
  const longest = Math.max(width, height);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const rawW = width * scale;
  const rawH = height * scale;

  if (forceEven) {
    return {
      width: Math.max(2, Math.round(rawW / 2) * 2),
      height: Math.max(2, Math.round(rawH / 2) * 2),
    };
  }

  return {
    width: Math.max(1, Math.round(rawW)),
    height: Math.max(1, Math.round(rawH)),
  };
}

/**
 * Orquestra passagens de compressão. A primeira passagem sempre roda.
 * Para no primeiro resultado que cabe no teto. Falha ou estouro não devolve arquivo.
 *
 * @param {{ passes: Array<() => Promise<{ size: number }>>, limitBytes: number }} input
 */
export async function compressToLimit({ passes, limitBytes }) {
  if (!Array.isArray(passes) || passes.length === 0) {
    return {
      ok: false,
      reason: 'failed',
      error: 'Falha ao comprimir a mídia.',
    };
  }

  for (const pass of passes) {
    let file;
    try {
      file = await pass();
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Falha ao comprimir a mídia.';
      return { ok: false, reason: 'failed', error: message };
    }

    const size = file && typeof file.size === 'number' ? file.size : undefined;
    if (typeof size !== 'number') {
      return {
        ok: false,
        reason: 'failed',
        error: 'Falha ao comprimir a mídia.',
      };
    }

    if (size <= limitBytes) {
      return { ok: true, file };
    }
  }

  return {
    ok: false,
    reason: 'too-large',
    error: 'O arquivo comprimido ainda excede o limite.',
  };
}
