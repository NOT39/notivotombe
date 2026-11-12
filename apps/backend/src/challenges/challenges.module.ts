import { Module } from '@nestjs/common';
import { ChallengesService } from './challenges.service';
import { SectionsController } from './sections.controller';
import { ChallengesController } from './challenges.controller';
import { AuthModule } from '../auth/auth.module';
import { RolesGuard } from '../common/guards/roles.guard';

@Module({
  imports: [AuthModule],
  controllers: [SectionsController, ChallengesController],
  providers: [ChallengesService, RolesGuard],
  exports: [ChallengesService],
})
export class ChallengesModule {}
