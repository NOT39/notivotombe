import { Module } from '@nestjs/common';
import { RoomEventBus, ROOM_EVENT_DISPATCHERS } from './room-event.bus';
import {
  MemberRoleDispatcher,
  ModerationChannelDispatcher,
  RoomBroadcastDispatcher,
} from './room-event-dispatcher';
import { RoomEventsController } from './room-events.controller';
import { SseConnectionRegistry } from './sse-connection.registry';
import { SseSessionService } from './sse-session.service';

@Module({
  controllers: [RoomEventsController],
  providers: [
    SseConnectionRegistry,
    SseSessionService,
    RoomBroadcastDispatcher,
    ModerationChannelDispatcher,
    MemberRoleDispatcher,
    {
      provide: ROOM_EVENT_DISPATCHERS,
      useFactory: (
        broadcast: RoomBroadcastDispatcher,
        moderation: ModerationChannelDispatcher,
        members: MemberRoleDispatcher,
      ) => [broadcast, moderation, members],
      inject: [
        RoomBroadcastDispatcher,
        ModerationChannelDispatcher,
        MemberRoleDispatcher,
      ],
    },
    RoomEventBus,
  ],
  exports: [RoomEventBus],
})
export class SseModule {}
