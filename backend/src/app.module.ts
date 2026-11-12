import { Module } from '@nestjs/common';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { RoomsModule } from './rooms/rooms.module';
import { UsersModule } from './users/users.module';
import { ChallengesModule } from './challenges/challenges.module';

@Module({
  imports: [
    DatabaseModule,
    HealthModule,
    AuthModule,
    RoomsModule,
    UsersModule,
    ChallengesModule,
  ],
})
export class AppModule {}
