import { Module } from '@nestjs/common';
import { PurgeService } from './purge.service';
import { PurgeController } from './purge.controller';
import { DatabaseModule } from '../database/database.module';
import { SseModule } from '../sse/sse.module';

@Module({
  imports: [DatabaseModule, SseModule],
  controllers: [PurgeController],
  providers: [PurgeService],
  exports: [PurgeService],
})
export class PurgeModule {}
