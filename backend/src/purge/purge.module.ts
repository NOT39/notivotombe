import { Module } from '@nestjs/common';
import { PurgeService } from './purge.service';
import { PurgeController } from './purge.controller';
import { DatabaseModule } from '../database/database.module';
import { GatewayModule } from '../gateway/gateway.module';

@Module({
  imports: [DatabaseModule, GatewayModule],
  controllers: [PurgeController],
  providers: [PurgeService],
  exports: [PurgeService],
})
export class PurgeModule {}
