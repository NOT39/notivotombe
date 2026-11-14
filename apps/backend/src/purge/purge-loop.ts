/**
 * Loop de agendamento baseado em setTimeout recursivo:
 * o próximo ciclo só é agendado DEPOIS que o ciclo anterior termina,
 * garantindo zero sobreposição de execuções mesmo com ciclos lentos.
 * Erros dentro de run() são capturados e nunca derrubam o loop.
 * timer.unref() não impede o processo de encerrar por conta própria.
 */
export interface PurgeLoopLogger {
  warn(message: string): unknown;
}

export class PurgeLoop {
  private timer: NodeJS.Timeout | null = null;
  private stopped = false;
  private running = false;

  constructor(
    private readonly run: () => Promise<unknown>,
    private readonly intervalMs: number,
    private readonly logger?: PurgeLoopLogger,
  ) {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
      throw new Error(
        `PurgeLoop exige intervalMs positivo e finito (recebido: ${intervalMs}).`,
      );
    }
  }

  /**
   * Agenda o primeiro ciclo após um intervalo completo.
   * Inofensivo se chamado mais de uma vez (idempotente).
   */
  start(): void {
    if (this.stopped || this.timer || this.running) return;
    this.scheduleNext();
  }

  /**
   * Impede o agendamento de novos ciclos; um ciclo em curso termina naturalmente.
   */
  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private scheduleNext(): void {
    if (this.stopped || this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.executeCycle();
    }, this.intervalMs);
    // Não segura o event loop do processo aberto só por causa do próximo ciclo.
    this.timer.unref?.();
  }

  private async executeCycle(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      await this.run();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const text = `Ciclo do expurgo falhou (o loop continua ativo): ${message}`;
      if (this.logger) {
        this.logger.warn(text);
      } else {
        console.error(`[PurgeLoop] ${text}`);
      }
    } finally {
      this.running = false;
    }
    this.scheduleNext();
  }
}
