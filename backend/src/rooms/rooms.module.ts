import { Module } from '@nestjs/common';
import { RoomsService } from './rooms.service';
import { RoomsController } from './rooms.controller';
import { RolesGuard } from '../common/guards/roles.guard';

@Module({
  controllers: [RoomsController],
  providers: [RoomsService, RolesGuard],
  exports: [RoomsService],
})
export class RoomsModule {}
