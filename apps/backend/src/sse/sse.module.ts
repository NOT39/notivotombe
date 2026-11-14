import { Module, forwardRef } from '@nestjs/common';
import { ChallengesModule } from '../challenges/challenges.module';
import { SubmissionsModule } from '../submissions/submissions.module';
import { UsersModule } from '../users/users.module';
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
  imports: [
    forwardRef(() => UsersModule),
    forwardRef(() => ChallengesModule),
    forwardRef(() => SubmissionsModule),
  ],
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
  exports: [RoomEventBus, SseConnectionRegistry],
})
export class SseModule {}
