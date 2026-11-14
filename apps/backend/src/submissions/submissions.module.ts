import { Module, forwardRef } from '@nestjs/common';
import { SubmissionsService } from './submissions.service';
import { SubmissionsController } from './submissions.controller';
import { AuthModule } from '../auth/auth.module';
import { SseModule } from '../sse/sse.module';
import { RolesGuard } from '../common/guards/roles.guard';

@Module({
  imports: [forwardRef(() => AuthModule), forwardRef(() => SseModule)],
  controllers: [SubmissionsController],
  providers: [SubmissionsService, RolesGuard],
  exports: [SubmissionsService],
})
export class SubmissionsModule {}
