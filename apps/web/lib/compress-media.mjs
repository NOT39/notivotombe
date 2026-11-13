/**
 * Orquestra passagens de compressão. A primeira passagem sempre executa.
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
