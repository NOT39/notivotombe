import { Module, forwardRef } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { RolesGuard } from '../common/guards/roles.guard';
import { SseModule } from '../sse/sse.module';

@Module({
  imports: [forwardRef(() => SseModule)],
  controllers: [AuthController],
  providers: [AuthService, RolesGuard],
  exports: [AuthService, RolesGuard],
})
export class AuthModule {}
