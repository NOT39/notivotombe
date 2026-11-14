const PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PHOTO_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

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

export function validateVideoFileSize(file, limitBytes, limitMb) {
  if (!file || typeof file.size !== 'number' || !Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      reason: 'failed',
      error: 'O arquivo de vídeo selecionado é inválido ou está vazio.',
    };
  }
  if (typeof limitBytes !== 'number' || !Number.isFinite(limitBytes) || limitBytes <= 0) {
    return {
      ok: false,
      reason: 'failed',
      error: 'O limite máximo de tamanho de vídeo configurado é inválido.',
    };
  }
  if (file.size > limitBytes) {
    const fileSizeMb = (file.size / (1024 * 1024)).toFixed(1);
    const maxMb =
      typeof limitMb === 'number' && Number.isFinite(limitMb) && limitMb > 0
        ? limitMb
        : Math.round(limitBytes / (1024 * 1024));
    return {
      ok: false,
      reason: 'too-large',
      error: `O vídeo selecionado (${fileSizeMb} MB) ultrapassa o tamanho máximo permitido de ${maxMb} MB. Por favor, grave ou selecione um vídeo menor.`,
    };
  }
  return { ok: true, file };
}

export function computeScaledDimensions(
  width,
  height,
  maxSide = 1920,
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
