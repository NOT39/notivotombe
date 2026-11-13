/**
 * Parser puro e testável da variável de ambiente PURGE_INTERVAL_MINUTES.
 *
 * Regras (RNF-13 — redução de consumo de recursos):
 * - Ausente (undefined) → default seguro, SEM aviso (ausência é uma escolha válida).
 * - Vazia, não numérica, não inteira, < MIN → default seguro COM aviso.
 * - > MAX → limitada (clamp) ao máximo COM aviso.
 */
export const DEFAULT_PURGE_INTERVAL_MINUTES = 15;
export const MIN_PURGE_INTERVAL_MINUTES = 1;
export const MAX_PURGE_INTERVAL_MINUTES = 1440;

export interface ParsedPurgeInterval {
  minutes: number;
  warning?: string;
}

export function parsePurgeIntervalMinutes(
  raw: string | undefined,
): ParsedPurgeInterval {
  if (raw === undefined) {
    return { minutes: DEFAULT_PURGE_INTERVAL_MINUTES };
  }

  const trimmed = raw.trim();

  if (trimmed === '') {
    return {
      minutes: DEFAULT_PURGE_INTERVAL_MINUTES,
      warning: `PURGE_INTERVAL_MINUTES vazia é inválida; usando o padrão de ${DEFAULT_PURGE_INTERVAL_MINUTES} minuto(s).`,
    };
  }

  const parsed = Number(trimmed);

  if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
    return {
      minutes: DEFAULT_PURGE_INTERVAL_MINUTES,
      warning: `PURGE_INTERVAL_MINUTES="${trimmed}" é inválida (esperado um inteiro); usando o padrão de ${DEFAULT_PURGE_INTERVAL_MINUTES} minuto(s).`,
    };
  }

  if (parsed < MIN_PURGE_INTERVAL_MINUTES) {
    return {
      minutes: DEFAULT_PURGE_INTERVAL_MINUTES,
      warning: `PURGE_INTERVAL_MINUTES=${trimmed} é menor que o mínimo de ${MIN_PURGE_INTERVAL_MINUTES} minuto(s); usando o padrão de ${DEFAULT_PURGE_INTERVAL_MINUTES} minuto(s).`,
    };
  }

  if (parsed > MAX_PURGE_INTERVAL_MINUTES) {
    return {
      minutes: MAX_PURGE_INTERVAL_MINUTES,
      warning: `PURGE_INTERVAL_MINUTES=${trimmed} excede o máximo de ${MAX_PURGE_INTERVAL_MINUTES} minuto(s); limitando a ${MAX_PURGE_INTERVAL_MINUTES}.`,
    };
  }

  return { minutes: parsed };
}
