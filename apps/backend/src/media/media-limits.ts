export const DEFAULT_PHOTO_MB = 10;
export const DEFAULT_VIDEO_MB = 100;
export const MIN_MEDIA_LIMIT_MB = 1;
export const MAX_MEDIA_LIMIT_MB = 1024;

const BYTES_PER_MB = 1024 * 1024;

export interface ParsedMediaMegabytes {
  mb: number;
  bytes: number;
  warning?: string;
}

export interface MediaLimits {
  photoMb: number;
  videoMb: number;
  photoBytes: number;
  videoBytes: number;
  maxBytes: number;
  warnings: string[];
}

export interface MediaLimitEnv {
  MAX_PHOTO_MB?: string;
  MAX_VIDEO_MB?: string;
}

export function parseMediaMegabytes(
  raw: string | undefined,
  envName: string,
  defaultMb: number,
): ParsedMediaMegabytes {
  if (raw === undefined) {
    return { mb: defaultMb, bytes: defaultMb * BYTES_PER_MB };
  }

  const trimmed = raw.trim();

  if (trimmed === '') {
    return {
      mb: defaultMb,
      bytes: defaultMb * BYTES_PER_MB,
      warning: `${envName} vazia é inválida; usando o padrão de ${defaultMb} MB.`,
    };
  }

  const parsed = Number(trimmed);

  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return {
      mb: defaultMb,
      bytes: defaultMb * BYTES_PER_MB,
      warning: `${envName}="${trimmed}" é inválida (esperado um inteiro); usando o padrão de ${defaultMb} MB.`,
    };
  }

  if (parsed < MIN_MEDIA_LIMIT_MB) {
    return {
      mb: defaultMb,
      bytes: defaultMb * BYTES_PER_MB,
      warning: `${envName}=${trimmed} é menor que o mínimo de ${MIN_MEDIA_LIMIT_MB} MB; usando o padrão de ${defaultMb} MB.`,
    };
  }

  if (parsed > MAX_MEDIA_LIMIT_MB) {
    return {
      mb: MAX_MEDIA_LIMIT_MB,
      bytes: MAX_MEDIA_LIMIT_MB * BYTES_PER_MB,
      warning: `${envName}=${trimmed} excede o máximo de ${MAX_MEDIA_LIMIT_MB} MB; limitando a ${MAX_MEDIA_LIMIT_MB}.`,
    };
  }

  return { mb: parsed, bytes: parsed * BYTES_PER_MB };
}

export function resolveMediaLimits(env: MediaLimitEnv): MediaLimits {
  const photo = parseMediaMegabytes(
    env.MAX_PHOTO_MB,
    'MAX_PHOTO_MB',
    DEFAULT_PHOTO_MB,
  );
  const video = parseMediaMegabytes(
    env.MAX_VIDEO_MB,
    'MAX_VIDEO_MB',
    DEFAULT_VIDEO_MB,
  );
  const warnings = [photo.warning, video.warning].filter(
    (warning): warning is string => Boolean(warning),
  );

  return {
    photoMb: photo.mb,
    videoMb: video.mb,
    photoBytes: photo.bytes,
    videoBytes: video.bytes,
    maxBytes: Math.max(photo.bytes, video.bytes),
    warnings,
  };
}

export function globalLimitViolation(
  byteLength: number,
  limits: MediaLimits,
): string | null {
  if (byteLength > limits.maxBytes) {
    const maxMb = Math.max(limits.photoMb, limits.videoMb);
    return `O arquivo excede o limite máximo de ${maxMb} MB.`;
  }
  return null;
}

export function photoLimitViolation(
  byteLength: number,
  limits: MediaLimits,
): string | null {
  if (byteLength > limits.photoBytes) {
    return `Fotos não podem exceder o teto de ${limits.photoMb} MB.`;
  }
  return null;
}

export function videoLimitViolation(
  byteLength: number,
  limits: MediaLimits,
): string | null {
  if (byteLength > limits.videoBytes) {
    return `Vídeos não podem exceder o teto de ${limits.videoMb} MB.`;
  }
  return null;
}
