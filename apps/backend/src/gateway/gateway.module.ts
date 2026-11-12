import { Module } from '@nestjs/common';
import { TombeGateway } from './tombe.gateway';
import { BroadcastController } from './broadcast.controller';
import { DatabaseModule } from '../database/database.module';

@Module({
  imports: [DatabaseModule],
  controllers: [BroadcastController],
  providers: [TombeGateway],
  exports: [TombeGateway],
})
export class GatewayModule {}
