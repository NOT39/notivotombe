import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  UseGuards,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { SubmissionsService } from './submissions.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SessionPayload } from '../common/types';

@Controller('rooms/:code')
export class SubmissionsController {
  constructor(private readonly submissionsService: SubmissionsService) {}

  @Get('challenges/:id/submissions')
  @UseGuards(RolesGuard)
  async getChallengeSubmissions(
    @Param('code') code: string,
    @Param('id') id: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.submissionsService.getChallengeSubmissions(
      code,
      id,
      session,
    );
    return res.status(HttpStatus.OK).json(result);
  }

  @Post('challenges/:id/submissions')
  @UseGuards(RolesGuard)
  async createSubmission(
    @Param('code') code: string,
    @Param('id') id: string,
    @Body('proofType') proofType: 'media' | 'in_person' | undefined,
    @Body('mediaPath') mediaPath: string | undefined,
    @Body('description') description: string | undefined,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.submissionsService.createSubmission({
      roomCode: code,
      challengeId: id,
      proofType,
      mediaPath,
      description,
      session,
    });
    return res.status(HttpStatus.CREATED).json(result);
  }

  @Get('submissions/pending')
  @UseGuards(RolesGuard)
  @Roles('admin', 'moderator')
  async getPendingSubmissions(
    @Param('code') code: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.submissionsService.getPendingSubmissions(
      code,
      session,
    );
    return res.status(HttpStatus.OK).json(result);
  }

  @Post('submissions/:id/judge')
  @UseGuards(RolesGuard)
  @Roles('admin', 'moderator')
  async judgeSubmission(
    @Param('code') code: string,
    @Param('id') id: string,
    @Body('action') action: 'approve' | 'reject',
    @Body('rejectionReason') rejectionReason: string | undefined,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.submissionsService.judgeSubmission({
      roomCode: code,
      submissionId: id,
      action,
      rejectionReason,
      session,
    });
    return res.status(HttpStatus.OK).json(result);
  }

  @Get('rejections')
  @UseGuards(RolesGuard)
  @Roles('admin')
  async getRejections(
    @Param('code') code: string,
    @CurrentUser() session: SessionPayload,
    @Res() res: Response,
  ) {
    const result = await this.submissionsService.getRejections(code, session);
    return res.status(HttpStatus.OK).json(result);
  }
}
