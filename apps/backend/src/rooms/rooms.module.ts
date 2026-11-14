import { Module } from '@nestjs/common';
import { RoomsService } from './rooms.service';
import { RoomsController } from './rooms.controller';
import { RolesGuard } from '../common/guards/roles.guard';
import { AuthModule } from '../auth/auth.module';
import { SseModule } from '../sse/sse.module';

@Module({
  imports: [AuthModule, SseModule],
  controllers: [RoomsController],
  providers: [RoomsService, RolesGuard],
  exports: [RoomsService],
})
export class RoomsModule {}
