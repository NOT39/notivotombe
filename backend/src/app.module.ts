import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { RoomsModule } from './rooms/rooms.module';
import { UsersModule } from './users/users.module';
import { ChallengesModule } from './challenges/challenges.module';
import { MediaModule } from './media/media.module';
import { SubmissionsModule } from './submissions/submissions.module';
import { GatewayModule } from './gateway/gateway.module';
import { PurgeModule } from './purge/purge.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    DatabaseModule,
    HealthModule,
    AuthModule,
    RoomsModule,
    UsersModule,
    ChallengesModule,
    MediaModule,
    SubmissionsModule,
    GatewayModule,
    PurgeModule,
  ],
})
export class AppModule {}
