/**
 * Constrói a URL de download seguro para mídias da API do Notivotombe.
 * Anexa ?download=1 (ou &download=1) apenas quando o caminho começa com /api/media/.
 */
export function buildDownloadUrl(mediaPath: string): string {
  if (!mediaPath.startsWith('/api/media/')) {
    return mediaPath;
  }

  const separator = mediaPath.includes('?') ? '&' : '?';
  return `${mediaPath}${separator}download=1`;
}

/**
 * Formata bytes para exibição legível (KB, MB, GB).
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }

  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / Math.pow(1024, exponent);

  return `${exponent === 0 ? value : value.toFixed(2)} ${units[exponent]}`;
}
