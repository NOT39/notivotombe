export const VIDEO_COMPRESSION_LEVELS = {
  fast: {
    level: 'fast',
    preset: 'ultrafast',
    maxSide: 1920,
    crf: 28,
    maxFps: 30,
    audioBitrate: '96k',
  },
  balanced: {
    level: 'balanced',
    preset: 'ultrafast',
    maxSide: 1920,
    crf: 26,
    maxFps: 30,
    audioBitrate: '128k',
  },
  compact: {
    level: 'compact',
    preset: 'ultrafast',
    maxSide: 1920,
    crf: 32,
    maxFps: 24,
    audioBitrate: '64k',
  },
};

export const ALLOWED_VIDEO_PRESETS = [
  'ultrafast',
  'superfast',
  'veryfast',
  'faster',
  'fast',
];

function parseBoundedInt(raw, min, max) {
  if (raw === undefined || raw === null) return null;
  const text = String(raw).trim();
  if (!/^\d+$/.test(text)) return null;
  const parsed = Number.parseInt(text, 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null;
  return parsed;
}

export function resolveVideoCompressionConfig(env = {}) {
  const rawLevel =
    typeof env?.NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL === 'string'
      ? env.NEXT_PUBLIC_VIDEO_COMPRESSION_LEVEL.trim().toLowerCase()
      : '';
  const base = Object.prototype.hasOwnProperty.call(
    VIDEO_COMPRESSION_LEVELS,
    rawLevel,
  )
    ? VIDEO_COMPRESSION_LEVELS[rawLevel]
    : VIDEO_COMPRESSION_LEVELS.fast;

  const rawPreset =
    typeof env?.NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET === 'string'
      ? env.NEXT_PUBLIC_VIDEO_COMPRESSION_PRESET.trim().toLowerCase()
      : '';
  const preset = ALLOWED_VIDEO_PRESETS.includes(rawPreset)
    ? rawPreset
    : base.preset;

  const crf =
    parseBoundedInt(env?.NEXT_PUBLIC_VIDEO_COMPRESSION_CRF, 18, 45) ?? base.crf;

  const parsedMaxSide = parseBoundedInt(
    env?.NEXT_PUBLIC_VIDEO_MAX_SIDE,
    240,
    3840,
  );
  const maxSide =
    parsedMaxSide !== null ? Math.floor(parsedMaxSide / 2) * 2 : base.maxSide;

  const maxFps =
    parseBoundedInt(env?.NEXT_PUBLIC_VIDEO_MAX_FPS, 10, 60) ?? base.maxFps;

  return {
    level: base.level,
    preset,
    maxSide,
    crf,
    maxFps,
    audioBitrate: base.audioBitrate,
  };
}

export function buildVideoCompressionPasses(config) {
  const primary = {
    maxSide: config.maxSide,
    crf: config.crf,
    preset: config.preset,
    maxFps: config.maxFps,
    audioBitrate: config.audioBitrate,
  };

  if (primary.crf >= 35) {
    return [primary];
  }

  return [
    primary,
    {
      maxSide: config.maxSide,
      crf: Math.min(40, Math.max(config.crf + 5, 35)),
      preset: 'ultrafast',
      maxFps: Math.min(config.maxFps, 24),
      audioBitrate: '64k',
    },
  ];
}

export function shouldBypassVideoCompression(file, limitBytes) {
  if (!file || typeof file.size !== 'number' || file.size <= 0) return false;
  if (typeof limitBytes !== 'number' || limitBytes <= 0) return false;
  const mime = typeof file.type === 'string' ? file.type.toLowerCase() : '';
  const name = typeof file.name === 'string' ? file.name.toLowerCase() : '';
  const isSupportedContainer =
    mime === 'video/mp4' ||
    mime === 'video/webm' ||
    ((mime === '' || mime === 'application/octet-stream') &&
      (name.endsWith('.mp4') || name.endsWith('.webm')));
  return isSupportedContainer && file.size <= limitBytes;
}

export function scaleFilter(maxSide) {
  return `scale='if(gte(iw,ih),min(${maxSide},iw),-2)':'if(gte(iw,ih),-2,min(${maxSide},ih))':flags=fast_bilinear,scale=trunc(iw/2)*2:trunc(ih/2)*2`;
}

export function buildFfmpegTranscodeArgs({
  inputName,
  outputName,
  maxSide,
  crf,
  preset = 'ultrafast',
  maxFps = 24,
  audioBitrate = '64k',
}) {
  return [
    '-i',
    inputName,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-r',
    String(maxFps),
    '-vf',
    scaleFilter(maxSide),
    '-c:v',
    'libx264',
    '-preset',
    preset,
    '-tune',
    'zerolatency',
    '-crf',
    String(crf),
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    audioBitrate,
    '-ac',
    '1',
    '-ar',
    '44100',
    '-movflags',
    '+faststart',
    outputName,
  ];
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
