/**
 * Utilitário de notificação para o serviço realtime Socket.IO.
 * Notifica os clientes conectados via HTTP broadcast interno de baixa latência.
 */
export async function notifyRealtime(
  roomId: string,
  event: string,
  payload: Record<string, any> = {},
): Promise<void> {
  if (!roomId) return;

  const realtimeUrl =
    process.env.INTERNAL_REALTIME_URL ||
    process.env.REALTIME_URL ||
    'http://realtime:3001';

  try {
    const res = await fetch(`${realtimeUrl}/broadcast`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomId, event, payload }),
      // Timeout curto para não prender a resposta da API
      signal: AbortSignal.timeout(2000),
    });

    if (!res.ok) {
      console.warn(`[Realtime Notify] Resposta HTTP ${res.status} ao notificar ${event}`);
    }
  } catch (err: any) {
    // Não interrompe o fluxo principal caso o serviço realtime esteja reiniciando
    console.warn(`[Realtime Notify] Falha não-bloqueante ao notificar ${event}:`, err?.message || err);
  }
}
