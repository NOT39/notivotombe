import path from 'node:path';
import fs from 'node:fs';

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // padrão de MAX_PHOTO_MB
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // padrão de MAX_VIDEO_MB

export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export const ALLOWED_MIMES = [
  ...ALLOWED_IMAGE_MIMES,
  ...ALLOWED_VIDEO_MIMES,
] as const;

/**
 * Obtém o diretório base para armazenamento de mídias, com fallback defensivo para desenvolvimento local.
 */
export function getMediaDir(): string {
  const configuredDir = process.env.MEDIA_DIR;
  if (configuredDir) {
    try {
      if (!fs.existsSync(configuredDir)) {
        fs.mkdirSync(configuredDir, { recursive: true });
      }
      return configuredDir;
    } catch {
      // Fallback caso não haja permissão no caminho configurado (ex: /data/media fora do Docker)
    }
  }

  const fallback = path.resolve(process.cwd(), 'data', 'media');
  if (!fs.existsSync(fallback)) {
    fs.mkdirSync(fallback, { recursive: true });
  }
  return fallback;
}
