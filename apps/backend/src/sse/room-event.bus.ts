import { Inject, Injectable, Logger } from '@nestjs/common';
import { RoomEventType } from './room-event';
import { RoomEventDispatcher } from './room-event-dispatcher';

export const ROOM_EVENT_DISPATCHERS = 'ROOM_EVENT_DISPATCHERS';

@Injectable()
export class RoomEventBus {
  private readonly logger = new Logger(RoomEventBus.name);
  private readonly byType = new Map<RoomEventType, RoomEventDispatcher>();

  constructor(
    @Inject(ROOM_EVENT_DISPATCHERS)
    dispatchers: RoomEventDispatcher[],
  ) {
    for (const dispatcher of dispatchers) {
      for (const type of dispatcher.types) {
        if (this.byType.has(type)) {
          throw new Error(`Dispatcher duplicado para o evento ${type}.`);
        }
        this.byType.set(type, dispatcher);
      }
    }
  }

  publish(type: RoomEventType, roomId: string, payload: unknown = {}) {
    const dispatcher = this.byType.get(type);
    if (!dispatcher) {
      this.logger.error(`Nenhum dispatcher registrado para ${type}.`);
      return;
    }
    try {
      dispatcher.dispatch(type, roomId, payload);
    } catch (err: any) {
      this.logger.error(
        `Falha ao despachar ${type} na câmara ${roomId}: ${err?.message || err}`,
      );
    }
  }
}
